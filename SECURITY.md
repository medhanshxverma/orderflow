# Security model

The public repository has distinct static and local deployment surfaces. Only public/ is uploaded to Pages. Its matching and fake desk use independent local WebAssembly instances. Each session caps history and validates numeric fields before bridging to i64/i32. Import rejects unknown formats and oversized tapes. The read-only Analyst selects from fixed evidence sources; it has no operator interface.

The private application uses Django, PostgreSQL, session cookies, CSRF checks, owner-filtered queries, body budgets and transactional consumption of order confirmations. Private records and broker state belong in an owner-only directory outside the checkout. Local paper and live operators have fixed distinct hosts, separate credentials, account bindings, journals, short-lived reviews and manual confirmation. Both are disabled by default. No private web deployment or genuine brokerage connection is claimed. The loopback language-model experiment uses public recovery evidence. See the [private threat model, safeguards and residual risks](institution/SECURITY.md).

Audit a commit with `python3 scripts/audit.py` from a full checkout. It examines reachable Git objects, author metadata, restricted paths and selected credential patterns, and checks the public build for brokerage endpoints. It complements review of the asset register, licenses and public packaging. A pattern scan cannot prove the absence of every sensitive value. The original Git author email on initial local commits was replaced with a no-reply identity before the first push.

Report a reproducible defensive finding privately to the repository owner before posting any sensitive details. Never attach real credentials, broker records, model weights or restricted source data.
