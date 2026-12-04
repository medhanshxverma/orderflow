#pragma once
#include "types.hpp"
#include <string>
namespace of {
inline std::string quoted(Id id) { return "\"" + std::to_string(id) + "\""; }
inline std::string encode(const Output &out, const std::vector<Order> &orders) {
  const char *results[] = {"ok",
                           "invalid",
                           "duplicate order",
                           "unknown order",
                           "terminal order",
                           "halted",
                           "post-only would cross",
                           "insufficient liquidity",
                           "capacity reached",
                           "command conflict",
                           "outside retained identity window"};
  const char *actions[] = {"accepted", "trade",     "rested",  "reduced",
                           "replaced", "cancelled", "expired", "refresh",
                           "halted",   "resumed"};
  std::string s =
      "{\"result\":\"" + std::string(results[out.result]) + "\",\"events\":[";
  bool comma = false;
  for (const auto &e : out.events) {
    if (comma)
      s += ',';
    comma = true;
    s += "{\"seq\":" + std::to_string(e.seq) + ",\"kind\":\"" +
         actions[e.action] + "\",\"id\":" + quoted(e.id) +
         ",\"other\":" + quoted(e.other) +
         ",\"price\":" + std::to_string(e.price) +
         ",\"qty\":" + std::to_string(e.qty) +
         ",\"remaining\":" + std::to_string(e.remaining) + "}";
  }
  s += "],\"book\":[";
  comma = false;
  for (const auto &o : orders)
    if (o.remaining) {
      if (comma)
        s += ',';
      comma = true;
      s += "{\"id\":" + quoted(o.id) + ",\"side\":" + std::to_string(o.side) +
           ",\"price\":" + std::to_string(o.price) +
           ",\"remaining\":" + std::to_string(o.remaining) +
           ",\"shown\":" + std::to_string(o.shown) +
           ",\"priority\":" + std::to_string(o.priority) + "}";
    }
  return s + "]}";
}
} // namespace of
