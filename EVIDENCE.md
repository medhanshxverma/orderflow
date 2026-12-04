# Evidence register

## Version 0.2

The [clean native, sanitizer, numerical, historical and WASM test run](docs/evidence/v02/clean-checks.txt) includes the original million-command oracle check, 80,000 new wide-domain cases, snapshot replay and the 510-frame parity corpus. [Writer-contention and failed-commit checks](docs/evidence/v02/writer-contention.txt) exercise both orderings of a cancel and replacement using real processes.

[Twenty native trials](perf/continuous.json) · [Historical decoder evidence](history/v02_evidence.json) · [Quantitative verification](quant/v02/verification.txt) · [Private recovery and brokerage](institution/evidence/RELIABILITY_V2.md) · [Remote performance comparisons](docs/PERFORMANCE.md#version-02-matched-comparisons)

## Original release

| Question | Reproduce | Artifacts and interpretation |
|---|---|---|
| Do the matchers agree? | `make test` and `make sanitize` | [Hand-calculated cases](tests/contract.cpp), [million-command differential](tests/differential.cpp), [native/WASM parity](tests/parity.mjs), [worker rollback](tests/worker.mjs). |
| What does a different FIFO layout cost? | `make benchmark` | [180 measured trials](public/data/benchmark.json), [timing boundaries and negative findings](docs/BENCHMARKS.md). |
| Does the runtime change performance? | `make runtime-bench` | [20 native/Node-WASM repetitions](public/data/runtimes.json). Both produced the same fill count. |
| What can be reconstructed? | Follow the [historical runbook](history/README.md) | [Real bounded-source counts and hashes](history/evidence.json). Historical export/warehouse validation ran locally. |
| Can a forecast predict direction? | Follow the [quant runbook](quant/README.md) | [FI-2010 results](public/quant/fi-study.json), [chronological daily and synthetic trials](public/quant/studies.json), [research report](quant/RESEARCH.md). |
| Do prices and accounts reconcile? | `node quant/verify.mjs` | [QuantLib references](quant/quantlib.json), [recorded pricing and cost scenarios](public/quant/verification.json). |
| What happens during failures? | Follow the [process-cluster instructions](institution/README.md) | [Recovery recording](public/data/institution.json) and [private verification](institution/evidence/README.md). |
| Can an analyst select the right evidence? | `node tests/analyst.mjs` and private local inference harness | [Connected model report](institution/evidence/INFERENCE.md), [private integration evidence](institution/evidence/README.md). |
| Does the site work? | GitHub Actions on Linux runs [the browser suite](tests/browser.mjs) | [Cross-browser results](docs/evidence/browser.json), [before/after performance observations](docs/evidence/lighthouse.json), [screenshots](docs/media). |
| Can another developer reproduce the work? | Use an empty checkout, then the README and subsystem runbooks. | [Release checks](https://github.com/medhanshxverma/orderflow/actions), [acceptance matrix](ACCEPTANCE.md), [known limitations and resume steps](STATUS.md). |

Raw evidence is scoped to the specified hardware, data, horizon, costs and simulated execution contract. Changing those conditions is a new experiment.

The [seven named research reports](perf/JOURNAL.md) link their original figures to source records. Extended [performance trials](perf/README.md) cover 401.53 million measured native commands, including full JSON vs checkpointed output and a bounded dense index. The [collateral study](public/data/collateral.json) checks conservation and account isolation across two synthetic symbol shards.

[Typed library tests](tests/library.cpp) verify distinct units and independent venue instances. The browser worker attaches the originating command ID to each event so rejected attempts cannot change the instruction displayed in Order DNA.

The release candidate passed [all four publication jobs](https://github.com/medhanshxverma/orderflow/actions/runs/47438960362). [Remote cross-browser results](docs/evidence/browser.json) include twelve axe samples, six overview viewport widths, the measured navigation/resource timing and the browser versions. [Deployed file hashes](docs/evidence/deployed-bytes.json) cover the complete guest site. [Public-site interactions](docs/evidence/deployed-sites.json) and [production Lighthouse measurements](docs/evidence/live-lighthouse.json) cover both published websites.
