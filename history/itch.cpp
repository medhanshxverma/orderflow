// Streaming decoder for historical two-byte-length-prefixed Nasdaq ITCH 5.0.
#include <algorithm>
#include <array>
#include <cstdint>
#include <fstream>
#include <iomanip>
#include <iostream>
#include <map>
#include <stdexcept>
#include <string>
#include <string_view>
#include <unordered_map>
#include <unordered_set>
#include <utility>
#include <vector>

namespace {
using Id = std::uint64_t;
struct Order { unsigned locate; char side; std::uint32_t price, shares; };
struct Event {
    char type{}, side{' '}, state{' '}, printable{' '};
    unsigned locate{};
    Id time{}, ref{}, new_ref{}, match{}, shares{}, price{};
    std::string stock, participant;
    char primary_maker{' '}, maker_mode{' '};
    bool supported{true};
};
void check(bool ok, const char* why) {
    if (!ok) throw std::runtime_error(why);
}
Id integer(const unsigned char* p, unsigned n) {
    Id value = 0;
    for (unsigned i = 0; i < n; ++i) value = value * 256 + p[i];
    return value;
}
std::string ascii_field(const unsigned char* p, unsigned length) {
    std::string s(reinterpret_cast<const char*>(p), length);
    while (!s.empty() && s.back() == ' ') s.pop_back();
    check(!s.empty(), "empty text field");
    for (unsigned char c : s) check(c >= 32 && c <= 126, "nonprintable text field");
    return s;
}
std::string symbol(const unsigned char* p) { return ascii_field(p,8); }
constexpr std::size_t id_budget = 2'000'000;
struct Book {
    std::unordered_map<Id, Order> orders;
    std::unordered_set<Id> used;
    std::map<unsigned, std::string> stocks;
    std::map<unsigned, char> states;
    std::map<char, Id> counts, skipped;
    Id seq{};
    Event apply(const unsigned char* p, unsigned length) {
        static const std::map<char,unsigned> sizes = {{'S',12},{'R',39},{'H',25},{'Y',20},{'L',26},{'A',36},{'F',40},{'E',31},{'C',36},{'X',23},{'D',19},{'U',35},{'P',44},{'Q',40},{'B',19}};
        char k = static_cast<char>(p[0]);
        check((k >= 'A' && k <= 'Z') || (k >= 'a' && k <= 'z'), "invalid message type");
        auto fmt = sizes.find(k);
        if (fmt != sizes.end()) check(length == fmt->second, "incorrect message length");
        Event e; e.type = k;
        e.locate = static_cast<unsigned>(integer(p+1,2)); e.time = integer(p+5,6);
        check(e.time < 86'400'000'000'000ULL, "time outside trading date");
        if (auto s = stocks.find(e.locate); s != stocks.end()) e.stock = s->second;
        ++seq; ++counts[k];
        if (fmt == sizes.end()) { ++skipped[k]; e.supported = false; return e; }
        if (k == 'S') { e.state = p[11]; check(std::string_view("OSQMEC").find(e.state)!=std::string_view::npos,"invalid system state"); return e; }
        if (k == 'R' || k == 'H') {
            e.stock = symbol(p+11);
            if (k == 'R') { check(stocks.emplace(e.locate,e.stock).second, "duplicate stock directory"); }
            else {
                e.state = p[19]; check(std::string_view("HQPT").find(e.state)!=std::string_view::npos,"invalid trading state");
                states[e.locate] = e.state;
            }
            return e;
        }
        if (k == 'Y' || k == 'L') {
            const auto transmitted = symbol(p + (k == 'L' ? 15 : 11));
            check(e.stock.empty() || e.stock == transmitted, "directory symbol mismatch");
            e.stock = transmitted;
            if (k == 'Y') {
                e.state = p[19];
                check(std::string_view("012").find(e.state) != std::string_view::npos, "invalid Reg SHO action");
            } else {
                e.participant = ascii_field(p+11,4); e.primary_maker = p[23];
                e.maker_mode = p[24]; e.state = p[25];
                check(e.primary_maker == 'Y' || e.primary_maker == 'N', "invalid primary maker flag");
                check(std::string_view("NPSRL").find(e.maker_mode) != std::string_view::npos, "invalid maker mode");
                check(std::string_view("AEWSD").find(e.state) != std::string_view::npos, "invalid participant state");
            }
            return e; // Neither message mutates displayed resting orders.
        }
        if (k == 'B') { e.match = integer(p+11,8); return e; } // Bust notice affects tape, not displayed depth.
        if (k == 'Q') { e.shares = integer(p+11,8); e.stock = symbol(p+19); e.price = integer(p+27,4); e.match = integer(p+31,8); return e; }
        e.ref = integer(p+11,8);
        if (k == 'A' || k == 'F' || k == 'P') {
            e.side = p[19]; e.shares = integer(p+20,4); e.stock = symbol(p+24); e.price = integer(p+32,4);
            check(e.side == 'B' || e.side == 'S', "invalid side");
            check(e.shares > 0 && e.price > 0, "invalid price or quantity");
            if (k == 'P') { e.match = integer(p+36,8); return e; }
            check(used.size() < id_budget, "order reference budget exceeded");
            check(e.ref && used.insert(e.ref).second, "duplicate or zero order reference");
            orders.emplace(e.ref,Order{e.locate,e.side,static_cast<std::uint32_t>(e.price),static_cast<std::uint32_t>(e.shares)});
            return e;
        }
        auto it = orders.find(e.ref);
        check(it != orders.end(), "unknown order reference");
        Order& resting = it->second;
        check(resting.locate == e.locate, "stock locate mismatch");
        e.side = resting.side; e.price = resting.price;
        if (k == 'U') {
            e.new_ref = integer(p+19,8); e.shares = integer(p+27,4); e.price = integer(p+31,4);
            check(e.price && e.shares, "invalid replacement");
            check(used.size() < id_budget, "order reference budget exceeded");
            check(e.new_ref && used.insert(e.new_ref).second, "duplicate replacement reference");
            orders.erase(it);
            orders.emplace(e.new_ref,Order{e.locate,e.side,static_cast<std::uint32_t>(e.price),static_cast<std::uint32_t>(e.shares)});
        } else {
            e.shares = k == 'D' ? resting.shares : integer(p+19,4);
            check(e.shares && e.shares <= resting.shares, "invalid size decrement");
            if (k == 'C' || k == 'E') e.match = integer(p+23,8);
            if (k == 'C') {
                e.printable = p[31]; e.price = integer(p+32,4);
                check(e.price && (e.printable == 'Y' || e.printable == 'N'), "invalid execution price or flag");
            }
            resting.shares -= static_cast<std::uint32_t>(e.shares);
            if (!resting.shares) orders.erase(it);
        }
        return e;
    }
};
// A local validation stream. Return sorted records for exact comparison to a second decoder.
void write_checkpoint(const Book& book, const std::unordered_set<std::string>& selected) {
    std::vector<std::pair<Id,Order>> records;
    for (const auto& [id,order] : book.orders) {
        auto name = book.stocks.find(order.locate);
        if (name != book.stocks.end() && selected.contains(name->second))
            records.emplace_back(id,order);
    }
    std::sort(records.begin(),records.end(),[](const auto& a,const auto& b){ return a.first < b.first; });
    std::cout << "{\"sequence\":" << book.seq << ",\"records\":[";
    bool first=true;
    for (const auto& [id,order] : records) {
        if (!first) std::cout << ",";
        first=false;
        std::cout << "[" << std::quoted(book.stocks.at(order.locate)) << ",\"" << id
                  << "\",\"" << order.side << "\"," << order.price << "," << order.shares << "]";
    }
    std::cout << "]}\n";
}
void write_counts(const std::map<char,Id>& counts) {
    bool first = true; std::cout << "{";
    for (auto [k,v] : counts) { if (!first) std::cout << ","; first = false; std::cout << std::quoted(std::string(1,k)) << ":" << v; }
    std::cout << "}";
}
}

int main(int argc, char** argv) {
    bool output_events=false, strict=false;
    std::unordered_set<std::string> symbols;
    for (int i=2;i<argc;++i) {
        const std::string_view arg=argv[i];
        if (arg=="--events") output_events=true;
        else if (arg=="--strict") strict=true;
        else if (arg=="--check-symbol" && i+1<argc) symbols.insert(argv[++i]);
        else {std::cerr << "Unknown or incomplete option\n"; return 2;}
    }
    if (argc<2 || symbols.size()>16 || (output_events && !symbols.empty())) {
        std::cerr << "Usage: itch INPUT [--strict] [--events | --check-symbol SYMBOL ...]\n"; return 2;
    }
    Book book;
    std::uint64_t frame_no = 0;
    try {
        std::ifstream in(argv[1],std::ios::binary); check(in.good(),"input unavailable");
        std::array<unsigned char,1024> frame{};
        for (;;) {
            const int hi = in.get(); if (hi == EOF && in.eof()) break;
            ++frame_no;
            const int lo = in.get(); check(hi >= 0 && lo >= 0,"truncated frame header");
            const unsigned n = static_cast<unsigned>(hi*256+lo);
            check(n >= 11 && n <= frame.size(),"invalid frame size");
            check(!!in.read(reinterpret_cast<char*>(frame.data()),n),"truncated frame body");
            const auto e = book.apply(frame.data(),n);
            if (strict && !e.supported) throw std::runtime_error("unsupported message in strict mode");
            if (!symbols.empty() && book.seq % 8192 == 0) write_checkpoint(book,symbols);
            if (output_events) {
                std::cout << "{\"sequence\":" << book.seq << ",\"type\":" << std::quoted(std::string(1,e.type))
                    << ",\"supported\":" << (e.supported?"true":"false") << ",\"locate\":" << e.locate << ",\"stock\":" << std::quoted(e.stock)
                    << ",\"ns\":" << e.time << ",\"ref\":\"" << e.ref << "\",\"newRef\":\"" << e.new_ref
                    << "\",\"side\":\"" << e.side << "\",\"quantity\":" << e.shares << ",\"price\":" << e.price
                    << ",\"match\":\"" << e.match << "\",\"state\":\"" << e.state << "\",\"printable\":\"" << e.printable << "\"";
                if (e.type=='L') std::cout << ",\"participant\":" << std::quoted(e.participant)
                    << ",\"primaryMaker\":\"" << e.primary_maker << "\",\"makerMode\":\"" << e.maker_mode << "\"";
                std::cout << "}\n";
            }
        }
        if (!symbols.empty() && (book.seq % 8192 != 0 || book.seq == 0)) write_checkpoint(book,symbols);
        if (!output_events && symbols.empty()) {
            std::cout << "{\"frames\":" << book.seq << ",\"openOrders\":" << book.orders.size() << ",\"counts\":";
            write_counts(book.counts); std::cout << ",\"unsupported\":"; write_counts(book.skipped); std::cout << "}\n";
        }
    } catch (const std::exception& err) {
        std::cerr << "frame " << frame_no << ": " << err.what() << '\n'; return 1;
    }
}
