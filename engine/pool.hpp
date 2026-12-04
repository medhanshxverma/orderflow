#pragma once
#include "book.hpp"
namespace of {
// Index links by admission slot. Storage grows contiguously; no list node per
// resting order.
class PoolIndex {
  struct Ends {
    int head = -1, tail = -1;
  };
  struct Links {
    int prev = -1, next = -1;
  };
  std::array<std::map<int, Ends>, 2> levels;
  std::vector<Links> links;

public:
  int best(int side) const {
    const auto &m = levels[side];
    if (m.empty())
      return -1;
    return (side ? m.begin()->second : m.rbegin()->second).head;
  }
  void append(int slot, const Order &o) {
    if (links.size() <= size_t(slot))
      links.resize(slot + 1);
    auto &q = levels[o.side][o.price];
    links[slot] = {q.tail, -1};
    if (q.tail < 0)
      q.head = slot;
    else
      links[q.tail].next = slot;
    q.tail = slot;
  }
  void remove(int slot, const Order &o) {
    auto &m = levels[o.side];
    auto level = m.find(o.price);
    auto &q = level->second;
    auto [prev, next] = links[slot];
    if (prev < 0)
      q.head = next;
    else
      links[prev].next = next;
    if (next < 0)
      q.tail = prev;
    else
      links[next].prev = prev;
    if (q.head < 0)
      m.erase(level);
  }
};
} // namespace of
