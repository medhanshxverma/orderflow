#pragma once
#include "pool.hpp"
#include <compare>
#include <optional>

// Typed library entry point. The CLI and WASM use the compact numeric Command
// transport. All three paths submit to the same Book matcher.
namespace of::api {
template <class Tag, class Rep> struct Value {
  Rep value;
  explicit constexpr Value(Rep n) : value(n) {}
  auto operator<=>(const Value &) const = default;
};
using Price = Value<struct PriceTag, int>;
using Quantity = Value<struct QuantityTag, int>;
using OrderId = Value<struct OrderIdTag, std::int64_t>;
using CommandId = Value<struct CommandIdTag, std::int64_t>;
using TradeId = Value<struct TradeIdTag, std::int64_t>;
using InstrumentId = Value<struct InstrumentIdTag, std::uint32_t>;
using Sequence = Value<struct SequenceTag, std::int64_t>;
using LogicalTimestamp = Value<struct TimeTag, std::int64_t>;
enum class Side { Buy, Sell };
enum class OrderType { Limit, Market };
enum class TimeInForce {
  GoodTillCancel,
  ImmediateOrCancel,
  FillOrKill,
  PostOnly
};
enum class OrderStatus {
  Accepted,
  Resting,
  PartiallyFilled,
  Filled,
  Cancelled,
  Expired
};
struct Ticket {
  CommandId command;
  OrderId order;
  Side side;
  OrderType type;
  Price price;
  Quantity quantity;
  TimeInForce tif = TimeInForce::GoodTillCancel;
  Quantity peak{0};
};
struct Execution {
  InstrumentId instrument;
  TradeId trade;
  Sequence event;
  LogicalTimestamp time;
  OrderId taker, maker;
  Price price;
  Quantity quantity, takerRemaining;
  OrderStatus takerStatus() const {
    return takerRemaining.value ? OrderStatus::PartiallyFilled
                                : OrderStatus::Filled;
  }
};
template <class Index = PoolIndex> class Exchange {
  InstrumentId instrument_;
  Book<Index> book_;

public:
  explicit Exchange(InstrumentId instrument) : instrument_(instrument) {}
  Output submit(const Ticket &t) {
    return book_.submit({t.command.value, static_cast<int>(t.type),
                         t.order.value, static_cast<int>(t.side), t.price.value,
                         t.quantity.value, static_cast<int>(t.tif),
                         t.peak.value});
  }
  Output cancel(CommandId command, OrderId order) {
    return book_.submit(
        {command.value, of::Cancel, order.value, 0, 0, 0, 0, 0});
  }
  Output replace(CommandId command, OrderId order, Side side, Price price,
                 Quantity newRemaining) {
    return book_.submit({command.value, of::Replace, order.value,
                         static_cast<int>(side), price.value,
                         newRemaining.value, 0, 0});
  }
  Output setHalted(CommandId command, bool halted) {
    return book_.submit(
        {command.value, halted ? of::Halt : of::Resume, 0, 0, 0, 0, 0, 0});
  }
  const auto &state() const { return book_.state(); }
  std::optional<Execution> execution(const Event &e) const {
    if (e.action != of::Trade)
      return std::nullopt;
    return Execution{instrument_,          TradeId{e.seq},
                     Sequence{e.seq},      LogicalTimestamp{e.seq},
                     OrderId{e.id},        OrderId{e.other},
                     Price{e.price},       Quantity{e.qty},
                     Quantity{e.remaining}};
  }
};
} // namespace of::api
