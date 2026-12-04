#pragma once
#include "../engine/types.hpp"
#include <array>
#include <stdexcept>
#include <vector>

namespace perf {
// Research-only price window: 4,096 one-cent ticks straddling $100.
// Queues use admission-slot links, like PoolIndex, isolating price lookup.
class DenseIndex {
  static constexpr int width = 4096;
  static constexpr int first_tick = 10000 - width / 2;
  struct Level { int head = -1; int tail = -1; };
  struct Links { int prev = -1; int next = -1; };
  std::array<std::array<Level,width>,2> levels{};
  std::vector<Links> links;
  std::array<int,2> best_tick{-1, -1};

  static int tick(const of::Order& order) {
    const int index = order.price / 100 - first_tick;
    if (order.price % 100 != 0 || index < 0 || index >= width)
      throw std::out_of_range("outside experimental price window");
    return index;
  }
public:
  int best(int side) const {
    const int index = best_tick[side];
    return index < 0 ? -1 : levels[side][index].head;
  }

  void append(int slot,const of::Order& order) {
    const int side = order.side, index = tick(order);
    Level& q = levels[side][index];
    if (links.size() <= static_cast<std::size_t>(slot)) links.resize(slot+1);
    links[slot] = {q.tail,-1};
    if (q.tail >= 0) links[q.tail].next = slot;
    else q.head = slot;
    q.tail = slot;
    if (best_tick[side] < 0 || (side ? index < best_tick[side] : index > best_tick[side]))
      best_tick[side] = index;
  }

  void remove(int slot,const of::Order& order) {
    const int side = order.side, index = tick(order);
    Level& q = levels[side][index];
    auto [prev,next] = links[slot];
    if (prev >= 0) links[prev].next = next;
    else q.head = next;
    if (next >= 0) links[next].prev = prev;
    else q.tail = prev;
    if (q.head < 0 && index == best_tick[side]) {
      int next_tick = index + (side ? 1 : -1);
      while (next_tick >= 0 && next_tick < width && levels[side][next_tick].head < 0)
        next_tick += side ? 1 : -1;
      best_tick[side] = next_tick >= 0 && next_tick < width ? next_tick : -1;
    }
  }
};
}
