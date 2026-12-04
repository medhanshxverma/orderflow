# Which recovery event answers the question?

A small quantized language model selected a single citation from the recorded process-failure experiment. The web application returned the original excerpt for that citation. All inference ran on the local CPU behind an authenticated Django session. The provider received publicly distributable synthetic research events. The user-owned synthetic workspace and broker state stayed outside its request.

## Sources and setup

The model was Qwen2.5-0.5B-Instruct, official Q4_K_M quantization, 491,400,032 bytes. Its SHA-256 was 74a4da8c9fdbcd15bd1f6d01d621410d31c6fc00986f5eb687824e7b93d7a9db, matching the publisher's LFS object. The model card specifies Apache 2.0. llama.cpp b13000 was a portable macOS arm64 binary. The downloaded release archive matched its published SHA-256, 45beee869ac4b17626406e58dfc8bc94935aabe34551b235fd1fbf3f67e6fca2. The weights and runtime stayed outside the repository and public deployment. [Qwen model card and files](https://huggingface.co/Qwen/Qwen2.5-0.5B-Instruct-GGUF) · [llama.cpp b13000](https://github.com/ggml-org/llama.cpp/releases/tag/b13000)

## Method and results

The baseline supplied all 11 events, placed the question before the candidate list, and constrained the output to a JSON object containing one citation. Three natural-language prompts had predetermined targets. The model chose event 10 for all three. Every excerpt matched its citation, and all three citations missed the intended event. [Baseline responses and latency](local-inference-full-corpus.json)

The second version ranked events by inverse-document-frequency-weighted term overlap with a smaller prefix-overlap contribution for inflections. It supplied up to three positive-scoring candidates, placed the question last, and constrained generative selection to the candidate IDs or an empty ID. The first three prompts were reused, and three further questions targeted the replica, the second symbol and the derived snapshot. One unrelated question exercised abstention.

| Sample | Expected citation selected | Exact cited excerpt returned |
|---|---:|---:|
| Baseline, three development questions | 0 / 3 | 3 / 3 |
| Shortlist, same three questions | 3 / 3 | 3 / 3 |
| Shortlist, three additional questions | 2 / 3 | 3 / 3 |

The error involved the corrupted derived snapshot. Event 8 records its rejection, whereas the model chose event 1 about the gateway routes. An unrelated spectroscopy question had no matching candidates and produced a 422 abstention before inference. Account export contents matched before and after the query sequence. Six questions on one synthetic recording cannot establish general research-answer accuracy. The change tested candidate retrieval and question placement together, so their effects cannot be separated. [Individual responses and latency](local-inference.json)

## Reproduce

From a directory containing the licensed weights, start a compatible llama.cpp server. The executed settings used a maximum context of 2,048 tokens, four CPU threads, one serving slot, temperature zero, and a fixed model alias.

```sh
llama-server -m qwen2.5-0.5b-instruct-q4_k_m.gguf -a orderflow-evidence \
  --host 127.0.0.1 --port 18181 -t 4 -np 1 -c 2048 --cache-ram 0 --no-ui --offline -ngl 0
```

From the repository root, start the configured private workspace. In another terminal run the actual HTTP checks. Supply the path of the installed weights to compute the reproduction checksum.

```sh
ORDERFLOW_LLAMA_CPP_MODEL=orderflow-evidence python3.14 institution/local.py start \
  --state-dir ../orderflow-private-state
python3 institution/tests/local_inference.py --output inference-run.json \
  --model "Qwen2.5-0.5B-Instruct Q4_K_M" --runtime "llama.cpp b13000 CPU, four threads, one slot, 2048-token context" \
  --weights /path/to/qwen2.5-0.5b-instruct-q4_k_m.gguf
```

The checker creates a temporary account, saves a synthetic note, requests the actual model mode and deletes the account in a finally block. Stop the model and HTTP processes after the experiment. The optional Ollama implementation uses a different wire protocol. Its provider response and model-unavailable cases have automated coverage.
