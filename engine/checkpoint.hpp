#pragma once
#include "pool.hpp"
#include <sstream>
#include <unordered_set>

namespace of {
// The snapshot uses logical records. Iterator addresses and physical queue links never cross a process.
struct StreamCheckpoint {
  using B = Book<PoolIndex, true>;
  static void order(std::ostream& out, const Order& x) {
    out << ' ' << x.id << ' ' << x.side << ' ' << x.price << ' ' << x.remaining << ' ' << x.shown << ' ' << x.peak << ' ' << x.priority;
  }
  static std::string save(const B& b) {
    const auto& s = b.stream;
    std::ostringstream out;
    out << "OFC1 " << s.limit.live << ' ' << s.limit.receipts << ' ' << s.limit.terminals << ' '
        << b.event_seq << ' ' << b.priority << ' ' << b.halted << ' ' << s.newest_command << ' ' << s.newest_order << ' ' << b.orders.size();
    for (const auto& x : b.orders) order(out, x);
    out << ' ' << s.free.size();
    for (int slot : s.free) out << ' ' << slot;
    out << ' ' << s.receipt_fifo.size();
    for (Id id : s.receipt_fifo) {
      auto [c, result] = b.receipts.at(id);
      out << ' ' << c.cmd << ' ' << c.op << ' ' << c.id << ' ' << c.side << ' ' << c.price << ' ' << c.qty << ' ' << c.tif << ' ' << c.peak << ' ' << result;
    }
    out << ' ' << s.terminal_fifo.size();
    for (auto id : s.terminal_fifo) order(out, s.archive.at(id));
    return out.str();
  }
  static void require(bool good) {
    if (!good) throw std::invalid_argument("invalid native checkpoint");
  }
  static void load(B& b, const std::string& record) {
    auto& s = b.stream;
    std::istringstream in(record);
    std::string version, extra;
    StreamLimits limit{};
    require(bool(in >> version >> limit.live >> limit.receipts >> limit.terminals) && version == "OFC1" &&
            limit.live == s.limit.live && limit.receipts == s.limit.receipts && limit.terminals == s.limit.terminals);
    require(bool(in >> b.event_seq >> b.priority >> b.halted >> s.newest_command >> s.newest_order) &&
            b.event_seq >= 0 && b.priority >= 0 && s.newest_command >= 0 && s.newest_order >= 0);
    auto count = [&](size_t max) {
      size_t n = 0;
      require(bool(in >> n) && n <= max);
      return n;
    };
    auto read_order = [&]() {
      Order x{};
      require(bool(in >> x.id >> x.side >> x.price >> x.remaining >> x.shown >> x.peak >> x.priority) &&
              x.id > 0 && x.id <= s.newest_order && (x.side == 0 || x.side == 1) &&
              x.remaining >= 0 && x.remaining <= 1000000 && x.shown >= 0 && x.shown <= x.remaining &&
              x.peak >= 0 && x.peak <= 1000000 && x.priority >= 0 && x.priority <= b.priority);
      return x;
    };
    const auto n = count(s.limit.live);
    std::vector<int> active;
    for (size_t i = 0; i < n; ++i) {
      auto x = read_order();
      b.orders.push_back(x);
      if (x.remaining) {
        require(x.shown > 0 && x.price >= 100 && x.price <= 100000000 && x.price % 100 == 0 &&
                b.slots.emplace(x.id, int(i)).second);
        active.push_back(int(i));
      }
    }
    std::sort(active.begin(), active.end(), [&](int a, int c) {return b.orders[a].priority < b.orders[c].priority;});
    for (auto i : active) b.index.append(i, b.orders[i]);
    const auto free_n = count(n);
    require(free_n + active.size() == n);
    std::unordered_set<int> seen;
    for (size_t i=0; i<free_n; ++i) {
      int slot = -1;
      require(bool(in >> slot) && slot >= 0 && size_t(slot) < n && !b.orders[slot].remaining && seen.insert(slot).second);
      s.free.push_back(slot);
    }
    const auto receipts = count(s.limit.receipts);
    Id previous = 0;
    for (size_t i=0; i<receipts; ++i) {
      Command c{}; int r;
      require(bool(in >> c.cmd >> c.op >> c.id >> c.side >> c.price >> c.qty >> c.tif >> c.peak >> r) &&
              c.cmd > previous && c.cmd <= s.newest_command && r >= Ok && r <= OutsideWindow);
      s.receipt_fifo.push_back(c.cmd);
      b.receipts.emplace(c.cmd, std::make_pair(c, Result(r)));
      previous = c.cmd;
    }
    const auto terminals = count(s.limit.terminals);
    for (size_t i=0; i<terminals; ++i) {
      auto x = read_order();
      require(!x.remaining && !b.slots.contains(x.id) && s.archive.emplace(x.id, x).second);
      s.terminal_fifo.push_back(x.id);
    }
    require(!(in >> extra));
  }
};
}
