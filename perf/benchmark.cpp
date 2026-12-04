#include "dense.hpp"
#include "../engine/pool.hpp"
#include "../engine/json.hpp"
#include "../engine/reference.hpp"
#include <algorithm>
#include <array>
#include <bit>
#include <chrono>
#include <cstdlib>
#include <fstream>
#include <iomanip>
#include <iostream>
#include <memory>
#include <numeric>
#include <sstream>
#include <stdexcept>
#include <string_view>
#include <sys/resource.h>

namespace allocation {
bool enabled = false;
std::uint64_t calls = 0, bytes = 0;
}
#ifdef PERF_ALLOC
// Ordinary C++ allocations, counted in a separate run from the time trials.
void* operator new(std::size_t size) {
  if (void* p = std::malloc(size ? size : 1)) {
    if (allocation::enabled) { ++allocation::calls; allocation::bytes += size; }
    return p;
  }
  throw std::bad_alloc();
}
void* operator new[](std::size_t size) { return ::operator new(size); }
void operator delete(void* p) noexcept { std::free(p); }
void operator delete[](void* p) noexcept { std::free(p); }
void operator delete(void* p, std::size_t) noexcept { std::free(p); }
void operator delete[](void* p, std::size_t) noexcept { std::free(p); }
#endif

namespace {
using namespace of;
using Clock = std::chrono::steady_clock;
constexpr int batch_size = 1000;
struct Random {
  std::uint32_t state;
  int next(int n) {
    state = state * 1664525u + 1013904223u;
    return static_cast<int>((state >> 8) % static_cast<unsigned>(n));
  }
};

std::vector<Command> trace(std::string_view kind, unsigned seed) {
  Random random{seed};
  std::vector<Command> commands;
  std::array<int,500> cancellations;
  std::iota(cancellations.begin(), cancellations.end(), 1);
  for (int i = 499; i > 0; --i) std::swap(cancellations[i], cancellations[random.next(i+1)]);
  for (int i = 0; i < batch_size; ++i) {
    const int phase = i % 100, seq = i+1;
    int side = phase < 60 ? 1 : 0;
    int separation = kind == "wide" ? 1 + 13 * random.next(128) : 1 + random.next(8);
    int price = 1000000 + (side ? 1 : -1) * separation * 100;
    Command c{seq,Limit,seq,side,price,1+random.next(35),GTC,0};
    if (kind == "cancel") {
      if (i < 500) { c.side = 1; c.price = 1000100; }
      else { c.op = Cancel; c.id = cancellations[i-500]; c.price = c.qty = 0; }
    } else if (kind == "wide" || kind == "burst") {
      if ((phase >= 40 && phase < 60) || (phase >= 80 && phase < 90)) {
        c.op = Market; c.side = 1-side; c.price = 0; c.qty = 1+random.next(70);
      } else if (phase >= 90) {
        c.op = Cancel; c.id = i - phase + 1 + random.next(40); c.price = c.qty = 0;
      }
    } else throw std::runtime_error("unknown workload");
    commands.push_back(c);
  }
  return commands;
}

// Benchmark interchange v1: eight signed little-endian integer fields (40 bytes).
constexpr std::size_t record_size = 40;
using Record = std::array<unsigned char,record_size>;
constexpr std::array<char,8> magic{'O','F','P','E','R','F',1,40};
void write_tape(const std::string& path, const std::vector<Command>& cmds) {
  std::ofstream out(path,std::ios::binary|std::ios::trunc);
  out.write(magic.data(),magic.size());
  for (const Command& c : cmds) {
    auto put = [&](std::int64_t n, int bytes) {
      const auto bits = std::bit_cast<std::uint64_t>(n);
      for (int i = 0; i < bytes; ++i) out.put(static_cast<char>((bits >> (8*i)) & 255u));
    };
    put(c.cmd,8); put(c.op,4); put(c.id,8); put(c.side,4);
    put(c.price,4); put(c.qty,4); put(c.tif,4); put(c.peak,4);
  }
  if (!out) throw std::runtime_error("failed to write benchmark tape");
}
Command decode(const Record& buf) {
  int off = 0;
  auto get = [&](int size) {
    std::uint64_t n = 0;
    for (int i=0;i<size;++i) n |= std::uint64_t(buf[off++]) << (8*i);
    return n;
  };
  auto word = [&] { return std::bit_cast<std::int32_t>(static_cast<std::uint32_t>(get(4))); };
  auto wide = [&] { return std::bit_cast<std::int64_t>(get(8)); };
  return {wide(),word(),wide(),word(),word(),word(),word(),word()};
}

struct Observation {
  std::uint64_t accepted{}, events{}, executions{}, shares{}, cancelled{}, wire_bytes{}, checksum{};
  void record(const Output& value) {
    accepted += value.result == Ok;
    events += value.events.size();
    checksum += static_cast<unsigned>(value.result);
    for (const Event& e : value.events) {
      checksum += std::uint64_t(e.seq)*31 + std::uint64_t(e.id)*37 + std::uint64_t(e.other)*41 +
                  std::uint64_t(e.qty)*43 + std::uint64_t(e.price)*47 + std::uint64_t(e.remaining)*53 + e.action;
      if (e.action == Trade) {++executions; shares += e.qty;}
      cancelled += e.action == Cancelled;
    }
  }
};
enum class Mode { core, read_one, read_batch, wire_each, wire_batch };
Mode parse_mode(std::string_view s) {
  if (s=="core") return Mode::core;
  if (s=="read-one") return Mode::read_one;
  if (s=="read-batch") return Mode::read_batch;
  if (s=="wire-each") return Mode::wire_each;
  if (s=="wire-batch") return Mode::wire_batch;
  throw std::runtime_error("unknown benchmark mode");
}
template<class Index>
void run(const std::vector<Command>& commands, Mode mode, int count, int shards, const std::string& path) {
  std::vector<double> batch_ns;
  batch_ns.reserve(count/batch_size);
  std::vector<Record> records(batch_size);
  Observation measured;
  std::uint64_t commands_done = 0;
  auto group = [&](int active, Observation& result) {
    std::vector<Book<Index>> books(active);
    std::ifstream input;
    if (mode == Mode::read_one || mode == Mode::read_batch) {
      input.open(path,std::ios::binary);
      std::array<char,8> header{};
      if (!input.read(header.data(),header.size()) || header != magic)
        throw std::runtime_error("wrong replay header");
      if (mode == Mode::read_batch && !input.read(reinterpret_cast<char*>(records.data()),batch_size*record_size))
        throw std::runtime_error("short batch");
    }
    for (int i=0; i<batch_size; ++i) {
      Command c = commands[i];
      if (mode == Mode::read_one) {
        Record rec{};
        if (!input.read(reinterpret_cast<char*>(rec.data()),rec.size())) throw std::runtime_error("short record");
        c=decode(rec);
      } else if (mode == Mode::read_batch) c=decode(records[i]);
      for (auto& book : books) {
        const auto answer=book.submit(c);
        result.record(answer);
        if (mode == Mode::wire_each || mode == Mode::wire_batch) {
          static const std::vector<Order> empty;
          const auto& state = mode == Mode::wire_each || i == batch_size-1 ? book.state() : empty;
          result.wire_bytes += encode(answer,state).size();
        }
      }
    }
    if ((mode == Mode::read_one || mode == Mode::read_batch) && input.peek() != std::char_traits<char>::eof())
      throw std::runtime_error("unexpected trailing tape bytes");
  };
  Observation warm;
  group(shards,warm);
  allocation::calls = allocation::bytes = 0; allocation::enabled = true;
  auto start = Clock::now();
  while (commands_done < static_cast<std::uint64_t>(count)) {
    const int active=std::min(shards, static_cast<int>((count-commands_done)/batch_size));
    const auto before=Clock::now();
    group(active,measured);
    const auto elapsed=std::chrono::duration<double,std::nano>(Clock::now()-before).count();
    batch_ns.push_back(elapsed/(batch_size*active));
    commands_done += batch_size*active;
  }
  const double seconds=std::chrono::duration<double>(Clock::now()-start).count();
  allocation::enabled=false;
  std::sort(batch_ns.begin(),batch_ns.end());
  auto quantile=[&](double q){return batch_ns[static_cast<std::size_t>(q*(batch_ns.size()-1))];};
  rusage usage{};
  if (getrusage(RUSAGE_SELF,&usage)) throw std::runtime_error("getrusage failed");
#ifdef __APPLE__
  long rss = usage.ru_maxrss;
#else
  long rss = usage.ru_maxrss*1024L;
#endif
  std::cout << std::setprecision(11) << "{\"seconds\":" << seconds << ",\"commandsPerSecond\":" << count/seconds
    << ",\"executionsPerSecond\":" << measured.executions/seconds
    << ",\"groupMeanP50ns\":" << quantile(.5) << ",\"groupMeanP95ns\":" << quantile(.95)
    << ",\"groupMeanP99ns\":" << quantile(.99) << ",\"groups\":" << batch_ns.size() << ",\"rssPeakBytes\":" << rss
    << ",\"newCalls\":" << allocation::calls << ",\"newRequestedBytes\":" << allocation::bytes
    << ",\"accepted\":" << measured.accepted << ",\"events\":" << measured.events << ",\"trades\":" << measured.executions
    << ",\"shares\":" << measured.shares << ",\"cancels\":" << measured.cancelled << ",\"wireBytes\":" << measured.wire_bytes
    << ",\"outcomeChecksum\":" << measured.checksum << "}\n";
}

void verify() {
  int checked=0;
  for (std::string_view kind : {"burst","wide","cancel"}) for (unsigned seed=71;seed<76;++seed) {
    Reference reference;
    Book<PoolIndex> sparse;
    Book<perf::DenseIndex> dense;
    for (const auto& c: trace(kind,seed)) {
      const auto r=reference.submit(c), a=sparse.submit(c), b=dense.submit(c);
      if (r.result!=a.result || r.result!=b.result || r.events!=a.events || r.events!=b.events ||
          reference.state()!=sparse.state() || reference.state()!=dense.state())
        throw std::runtime_error("dense/sparse/oracle discrepancy");
      ++checked;
    }
  }
  std::cout << checked << " command dispositions, event sequences and order states matched the independent oracle.\n";
}
}

int main(int argc,char** argv) {
  try {
    if (argc==2 && std::string_view(argv[1])=="verify") {verify();return 0;}
    if (argc!=8) throw std::runtime_error("usage: benchmark INDEX WORKLOAD MODE COUNT SHARDS SEED SCRATCH_TAPE, or verify");
    const int count=std::stoi(argv[4]), shards=std::stoi(argv[5]);
    if (count<=0 || count>10000000 || count%batch_size || shards<1 || shards>16)
      throw std::runtime_error("invalid batch count or shard count");
    const auto commands=trace(argv[2],std::stoul(argv[6]));
    const auto mode=parse_mode(argv[3]);
    if (mode==Mode::read_one || mode==Mode::read_batch) write_tape(argv[7],commands);
    if (std::string_view(argv[1])=="dense") run<perf::DenseIndex>(commands,mode,count,shards,argv[7]);
    else if (std::string_view(argv[1])=="sparse") run<PoolIndex>(commands,mode,count,shards,argv[7]);
    else throw std::runtime_error("unknown index");
  } catch(const std::exception& error) {
    std::cerr << error.what() << '\n';return 2;
  }
}
