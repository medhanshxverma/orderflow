# Release review

## Design

The visual reference called for a dark orbital field, a central OFX hub, pale blue paths, peach and lavender participants, three entry points and a compact wordmark. The first remote view showed the exchange clearly, but its outer network had too few visible connections. The next pass added real router and consolidator endpoints from the same recorded tape. The strength of a highlighted path follows the selected or recent event. Open circles distinguish message services. The homepage has a genuine paused preview and a fixed SVG aspect ratio.

The desktop review used actual remote screenshots. The mobile review included a 320 px viewport, touch selection, scrollable tables and numerical alternatives. Both themes use Sora, Manrope and JetBrains Mono with the original Fontsource WOFF2 files and notices. Retained v0.2 financial studies use the same typography and link into the corresponding scientific workspaces. The publication archive includes the rendered overview, queue, comparative studies, protocol inspector, mobile layout and portfolio card. [Browser evidence](evidence/v03/) · [Screenshots](media/v03/)

## Engineering review

| Perspective | Checked and learned |
|---|---|
| C++ | The million-command oracle and the 190-command multi-venue native/WASM transcript address different failure modes. Self-cross, hidden reserves, FIFO, partial fills and identity retention have separate checks. |
| Distributed systems | Replaying an acknowledged request must not execute it twice. Same-host partition and crash tests delimit the failure model. |
| Network | A local FIX/OUCH payload has a documented frame and offsets. UDP gaps require an explicit recovery action. The public packet inspector replays recorded fixture bytes. |
| Quantitative research | Paired seeds control exogenous draws. Completion, residual treatment and available information change shortfall interpretation. |
| Financial software | All cash and share transfers reconcile independently against executions and the fee account. Reservations cover the period before a terminal report. |
| Numerical software | Analytical option results, numerical alternatives and prior independent reference calculations remain available. A synthetic implied-volatility model is labeled accordingly. |
| Security | Private uploads carry owner, CSRF and resource checks. Public experiments have bounded operators, configuration and steps. No public broker path exists. |
| Frontend | The opening scene is static and correctly sized. The first interaction initializes WASM, network evidence is route-loaded and graph selection has a keyboard equivalent. |
| Product design | The visitor can enter by simulation, investigation or experiment. Entity selection, timeline and financial state carry across the connected workspaces. |
| Technical recruiting | Public claims link to code, measured results, data rights and unfavorable findings. The case study distinguishes project direction and AI-assisted implementation. |

## Reading the timings

Three alternating Lighthouse trials per edition measured both static sites on the same remote runner. The local-server v3 homepage scored 100/100/100 on performance, with CLS 0. The v0.2 runs scored 84/100/100; equal medians and variable first trials give no basis for a general speedup claim. Portfolio v3 scored 99/99/99, with CLS about 0.00547 across the runs. Both editions of both sites deferred the WASM transfer and worker until interaction. From clicking Start on the v3 homepage to confirming and recording a four-share human fill at LUX took 1,187 ms on this probe. The older single-button buy had a different interaction path. Production observations are separately recorded. [Runner metadata and all trials](evidence/v03/paired.json) · [Startup probes](evidence/v03/startup.json)

After inspection, the shared playback timeline moved above the workspace panes so visitors can step or pause without scrolling past the left navigation. The portfolio miniature keeps its three-order FIFO queue and adds a schematic orbital view: a fill changes the order size in both representations. Only the OrderFlow component and its scoped stylesheet are in the portfolio patch.

A second-theme scan identified insufficient Daylight contrast on the Packet Inspector’s selected bytes. The foreground now uses the theme’s on-accent text token. A complete scan of both themes is part of the publication gate.

During post-portfolio verification, one cold production visit timed out waiting for the first scheduler step. The same production harness passed on its second run. An independent diagnostic run also passed three fresh mobile contexts and the desktop interaction, each observing step 200 and then step 201. The original run did not record a cause. The deployed assets were unchanged across these checks. [Initial run and retry](https://github.com/medhanshxverma/orderflow/actions/runs/47454375943) · [Independent check](https://github.com/medhanshxverma/orderflow/actions/runs/47454703234) · [Per-visit diagnostics](evidence/v03/production-cold-visits.json)
