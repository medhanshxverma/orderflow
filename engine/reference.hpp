#pragma once
#include "types.hpp"
#include <algorithm>
#include <map>
namespace of {
// Audit oracle: scan all orders and choose the minimum price/time ranking each
// fill.
class Reference {
  std::map<Id, std::pair<Command, Result>> receipts;
  std::vector<Order> orders;
  int seq = 0, clock = 0;
  bool halted = false;

public:
  const auto &state() const { return orders; }
  Output submit(Command c) {
    if (c.cmd < 1)
      return {Invalid, {}};
    auto past = receipts.find(c.cmd);
    if (past != receipts.end())
      return {past->second.first == c ? past->second.second : Conflict, {}};
    if (receipts.size() >= max_commands)
      return {Capacity, {}};
    Output out{Ok, {}};
    auto end = [&](Result r) {
      receipts.emplace(c.cmd, std::make_pair(c, r));
      out.result = r;
      return out;
    };
    auto emit = [&](int action, Id id = 0, Id other = 0, int p = 0, int q = 0,
                    int rem = 0) {
      out.events.push_back({++seq, action, id, other, p, q, rem});
    };
    if (c.op == Halt || c.op == Resume) {
      halted = c.op == Halt;
      emit(halted ? Stopped : Opened);
      return end(Ok);
    }
    if (c.op < Limit || c.op > Replace || c.id < 1)
      return end(Invalid);
    auto it = std::find_if(orders.begin(), orders.end(),
                           [&](auto &o) { return o.id == c.id; });
    if (c.op == Cancel || c.op == Replace) {
      if (it == orders.end())
        return end(UnknownOrder);
      if (it->remaining == 0)
        return end(Terminal);
      if (c.op == Cancel) {
        emit(Cancelled, c.id, 0, it->price, it->remaining);
        it->shown = it->remaining = 0;
        return end(Ok);
      }
    } else if (it != orders.end())
      return end(DuplicateOrder);
    if (halted)
      return end(Closed);
    bool market = c.op == Market;
    if (c.qty <= 0 || c.qty > 1000000 || c.side < 0 || c.side > 1 ||
        c.tif < 0 || c.tif > 3 ||
        (market
             ? (c.price != 0 || c.tif == Post)
             : (c.price < 100 || c.price > 100000000 || c.price % 100 != 0)) ||
        c.peak < 0 || c.peak > c.qty ||
        (c.peak && (market || c.tif != GTC || c.peak < (c.qty + 31) / 32)))
      return end(Invalid);
    if (c.op == Replace && (c.side != it->side || c.tif != GTC || c.peak != 0))
      return end(Invalid);
    if (c.op != Replace && orders.size() >= max_orders)
      return end(Capacity);
    auto eligible = [&](const Order &o) {
      return o.remaining > 0 && o.side != c.side &&
             (market ||
              (c.side == 0 ? o.price <= c.price : o.price >= c.price));
    };
    std::int64_t liquidity = 0;
    for (const auto &o : orders)
      if (eligible(o))
        liquidity += o.remaining;
    if (c.tif == FOK && liquidity < c.qty)
      return end(Insufficient);
    if (c.tif == Post && liquidity)
      return end(WouldCross);
    if (c.op == Replace) {
      if (it->peak && it->peak < (c.qty + 31) / 32)
        return end(Invalid);
      if (it->price == c.price && c.qty <= it->remaining) {
        int removed = it->remaining - c.qty;
        it->remaining = c.qty;
        it->shown = std::min(it->shown, c.qty);
        emit(Reduced, c.id, 0, c.price, removed, c.qty);
        return end(Ok);
      }
      it->remaining = it->shown = 0;
      emit(Repriced, c.id, 0, c.price, c.qty, c.qty);
    } else {
      orders.push_back({c.id, c.side, c.price, 0, 0, c.peak, 0});
      it = orders.end() - 1;
      emit(Accepted, c.id, 0, c.price, c.qty, c.qty);
    }
    int left = c.qty;
    while (left) {
      Order *best = nullptr;
      for (auto &o : orders)
        if (eligible(o) &&
            (!best ||
             (o.price == best->price ? o.priority < best->priority
                                     : (c.side == 0 ? o.price < best->price
                                                    : o.price > best->price))))
          best = &o;
      if (!best)
        break;
      int fill = std::min(best->shown, left);
      left -= fill;
      best->remaining -= fill;
      best->shown -= fill;
      emit(Trade, c.id, best->id, best->price, fill, left);
      if (best->remaining && !best->shown) {
        best->shown = std::min(best->remaining, best->peak);
        best->priority = ++clock;
        emit(Refresh, best->id, 0, best->price, best->shown, best->remaining);
      }
    }
    it->price = c.price;
    if (left && (market || c.tif == IOC)) {
      emit(Expired, c.id, 0, c.price, left);
      left = 0;
    }
    it->remaining = left;
    it->shown = it->peak ? std::min(left, it->peak) : left;
    if (left) {
      it->priority = ++clock;
      emit(Rested, c.id, 0, c.price, it->shown, left);
    }
    return end(Ok);
  }
};
} // namespace of
