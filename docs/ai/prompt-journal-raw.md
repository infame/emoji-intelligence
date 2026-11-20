# Development prompts and results

## 001 · 2026-11-20

**Prompt**

Emoji Intelligence. Start from commit `1bdc889`. Read `docs/decisions.md` and `docs/status.md` first.

Pin the data sources for the first catalog. Use Unicode Emoji 18.0 for recognition and CLDR 49 for names and keywords in `ru` and `en`. Specify the exact versioned sources so the build can fetch the same data again.

Document the parser contract. Each recognized occurrence preserves the original substring and its half-open `[start, end)` range in UTF-16 code units. The Unicode Emoji version determines recognition. An editorial card explaining conversational usage is optional.

Check how the two sources line up for one Emoji 18.0 example, the lighthouse (U+1F6D9). Find it in `emoji-test.txt` and show the actual CLDR names and keywords for both locales. Point out any missing data.

Limit this step to documenting the decisions and checking one example. Report the changed file paths, exact sources and verification result.

**Result**

The [catalog decision](../decisions.md#pinned-build-inputs) pins [Unicode Emoji 18.0](https://www.unicode.org/Public/18.0.0/emoji/emoji-test.txt) and [CLDR 49](https://www.unicode.org/Public/cldr/49/cldr-common-49.zip). Both SHA-256 digests matched on a fresh download. The file lists U+1F6D9 as `fully-qualified`, introduced in `E18.0`. Both locales contain a name and keywords.

The [release-data check](../decisions.md#catalog-data-and-recognition) displays the English name and nine keywords. It also checks that the second locale supplies a name and seven keywords.

For two lighthouses separated by a space, Node.js recovered the original substrings at UTF-16 ranges `[0, 2)` and `[3, 5)`. The [decisions and reproduction command](../decisions.md#catalog-data-and-recognition), [specification](../specification.md), [project status](../status.md) and [journal entry 003](prompt-journal.md#003--2026-11-20--pin-catalog-sources-and-parser-offsets) were updated. The parser itself is still pending.

## 002 · 2026-11-20

**Prompt**

Get the project details from the chat and use them to set up the project.

**Result**

Created five starter documents covering the four modes, architecture, project status and development journal. The first demo proposal was Context Checker. A check confirmed that all four modes appeared in the specification and that the document links resolved. See the [initial proposal](prompt-journal.md#001--2026-11-20--from-the-product-brief-to-a-first-demo-proposal).

## 003 · 2026-11-20

**Prompt**

Did we capture everything important from this project discussion?

**Result**

The starter documents missed the agreed order. Updated them to put Emoji Explorer first and Context Checker second. Restored the parser position requirement, browser-only session history, API responsibilities, budget assumptions and bilingual evaluation plan. All 12 relative links resolved, and the overview, specification and status agreed on the first demo. See the [Explorer-first correction](prompt-journal.md#002--2026-11-20--restore-the-explorer-first-plan).

## 004 · 2026-11-20

**Prompt**

Emoji Intelligence. PR #1 is merged into main at eae5d40. Implement the Emoji Explorer foundation's TypeScript parser in a new branch and PR from the current origin/main. Read docs/decisions.md and docs/status.md.

Accept qualification variants listed in Unicode Emoji 18.0, mapping the variants to the same fully-qualified canonical sequence. Match the entire grapheme. If a grapheme is an unknown composite sequence, skip it whole and continue scanning. Preserve the original text, source order, repeats and exact half-open UTF-16 range for each recognized occurrence. Recognition must work without an editorial card, an AI call or a runtime network request. Use the pinned release data and the agreed Intl.Segmenter approach. Keep the change scoped to parser, data and supporting tests and project documentation. Search UI and Worker routes are later milestones.

Test through the parser's normal module entry point: all four fixtures in docs/status.md, the two red heart spellings U+2764 and U+2764 U+FE0F mapping to the same key with distinct original lengths, a recognized occurrence without an editorial card, and an unlisted whole grapheme containing a known emoji followed by a separate recognized occurrence. Check text.slice(start,end) exactly reproduces each match. Verify in the intended Worker runtime if practical, and distinguish exactly what ran where. Update status and journal in English. Return the PR URL, head, test command and results, and one concrete code location for review. Leave the PR open for the author's review.

**Result**

Implemented [parseEmoji](../../src/emoji-parser.ts) and bundled the verified release table. All nine contract tests passed in Node.js and local workerd. A separate release-wide check covered 5,235 accepted spellings and nine excluded standalone components. The [verification record](../status.md#explorer-foundation) gives the commands and runtime versions.

## 005 · 2026-11-20

**Prompt**

Start a separate local branch from origin/main. The parser is on main at 1222f95. The contract and data sources are in docs/decisions.md.

Build the catalog from Emoji 18.0 and CLDR 49 for both agreed locales. Use the parser's canonical keys. Implement two Hono Worker routes: GET /api/emojis to search by emoji, name or keyword, and GET /api/emojis/:id to open an entry. Bundle the catalog. Both routes must work without a model or external requests.

Verify over HTTP in the local Workers runtime that searching for beacon finds lighthouse and opening its result ID returns the same entry; both red heart forms lead to one ID; switching locale preserves the ID and returns names and keywords from the selected locale; no matches return an empty list and an unknown ID returns 404; and at least one entry from CLDR derived annotations supports search and lookup.

Limit the step to the catalog and HTTP API. Update the documentation in English. Return the local branch, commit hash, test results and two commands to find lighthouse and open the result. Check the user scenario, the suitability of the responses for a future list, detail and empty state, the HTTP behavior and the final changes. Fix confirmed defects, repeat the affected checks and report remaining limitations. Deliver a clean local commit.

**Result**

Implemented the [catalog HTTP API](../../src/worker.ts) on the local branch `feat/explorer-catalog-api`. All 3,963 canonical entries have names and keywords in both locales. Seven Worker HTTP tests and nine parser tests passed in local workerd. A separate comparison verified both full catalog responses against CLDR 49. The [two-command example](../../README.md) selects the lighthouse from two matches for beacon and opens the returned ID. Search returns results in release order, and a blank query returns the full catalog. The browser UI is pending.

## 006 · 2026-11-20

**Prompt**

The author approved the Explorer API and specifically requested documenting the generator language decision, rationale, and alternatives. Same working branch feat/explorer-catalog-api at 43c0dd5, existing review [PR #3](https://github.com/infame/emoji-intelligence/pull/3) with the author's inline comment on scripts/generate-catalog.py. Add a concise English decision with a linkable heading in the existing docs/decisions.md next to catalog generation. Record the accepted trade-off: Python 3 standard-library zipfile and ElementTree handle the pinned CLDR XML ZIP with no extra package dependencies. Python is required only to regenerate the bundled catalog; the Worker and normal Node workflows use the committed data. Compare a Node generator with ZIP/XML dev dependencies (single toolchain, additional packages to maintain) and another credible alternative such as Node with system unzip (external command plus XML parsing). Frame alternatives as options, not claims about experiments. Reconsider if generation must run in a Node-only environment. Link the original review comment if convenient. Keep this docs-only and deliver a clean local commit on this same branch. Report head. No new product block.

**Result**

The [generator language decision](../decisions.md#why-the-catalog-generator-uses-python) records the accepted trade-off, two Node.js alternatives and the condition for reconsideration. The generator imports and the Worker's catalog import confirm where Python is used.

## 007 · 2026-11-20

**Prompt**

Build the first locally runnable Emoji Explorer browser demo on a new branch from origin/main (7de1d3c). Use the existing Worker search/detail API, React/Vite and the frontend decisions in docs/decisions.md. Read docs/specification.md for the first demo.

The initial screen has a search input with beacon as a visible example. Initial load and clearing the input must not fetch the blank query that returns 3,963 entries. A user can enter beacon, choose lighthouse from the two actual matches and open its entry. Search by emoji also works. A no-match query displays an empty state; a result without editorial data still opens with its catalog fields. Keep the demo's authored UI and documentation in English. Display the actual symbol where needed in the product. Use the established canonical IDs and real Worker responses.

Show the catalog name and keywords independently of optional, separately authored editorial data. Provide the lighthouse example and cover the specification's upside-down face (U+1F643) with a contextual reading, a clearly synthetic usage example and related emoji as appropriate. Keep editorial claims modest; distinguish possible readings from verified CLDR data. No AI calls. No external publication, deployment or new product modes.

Check the intended user journey and inspect the rendered interface on desktop and mobile, including keyboard interaction. Independently exercise normal entry points in a browser, including initial request behavior, empty state and search-to-detail. Review the integrated changes for API compatibility and regressions. Correct and recheck confirmed issues. Run existing checks and appropriate browser tests against the real local Worker and built assets. Keep status and journals current in English. Deliver local commits, the branch and final HEAD, commands to run the demo and tests, relevant findings and any limitations.

**Result**

The [local demo](../../README.md#run-emoji-explorer-locally) shows two matches for `beacon` and opens lighthouse by the ID the Worker returned. Six [browser tests](../../e2e/explorer.e2e.ts) passed against built assets and local workerd, including symbol search, editorial and catalog-only entries, empty results and zero blank requests on load and clear. See [verification and scope](../status.md#explorer-foundation).

## 008 · 2026-11-20

**Prompt**

Fix the missing lighthouse on the Safari Explorer page in the existing feat/explorer-browser branch, [PR #4](https://github.com/infame/emoji-intelligence/pull/4), head c1f664f. The author confirmed the missing icon in Safari. Apple Color Emoji on macOS 26.6.2 maps U+1F6D9 to .notdef. The bundled lighthouse.ttf is COLRv1. Chromium shows the Noto glyph. In local Playwright WebKit 27.2, a canvas draw with the specimen's computed font had zero ink. Verify from actual DOM-element screenshots, not just canvas, textContent or document.fonts.check.

Change the asset/rendering so the actual icon is visible in WebKit and Chromium on the starter example, search result and card. Preserve U+1F6D9 in the DOM for real text and selection/copy including the editorial example. Prefer one local compatible font with a visible glyph, or a licensed local image fallback if more reliable. Keep the visual design and offline behavior, test the regression by observing visible pixels with appropriate controls. Do not change system fonts. Review the product flow, implementation, visual result, tests and integrated change. Record code/asset provenance, and keep docs in English. Return local commits, tests and limits for the existing PR.

**Result**

The [local font](../decisions.md#rendering-the-lighthouse-as-text) now carries the same lighthouse artwork in two formats. The [DOM screenshot test](../../e2e/lighthouse.e2e.ts) failed in WebKit on commit `c1f664f` and passed on the repaired page in WebKit and Chromium. It checks the starter, search result, card and editorial example. Copying the example and pasting it into search preserved the complete text, including exactly one U+1F6D9.

## 009 · 2026-11-20

**Prompt**

Review follow-up for [PR #4](https://github.com/infame/emoji-intelligence/pull/4) on feat/explorer-browser, reviewed baseline 86d28b2. Read all GitHub review summaries, inline threads and replies before editing. The author requested changes. Work on the existing branch.

1. Fix the detail panel stealing focus when its request completes. Move focus once when the panel opens. If the user returns to search during loading, success or failure must preserve that choice and the next keystroke must enter search. Add a deterministic browser regression using a held response. Demonstrate failure on the old code and success on the fix. Preserve keyboard opening, retry, related entries and focus on return. [Focus thread](https://github.com/infame/emoji-intelligence/pull/4#discussion_r4647222231).
2. The author proposed extracting SearchResults as a nonblocking follow-up. Address it in a separate logical commit if the extraction stays local. Put the results list, Show more and its keyboard focus behavior together. Preserve list expansion and the selected row's focus after returning from detail, including rows beyond the initial batch. If the change requires a wider navigation redesign, record the specific reason and leave it as the separate follow-up the reviewer allowed. [SearchResults thread](https://github.com/infame/emoji-intelligence/pull/4#discussion_r4647215305).
3. The author's last reply accepts the current one-glyph lighthouse font until a second case appears. Verify the existing shared-font backlog item covers the concern. Keep the working font and avoid a duplicate backlog entry. [Font thread](https://github.com/infame/emoji-intelligence/pull/4#discussion_r4647188784).

Check the user journey, keyboard accessibility and integrated changes independently. Run typecheck and the relevant Node, Worker and browser suites. Record local commit hashes, checks and one disposition per thread in this entry. Include a short editorial journal entry if the regression merits it. Leave review acceptance to the author.

**Result**

- [Detail focus](https://github.com/infame/emoji-intelligence/pull/4#discussion_r4647222231) — fixed in `7228c1d`. Opening the panel moves focus immediately. After a reader clicks back into search, neither success nor failure takes focus again. The [held-response tests](../../e2e/detail-focus.e2e.ts) release a real Worker response for HTTP 200 and substitute HTTP 503 for the error case. On `86d28b2`, six of eight targeted checks failed across Chromium and WebKit. Both engines lost the next keystroke on success and on failure. All eight passed after the fix, including keyboard opening, retry, related entries and return.
- [SearchResults](https://github.com/infame/emoji-intelligence/pull/4#discussion_r4647215305) — extracted locally in `8ddf822`. The [component](../../src/web/search-results.tsx) owns the visible row count and both row-focus transitions. After expanding from 36 to 72 rows, opening row 37 and returning restored all 72 rows and focus on row 37. A new search started with 36 rows.
- [Font coverage](https://github.com/infame/emoji-intelligence/pull/4#discussion_r4647188784) — the [author's reply](https://github.com/infame/emoji-intelligence/pull/4#discussion_r4647240666) accepts the current font until another rendering failure appears. The [existing backlog item](../specification.md#optional-backlog) already covers a shared font, release-based subsets, download size and sequence rendering.

On the integrated changes, `npm run typecheck` passed, `npm test` passed 9 Node.js tests, `npm run test:workers` passed 16 local workerd tests, and `npm run test:browser` passed 16 browser tests. Keyboard inspection on 1366- and 360-pixel-wide viewports confirmed a visible outline on the opening panel and the restored result row.

## 010 · 2026-11-20

**Prompt**

Start the approved standalone Context Checker model evaluation on a new local branch from origin/main 173bb66840f6e7c548b944d72c42c609087913b5. This is an experiment and report, not an in-product model integration.

Target 24 distinct synthetic cases, balanced across the two catalog locales. Fix a versioned prompt, dataset, rubric and comparison procedure before inspecting outputs. Include ambiguous short replies (Okay plus U+1F642), clear and ambiguous audience/tone, a rewrite that must preserve facts, and ordinary as well as hard cases. Separate any no-emoji deterministic controls from model-quality denominators. Do not tune on the final scored cases. Use the same context and output contract with both candidates. The primary-source catalog lists @cf/qwen/qwen3.8-27b and @cf/google/gemma-4-26b-a4b-it. Store exact settings and IDs, keep authored project text and visible review output in English, and support synthetic second-locale data with the established escaping convention.

Build the smallest reproducible standalone runner and capture actual responses when possible. Evaluate blinded A/B pairs with randomized or balanced ordering, ties allowed. Identify evaluators accurately (agent versus human). Test unsupported certainty, tone grounded in context, preservation of facts and schema validity. Report dropped, invalid and timed-out cases, numerator and denominator, representative mistakes, latency including p95, actual reported token usage and cost estimate per 1,000 with dated rates. Mark unobservable fields unknown. Distinguish invoiced cost from estimates. Keep the test within the project's free-allowance target. Avoid paid quota changes, deployments or credentials in project files or logs. Use bounded attempts and preserve partial results for resuming.

Build the corpus, harness, rubric and offline checks while operator authorization is pending. Do not fabricate responses or declare the live experiment complete based on mocks. Use an existing authorized route if available under the same constraints. Review the rubric, blind comparisons, controls, failure handling, coverage, report legibility, reproducibility and leakage. Keep the app untouched. Return clean local commits, reproduction command, report location, exact verification, sample limits and status of live runs.

**Result**

The [preregistered study](../../eval/context-checker/v1/protocol.md) froze 24 scored cases, two controls, the prompt, settings, rubric and balanced A/B assignments in `0e989c1`. The standalone runner collected 48 actual HTTP 200 responses from the two Workers AI models. Each had one attempt per case. Two no-emoji controls bypassed inference. The [ledger and blind ratings](../../eval/context-checker/results/v1/) were recorded in `47911b3`. No settings or prompts were tuned on the scored cases.

Qwen passed the schema on 20/24 cases and Gemma on 8/24. All 20 invalid responses ended at the length limit. One bilingual AI judge scored 8/24 complete pairs, all ordinary cases: three Qwen wins, one Gemma win and four ties. No human ratings were collected. Measured p95 was 38,807 ms for Qwen and 16,475 ms for Gemma. List-price estimates from actual token receipts were $1.4191 and $0.1982 per 1,000 attempted calls respectively. Invoiced cost is unknown. The [report](../../eval/context-checker/report.md) gives the per-locale denominators, case IDs, semantic errors, token counts, rates and limits. The predeclared decision rule leaves model selection open.

Recompute with `node eval/context-checker/compare.mjs summary`. All 22 [offline harness and comparison checks](../../eval/context-checker/README.md#inspect-the-plan-offline) passed independently of inference.
