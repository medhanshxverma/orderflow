#include "json.hpp"
#include "pool.hpp"
#include <memory>
namespace {
std::unique_ptr<of::Book<of::PoolIndex>> book;
std::string buffer;
} // namespace
extern "C" {
void reset() {
  book = std::make_unique<of::Book<of::PoolIndex>>();
  buffer.clear();
}
const char *submit(std::int64_t cmd, int op, std::int64_t id, int side,
                   int price, int qty, int tif, int peak) {
  if (!book)
    reset();
  auto result = book->submit({cmd, op, id, side, price, qty, tif, peak});
  buffer = of::encode(result, book->state());
  return buffer.c_str();
}
int size() { return static_cast<int>(buffer.size()); }
}
