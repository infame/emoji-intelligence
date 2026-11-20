# Current status

## 2026-11-20

The workspace contains the [product brief](specification.md), [engineering decisions](decisions.md), [project overview](../README.md) and [development journal](ai/prompt-journal.md). The application, catalog, tests, repository publication and deployment are pending. There is no application command to run yet.

## Explorer foundation

The starter documentation was committed in `1bdc889`. The [catalog data and parser contract](decisions.md#catalog-data-and-recognition) pins Emoji 18.0 and CLDR 49. A release-data check found U+1F6D9 and its names and keywords in both catalog locales. This documentation block is ready for review.

**Next engineering step.** Implement the agreed UTF-16 occurrence contract and check the fixtures below, including a recognized sequence with no editorial card. Qualification variants and unknown-sequence handling remain open for that step. The first user-visible milestone is a catalog search through the Worker to an Explorer entry.

| Synthetic input | Expected sequence of matched substrings |
| --- | --- |
| `Another Friday release 🙂` | `["🙂"]` |
| `Thanks 👩🏽‍💻 for the fix 🙂` | `["👩🏽‍💻", "🙂"]` |
| `🙂🙂` | `["🙂", "🙂"]` |
| `Thanks for the fix` | `[]` |

**Parser acceptance.** A reproducible test should produce all four expected lists, preserve repeated occurrences at distinct positions and reconstruct every match by slicing the original text with its reported range. Include a match after another multi-code-unit emoji to expose offset mistakes.

**Foundation acceptance.** A visitor can search by emoji or keyword and open a matching entry in the browser. An unknown query gives an empty state. Catalog requests and parser tests make zero model calls. Record the command and observed results when the implementation exists.
