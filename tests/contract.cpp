#include "../engine/book.hpp"
#include <cassert>
#include <iostream>
#include <limits>
using namespace of;
static_assert(!std::is_copy_constructible_v<Book<>>);
int main() {
  Book<> b;
  auto go = [&](Id n, int op, Id id, int side, int p, int q, int tif = 0,
                int peak = 0) {
    return b.submit({n, op, id, side, p, q, tif, peak});
  };
  assert(go(1, Limit, 101, 1, 10000, 20).result == Ok);
  assert(go(2, Limit, 102, 1, 10000, 10).result == Ok);
  assert(go(3, Limit, 103, 1, 9900, 5).result == Ok);
  auto x = go(4, Market, 104, 0, 0, 12);
  assert(x.events.size() == 3 && x.events[1].other == 103 &&
         x.events[1].price == 9900 && x.events[2].other == 101 &&
         x.events[2].qty == 7);
  auto before = b.state();
  assert(go(5, Limit, 105, 0, 10000, 60, FOK).result == Insufficient &&
         before == b.state());
  assert(go(6, Limit, 105, 0, 10100, 10, Post).result == WouldCross);
  assert(go(7, Replace, 101, 1, 10000, 10).result == Ok &&
         b.state()[0].priority < b.state()[1].priority);
  assert(go(8, Replace, 101, 1, 10000, 11).result == Ok &&
         b.state()[0].priority > b.state()[1].priority);
  auto ioc = go(9, Limit, 105, 0, 10000, 30, IOC);
  assert(ioc.events[1].other == 102 && ioc.events.back().action == Expired &&
         ioc.events.back().qty == 9);
  assert(go(9, Limit, 105, 0, 10000, 30, IOC).events.empty());
  assert(go(9, Market, 105, 0, 0, 1).result == Conflict);
  assert(go(10, Cancel, 105, 0, 0, 0).result == Terminal);
  assert(go(11, Market, 105, 0, 0, 1).result == DuplicateOrder);
  assert(go(12, Limit, 106, 0, 10005, 1).result == Invalid);
  assert(go(13, Limit, 106, 0, 10000, 0).result == Invalid);
  assert(go(14, Limit, 106, 0, 10000, std::numeric_limits<int>::max()).result ==
         Invalid);
  assert(go(15, Limit, 106, 1, 10000, 12, GTC, 4).result == Ok);
  assert(go(16, Limit, 107, 1, 10000, 6).result == Ok);
  auto fill = go(17, Market, 108, 0, 0, 15, FOK);
  assert(fill.events[1].qty == 4 && fill.events[2].action == Refresh &&
         fill.events[3].other == 107);
  assert(go(18, Halt, 0, 0, 0, 0).result == Ok);
  assert(go(19, Market, 109, 0, 0, 2).result == Closed);
  assert(go(20, Cancel, 106, 0, 0, 0).result == Ok);
  assert(go(21, Resume, 0, 0, 0, 0).result == Ok);
  assert(go(22, Cancel, 909, 0, 0, 0).result == UnknownOrder);
  assert(go(23, Market, 109, 0, 0, 12).events.back().action == Expired);
  Book<> empty;
  assert(empty.state().empty());
  for (int n = 1; n <= max_commands; n++)
    assert(empty.submit({n, Halt, 0, 0, 0, 0, 0, 0}).result == Ok);
  assert(empty.submit({max_commands + 1, Halt, 0, 0, 0, 0, 0, 0}).result ==
         Capacity);
  std::cout << "Hand-calculated exchange contract cases passed\n";
}
