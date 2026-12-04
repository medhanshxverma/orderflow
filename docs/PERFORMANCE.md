# Public performance and accessibility

## Version 0.1 baseline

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


## Version 0.2 matched comparisons

Two remote Linux jobs built the same portfolio revision once each and served its static files with either the tagged v0.1 OrderFlow app or the v0.2 candidate. Only the embedded OrderFlow origin was rewritten to the local test port. Each job used fresh Lighthouse mobile runs, three per version per site, alternating version order across rounds. The portfolio code and its original lazy iframe were identical in both conditions. Separate Playwright probes scrolled the card into view and measured first execution. [Harness](../tests/paired-pages.mjs) · [Fixture preparation](../scripts/paired-pages.sh)

| Site | v0.1 performance, first / second job | v0.2 performance, first / second job | v0.2 CLS, six samples |
|---|---|---|---|
| OrderFlow | 100, 100, 100 / 100, 100, 100 | 100, 100, 100 / 100, 100, 100 | 0.00011 |
| Portfolio | 99, 99, 99 / 99, 99, 99 | 99, 99, 99 / 99, 99, 99 | 0.00547 |

The measurements establish a change in startup work. They did not establish an improvement in the rounded Lighthouse scores. In the second job the portfolio's total blocking times were 95, 89 and 82 ms with the original iframe and 87, 76 and 83 ms with the deferred miniature. In the first job those times were slightly higher after the change. OrderFlow main-thread script evaluation fell from a median 39 to 21 ms in the second job, style/layout moved from 109 to 107 ms and rendering from 13 to 15 ms. Portfolio script evaluation moved from 350 to 323 ms. None of these repeated loopback samples reproduces the full variability of the production CDN. [First job](https://github.com/medhanshxverma/orderflow/actions/runs/47441956841) · [Second job](https://github.com/medhanshxverma/orderflow/actions/runs/47442849432) · [Every first-job sample](evidence/v02/paired-initial.json) · [Every second-job sample](evidence/v02/paired-final.json)

| Cold-page probe, before the first click | v0.1 | v0.2 |
|---|---:|---:|
| OrderFlow document's JS resource transfer sizes | 41,408 B | 21,120 B |
| Embedded miniature document's JS resource transfer sizes | 10,034 B | 2,003 B |
| Initial worker / WASM requests on either surface | 1 / 1 | 0 / 0 |
| Homepage font resource transfer sizes | 87,712 B | 87,712 B |
| Miniature font resource transfer sizes | 36,340 B | 36,340 B |
| OrderFlow click to visible fill, first / second job | 59 / 60 ms | 94 / 69 ms |
| Portfolio click to visible fill, first / second job | 61 / 44 ms | 52 / 70 ms |

Resource Timing transfer sizes include response headers on the local test server. The portfolio rows in the resource table isolate the embedded document. Its host's original scripts also contribute to the whole-page Lighthouse result. The generated initial homepage grows from 4,413 to 32,458 bytes, or 1,774 to 5,532 bytes in a local gzip comparison, and includes the opening queue and accessible inspection controls. Startup font choices preserve the original typography. In v0.2 the 47,995-byte matcher is fetched on demand. Separate post-interaction probes timed compile calls at 0.4–0.6 ms and instantiation/reset at 0–0.2 ms. They can benefit from compilation caches and timer granularity. The first-fill measurement includes the click, actual worker execution and visible update. [First resource and module timings](evidence/v02/probes-initial.json) · [Second resource and module timings](evidence/v02/probes-final.json)

## Version 0.2 deployed sites

Three mobile Lighthouse samples per public URL were taken by one Linux job, with the site order reversed for the middle pair. Each sample used a fresh Lighthouse invocation. The same job exercised the frontend, executed actual synthetic fills, reset the portfolio miniature at 320px, navigated through replay and captured the deployed research views.

| Production URL | Trial | Performance | Automated accessibility | CLS | LCP | Total blocking |
|---|---:|---:|---:|---:|---:|---:|
| OrderFlow | 1 | 90 | 100 | 0.00011 | 0.90 s | 399 ms |
| OrderFlow | 2 | 100 | 100 | 0.00011 | 0.91 s | 0 ms |
| OrderFlow | 3 | 100 | 100 | 0.00011 | 0.90 s | 0 ms |
| Portfolio | 1 | 88 | 100 | 0.00547 | 1.06 s | 490 ms |
| Portfolio | 2 | 100 | 100 | 0.00547 | 1.08 s | 59 ms |
| Portfolio | 3 | 100 | 100 | 0.00547 | 1.05 s | 73 ms |

[Production scores, dates, runner and throttle settings](evidence/v02/production.json) · [Raw production reports and screenshots](https://github.com/medhanshxverma/orderflow/actions/runs/47444191570)
