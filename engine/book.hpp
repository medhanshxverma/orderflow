#pragma once
#include "types.hpp"
#include <algorithm>
#include <array>
#include <list>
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
template <class Index = ListIndex> class Book {
  Index index;
  std::vector<Order> orders;
  std::unordered_map<Id, int> slots;
  std::unordered_map<Id, std::pair<Command, Result>> receipts;
  int event_seq = 0, priority = 0;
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
      if (found == slots.end())
        return UnknownOrder;
      auto &o = orders[found->second];
      if (!o.remaining)
        return Terminal;
      if (c.op == Cancel) {
        index.remove(found->second, o);
        emit(out, Cancelled, o.id, 0, o.price, o.remaining);
        o.remaining = o.shown = 0;
        return Ok;
      }
    } else if (found != slots.end())
      return DuplicateOrder;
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
    if (c.op != Replace && orders.size() >= max_orders)
      return Capacity;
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
      slots.emplace(c.id, slot);
      orders.push_back({c.id, c.side, c.price, 0, 0, c.peak, 0});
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
      }
    }
    if (incoming.remaining) {
      if (c.tif == IOC || c.op == Market) {
        emit(out, Expired, c.id, 0, c.price, incoming.remaining);
        incoming.remaining = 0;
      } else
        enqueue(slot, out, Rested);
    }
    return Ok;
  }

public:
  Book() = default;
  // A list index holds iterators into its own level queues. Fork by command replay.
  Book(const Book &) = delete;
  Book &operator=(const Book &) = delete;
  Book(Book &&) = default;
  Book &operator=(Book &&) = default;
  const auto &state() const { return orders; }
  Output submit(const Command &c) {
    if (c.cmd < 1)
      return {Invalid, {}};
    auto previous = receipts.find(c.cmd);
    if (previous != receipts.end())
      return {previous->second.first == c ? previous->second.second : Conflict,
              {}};
    if (receipts.size() == max_commands)
      return {Capacity, {}};
    Output out{Ok, {}};
    out.result = handle(c, out);
    receipts.emplace(c.cmd, std::make_pair(c, out.result));
    return out;
  }
};
} // namespace of
