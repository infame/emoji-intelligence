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

Document how the catalog generator reads the pinned CLDR archive, when regeneration requires Python, and which dependencies a Node.js implementation would need.

**Result**

The [generator language decision](../decisions.md#why-the-catalog-generator-uses-python) explains how Python's standard-library `zipfile` and `ElementTree` read the XML archive. The Worker uses the committed catalog. The decision compares two Node.js alternatives and identifies a Node-only regeneration environment as a reason to revisit the choice.

## 007 · 2026-11-20

**Prompt**

Build the first locally runnable Emoji Explorer browser demo on a new branch from origin/main (aa79445). Use the existing Worker search/detail API, React/Vite and the frontend decisions in docs/decisions.md. Read docs/specification.md for the first demo.

The initial screen has a search input with beacon as a visible example. Initial load and clearing the input must not fetch the blank query that returns 3,963 entries. A user can enter beacon, choose lighthouse from the two actual matches and open its entry. Search by emoji also works. A no-match query displays an empty state; a result without editorial data still opens with its catalog fields. Keep the demo's authored UI and documentation in English. Display the actual symbol where needed in the product. Use the established canonical IDs and real Worker responses.

Show the catalog name and keywords independently of optional, separately authored editorial data. Provide the lighthouse example and cover the specification's upside-down face (U+1F643) with a contextual reading, a clearly synthetic usage example and related emoji as appropriate. Keep editorial claims modest; distinguish possible readings from verified CLDR data. No AI calls. No external publication, deployment or new product modes.

Check the intended user journey and inspect the rendered interface on desktop and mobile, including keyboard interaction. Independently exercise normal entry points in a browser, including initial request behavior, empty state and search-to-detail. Review the integrated changes for API compatibility and regressions. Correct and recheck confirmed issues. Run existing checks and appropriate browser tests against the real local Worker and built assets. Keep status and journals current in English. Deliver local commits, the branch and final HEAD, commands to run the demo and tests, relevant findings and any limitations.

**Result**

The [local demo](../../README.md#run-emoji-explorer-locally) shows two matches for `beacon` and opens lighthouse by the ID the Worker returned. Six [browser tests](../../e2e/explorer.e2e.ts) passed against built assets and local workerd, including symbol search, editorial and catalog-only entries, empty results and zero blank requests on load and clear. See [verification and scope](../status.md#explorer-foundation).

## 008 · 2026-11-20

**Prompt**

Fix the missing lighthouse on the Safari Explorer page on branch `feat/explorer-browser` at `191870e`. Apple Color Emoji on macOS 26.6.2 maps U+1F6D9 to .notdef. The bundled lighthouse.ttf is COLRv1. Chromium shows the Noto glyph. In local Playwright WebKit 27.2, a canvas draw with the specimen's computed font had zero ink. Verify from actual DOM-element screenshots, not just canvas, textContent or document.fonts.check.

Change the asset/rendering so the actual icon is visible in WebKit and Chromium on the starter example, search result and card. Preserve U+1F6D9 in the DOM for real text and selection/copy including the editorial example. Prefer one local compatible font with a visible glyph, or a licensed local image fallback if more reliable. Keep the visual design and offline behavior, test the regression by observing visible pixels with appropriate controls. Do not change system fonts. Review the product flow, implementation, visual result, tests and integrated change. Record code/asset provenance, and keep docs in English. Return local commits, tests and limits for the existing PR.

**Result**

The [local font](../decisions.md#rendering-the-lighthouse-as-text) now carries the same lighthouse artwork in two formats. The [DOM screenshot test](../../e2e/lighthouse.e2e.ts) failed in WebKit on commit `191870e` and passed on the repaired page in WebKit and Chromium. It checks the starter, search result, card and editorial example. Copying the example and pasting it into search preserved the complete text, including exactly one U+1F6D9.

## 009 · 2026-11-20

**Prompt**

Test keyboard focus while a detail request is pending. A reader who returns to search should be able to keep typing when the request completes. Cover both success and failure. Check that opening a result beyond the initial batch and returning to the list preserves the expanded rows and the selected row's focus.

**Result**

On `821a348`, six of eight targeted checks failed across Chromium and WebKit. The [held-response tests](../../e2e/detail-focus.e2e.ts) release a real Worker response for HTTP 200 and substitute HTTP 503 for the error case. With `db0b5fe`, the panel takes focus when it opens. After a reader returns to search, the next keystroke reaches the input in both cases. All eight checks passed, including keyboard opening, retry, related entries and return.

The [search results component](../../src/web/search-results.tsx) in `f415886` manages the visible row count and keyboard focus. Opening row 37 and returning restored all 72 expanded rows and focused row 37. A new search started with 36 rows.

Typecheck, nine Node.js tests, 16 local workerd tests and 16 browser tests passed. At viewport widths of 1366 and 360 pixels, the opening panel and the restored result row both showed a visible focus outline.

## 010 · 2026-11-20

**Prompt**

Start the approved standalone Context Checker model evaluation on a new local branch from origin/main 611e9d47b1980961aea0992146019ec1c3d8b4b0. This is an experiment and report, not an in-product model integration.

Target 24 distinct synthetic cases, balanced across the two catalog locales. Fix a versioned prompt, dataset, rubric and comparison procedure before inspecting outputs. Include ambiguous short replies (Okay plus U+1F642), clear and ambiguous audience/tone, a rewrite that must preserve facts, and ordinary as well as hard cases. Separate any no-emoji deterministic controls from model-quality denominators. Do not tune on the final scored cases. Use the same context and output contract with both candidates. The primary-source catalog lists @cf/qwen/qwen3.8-27b and @cf/google/gemma-4-26b-a4b-it. Store exact settings and IDs, keep authored project text and visible review output in English, and support synthetic second-locale data with the established escaping convention.

Build the smallest reproducible standalone runner and capture actual responses when possible. Evaluate blinded A/B pairs with randomized or balanced ordering, ties allowed. Identify evaluators accurately (agent versus human). Test unsupported certainty, tone grounded in context, preservation of facts and schema validity. Report dropped, invalid and timed-out cases, numerator and denominator, representative mistakes, latency including p95, actual reported token usage and cost estimate per 1,000 with dated rates. Mark unobservable fields unknown. Distinguish invoiced cost from estimates. Keep the test within the project's free-allowance target. Avoid paid quota changes, deployments or credentials in project files or logs. Use bounded attempts and preserve partial results for resuming.

Build the corpus, harness, rubric and offline checks while operator authorization is pending. Do not fabricate responses or declare the live experiment complete based on mocks. Use an existing authorized route if available under the same constraints. Review the rubric, blind comparisons, controls, failure handling, coverage, report legibility, reproducibility and leakage. Keep the app untouched. Return clean local commits, reproduction command, report location, exact verification, sample limits and status of live runs.

**Result**

The [preregistered study](../../eval/context-checker/v1/protocol.md) froze 24 scored cases, two controls, the prompt, settings, rubric and balanced A/B assignments in `c72baed`. The standalone runner collected 48 actual HTTP 200 responses from the two Workers AI models. Each had one attempt per case. Two no-emoji controls bypassed inference. The [ledger and blind ratings](../../eval/context-checker/results/v1/) were recorded in `5c03d6b`. No settings or prompts were tuned on the scored cases.

Qwen passed the schema on 20/24 cases and Gemma on 8/24. All 20 invalid responses ended at the length limit. One bilingual AI judge scored 8/24 complete pairs, all ordinary cases: three Qwen wins, one Gemma win and four ties. No human ratings were collected. Measured p95 was 38,807 ms for Qwen and 16,475 ms for Gemma. List-price estimates from actual token receipts were $1.4191 and $0.1982 per 1,000 attempted calls respectively. Invoiced cost is unknown. The [report](../../eval/context-checker/report.md) gives the per-locale denominators, case IDs, semantic errors, token counts, rates and limits. The predeclared decision rule leaves model selection open.

Recompute with `node eval/context-checker/compare.mjs summary`. All 22 [offline harness and comparison checks](../../eval/context-checker/README.md#inspect-the-plan-offline) passed independently of inference.

## 011 · 2026-11-20 · Completion-budget diagnostic

**Prompt**

Run a standalone Context Checker diagnostic to see whether raising the completion cap yields usable pairs on previously difficult v1 cases within 60 seconds. Preserve the v1 inputs and evidence byte-for-byte. Before inference, select six previously evaluated cases, three per locale, including ambiguous "Okay", an ordinary comparison, and examples of one-sided and two-sided truncation. Explain why this purposive sample is unsuitable for acceptance testing. Freeze a balanced order and decision rule. Run both original models at both 640 and 1,280 completion tokens, including a contemporary 640-token comparison. Keep messages, temperature, deadline, reasoning defaults and validation fixed. Use configuration for settings and allow one attempt per cell. Distinguish unobserved cells and timeouts. Keep the experiment outside the product.

Compare valid responses per attempt, complete pairs, paired transitions, finish reasons, latency, token use and estimated cost. Examine a recovered answer for unsupported certainty and changes to facts. Limit conclusions to one draw per setting and reserve fresh cases for any later configuration validation. Retain only visible answers and numeric usage. Check account-wide usage before requests and reserve headroom within the free allocation. If necessary, freeze a smaller balanced subset before inference. Record settings, receipts, limitations and offline reproduction instructions in a standalone report.

**Result**

The [preregistered design](../../eval/context-checker/completion-budget/protocol.md) selected six cases and ordered 24 calls in `7cabe39`. The six-case worst-case reservation of 4,459 Neurons fit the allowance with headroom. All 24 live calls returned HTTP 200. At 640 and 1,280, respectively, 7/12 and 10/12 answers passed the schema. All seven failures ended at the length limit with no visible answer. No attempts timed out or went unobserved. The budget guard was tightened between calls three and four after an offline test showed that concurrent account usage could hide a local charge. Both versions admitted the first three calls. All original receipts were preserved and no cell was repeated. The full [ledger](../../eval/context-checker/completion-budget/run.json) was recorded in `d20d6cd`.

Complete pairs rose from 2/6 to 4/6. One bilingual AI evaluator screened all 17 valid answers without model or cap labels. Usable pairs rose from 1/6 to 3/6. Neither locale recovered a previously incomplete hard pair that also passed the screen. The [report](../../eval/context-checker/completion-budget/report.md) records the preregistered mixed outcome, examples, receipt coverage, latency, cost and limits.

Reproduce the comparison with `node eval/context-checker/completion-budget/analyze.mjs summary`. All 33 offline evaluation checks passed. Every preexisting evaluation file matched the baseline byte-for-byte.

## 012 · 2026-11-20 · Explain the collector's budget and resume checks

**Prompt**

Check whether the offline plan at `cfd0e7c` can read the completed run after a source-only annotation. Use an isolated copy and preserve the recorded ledger and collector fingerprints.

**Result**

The unmodified copy restored 17 valid and seven invalid responses. Adding a single source comment changed the collector's SHA-256. The same command then exited with code 1 and reported `Frozen diagnostic inputs or settings differ.` All 33 offline evaluation checks passed on the original source.

## 013 · 2026-11-20 · Annotate the collector after the run

**Prompt**

Document the budget and resume invariants in the collector. Preserve offline inspection of the completed run, its original receipts and execution fingerprints. Check that live resume still requires an exact source match and that the offline audit rejects unknown hashes and unfinished ledgers.

**Result**

The [collector](../../eval/context-checker/completion-budget/runner.mjs) documents the reservation fallback, UTC deadline and pre-dispatch save. The [offline audit manifest](../../eval/context-checker/completion-budget/offline-audit.json) pins the completed ledger bytes and the exact recorded and annotated collector revisions. The offline plan restored 17 valid and seven invalid responses. The summary reproduced the mixed outcome. Receipts and execution fingerprints matched `821ed43` byte-for-byte.

All 35 offline checks passed. The [regression tests](../../eval/context-checker/completion-budget/diagnostic-checks.mjs) reject a further source edit, an unknown recorded hash, unfinished historical ledgers and a changed design. A simulated live resume rejected the historical ledger before any transport call.

## 014 · 2026-11-20 · Compare answer-length instructions

**Prompt**

Run a standalone Context Checker comparison of the current prompt and a concise variant. Keep the same JSON fields, both models, the 640-token cap, the 60-second deadline and one attempt per condition. Change only the instruction about answer length. Preserve room for plausible alternative readings.

Before inference, freeze eight fresh synthetic cases, four per locale, with ordinary and hard examples in each. Record the facts, commitments and ambiguities each answer must preserve. Give both models both prompts on every case for 32 planned calls. Check the reservation against current account usage before starting and retain the free-budget guard throughout.

Compare prompts within each model. Count all attempts. Report how many answers finished in time, passed the schema and preserved meaning in a blind review. Show paired gains and regressions, latency and estimated cost. Preregister what would justify adopting the shorter prompt. A rewrite that introduces a promise or drops a condition is a material regression. Deliver local commits, an offline reproduction command and one case that explains the result. Keep the experiment separate from the app.

**Result**

The [protocol](../../eval/context-checker/prompt-length/protocol.md), eight fresh cases, order and length instruction were frozen in `ab5c771`. The full reservation of 4,404 Neurons exceeded the remaining daily headroom. Two balanced blocks of 16 ran across the UTC reset; the budget check deferred the second block intact. All 32 [attempts](../../eval/context-checker/prompt-length/run.json) were recorded in `6cab635`. There were 12 normal stops with valid JSON, 19 length-limited invalid answers and one timeout.

One bilingual AI judge [screened all 12 valid answers](../../eval/context-checker/prompt-length/ratings.json) blind to model and prompt. Qwen improved from 5/8 to 7/8 schema-valid answers with the concise instruction, but usable answers fell from 5/8 to 4/8. No hard case gained a usable answer. One ordinary bread instruction acquired an unsupported readiness threshold. Gemma produced no valid answers with either prompt. Neither model qualified for adoption. The [report](../../eval/context-checker/prompt-length/report.md) gives the paired transitions, client latency, token coverage and estimated cost. Reproduce it with `node eval/context-checker/prompt-length/analyze.mjs summary`.

## 015 · 2026-11-20 · A public demo with four working modes

**Prompt**

Deliver a public Emoji Intelligence demo today with all four modes in the specification. A visitor should be able to enter their own message. Preserve the Explorer, add Context Checker, Composer and Tone Simulator, and compare candidates before enabling live inference. Keep the original text visible and let visitors distinguish a model answer from a rule-based suggestion. Verify the desktop and mobile browser journeys and the public Worker.

**Result**

The four-mode interface and Worker passed local checks. Twelve Node tests, 27 local Worker tests and 20 browser tests passed. The [public demo](https://emoji-intelligence.emoji-intelligence.workers.dev/) passed anonymous Chromium and WebKit smoke checks in all four modes. The first release identifies deterministic suggestions as rule-based. The [release check](../../eval/demo-modes/report.md) qualified Qwen for Tone Simulator. An anonymous browser received a real model answer after deployment.

## 016 · 2026-11-20 · Verify the deployed Checker rules

**Prompt**

Deploy the accepted Context Checker fix from a clean checkout of `c0b30e2` to the existing public Worker. Preserve its bindings, enabled modes and 1,000-Neuron daily allowance. Build and verify the release, then check the public homepage and two Checker requests over HTTPS. With U+1F642 after "Please reply with", preserve the original and offer no variants. With the same symbol after "Okay", preserve the original and offer "Okay" as the neutral variant. Both responses must return HTTP 200 and identify the rules as their source. Record the deployed version and the observed results.

**Result**

Worker version `5f45d1ff-c248-4eb8-888b-0b6ab687317a` serves 100% of traffic. The clean `c0b30e2` checkout passed the build, type checking, 12 Node tests and 28 Worker tests. All five live binding definitions matched the previous version, including the budget namespace, Tone-only model setting and 1,000-Neuron daily allowance.

Anonymous Chromium rendered Explorer and curl fetched the homepage with HTTP 200. Both public Checker POSTs returned HTTP 200, `source: rules` and the exact input text. The reply instruction returned an empty variants array; the acknowledgment returned `["Okay"]`. Cloudflare returned HTTP 403 (1010) to the default Python urllib homepage request.

## 017 · 2026-11-20 · Prepare release checks and Worker monitoring

**Prompt**

Prepare Node 24 pull-request checks with a clean installation, type checking, unit and local Worker tests, supported Playwright browsers and offline evaluation checks. Keep production credentials out of these checks. Prepare a manual, main-only release that verifies the intended revision, validates and builds the app before deployment, records the deployed version, and checks the public homepage and both rules-based Checker examples. Document credential setup.

Monitor Worker failures, latency and Tone fallback causes with fixed fields. Exclude user content, IP addresses and query strings from application logs. Test normal and fallback responses and the privacy boundary. Preserve live bindings and the daily allowance. Keep deployment, DNS and portfolio work outside this preparation.

**Result**

The [PR checks](../../.github/workflows/checks.yml) and [manual release](../../.github/workflows/release.yml) share the same validation job. The release checks the current main SHA and public bindings before upload, verifies the serving version and budget namespace afterwards, and records each smoke check. The [operator guide](../release.md) covers setup and recovery.

On Node 24.14.0 a clean install, type checks and public bundle dry run passed. All 12 unit, 35 local Worker, 20 browser, 48 offline evaluation and three release guard tests passed. Both Checker examples returned HTTP 200 with the expected original, source and variants against the locally built Worker. The earlier production receipt is in entry 016. This preparation was verified locally.

A baseline test reproduced private exception text in Hono's default logger. The [monitoring tests](../../test/monitoring.worker.test.ts) now cover safe HTTP 500 responses, fixed log fields, latency and eight fallback causes with injected providers.

## 018 · 2026-11-21 · Serve the four-mode demo at a same-origin path

**Prompt**

Support the full application at a portfolio's /emoji path while preserving direct Worker access. Keep the document, assets, engineering links and API under the mount. Forward requests to one fixed upstream with only the headers it needs. Preserve the existing budget and verify all four modes, direct navigation, refresh and existing portfolio pages in Chromium and mobile WebKit.

**Result**

One Vite build now works at the Worker root and behind the portfolio's fixed-upstream proxy. The direct Worker smoke checks passed. Eight [mounted browser checks](../../e2e/mounted.browser.ts) passed over local HTTPS in Chromium and mobile WebKit. They covered all four modes, refresh, fonts, engineering links and an existing portfolio page and image. The writing tools used local rules. The test suite stops before sending a draft unless the proxy confirms its loopback Worker.

Six existing portfolio pages matched the active site's visible text, links and image paths. All 21 public assets checked matched byte-for-byte. The [release sequence](../status.md#portfolio-path) keeps the direct link until external verification.

## 019 · 2026-11-21 · Preserve the deployed portfolio build

**Prompt**

Use the active portfolio image as the baseline for the mounted demo. Its Next.js build ID differs from a local rebuild, and a retired resource still exists in the repository's default branch. Prepare a thin layer for the mounted route, or an equivalent that preserves the deployed site. Keep the normal source build available for future use. Compare the homepage, existing projects and the retired resource before and after. The retired resource must continue to return HTTP 410. Keep unpublished files out of the release.

**Result**

A local candidate inherits the nine filesystem layers of the deployed portfolio image and adds the mount handler outside the Next application directory. The original and candidate had the same Next build ID and the same application files, ownership, modes and symlink targets.

The retired resource returned HTTP 410. The homepage, projects index and four project pages returned HTTP 200. Status, content type and response bytes matched across the original container, candidate and active public site. The [mounted browser checks](../../e2e/mounted.browser.ts) passed in Chromium and mobile WebKit against the candidate and a local Worker with inference disabled. The ordinary portfolio source build also passed.

## 020 · 2026-11-21 · Verify the client limit across the portfolio proxy

**Prompt**

Check how the three-per-minute reservation limit identifies clients behind the portfolio proxy and at the direct Worker entry. Preserve the shared 1,000-Neuron daily cap. Assess what would be needed to distinguish visitors behind one egress address without accepting browser-provided forwarding headers, including the effect on the exact-binding release checks.

**Result**

The Worker keys the minute limit by the address that connects to Cloudflare. Two read-only edge probes from the running portfolio machine observed the same address, distinct from a direct probe. No addresses were recorded. [Cloudflare header reference](https://developers.cloudflare.com/fundamentals/reference/http-headers/#cf-connecting-ip)

A local test composed the portfolio proxy, Worker handler and real Durable Object with simulated edge addresses and a stub model. With a 222-Neuron reservation per draft, visitor A received three admissions through Fly. Visitor B's first request through the same egress received the rate fallback. B's direct request was admitted. The next direct and mounted requests both received the budget fallback: four admissions had reserved 888 of 1,000 Neurons. The proxy discarded forwarding headers. No live inference ran.

Preserving separate IP limits behind the proxy would require a trusted assertion from Fly. A Fly-held signing key and a public verification key shipped with the Worker could preserve the existing binding set. A Worker-side secret binding would require an explicit migration of the [five-binding release guard](../../scripts/release-checks.mjs). No runtime configuration changed.

## 021 · 2026-11-21 · Preserve per-visitor reservations across the two entry points

**Prompt**

Implement and verify per-client reservations through the mounted demo while preserving the direct Worker entry, three admissions per minute and the shared daily allowance of 1,000 Neurons. Verify release credentials and existing bindings through the transition. Compare retained portfolio output, static assets and the retired resource with the deployed image. Specify the release inputs, ordering and rollback, and test changes locally.

**Result**

The Fly proxy signs the daily client identifier and exact analysis request. The Worker checks the signature before reservation and uses the same client identifier on its direct route. This local rehearsal evaluated a shared key. The subsequent Ed25519 design preserves the original five Worker bindings.

The [cross-repository test](../../test/proxy-wire.mjs) ran the portfolio signer, local Worker and SQLite Durable Object with a stub provider. One IP used three reservations across the two routes; its next request received the minute fallback. A second IP behind the same proxy received a reservation. Four reservations of 222 Neurons left 112. Both routes used the same object, which accepted those last 112 and refused one more. Invalid signatures, changed request bytes and changed queries made zero provider calls. Limits apply per IP, so visitors sharing an address share a counter.

The retained portfolio build returned 410 for the retired URL, but its HTML differed on all six compared pages and one referenced JavaScript file was absent from the deployed v20 image. A local overlay of the exact v20 image preserved all six pages, the retired response, an image and all eight referenced JavaScript and CSS assets byte-for-byte. Mounted browser checks passed in Chromium and mobile WebKit. Both signed Checker examples returned HTTP 200, verified the original and variants, and acknowledged the signature.

## 022 · 2026-11-21 · Authenticate mounted reservations with a public verification key

**Prompt**

Give different visitors independent minute quotas on the mounted route, subject to the existing IP-based behavior without login. Use an asymmetric signature between the portfolio and the Worker. Preserve the shared daily budget, existing five Worker bindings and direct workers.dev behavior. Use a trustworthy Fly-provided ingress identity and fall back to labeled rules when the identity or verification is unavailable. Keep raw visitor IPs, signing keys, request contents and replayable metadata out of application logs. Keep the private production key only in Fly secret storage for runtime and place the public key in reviewed Worker configuration. Use throwaway keypairs for local tests. Verify through the proxy, Worker and Durable Object that a fourth attempt is rate-limited, a second visitor is independently admitted, the same IP shares its limit across both entry points and both routes share daily exhaustion. Include a release smoke check for an invalid assertion without putting a signing key in GitHub. Verify a valid production assertion through the deployed portfolio.

**Result**

Ed25519 replaces the shared signing secret from the previous rehearsal. The portfolio signs requests using a Fly-only private key. The Worker reads a public key compiled into its bundle. Its release checks still require the same five bindings and budget namespace. The [release procedure](../release.md#provision-the-portfolio-signing-key) requires the operator's public key before deploying.

In the [cross-repository regression](../../test/proxy-wire.mjs), a real local Worker and SQLite Durable Object admitted three reservations for visitor A, returned the minute fallback on A's fourth mounted attempt and admitted visitor B behind the same proxy. A second run mixed direct and mounted requests for the same IP. In both runs the two paths returned the daily fallback after four 222-Neuron reservations left too little for another. The object accepted the remaining 112 and refused one more. Missing identity, a malformed assertion and a mismatched signer produced labeled rules with zero reservations or provider calls. The proxy emitted no request logs and the Worker emitted only the checked monitoring fields.

Both mounted Checker examples acknowledged the throwaway key with `v2` through the local portfolio image. Chromium and mobile WebKit passed the eight mounted browser checks. The tests used no live inference.

The [public key](../../src/proxy-public-key.ts) is now pinned. The release smoke check ran locally against the default Worker export with that pin. An invalid assertion returned the expected Checker rules result without a verification acknowledgement. Valid proof of the production pair is checked through the mounted route after release.

## 023 · 2026-11-21 · Read the whole message in Tone Simulator

**Prompt**

Implement additive whole-message tone analysis in Tone Simulator. A visitor can paste any supported message, including one without emoji, and get an overall reading with a concrete quote and its possible effect, or an honest statement when the wording is inconclusive. Keep the selected-audience perspective. Preserve the locale, original text, uncertainty, constraints, existing readings and API callers, source attribution, budget, privacy and fallback. Distinguish a plain statement about waiting for a reply from one that stresses the wait continues, in English and Russian. Include fresh cases involving hedging, polite requests, urgency and neutral or ambiguous wording. Avoid assuming intent or a work relationship.

Consider a locally grounded reading alongside the previously evaluated model. If changing the prompt, compare it with the current prompt on matched synthetic cases within the free allowance. For a deterministic addition, compare the two product renderings using the same saved model answers and hold back fresh inputs for verification. Exercise the browser and API, including the mounted Tone page. Deliver the feature and evaluation together and preserve both entry points and the other modes.

**Result**

The [Tone response](../decisions.md#separate-the-overall-tone-from-the-selected-audience) now adds a locally grounded overall reading above the audience perspective. A plain waiting statement can read as a status update; drawing attention to the continued wait can sound like a reminder. The original message and audience readings stay intact. The feature works with either response language, without emoji and during model fallback.

The [offline comparison](../../eval/whole-message-tone/report.md) submitted the same sixteen inputs through both interfaces, replaying the four historical Qwen outcomes and testing twelve fresh inputs with rules. The evaluator preferred six of the new results and judged ten ties. Exploratory tests found false urgency in reported, retracted and negated wording; independent checks confirmed the corrections. No live inference was used.

## 024 · 2026-11-21 · Distinguish quantities and descriptions from timing requests

**Prompt**

Check English and Russian descriptions of a percentage change and a current state through the Tone API. A quantity alone does not establish a cutoff, and describing the present does not put time pressure on the reader. Preserve the deadline in “Please update the slides by 17:00.” Add regressions for these cases.

**Result**

A fresh local Worker built from `b491422` returned HTTP 200 on all five requests. The four descriptive messages received the localized inconclusive reading with no excerpt. The slide request retained an exact excerpt containing “by 17:00” and a reading about the cutoff. The existing rules already distinguished these inputs. Added [Worker regressions](../../test/overall-tone.worker.test.ts) for the exact messages and positive control. Type checking and all 49 Worker tests passed.

## 025 · 2026-11-21 · Send and copy an emoji through the public interface

**Prompt**

Exercise the demo with a single emoji, a multi-line draft and a copied emoji sequence. Check the browser clipboard, the insertion point and the result after submission across the writing tools and Explorer.

**Result**

A single reaction now gets a local response in each writing mode. The editor accepts Enter to send and Shift+Enter for a new line. The picker and Paste insert at the current selection. The full draft remains editable when a paste exceeds the API limit. Explorer can find several emoji in a pasted message and copy an individual catalog entry. Browser checks cover native paste, clipboard refusal and preserving compound emoji. [Writing input](../../e2e/writing-input.e2e.ts) · [Explorer input](../../e2e/explorer-input.e2e.ts) · [Worker reaction tests](../../test/emoji-reaction.worker.test.ts)
