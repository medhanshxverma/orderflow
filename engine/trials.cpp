#include "trials.hpp"
extern "C" int trial(int mode, unsigned seed) {
  if (!mode)
    return of::equivalent(seed);
  return mode == 1 ? of::execute<of::ListIndex>(seed)
                   : of::execute<of::PoolIndex>(seed);
}
#ifndef __wasm__
#include <chrono>
#include <iostream>
int main() {
  using Clock = std::chrono::steady_clock;
  for (int mode : {1, 2})
    for (int rep = -1; rep < 5; rep++) {
      auto start = Clock::now();
      int fills = 0;
      for (unsigned n = 0; n < 100; n++)
        fills += trial(mode, n);
      auto ms = std::chrono::duration<double, std::milli>(Clock::now() - start)
                    .count();
      if (rep >= 0)
        std::cout << mode << "," << rep << "," << ms << "," << fills << "\n";
    }
}
#endif
