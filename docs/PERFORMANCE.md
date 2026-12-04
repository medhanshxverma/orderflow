# Public performance and accessibility

The initial remote Chromium run caught horizontal overflow at 320 CSS pixels. The follow-up constrained grid children and small-screen controls. The first Lighthouse mobile simulation scored 84/100 for performance with cumulative layout shift around 0.18. Static initial markup and an explicit 620:324 diagram footprint let the browser reserve the matching floor before its worker returns. The follow-up scored **99/100 performance, 100/100 accessibility, CLS 0.000**.

These were Lighthouse 13.7.0 measurements against a loopback static server on GitHub-hosted Linux runners, using Lighthouse's simulated mobile network/CPU settings. They are individual laboratory samples, and the runners vary. The [machine-readable performance report](evidence/lighthouse.json) includes browser versions, benchmark index, emulation and throttle settings, LCP, FCP, total blocking time and Speed Index. Retain the original observations when repeating the run.

The remote suite exercised Chromium 159, Firefox 159 and WebKit 27.2. It exercised both themes, browser-local persistence, order inspection, a queue-consuming fill, branching, historical replay, keyboard palette, pricing and research controls, and simulated desk confirmation. The overview was tested at 320, 390, 768, 1280, 1440 and 1920 pixels. Automated axe checks sampled named routes and themes. WCAG conformance and screen-reader usability require further human review. [Browser evidence](evidence/browser.json) · [Actual screenshots](media) · [Test source](../tests/browser.mjs)

Subsequent measurement samples from other Linux runners scored 94 and 77 for performance, both with 100 for automated accessibility. Their CLS values were 0.00011 and 0.00000. The runner that scored 77 reported Lighthouse benchmarkIndex 55.5 and 1,130 ms total blocking time. The measurements do not isolate the cause of the difference. The 90-point performance target was reached on a subset of runs.

## Public Pages release measurement

Two independent GitHub-hosted Linux jobs measured the same published revision with Lighthouse mobile simulation. Each job loaded both URLs in succession. The two scores use a 100-point scale. These observations cover the initial page load. The separate Chromium interaction check exercised the deployed exchange and the portfolio iframe.

| Public site | Performance | Accessibility | CLS | Largest contentful paint | Total blocking time |
|---|---:|---:|---:|---:|---:|
| OrderFlow | 72 | 100 | 0.00000 | 1.02 s | 2179 ms |
| Portfolio | 72 | 100 | 0.00547 | 1.05 s | 1958 ms |
| OrderFlow (repeat) | 92 | 100 | 0.00011 | 0.91 s | 350 ms |
| Portfolio (repeat) | 92 | 100 | 0.00385 | 1.13 s | 349 ms |

The final local-server CI sample on the release candidate scored 100 in both categories with CLS 0.00011. The complete browser suite passed in all three engines. Twelve sampled route/theme combinations returned zero axe violations under the selected rule tags. The deployed and local-server traces have different delivery conditions. Each measurement file records its sampling environment.

[Production measurements](evidence/live-lighthouse.json) · [Remote workflow and raw traces](https://github.com/medhanshxverma/orderflow/actions/runs/47439557450) · [Desktop OrderFlow](media/overview.png) · [Mobile OrderFlow](media/mobile.png) · [Portfolio card](media/portfolio-card.png) · [Mobile portfolio card](media/portfolio-mobile.png)

[Second public measurement and raw traces](https://github.com/medhanshxverma/orderflow/actions/runs/47439845830)
