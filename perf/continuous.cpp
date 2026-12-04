// Compile with -DLEGACY and the v0.1.0 engine include directory for the baseline.
#include "pool.hpp"
#include <algorithm>
#include <chrono>
#include <cstdlib>
#include <iostream>
#include <memory>
#include <random>
#include <sys/resource.h>
using Clock = std::chrono::steady_clock;
using namespace of;
static unsigned long long allocations = 0, bytes = 0;
void* operator new(std::size_t size) {
  if (void *p = std::malloc(size ? size : 1)) { ++allocations; bytes+=size; return p; }
  throw std::bad_alloc();
}
void operator delete(void *p) noexcept { std::free(p); }
void operator delete(void *p, std::size_t) noexcept { std::free(p); }
static long rss() {
  rusage u{}; getrusage(RUSAGE_SELF,&u);
#ifdef __APPLE__
  return u.ru_maxrss;
#else
  return u.ru_maxrss*1024L;
#endif
}
#ifdef LEGACY
using Venue = Book<PoolIndex>;
#else
using Venue = Book<PoolIndex,true>;
#endif
int main(int argc,char** argv) {
  if(argc!=4) return 2;
  const int population=std::stoi(argv[1]), seed=std::stoi(argv[2]);
  const bool repeated=std::string(argv[3])=="repeated";
  const int count=262144;
  std::mt19937 rng(seed);
  std::vector<long long> latencies(count);
  std::vector<Id> ids(population);
  std::unique_ptr<Venue> book;
  Id cmd=0,order=0;
  auto open=[&]{
#ifdef LEGACY
    book=std::make_unique<Venue>();
#else
    book=std::make_unique<Venue>(StreamLimits{unsigned(population+2),2048,2048});
#endif
    for(int j=0;j<population;++j) {
      int side=j%2, price=1000000+(side?1:-1)*(1+j%64)*100;
      ids[j]=++order;
      if(book->submit({++cmd,Limit,order,side,price,100,GTC,0}).result!=Ok) std::abort();
    }
  };
  open(); const auto warm=rss();
  unsigned long long measured_alloc=0,measured_bytes=0,events=0;
  size_t peak_slots=0;
  long mid_rss=0;
  auto start=Clock::now(); long long reset_ns=0;
  for(int i=0;i<count;i+=2) {
    if(repeated && i && i%1024==0) {
      peak_slots=std::max(peak_slots,book->state().size());
      auto t=Clock::now(); open(); reset_ns+=std::chrono::duration_cast<std::chrono::nanoseconds>(Clock::now()-t).count();
    }
    const int j=rng()%population,side=j%2,price=1000000+(side?1:-1)*(1+j%64)*100;
    Command c{++cmd,Cancel,ids[j],0,0,0,0,0};
    ids[j]=++order;
    Command n{++cmd,Limit,order,side,price,1+int(rng()%1000000),GTC,0};
    for(int k=0;k<2;++k) {
      auto a=allocations,b=bytes;
      auto t=Clock::now();auto result=book->submit(k?n:c);auto end=Clock::now();
      if(result.result!=Ok) return 3;
      events+=result.events.size();
      measured_alloc+=allocations-a;measured_bytes+=bytes-b;
      latencies[i+k]=std::chrono::duration_cast<std::chrono::nanoseconds>(end-t).count();
    }
    if(i==count/2)mid_rss=rss();
  }
  auto elapsed=std::chrono::duration_cast<std::chrono::nanoseconds>(Clock::now()-start).count();
  peak_slots=std::max(peak_slots,book->state().size());
  size_t active=0;for(const auto &o:book->state())active+=(o.remaining>0);
  if(active!=size_t(population)||events!=3ULL*count/2) return 4;
  std::sort(latencies.begin(),latencies.end());
  std::cout<<"{\"seed\":"<<seed<<",\"population\":"<<population<<",\"commands\":"<<count
    <<",\"events\":"<<events<<",\"maxSlots\":"<<peak_slots<<",\"wallNs\":"<<elapsed
    <<",\"resetNs\":"<<reset_ns<<",\"submitP50Ns\":"<<latencies[count/2]<<",\"submitP99Ns\":"<<latencies[count*99/100]
    <<",\"submitP999Ns\":"<<latencies[count*999/1000]<<",\"allocations\":"<<measured_alloc<<",\"allocatedBytes\":"<<measured_bytes
    <<",\"peakRssAfterWarmup\":"<<warm<<",\"peakRssMidway\":"<<mid_rss<<",\"peakRssEnd\":"<<rss()<<"}\n";
}
