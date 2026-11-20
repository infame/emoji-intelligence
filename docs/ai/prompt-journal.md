# AI development journal

## 001 · 2026-11-20 · From the product brief to a first demo proposal

**Brief (edited).** Use my existing Emoji Intelligence brief to set up the project.

I defined four modes for the public app: Emoji Explorer, Context Checker, Emoji Composer and Tone Simulator. I chose to keep emoji recognition and catalog lookup in ordinary code. The model handles questions that depend on context, such as how a smile changes the tone of a sentence. Both parts belong to the same TypeScript application. See the [architecture decisions](../decisions.md).

**First demo proposal.** Codex suggested starting with Context Checker because a single message exercises both parts of the design. The review surfaced a useful acceptance case: with only `Okay 🙂`, a friendly or strained reading is plausible. An answer that declares the writer is being sarcastic fails. That case is now in the [specification](../specification.md). The short brief used for this handoff did not establish the release order.

**What was checked.** A local script checked the five starter documents, their relative links and coverage of all four modes. The examples describe expected behavior for future tests. Entry 002 records the first milestone from the original plan.

## 002 · 2026-11-20 · Restore the Explorer-first plan

**Brief (edited).** Check the starter documents against my original project discussion.

My plan starts with Emoji Explorer. A writer should be able to search for an emoji and open its catalog entry without a model call. Context Checker builds on the same catalog and parser. I supplied the original discussion so the implementation brief would carry those decisions forward.

**What changed.** The revised [engineering decisions](../decisions.md) specify that the parser preserves each occurrence’s position in the original message. They also describe the API and provider responsibilities, browser-only session history and the planned model evaluation across two languages. The budget figures are planning assumptions. Capacity still needs to be measured.

**Verification.** The [overview](../../README.md), [specification](../specification.md) and [next step](../status.md) now agree on Explorer as the first demo. The document links were checked. Implementation is still ahead.
