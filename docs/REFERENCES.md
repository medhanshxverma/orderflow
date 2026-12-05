# Technical reading library

## Orbit sources

Byrd, Hybinette and Balch (2019) describe asynchronous, message-based agent simulation with configurable latency. Tesfatsion describes agent-based computational economics. Both informed the modelling questions; the OrderFlow kernel is an original bounded implementation. [ABIDES authors’ paper](https://arxiv.org/abs/1904.12066) · [Tesfatsion’s ACE resource](https://faculty.sites.iastate.edu/tesfatsi/archive/tesfatsi/ace.htm)

The wire studies document the exact FIX, OUCH and ITCH profile and their sources. Venue rules, data reuse and execution policies have separate source ledgers. Refer to the original publications for license and distribution terms. [Protocol sources](../protocols/README.md) · [Auction methodology](../orbit/OPENING_CROSS.md) · [Historical sources](../orbit/research/sources.json) · [OrderFlow font licenses](../public/licenses/) · [Web Worker APIs](https://developer.mozilla.org/en-US/docs/Web/API/Web_Workers_API/Using_web_workers)

| Topic | Primary source and connection to this project |
|---|---|
| Venue rules | Nasdaq Equity 4 describes exchange order types and book processing. OrderFlow's own contract specifies its simplified venue. [Nasdaq Equity 4](https://listingcenter.nasdaq.com/rulebook/nasdaq/rules/Nasdaq%20Equity%204) |
| Recorded market data | Message layouts, linked event/snapshot files and university dataset provenance are documented with exact links and hashes in the [historical source ledger](../history/README.md). |
| Forecasting | Ntakaris et al., *Benchmark dataset for mid-price forecasting of limit order book data with machine learning methods* (2018). Zhang, Zohren and Roberts, *DeepLOB: Deep Convolutional Neural Networks for Limit Order Books* (2019). The studies distinguish the historical first fold from the synthetic neural experiment. [FI-2010 paper](https://doi.org/10.1002/for.2543) · [DeepLOB author manuscript](https://arxiv.org/abs/1808.03668) |
| Option valuation | Fischer Black and Myron Scholes, *The Pricing of Options and Corporate Liabilities* (1973). John Cox, Stephen Ross and Mark Rubinstein, *Option pricing: A simplified approach* (1979). The numerical study uses an independent QuantLib reference. [Black–Scholes](https://doi.org/10.1086/260062) · [CRR](https://doi.org/10.1016/0304-405X%2879%2990015-1) · [QuantLib](https://www.quantlib.org/) |
| Systems | Compare ordered-container contracts and benchmark methodology with the two FIFO representations and timing boundaries in this project. [C++ draft container requirements](https://eel.is/c++draft/associative.reqmts) · [Google Benchmark user guide](https://github.com/google/benchmark/blob/main/docs/user_guide.md) |
| Browser execution | WASI SDK supplies the compiler and runtime libraries used to build OrderFlow's reactor. Emscripten is an alternative browser toolchain. [WASI SDK](https://github.com/WebAssembly/wasi-sdk) · [Emscripten documentation](https://emscripten.org/docs/) |
| Analytical storage | The historical module validates a DuckDB–Parquet round trip for normalized event and depth tables. [DuckDB Parquet documentation](https://duckdb.org/docs/stable/data/parquet/overview) |
| Brokerage | Alpaca documents the paper and live account interfaces. Interactive Brokers' TWS API is a separate candidate and requires its own session/permission model. [Alpaca documentation](https://docs.alpaca.markets/) · [IBKR TWS API](https://www.interactivebrokers.com/campus/ibkr-api-page/twsapi-doc/) |
| Authorization and safety | Review object authorization and resource budgets alongside the private server tests and threat model. [OWASP API Security](https://owasp.org/API-Security/) · [Django session documentation](https://docs.djangoproject.com/en/5.2/topics/http/sessions/) |

