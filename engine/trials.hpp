#pragma once
#include "pool.hpp"
#include "reference.hpp"
namespace of {
struct Generator {
  std::uint32_t state;
  unsigned next(unsigned range) {
    state = 1664525u * state + 1013904223u;
    return (state >> 8) % range;
  }
  Command command(int i) {
    int side = next(2), op = next(5) == 0 ? Market : Limit;
    return {i,
            op,
            i,
            side,
            op == Market ? 0 : 1000000 + (int(next(9)) - 4) * 100,
            int(next(80)) + 1,
            0,
            0};
  }
};
// Each block uses a fresh session. Check every command and every terminal
// order.
inline int equivalent(unsigned seed) {
  Book<> baseline;
  Book<PoolIndex> pool;
  Reference ref;
  Generator gen{seed};
  for (int i = 1; i <= 1000; i++) {
    auto c = gen.command(i);
    auto a = baseline.submit(c), b = pool.submit(c), r = ref.submit(c);
    if (a.result != r.result || b.result != r.result || a.events != r.events ||
        b.events != r.events || baseline.state() != ref.state() ||
        pool.state() != ref.state())
      return i;
  }
  return 0;
}
template <class Index> inline int execute(unsigned seed) {
  Book<Index> b;
  Generator gen{seed};
  int fills = 0;
  for (int i = 1; i <= 1000; i++) {
    auto out = b.submit(gen.command(i));
    for (const auto &e : out.events)
      fills += e.action == Trade;
  }
  return fills;
}
} // namespace of
