# Current status

## 2026-11-20

The workspace contains the [product brief](specification.md), [engineering decisions](decisions.md), [project overview](../README.md) and [development journal](ai/prompt-journal.md). The application, catalog, tests, repository publication and deployment are pending. There is no application command to run yet.

## Initial Git review

Review the staged starter files with `git diff --cached`. After I approve the snapshot, the development agent can make the first local commit.

## Next step · Explorer foundation

The original plan starts with Emoji Explorer. The first engineering task is to define how a catalog entry and a detected occurrence relate, including the original substring, its position and the canonical sequence used for lookup. Agree on the dataset version, the coordinate system and unknown-sequence behavior. Then build the smallest complete Explorer path from a browser search through the Worker to an entry. The exact inputs below are proposed fixtures for the parser used by that foundation.

| Synthetic input | Expected sequence of matched substrings |
| --- | --- |
| `Another Friday release 🙂` | `["🙂"]` |
| `Thanks 👩🏽‍💻 for the fix 🙂` | `["👩🏽‍💻", "🙂"]` |
| `🙂🙂` | `["🙂", "🙂"]` |
| `Thanks for the fix` | `[]` |

**Parser acceptance.** A reproducible test should produce all four expected lists, preserve repeated occurrences at distinct positions and reconstruct every match by slicing the original text with its reported range. Include a match after another multi-code-unit emoji to expose offset mistakes.

**Foundation acceptance.** A visitor can search by emoji or keyword and open a matching entry in the browser. An unknown query gives an empty state. Catalog requests and parser tests make zero model calls. Record the command and observed results when the implementation exists.
