#include "../engine/pool.hpp"
#include <cassert>
#include <cstdlib>
#include <iostream>
#include <new>
static int fail_after = -1;
void *operator new(std::size_t bytes) {
  if (fail_after >= 0 && fail_after-- == 0) throw std::bad_alloc();
  if (auto p=std::malloc(bytes ? bytes : 1)) return p;
  throw std::bad_alloc();
}
void operator delete(void *p) noexcept {std::free(p);}
void operator delete(void *p, std::size_t) noexcept {std::free(p);}
using Venue=of::Book<of::PoolIndex,true>;
int main() {
  const of::Command first{1,of::Limit,1,1,100,32,of::GTC,1};
  const of::Command second{2,of::Limit,2,1,100,16,of::GTC,0};
  const of::Command take{3,of::Market,3,0,0,48,of::FOK,0};
  auto seed=[&](Venue &book){book.submit(first);book.submit(second);};
  Venue control({4,2,2});seed(control);
  const auto expected=control.submit(take);
  int failures=0;
  for(int n=0;n<128;++n) {
    Venue candidate({4,2,2});seed(candidate);
    fail_after=n;
    try { candidate.submit(take);fail_after=-1;break; }
    catch(const std::bad_alloc &) {fail_after=-1;++failures;}
    try {candidate.submit(take);assert(false);}
    catch(const std::logic_error &) {}
    // The native service drops the damaged instance. Recover the durable prefix
    // in a fresh engine before retrying the unacknowledged instruction.
    Venue restored({4,2,2});seed(restored);
    auto result=restored.submit(take);
    assert(result.result==expected.result && result.events==expected.events);
    assert(restored.state()==control.state() && restored.submit(take).events.empty());
  }
  assert(failures>5 && failures<128);
  std::cout<<failures<<" allocation failure points during a multi-maker iceberg sweep recovered from the acknowledged prefix.\n";
}
