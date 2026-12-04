# Working through the private environment

These exercises refer to the implemented lab. The solutions are separate so a reader can attempt each task first.

## 1. Follow an acknowledgment

Open [the process laboratory](cluster/lab.py) and trace the gateway, shard, replay and promotion functions. Sketch the two independently observable events in the request path, a durable database commit and the client receiving a reply. Run the experiment, locate the gateway-loss frame and explain why submitting the exact same command again returns the original output.

**Exercise.** Add a test where a repeated command ID carries a different quantity. Predict the sequence after the second request. Where must a stale leader check its token relative to writing the outcome? What problem remains after adding a standby on the same physical host?

## 2. Reconcile uncertain orders

Inspect [the operator](broker/operator.py) and [Alpaca transport](broker/alpaca.py). Identify the first point at which the response can be lost after the external service accepted the request. Draw the transitions review → uncertain → broker state. Locate the place that consumes the review and the code that checks the broker's original client ID and fields.

**Exercise.** Extend the journal test so lookup initially returns an unknown client ID and a later lookup returns a filled order. Assert the count of submission calls. Describe separately what a halt does to unresolved reviews and to accepted orders.

## 3. Find the account boundary

Read [the views](lab/views.py) and [their tests](lab/tests.py). Follow an item from its PostgreSQL row to the owner's response. Locate the point where ownership restricts the query. Locate the row lock used to consume a fake-broker review. Explain why checking the used flag outside that transaction would permit conflicting confirmations.

**Exercise.** Register two throwaway users on an isolated local test server. Export each account after saving different records. Test a missing item and another user's item through the same retrieval route. Inspect the returned status codes and response bodies.

## 4. Model an exposure limit

Read [the risk rules](broker/core.py). The maximum cost in cents of a working whole-share limit buy is quantity × limit. The available synthetic cash is account cash minus the open buy reservations. For a sale, the available shares are holdings less shares reserved for pending sales. Use a calculator to predict the available balance after two partial fills.

**Exercise.** Start with 100,000 cents. Review seven shares at 1,000 cents, confirm, fill three shares at 1,000 cents and cancel the remaining four. Report cash, reserved cash, buying power and holdings after every transition. In the public WASM desk, compare these calculations with the fills and prices from its separate synthetic book.

## 5. Ground an explanation

Read [the Analyst](lab/analyst.py). The deterministic endpoint selects one event from the recorded experiment. Optional local inference ranks supplied citations and returns a validated excerpt. The permitted output vocabulary is finite.

**Exercise.** Construct service tests for an unknown evidence ID, a valid ID plus an extra field, and a valid ID that is unrelated to the user's question. Identify which cases require a relevance judgment even after validation succeeds.

## Interview prompts

| Role | Question | Code to inspect |
|---|---|---|
| Backend | What prevents two concurrent confirmations of the same review? | lab/views.py and ConcurrentConfirmation |
| Systems | Why does a heartbeat alone fail to fence a former leader? | cluster/lab.py, shard |
| Quant developer | Why reserve a working limit order's full cost even when it partially fills? | broker/core.py, FakeBroker.account |
| Infrastructure | Which consistency claims survive a gateway loss? Which survive a failed disk? | cluster/lab.py, experiment and recorded limitations |
| ML / full stack | What can a language model influence in the private assistant? | lab/analyst.py, model_selection |

[Worked answers](SOLUTIONS.md)

## 6. Separate reply identity from logical command identity

Run the [v0.2 gateway probe](cluster/probe_gateway.py). Draw the timeline from the first sender’s exit to the next gateway reading the socket. Include the durable command ID and the transport correlation ID beside each message. Explain how deduplication can be correct while acknowledgment routing is wrong.

**Independent assignment.** Implement a receiver for frames containing an attempt identifier and a response. Drop replies to expired attempts, retrieve the correct result for a retry of the same logical instruction and bound the total wait. Test a delayed reply from a prior gateway, a stale leader and a repeated client ID with different content. Compare your invariants against the [sustained experiment](evidence/RELIABILITY_V2.md).

**Interview question.** Two instrument processes independently see $100. Both receive a $60 bid. Which state must be observed atomically and how does the answer change if the log becomes per-host? Derive a counterexample in which total cash balances but individual account balances diverge.
