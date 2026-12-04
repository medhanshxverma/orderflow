#include "../engine/pool.hpp"
#include "../engine/reference.hpp"
#include <cassert>
#include <iostream>
#include <random>
using namespace of;
using Stream = Book<PoolIndex, true>;

static_assert(has_sequence_room(INT64_MAX-2000004, 0));
static_assert(!has_sequence_room(INT64_MAX-2000003, 0));
static_assert(!has_sequence_room(0, INT64_MAX));
int main() {
  Stream book({5001, 16, 32});
  Id cmd = 0, id = 0;
  auto send = [&](int op, Id order, int side, int price, int qty, int tif=GTC, int peak=0) {
    return book.submit({++cmd,op,order,side,price,qty,tif,peak});
  };
  for (int n=0;n<5000;++n) {
    assert(send(Limit,++id,1,100+n*100,1000000).result == Ok);
  }
  std::int64_t depth=0;
  for (const auto &o:book.state()) depth+=o.remaining;
  assert(depth==5000000000LL);
  assert(send(Limit,++id,0,100,1000000,FOK).events.back().other==1);
  assert(book.archived(1) && book.archived(1)->remaining==0);
  for (int n=0;n<120000;++n) {
    auto order=++id;
    assert(send(Limit,order,0,100,32,GTC,1).result==Ok);
    assert(send(Cancel,order,0,0,0).result==Ok);
  }
  assert(book.active()==4999 && book.state().size()<=5001);
  Command retry{cmd,Cancel,id,0,0,0,0,0};
  assert(book.submit(retry).result==Ok && book.submit(retry).events.empty());
  retry.qty=1;assert(book.submit(retry).result==Conflict);
  retry.cmd=1;assert(book.submit(retry).result==OutsideWindow);
  assert(send(Cancel,1,0,0,0).result==OutsideWindow);
  assert(send(Limit,1,0,100,1).result==OutsideWindow);
  assert(send(Cancel,id,0,0,0).result==Terminal);
  // Thousands of makers, each at a different level. Check every price and counterparty.
  Stream sweep({4097,32,32});
  for (int i=1;i<=4000;++i)
    assert(sweep.submit({i,Limit,i,1,100000000-100*(4000-i),250,GTC,0}).result==Ok);
  auto bad=sweep.submit({4001,Limit,4001,0,100,1000000,FOK,0});
  assert(bad.result==Insufficient && bad.events.empty() && sweep.active()==4000);
  auto all=sweep.submit({4002,Market,4002,0,0,1000000,FOK,0});
  assert(all.events.size()==4001 && sweep.active()==0);
  for(int i=1;i<=4000;++i) {
    assert(all.events[i].other==i && all.events[i].qty==250 && all.events[i].remaining==1000000-250*i);
  }
  Stream cap({2,3,2});
  assert(cap.submit({1,Limit,1,1,100,32,GTC,1}).result==Ok);
  assert(cap.submit({2,Limit,2,1,100,32,GTC,1}).result==Ok);
  assert(cap.submit({3,Market,3,0,0,60,FOK,0}).result==Capacity);
  assert(cap.submit({4,Cancel,2,0,0,0,0,0}).result==Ok);
  assert(cap.submit({3,Market,3,0,0,60,FOK,0}).result==Capacity);
  auto ice=cap.submit({5,Market,3,0,0,32,FOK,0});
  assert(ice.events.size()==64 && cap.active()==0);
  // Over the shared part of the two contracts, compare on deliberately wide inputs.
  for(int seed=0;seed<100;++seed) {
    Reference oracle; Book<> list; Book<PoolIndex> bounded; Stream stream({2048,4096,2048});
    std::mt19937 rng(seed);
    for(int n=1;n<=800;++n) {
      int price=std::array{100,200,100000000,99999900,50000000}[rng()%5];
      int qty=std::array{1,32,31250,999999,1000000,1000001}[rng()%6];
      int op=int(rng()%4), side=int(rng()%2), tif=int(rng()%4);
      Command c{n,op,op<2?n:1+int(rng()%n),side,op==Market?0:price,qty,tif,0};
      if(op==Limit && tif==GTC && rng()%3==0)c.peak=(qty+31)/32;
      auto a=oracle.submit(c),b=list.submit(c),d=bounded.submit(c),s=stream.submit(c);
      assert(a.result==b.result && a.result==d.result && a.events==b.events && a.events==d.events);
      // Stream conservatively refuses requests for skipped logical IDs below its watermark.
      assert((a.result==s.result || (a.result==UnknownOrder && s.result==OutsideWindow)) && a.events==s.events);
    }
  }
  std::cout<<"240000 continuous churn commands, 5 billion aggregate shares, 4000-level FOK, iceberg refresh, bounded history, 80000 wide-domain oracle comparisons passed.\n";
}
