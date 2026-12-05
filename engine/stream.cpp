#include "json.hpp"
#include "checkpoint.hpp"
#include <charconv>
#include <iostream>
#include <sstream>
#include <string_view>

unsigned limit(const char *arg) {
  std::string_view value(arg);
  unsigned n = 0;
  auto [end, err] = std::from_chars(value.begin(), value.end(), n);
  if (err != std::errc{} || end != value.end())
    throw std::invalid_argument("invalid capacity");
  return n;
}
int main(int argc, char **argv) try {
  if (argc != 4) {
    std::cerr << "Usage: orderflow-stream LIVE RECEIPTS TERMINALS < commands\n";
    return 2;
  }
  of::Book<of::PoolIndex, true> book({limit(argv[1]), limit(argv[2]), limit(argv[3])});
  bool fresh = true;
  std::string line;
  while (std::getline(std::cin, line)) {
    auto start=line.find_first_not_of(" \t\r");
    if(start==std::string::npos || line[start]=='#') continue;
    if (line == "checkpoint") {
      std::cout << of::StreamCheckpoint::save(book) << '\n' << std::flush;
      continue;
    }
    if (fresh && line.starts_with("restore ")) {
      of::StreamCheckpoint::load(book, line.substr(8));
      std::cout << "restored\n" << std::flush;
      fresh = false;
      continue;
    }
    fresh = false;
    if (line == "state") {
      std::cout << of::encode({of::Ok, {}}, book.state()) << '\n' << std::flush;
      continue;
    }
    of::Command c{};
    std::istringstream in(line);
    std::string extra;
    if (!(in >> c.cmd >> c.op >> c.id >> c.side >> c.price >> c.qty >> c.tif >> c.peak) || in >> extra)
      throw std::invalid_argument("malformed command");
    std::cout << of::encode(book.submit(c), {}) << '\n' << std::flush;
  }
  return 0;
} catch (const std::exception &e) {
  // Fail-stop: after allocation failure restore from the last acknowledged journal prefix.
  std::cerr << e.what() << '\n';
  return 2;
}
