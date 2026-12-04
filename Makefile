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
build/library: tests/library.cpp $(HEADERS) | build
	$(CXX) $(FLAGS) $< -o $@
test: native build/contract build/diff build/library
	build/library
	build/contract
	build/diff 1000
	node tests/parity.mjs
	node tests/worker.mjs
	node tests/analyst.mjs
sanitize: | build
	$(CXX) -std=c++20 -O1 -g -fsanitize=address,undefined -fno-sanitize-recover=all tests/contract.cpp -o build/san-contract
	build/san-contract
	$(CXX) -std=c++20 -O1 -g -fsanitize=address,undefined -fno-sanitize-recover=all tests/differential.cpp -o build/san-diff
	build/san-diff 1000
wasm:
	$(WASI_SDK)/bin/clang++ -std=c++20 -Os -fno-exceptions -mexec-model=reactor engine/wasm.cpp -Wl,--export=reset,--export=submit,--export=size,--max-memory=67108864,--strip-all -o public/assets/matcher.wasm
	$(WASI_SDK)/bin/clang++ -std=c++20 -Os -fno-exceptions -mexec-model=reactor engine/trials.cpp -Wl,--export=trial,--max-memory=67108864,--strip-all -o public/assets/trials.wasm
benchmark: build/bench
	python3 scripts/bench.py
build/bench: tests/benchmark.cpp $(HEADERS) | build
	$(CXX) $(FLAGS) $< -o $@


runtime-bench: | build
	$(CXX) $(FLAGS) engine/trials.cpp -o build/runtime-trials
	node scripts/runtime-bench.mjs
build/orderflow-stream: engine/stream.cpp $(HEADERS) | build
	$(CXX) $(FLAGS) $< -o $@
native: build/orderflow-stream
build/stream-contract: tests/stream.cpp $(HEADERS) | build
	$(CXX) $(FLAGS) $< -o $@
.PHONY: stream-test stream-sanitize
test: stream-test
stream-test: build/stream-contract build/orderflow-stream
	build/stream-contract
	python3 tests/stream_journal.py
sanitize: stream-sanitize
stream-sanitize: | build
	$(CXX) -std=c++20 -O1 -g -fsanitize=address,undefined -fno-sanitize-recover=all tests/stream.cpp -o build/san-stream
	build/san-stream
build/allocation: tests/allocation.cpp $(HEADERS) | build
	$(CXX) $(FLAGS) $< -o $@
.PHONY: allocation-test
test: allocation-test
allocation-test: build/allocation
	build/allocation
