# Current status

## 2026-11-20

The [local Emoji Explorer](../README.md#run-emoji-explorer-locally) connects a React search and detail view to the [Worker catalog API](../src/worker.ts). Lighthouse and upside-down face have editorial usage notes. Other results open with their catalog name and keywords.

## Explorer foundation

The parser returns `original`, `canonical`, `start` and `end` for each matched grapheme. A bare red heart occupies one UTF-16 unit and its fully-qualified spelling occupies two. Both resolve to the same fully-qualified key. The [contract and data sources](decisions.md#occurrence-contract) explain how the lookup handles qualification variants and unknown clusters.

**Catalog verification.** The seven [HTTP scenarios](../test/catalog.worker.test.ts) run in local workerd with outbound requests blocked. They exercise name and keyword search, opening the ID from the result, qualification variants, both locales, the Canada flag from derived annotations, empty results, unknown IDs and unsupported locales. A separate HTTP comparison against the pinned CLDR archive verified every short name and keyword for all 3,963 canonical entries in both locales. See the [local example](../README.md) to reproduce the lighthouse lookup.

**Initial screen.** The full-list API remains available to callers. The browser shows search examples on first load and whenever the search box contains only whitespace or is cleared. It requests results only for a nonblank term.

| Synthetic input | Expected sequence of matched substrings |
| --- | --- |
| `Another Friday release 🙂` | `["🙂"]` |
| `Thanks 👩🏽‍💻 for the fix 🙂` | `["👩🏽‍💻", "🙂"]` |
| `🙂🙂` | `["🙂", "🙂"]` |
| `Thanks for the fix` | `[]` |

**Verified.** After `npm ci`, run `npm run typecheck`, `npm test` (Node.js) and `npm run test:workers` (local Cloudflare Workers runtime). The same nine [module-entry tests](../test/emoji-parser.test.ts) passed in Node.js 24.14.0 and local workerd 1.20261118.1. Each match was checked against its source slice. The cases include a sequence without an editorial card and a known emoji embedded in an unlisted ZWJ cluster followed by a valid occurrence. A separate release-data audit checked all 5,235 listed spellings and all nine standalone components in both runtimes.

**Browser acceptance.** Six [Playwright tests](../e2e/explorer.e2e.ts) passed in desktop Chromium against Vite's built assets and a local Wrangler Worker. Initial load, clearing and whitespace-only input issued zero blank searches. Searching for `beacon` returned two results. Keyboard selection opened lighthouse by its returned ID. The browser made no cross-origin requests on that path. Searching by the upside-down face symbol opened its CLDR fields and usage note, following a related emoji opened its own detail endpoint, compass opened with catalog fields alone, and an unmatched query showed the empty state.

Keyboard inspection at 1366, 360 and 320 CSS pixels exposed a focus jump when showing more results. The browser now focuses the first added row and restores focus to the selected row on return. A regression test covers both transitions. The detail panel takes focus when it opens. If the reader returns to search during loading, the next keystroke enters search even when the request finishes in the meantime. The [held-response tests](../e2e/detail-focus.e2e.ts) cover HTTP 200 and 503 in Chromium and WebKit.

The Explorer interface uses English. Its API serves both catalog locales. The four-mode public deployment is recorded below.

### Lighthouse rendering in WebKit

On macOS 26.6.2 the original font left U+1F6D9 invisible in WebKit 27.2, even though selecting and copying the editorial example preserved the character. With the [dual-format font](decisions.md#rendering-the-lighthouse-as-text), WebKit and Chromium display the same lighthouse artwork on the starter example, search result, entry and inside the editorial sentence. The [pixel regression](../e2e/lighthouse.e2e.ts) checks the built interface with both browser engines. A separate native macOS WKWebView check confirmed visible ink in all four positions.

## Standalone Context Checker evaluation

The [first model comparison](../eval/context-checker/report.md) collected 48 live responses on 24 balanced synthetic cases. Qwen met the JSON contract on 20/24 cases and Gemma on 8/24. Only eight ordinary cases produced two valid answers. Model selection remains open, particularly for ambiguous replies and fact-sensitive rewrites. The experiment runs separately from the application.

The [completion-budget diagnostic](../eval/context-checker/completion-budget/report.md) repeated six selected cases at 640 and 1,280 completion tokens. Complete pairs rose from 2/6 to 4/6 and usable pairs from 1/6 to 3/6. No previously incomplete hard pair became usable. A configuration decision still needs fresh cases.

The [answer-length comparison](../eval/context-checker/prompt-length/report.md) completed 32 attempts on eight fresh cases. Qwen returned more valid JSON with the concise instruction (7/8 against 5/8), but fewer answers passed the blind meaning check (4/8 against 5/8). Gemma returned no valid JSON with either prompt. The experiment retained the current prompt for both models.

## Public four-mode demo

The [public Worker](https://emoji-intelligence.emoji-intelligence.workers.dev/) accepts arbitrary drafts. On November 20, 2026, anonymous HTTPS tests opened a real catalog record, checked an emoji-containing message, composed two variants retaining a room number and time, and compared a message for a chosen audience. A message without emoji bypassed model inference in Context Checker. Chromium at 1366 pixels and WebKit at 360 pixels submitted drafts through all three writing tools and opened lighthouse from the live catalog.

The initial deployment labels its output as rule-based. The Worker keeps live model selection and the daily allowance configurable per deployment. The [completed release check](../eval/demo-modes/report.md) evaluated 24 attempts and enabled Qwen for Tone Simulator only. An anonymous visitor received a live model answer through the public Worker. Context Checker and Composer continue to serve labeled rules.

The [release and monitoring guide](release.md) describes the manual main-only release, post-release checks and structured Worker events. The earlier [public release receipt](ai/prompt-journal-raw.md#016--2026-11-20--verify-the-deployed-checker-rules) records the deployed Checker fix.

### Portfolio path

The release target is `https://infame.dev/emoji`. The existing Fly portfolio proxies that path to the same Worker that serves the direct demo. Publish the prefix-compatible Worker first; the portfolio can then serve the document, assets, API and engineering page under its own origin. This uses the existing domain and certificate.

The [mounted browser suite](../e2e/mounted.browser.ts) passed locally in Chromium and mobile WebKit through a production build of the portfolio and a local Worker with inference disabled. It opens a catalog record, submits drafts to each writing tool, refreshes, and follows the engineering links. The shared daily reservation limit stays at 1,000 Neurons. Fly signs a short-lived request with Ed25519. The Worker verifies the daily client identifier with its bundled public key before model admission. Mounted requests with unavailable identity or verification return labeled rules. Requests from the same client IP share three reservations per minute across the portfolio and direct Worker. To reproduce the reservation checks with Node 24, run `node test/proxy-wire.mjs /path/to/matching/portfolio-checkout` from this repository after `npm ci`. The check uses a local Worker and Durable Object with a stub model.

Keep the direct demo link until the mounted application passes external HTTPS checks after both releases.


### Whole-message Tone Simulator

The local implementation at `/?mode=tone` and `/emoji?mode=tone` shows a wording-based overall reading above the audience perspective. English and Russian explanations can quote either input language. The original message stays visible and editable. The [response contract](decisions.md#separate-the-overall-tone-from-the-selected-audience) and [offline evaluation](../eval/whole-message-tone/report.md) cover the addition and its limits.
