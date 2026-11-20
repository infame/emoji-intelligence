# Current status

## 2026-11-20

The [TypeScript parser](../src/emoji-parser.ts) and its bundled Emoji 18.0 table are implemented and ready for review. Explorer search, localized catalog entries, the Worker API and the browser interface are still pending.

## Explorer foundation

The parser returns `original`, `canonical`, `start` and `end` for each matched grapheme. A bare red heart occupies one UTF-16 unit and its fully-qualified spelling occupies two. Both resolve to the same fully-qualified key. The [contract and data sources](decisions.md#occurrence-contract) explain how the lookup handles qualification variants and unknown clusters.

**Next step after review.** Use the canonical key to retrieve a localized catalog entry. The user-visible foundation milestone is a browser search through the Worker with zero model calls.

| Synthetic input | Expected sequence of matched substrings |
| --- | --- |
| `Another Friday release 🙂` | `["🙂"]` |
| `Thanks 👩🏽‍💻 for the fix 🙂` | `["👩🏽‍💻", "🙂"]` |
| `🙂🙂` | `["🙂", "🙂"]` |
| `Thanks for the fix` | `[]` |

**Verified.** After `npm ci`, run `npm run typecheck`, `npm test` (Node.js) and `npm run test:workers` (local Cloudflare Workers runtime). The same nine [module-entry tests](../test/emoji-parser.test.ts) passed in Node.js 24.14.0 and local workerd 1.20261118.1. Each match was checked against its source slice. The cases include a sequence without an editorial card and a known emoji embedded in an unlisted ZWJ cluster followed by a valid occurrence. A separate release-data audit checked all 5,235 listed spellings and all nine standalone components in both runtimes.

**Foundation acceptance.** A visitor can search by emoji or keyword and open a matching entry in the browser. An unknown query gives an empty state. Catalog requests and parser tests make zero model calls. Record the command and observed results when the implementation exists.
