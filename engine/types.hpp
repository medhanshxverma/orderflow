#pragma once
#include <cstdint>
#include <vector>
namespace of {
using Id = std::int64_t;
using Price = int;
using Quantity = int;
enum Op { Limit, Market, Cancel, Replace, Halt, Resume };
enum Tif { GTC, IOC, FOK, Post };
enum Action {
  Accepted,
  Trade,
  Rested,
  Reduced,
  Repriced,
  Cancelled,
  Expired,
  Refresh,
  Stopped,
  Opened
};
enum Result {
  Ok,
  Invalid,
  DuplicateOrder,
  UnknownOrder,
  Terminal,
  Closed,
  WouldCross,
  Insufficient,
  Capacity,
  Conflict,
  OutsideWindow
};
struct Command {
  Id cmd;
  int op;
  Id id;
  int side;
  Price price;
  Quantity qty;
  int tif, peak;
  bool operator==(const Command &) const = default;
};
struct Event {
  std::int64_t seq;
  int action;
  Id id, other;
  int price, qty, remaining;
  bool operator==(const Event &) const = default;
};
struct Order {
  Id id;
  int side, price, remaining, shown, peak;
  std::int64_t priority;
  bool operator==(const Order &) const = default;
};
struct Output {
  Result result;
  std::vector<Event> events;
};
constexpr int max_commands = 4096, max_orders = 2048;
} // namespace of
