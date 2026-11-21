# AI development journal

## 001 · 2026-11-20 · From the product brief to a first demo proposal

**Brief (edited).** Use my existing Emoji Intelligence brief to set up the project. [Full prompt and result](prompt-journal-raw.md#002--2026-11-20).

I defined four modes for the public app: Emoji Explorer, Context Checker, Emoji Composer and Tone Simulator. I chose to keep emoji recognition and catalog lookup in ordinary code. The model handles questions that depend on context, such as how a smile changes the tone of a sentence. Both parts belong to the same TypeScript application. See the [architecture decisions](../decisions.md).

**First demo proposal.** Codex suggested starting with Context Checker because a single message exercises both parts of the design. The review surfaced a useful acceptance case: with only `Okay 🙂`, a friendly or strained reading is plausible. An answer that declares the writer is being sarcastic fails. That case is now in the [specification](../specification.md). The short brief used for this handoff did not establish the release order.

**What was checked.** A local script checked the five starter documents, their relative links and coverage of all four modes. The examples describe expected behavior for future tests. Entry 002 records the first milestone from the original plan.

## 002 · 2026-11-20 · Restore the Explorer-first plan

**Brief (edited).** Check the starter documents against my original project discussion. [Full prompt and result](prompt-journal-raw.md#003--2026-11-20).

My plan starts with Emoji Explorer. A writer should be able to search for an emoji and open its catalog entry without a model call. Context Checker builds on the same catalog and parser. I supplied the original discussion so the implementation brief would carry those decisions forward.

**What changed.** The revised [engineering decisions](../decisions.md) specify that the parser preserves each occurrence’s position in the original message. They also describe the API and provider responsibilities, browser-only session history and the planned model evaluation across two languages. The budget figures are planning assumptions. Capacity still needs to be measured.

**Verification.** The [overview](../../README.md), [specification](../specification.md) and [next step](../status.md) now agree on Explorer as the first demo. The document links were checked. Implementation is still ahead.

## 003 · 2026-11-20 · Pin catalog sources and parser offsets

**Brief (edited).** Document Emoji 18.0 recognition and CLDR 49 names and keywords for both catalog locales. Preserve each original substring and its half-open UTF-16 range even when no editorial card exists. Verify both releases against U+1F6D9. [Full prompt and result](prompt-journal-raw.md#001--2026-11-20).

**Result.** The release files contain the fully qualified lighthouse and both localized names and keyword lists. I chose version-based recognition so a missing editorial card cannot hide a recognized occurrence.

**Verification.** Codex repeated the documented lookup with fresh downloads and checked both SHA-256 digests. An independent QA pass confirmed the localized fields and the UTF-16 example. In Node.js, slicing two lighthouses separated by a space at `[0, 2)` and `[3, 5)` recovered each original substring. The [source pins and reproduction command](../decisions.md#catalog-data-and-recognition) cover release data and JavaScript string behavior. Parser implementation is pending.

## 004 · 2026-11-20 · Recognize a whole grapheme before canonicalizing

**Brief (edited).** Implement the parser using the pinned Emoji 18.0 release. Accept listed qualification variants, skip unknown graphemes whole and preserve each original UTF-16 range. [Full prompt and result](prompt-journal-raw.md#004--2026-11-20).

I chose to keep both the original spelling and the fully-qualified key. That lets a bare red heart find the same catalog entry as one with a presentation selector while still highlighting exactly what the writer typed. The [parser](../../src/emoji-parser.ts) looks up an entire grapheme before emitting a match.

**Verification.** Nine [contract tests](../../test/emoji-parser.test.ts) passed through the public module in Node.js and local workerd. An unlisted ZWJ cluster produced no partial matches, and the immediately following emoji retained its original range. A separate check against the pinned release verified every supported spelling in both runtimes.

## 005 · 2026-11-20 · Open a localized search result by its canonical ID

**Brief (edited).** Bundle a bilingual catalog and serve search and detail over HTTP in the local Worker. The same emoji must open under the same ID in either locale, including entries from CLDR's derived annotations. [Full prompt and result](prompt-journal-raw.md#005--2026-11-20).

The catalog uses the parser's fully-qualified sequence as its identity. Red heart keeps its presentation selector in the public ID. The generator removes that selector only to look up annotations in CLDR. This allows both typed spellings to open one entry while preserving each locale's name and keywords.

**Verification.** Searching for `beacon` returned two entries. Selecting `lighthouse` by name and opening its returned ID recovered the same record. The [HTTP tests](../../test/catalog.worker.test.ts) also opened a flag whose translations came from the derived files. The full [catalog check](../status.md#explorer-foundation) matched all 3,963 entries in each locale against the pinned release.

## 006 · 2026-11-20 · Look up a symbol in the browser

**Brief (edited).** Build the first local Explorer using the existing search and detail routes. Keep blank searches out of the initial screen, and make catalog entries useful even when they have no editorial note. [Full prompt and result](prompt-journal-raw.md#007--2026-11-20).

I chose `beacon` as the visible example. It returns both police car light and lighthouse, so a browser test selects the second result by name and checks that its detail request uses the ID from search. The catalog supplies the name and keywords. Separately authored notes for lighthouse and upside-down face add a possible reading, a synthetic example and links to related entries.

**Verification.** Six [browser scenarios](../../e2e/explorer.e2e.ts) passed against built assets and the local Worker. The initial and cleared search states made zero blank requests. Opening compass verified that the detail view also works with catalog fields alone. Keyboard testing exposed a skipped group of results after “Show more results.” Focus now moves to the first added row, and a regression test checks that opening it and returning preserves that position.

## 007 · 2026-11-20 · Verify the lighthouse on the page

**Brief (edited).** Restore the missing lighthouse in Safari. Keep U+1F6D9 selectable and verify the actual icon on the starter example, search result, card and inside the editorial sentence. [Full prompt and result](prompt-journal-raw.md#008--2026-11-20).

The character still copied correctly from the broken page. In WebKit 27.2, hiding just that character left the original element screenshots unchanged at all four positions. Chromium painted a red tower and a gold beam. The [font generator](../../scripts/generate-lighthouse-font.py) now includes a bitmap of the same artwork alongside the original vector glyph.

**Verification.** The new [pixel test](../../e2e/lighthouse.e2e.ts) failed on the original page in WebKit and passed with the replacement font. A hidden character and a visible monochrome square served as controls. In WebKit, copying the full editorial example into search preserved all 66 code points. The four Chromium glyph crops were identical before and after the fix.

## 008 · 2026-11-20 · Keep the next keystroke in search

**Brief (edited).** Verify where the next keystroke lands when a reader returns to search before the detail request completes. Exercise both a successful response and an error. [Full prompt and result](prompt-journal-raw.md#009--2026-11-20).

The [browser regression](../../e2e/detail-focus.e2e.ts) holds the detail response, clicks back into search, releases the response and sends a key to the page. Sending the key directly to the search box would refocus it and mask the bug. On `821a348` the box still read `beacon` after typing `x`. With the fix it reads `beaconx` after both a successful response and a controlled HTTP 503 in Chromium and WebKit.

## 009 · 2026-11-20 · Count the cases that could not be compared

**Brief (edited).** Compare two Context Checker candidates on a frozen bilingual corpus before connecting a model to the product. Capture actual responses and costs, and keep no-emoji controls out of the quality denominator. [Full prompt and result](prompt-journal-raw.md#010--2026-11-20).

The [protocol](../../eval/context-checker/v1/protocol.md) fixed the checks and balanced the hidden A/B positions before inference. One bilingual AI judge rated the pairs for which both responses matched the output contract. A plausible answer from one candidate alone could not establish a preference.

**Result.** All 48 live calls returned HTTP 200. Twenty completions reached the length limit without returning valid JSON. Only 8/24 pairs, all ordinary cases, reached the judge. Qwen offered several possible readings for the short “Okay” reply, but Gemma returned no final text on that case. The [report](../../eval/context-checker/report.md) keeps it in the operational count and leaves the model choice open.

## 010 · 2026-11-20 · Check what a larger completion budget recovers

**Brief (edited).** Repeat six selected cases at two completion caps under the original 60-second deadline. Compare the new 640-token results with the 1,280-token results and check whether the recovered answers preserve the message. [Full prompt and result](prompt-journal-raw.md#011--2026-11-20--completion-budget-diagnostic).

For one acknowledgment of a proposal, Qwen returned valid JSON at 640 tokens and Gemma at 1,280. Neither setting produced two valid answers. Gemma's recovered rewrite, "Noted, I'll review this," added a promise. In a separate conditional reservation, Qwen recovered all three constraints at 1,280: three places, until Wednesday, if the application arrives.

**Verification.** The [24 live receipts](../../eval/context-checker/completion-budget/run.json) account for every planned call. Complete pairs increased from 2/6 to 4/6. A blinded AI evaluator screened all 17 valid answers, leaving 1/6 usable pairs at 640 and 3/6 at 1,280. Neither locale recovered a previously incomplete hard pair that passed the screen. The [diagnostic report](../../eval/context-checker/completion-budget/report.md) documents the mixed result and the need for fresh cases.

## 011 · 2026-11-20 · Check whether shorter answers keep the same advice

**Brief (edited).** Compare the current Context Checker prompt with a single instruction to keep each reading and rewrite to one short sentence. Test eight fresh cases with both models at the same cap and deadline. [Full prompt and result](prompt-journal-raw.md#014--2026-11-20--compare-answer-length-instructions).

The bread case asked a first-time baker to let a loaf cool before slicing. Both Qwen answers passed the JSON schema. The current rewrite kept the advice; the concise one said to wait until the loaf was “cool enough to touch.” The source gave no test for readiness.

**Verification.** All 32 attempts are in the [ledger](../../eval/context-checker/prompt-length/run.json). A blind semantic screen found five usable Qwen answers with the current prompt and four with the concise prompt, although valid JSON increased from five to seven. Gemma exhausted its budget on every attempt in both conditions. The [paired comparison](../../eval/context-checker/prompt-length/report.md) retained the current prompt for both models.

## 012 · 2026-11-20 · Monitor failures without collecting drafts

**Brief (edited).** Make Worker failures, latency and Tone fallbacks visible while keeping submitted content out of application logs. [Full prompt and result](prompt-journal-raw.md#017--2026-11-20--prepare-release-checks-and-worker-monitoring).

The baseline returned HTTP 500 but also logged a synthetic private marker from the exception. The Worker now emits a single event with the route category, status, duration, mode, source and fallback cause. A Tone response can return HTTP 200 after its provider times out, so the cause is recorded separately from the HTTP status.

**Verification.** The [local Worker tests](../../test/monitoring.worker.test.ts) exercised both kinds of failure with injected providers and checked the exact event fields. The [operator guide](../release.md#monitor-worker-requests) explains how to distinguish a policy limit from a provider failure.


## 013 · 2026-11-21 · Hold the audience answer fixed

**Brief (edited)** Add a reading of the whole message to Tone Simulator while preserving the selected audience's perspective. Compare the old and new experience with the same stored model responses.

“Please call right away if the side door is locked” contains a timing cue and a condition. Tone now quotes those words together. A separate section still shows how the selected reader might take the message. Keeping the stored audience response fixed let us test the value of the extra explanation without making another model call.

Across twelve fresh messages the evaluator preferred the added reading on six. On three completed model responses and one archived fallback, the comparison produced four ties. A Russian request with conditional timing exposed a limit: recognizing the condition did not mean the rules also understood its urgency. [Cases and results](../../eval/whole-message-tone/report.md)
