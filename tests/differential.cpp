#include "../engine/pool.hpp"
#include "../engine/reference.hpp"
#include <cstdlib>
#include <iostream>
#include <random>
using namespace of;
Command sample(std::mt19937 &rng, int i, int &next,
               const std::vector<Order> &orders) {
  auto roll = [&](int n) { return int(rng() % n); };
  int type = roll(100), op = type < 54    ? Limit
                             : type < 70  ? Market
                             : type < 85  ? Replace
                             : type < 98  ? Cancel
                             : type == 98 ? Halt
                                          : Resume;
  Id id = next;
  int side = roll(2), p = 10000 + roll(12) * 100, q = 1 + roll(80), t = 0,
      peak = 0;
  if (op == Limit || op == Market) {
    ++next;
    if (roll(15) == 0 && id > 1)
      --id;
    t = roll(5) == 0 ? roll(4) : 0;
    if (op == Limit && !t && roll(10) == 0)
      peak = (q + 3) / 4;
  }
  if ((op == Replace || op == Cancel) && !orders.empty()) {
    auto &o = orders[roll(orders.size())];
    id = o.id;
    side = o.side;
  }
  if (op == Market)
    p = 0;
  if (roll(60) == 0)
    q = 0;
  if (roll(60) == 0)
    ++p;
  return {i, op, id, side, p, q, t, peak};
}
int main(int argc, char **argv) {
  int sessions = argc > 1 ? std::atoi(argv[1]) : 1000;
  for (int seed = 0; seed < sessions; ++seed) {
    std::mt19937 gen(seed);
    Reference oracle;
    Book<> baseline;
    Book<PoolIndex> pool;
    int next = 1;
    Command previous{};
    for (int i = 1; i <= 1000; i++) {
      auto c = sample(gen, i, next, oracle.state());
      if (i % 97 == 0)
        c = previous;
      if (i % 131 == 0)
        c.cmd = previous.cmd;
      auto ref = oracle.submit(c), actual = baseline.submit(c),
           fast = pool.submit(c);
      if (fast.result != ref.result || fast.events != ref.events ||
          pool.state() != oracle.state() || ref.result != actual.result ||
          ref.events != actual.events || oracle.state() != baseline.state()) {
        std::cerr << "Mismatch seed " << seed << " at " << i << "\n";
        return 1;
      }
      previous = c;
    }
  }
  std::cout << sessions * 1000 << " commands, zero discrepancies\n";
}
