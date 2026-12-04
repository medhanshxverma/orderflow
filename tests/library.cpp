#include "../engine/exchange.hpp"
#include <cassert>
#include <type_traits>
using namespace of::api;
static_assert(!std::is_convertible_v<Quantity, Price>);
static_assert(!std::is_convertible_v<CommandId, OrderId>);
int main() {
  Exchange venue(InstrumentId{7});
  Ticket ask{CommandId{1},     OrderId{42},    Side::Sell,
             OrderType::Limit, Price{1000100}, Quantity{20}};
  assert(venue.submit(ask).result == of::Ok);
  auto incoming = venue.submit({CommandId{2}, OrderId{43}, Side::Buy,
                                OrderType::Market, Price{0}, Quantity{12}});
  auto fill = venue.execution(incoming.events.back()).value();
  assert(fill.instrument.value == 7 && fill.maker == OrderId{42} &&
         fill.quantity == Quantity{12});
  assert(fill.takerStatus() == OrderStatus::Filled &&
         fill.time.value == fill.event.value);
  assert(
      venue.replace(CommandId{3}, ask.order, Side::Sell, ask.price, Quantity{4})
          .result == of::Ok);
  assert(venue.cancel(CommandId{4}, ask.order).result == of::Ok);
  assert(venue.setHalted(CommandId{5}, true).result == of::Ok);
  Exchange other(InstrumentId{8});
  assert(other.submit(ask).result == of::Ok);
}
