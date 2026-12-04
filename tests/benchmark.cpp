#include "../engine/pool.hpp"
#include <chrono>
#include <iostream>
#include <random>
#include <string>
using namespace of;
using Clock = std::chrono::steady_clock;
std::vector<Command> batch(const std::string &kind, int seed) {
  std::mt19937 rng(seed);
  std::vector<Command> cmds;
  for (int i = 1; i <= 1000; ++i) {
    int side = rng() % 2;
    int tick = (side ? 5 : -5) + int(rng() % 8) - 4;
    if (kind == "deep")
      tick = side ? 1 : -1;
    if (kind == "sparse")
      tick *= 61;
    Command c{i,   Limit, i, side, 1000000 + tick * 100, 1 + int(rng() % 100),
              GTC, 0};
    if (kind == "cancel" && i % 2 == 0) {
      c.op = Cancel;
      c.id = i - 1;
    }
    if (kind == "amend" && i % 2 == 0) {
      c.op = Replace;
      c.id = i - 1;
      c.side = cmds.back().side;
      c.qty += 100;
    }
    if (kind == "aggressive" && i % 3 == 0) {
      c.op = Market;
      c.price = 0;
    }
    if (kind == "mixed" && i % 3 == 0) {
      c.price = 1000000 - tick * 100;
      c.tif = rng() % 4;
    }
    cmds.push_back(c);
  }
  return cmds;
}
template <class Index> void run(const std::string &kind, int count, int seed) {
  auto commands = batch(kind, seed);
  int executions = 0, accepted = 0;
  std::vector<double> samples;
  double elapsed = 0;
  for (int i = 0; i < count; i += 1000) {
    Book<Index> b;
    auto start = Clock::now();
    for (const auto &c : commands) {
      auto begin = Clock::now();
      auto out = b.submit(c);
      auto end = Clock::now();
      samples.push_back(
          std::chrono::duration<double, std::nano>(end - begin).count());
      accepted += out.result == Ok;
      for (auto &e : out.events)
        executions += e.action == Trade;
    }
    elapsed += std::chrono::duration<double>(Clock::now() - start).count();
  }
  std::sort(samples.begin(), samples.end());
  auto p = [&](double f) { return samples[size_t((samples.size() - 1) * f)]; };
  std::cout << "{\"seconds\":" << elapsed
            << ",\"commandsPerSecond\":" << count / elapsed
            << ",\"executionsPerSecond\":" << executions / elapsed
            << ",\"p50ns\":" << p(.5) << ",\"p95ns\":" << p(.95)
            << ",\"p99ns\":" << p(.99) << ",\"accepted\":" << accepted
            << ",\"executions\":" << executions << "}\n";
}
int main(int argc, char **argv) {
  if (argc != 5)
    return 2;
  int n = std::stoi(argv[3]);
  if (n <= 0 || n % 1000 || n > 10000000)
    return 2;
  if (std::string(argv[1]) == "list")
    run<ListIndex>(argv[2], n, std::stoi(argv[4]));
  else
    run<PoolIndex>(argv[2], n, std::stoi(argv[4]));
}
