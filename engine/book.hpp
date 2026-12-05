#pragma once
#include "types.hpp"
#include <algorithm>
#include <array>
#include <list>
#include <deque>
#include <limits>
#include <stdexcept>
#include <type_traits>
#include <map>
#include <unordered_map>
#include <utility>
namespace of {
class ListIndex {
  using FIFO = std::list<int>;
  std::array<std::map<int, FIFO>, 2> levels;
  std::vector<FIFO::iterator> locations;

public:
  int best(int side) const {
    const auto &m = levels[side];
    if (m.empty())
      return -1;
    return (side ? m.begin()->second : m.rbegin()->second).front();
  }
  void append(int slot, const Order &o) {
    auto &q = levels[o.side][o.price];
    q.push_back(slot);
    if (locations.size() <= size_t(slot))
      locations.resize(slot + 1);
    locations[slot] = std::prev(q.end());
  }
  void remove(int slot, const Order &o) {
    auto &m = levels[o.side];
    auto i = m.find(o.price);
    i->second.erase(locations[slot]);
    if (i->second.empty())
      m.erase(i);
  }
};
constexpr bool has_sequence_room(std::int64_t seq, std::int64_t priority) {
  // At most one trade and refresh per share, plus the instruction boundaries.
  constexpr auto safe = std::numeric_limits<std::int64_t>::max() - 2000004;
  return seq <= safe && priority <= safe;
}
struct StreamLimits {
  unsigned live, receipts, terminals;
};
// In continuous mode slot numbers are owned only by the price index and ID map.
// External callers address logical IDs; a recycled slot has no external identity.
template <class Index = ListIndex, bool continuous = false> class Book {
  friend struct StreamCheckpoint;
  Index index;
  std::vector<Order> orders;
  std::unordered_map<Id, int> slots;
  std::unordered_map<Id, std::pair<Command, Result>> receipts;
  std::int64_t event_seq = 0, priority = 0;
  struct StreamState {
    StreamLimits limit;
    Id newest_command = 0, newest_order = 0;
    bool poisoned = false;
    std::vector<int> free;
    std::deque<Id> receipt_fifo, terminal_fifo;
    std::unordered_map<Id, Order> archive;
  };
  struct Empty {};
  [[no_unique_address]] std::conditional_t<continuous, StreamState, Empty> stream{};
  void retire(int slot) {
    if constexpr (continuous) {
      const auto &o = orders[slot];
      slots.erase(o.id);
      stream.free.push_back(slot);
      if (stream.archive.size() == stream.limit.terminals) {
        stream.archive.erase(stream.terminal_fifo.front());
        stream.terminal_fifo.pop_front();
      }
      stream.archive.emplace(o.id, o);
      stream.terminal_fifo.push_back(o.id);
    }
  }
  bool halted = false;
  void emit(Output &out, Action a, Id id = 0, Id other = 0, int p = 0,
            int q = 0, int left = 0) {
    out.events.push_back({++event_seq, a, id, other, p, q, left});
  }
  static bool crosses(const Command &c, Price p) {
    return c.op == Market || (c.side == 0 ? p <= c.price : p >= c.price);
  }
  void enqueue(int slot, Output &out, Action action) {
    auto &o = orders[slot];
    o.priority = ++priority;
    o.shown = o.peak ? std::min(o.remaining, o.peak) : o.remaining;
    index.append(slot, o);
    emit(out, action, o.id, 0, o.price, o.shown, o.remaining);
  }
  Result handle(const Command &c, Output &out) {
    if (c.op == Halt || c.op == Resume) {
      halted = c.op == Halt;
      emit(out, halted ? Stopped : Opened);
      return Ok;
    }
    if (c.id <= 0 || c.op < Limit || c.op > Replace)
      return Invalid;
    auto found = slots.find(c.id);
    if (c.op == Replace || c.op == Cancel) {
      if (found == slots.end()) {
        if constexpr (continuous) {
          if (stream.archive.contains(c.id)) return Terminal;
          if (c.id <= stream.newest_order) return OutsideWindow;
        }
        return UnknownOrder;
      }
      auto &o = orders[found->second];
      if (!o.remaining)
        return Terminal;
      if (c.op == Cancel) {
        index.remove(found->second, o);
        emit(out, Cancelled, o.id, 0, o.price, o.remaining);
        o.remaining = o.shown = 0;
        retire(found->second);
        return Ok;
      }
    } else if (found != slots.end())
      return DuplicateOrder;
    if constexpr (continuous) {
      if (c.op != Replace && c.id <= stream.newest_order)
        return stream.archive.contains(c.id) ? DuplicateOrder : OutsideWindow;
    }
    if (halted)
      return Closed;
    if (c.side < 0 || c.side > 1 || c.qty < 1 || c.qty > 1000000 ||
        c.tif < GTC || c.tif > Post)
      return Invalid;
    if (c.op == Market) {
      if (c.price || c.tif == Post || c.peak)
        return Invalid;
    } else if (c.price < 100 || c.price > 100000000 || c.price % 100)
      return Invalid;
    if (c.peak < 0 || c.peak > c.qty ||
        (c.peak && (c.tif != GTC || c.peak < (c.qty + 31) / 32)))
      return Invalid;
    if (c.op != Replace) {
      if constexpr (continuous) {
        if (slots.size() >= stream.limit.live) return Capacity;
      } else if (orders.size() >= max_orders) return Capacity;
    }
    int slot;
    if (c.op == Replace) {
      slot = found->second;
      auto &o = orders[slot];
      if (c.side != o.side || c.tif != GTC || c.peak ||
          (o.peak && o.peak < (c.qty + 31) / 32))
        return Invalid;
      if (c.price == o.price && c.qty <= o.remaining) {
        emit(out, Reduced, c.id, 0, c.price, o.remaining - c.qty, c.qty);
        o.remaining = c.qty;
        o.shown = std::min(o.shown, c.qty);
        return Ok;
      }
      index.remove(slot, o);
      emit(out, Repriced, c.id, 0, c.price, c.qty, c.qty);
    } else {
      int best = index.best(1 - c.side);
      if (c.tif == Post && best >= 0 && crosses(c, orders[best].price))
        return WouldCross;
      if (c.tif == FOK) {
        int needed = c.qty;
        for (const auto &o : orders)
          if (o.side != c.side && crosses(c, o.price)) {
            needed -= o.remaining;
            if (needed <= 0)
              break;
          }
        if (needed > 0)
          return Insufficient;
      }
      slot = static_cast<int>(orders.size());
      if constexpr (continuous) {
        stream.newest_order = c.id;
        if (!stream.free.empty()) {
          slot = stream.free.back();
          stream.free.pop_back();
        }
      }
      Order order{c.id, c.side, c.price, 0, 0, c.peak, 0};
      if (size_t(slot) == orders.size()) orders.push_back(order);
      else orders[slot] = order;
      slots.emplace(c.id, slot);
      emit(out, Accepted, c.id, 0, c.price, c.qty, c.qty);
    }
    auto &incoming = orders[slot];
    incoming.price = c.price;
    incoming.remaining = c.qty;
    incoming.shown = 0;
    while (incoming.remaining) {
      int opposite = index.best(1 - c.side);
      if (opposite < 0)
        break;
      auto &maker = orders[opposite];
      if (!crosses(c, maker.price))
        break;
      int qty = std::min(maker.shown, incoming.remaining);
      maker.shown -= qty;
      maker.remaining -= qty;
      incoming.remaining -= qty;
      emit(out, Trade, c.id, maker.id, maker.price, qty, incoming.remaining);
      if (!maker.shown) {
        index.remove(opposite, maker);
        if (maker.remaining)
          enqueue(opposite, out, Refresh);
        else retire(opposite);
      }
    }
    if (incoming.remaining) {
      if (c.tif == IOC || c.op == Market) {
        emit(out, Expired, c.id, 0, c.price, incoming.remaining);
        incoming.remaining = 0;
      } else
        enqueue(slot, out, Rested);
    }
    if (!incoming.remaining) retire(slot);
    return Ok;
  }

public:
  Book() requires (!continuous) = default;
#ifdef __cpp_exceptions
  explicit Book(StreamLimits limit) requires continuous {
    stream.limit = limit;
    // Keep slot indexes representable and reject unreasonable resource requests.
    if (!limit.live || !limit.receipts || !limit.terminals ||
        std::max({limit.live, limit.receipts, limit.terminals}) > 1000000)
      throw std::invalid_argument("stream limits must be in [1, 1000000]");
  }
#endif
  const Order *archived(Id id) const requires continuous {
    auto found = stream.archive.find(id);
    return found == stream.archive.end() ? nullptr : &found->second;
  }
  size_t active() const requires continuous { return slots.size(); }
  // A list index holds iterators into its own level queues. Fork by command replay.
  Book(const Book &) = delete;
  Book &operator=(const Book &) = delete;
  Book(Book &&) = default;
  Book &operator=(Book &&) = default;
  const auto &state() const { return orders; }
  Output submit(const Command &c) {
#ifdef __cpp_exceptions
    if constexpr (continuous) {
      if (stream.poisoned) throw std::logic_error("stream requires recovery");
      try { return process(c); }
      catch (...) { stream.poisoned = true; throw; }
    }
#endif
    return process(c);
  }
private:
  Output process(const Command &c) {
    if (c.cmd < 1)
      return {Invalid, {}};
    auto previous = receipts.find(c.cmd);
    if (previous != receipts.end())
      return {previous->second.first == c ? previous->second.second : Conflict,
              {}};
    if constexpr (continuous) {
      if (c.cmd <= stream.newest_command) return {OutsideWindow, {}};
      // A valid command can execute at most one million shares. Each unit
      // can generate one trade and one refresh, plus admission and resting.
      if (!has_sequence_room(event_seq, priority)) return {Capacity, {}};
      stream.newest_command = c.cmd;
      if (receipts.size() == stream.limit.receipts) {
        receipts.erase(stream.receipt_fifo.front());
        stream.receipt_fifo.pop_front();
      }
      stream.receipt_fifo.push_back(c.cmd);
    } else if (receipts.size() == max_commands) return {Capacity, {}};
    Output out{Ok, {}};
    out.result = handle(c, out);
    receipts.emplace(c.cmd, std::make_pair(c, out.result));
    return out;
  }
};
} // namespace of
