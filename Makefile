CXX ?= c++
FLAGS = -std=c++20 -O2 -Wall -Wextra
HEADERS = $(wildcard engine/*.hpp)
.PHONY: native test sanitize wasm benchmark
native: build/orderflow
build:
	mkdir -p build
build/orderflow: engine/cli.cpp $(HEADERS) | build
	$(CXX) $(FLAGS) $< -o $@
build/diff: tests/differential.cpp $(HEADERS) | build
	$(CXX) $(FLAGS) $< -o $@
build/contract: tests/contract.cpp $(HEADERS) | build
	$(CXX) $(FLAGS) $< -o $@
test: native build/contract build/diff
	build/contract
	build/diff 1000
	node tests/parity.mjs
sanitize: | build
	$(CXX) -std=c++20 -O1 -g -fsanitize=address,undefined -fno-sanitize-recover=all tests/contract.cpp -o build/san-contract
	build/san-contract
	$(CXX) -std=c++20 -O1 -g -fsanitize=address,undefined -fno-sanitize-recover=all tests/differential.cpp -o build/san-diff
	build/san-diff 1000
wasm:
	$(WASI_SDK)/bin/clang++ -std=c++20 -Os -fno-exceptions -mexec-model=reactor engine/wasm.cpp -Wl,--export=reset,--export=submit,--export=size,--max-memory=67108864,--strip-all -o public/assets/matcher.wasm
benchmark: build/bench
	python3 scripts/bench.py
build/bench: tests/benchmark.cpp $(HEADERS) | build
	$(CXX) $(FLAGS) $< -o $@

