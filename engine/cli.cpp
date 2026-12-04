#include "json.hpp"
#include "pool.hpp"
#include <iostream>
#include <sstream>
#include <string>
int main(int argc, char **) {
  if (argc > 1) {
    std::cerr << "Usage: orderflow < commands.txt (see docs/MATCHING.md)\n";
    return 2;
  }
  of::Book<of::PoolIndex> book;
  std::string line;
  while (std::getline(std::cin, line)) {
    if (line.empty() || line[0] == '#')
      continue;
    std::istringstream fields(line);
    of::Command c{};
    std::string extra;
    if (!(fields >> c.cmd >> c.op >> c.id >> c.side >> c.price >> c.qty >>
          c.tif >> c.peak) ||
        fields >> extra) {
      std::cerr << "Malformed command; processing stopped\n";
      return 2;
    }
    auto out = book.submit(c);
    std::cout << of::encode(out, book.state()) << '\n' << std::flush;
  }
}
