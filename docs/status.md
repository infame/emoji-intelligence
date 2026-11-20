# Current status

## 2026-11-20

The Emoji 18.0 parser is on main. The localized catalog and its [Worker HTTP routes](../src/worker.ts) are implemented locally and ready for review. The browser interface and editorial content are pending.

## Explorer foundation

The parser returns `original`, `canonical`, `start` and `end` for each matched grapheme. A bare red heart occupies one UTF-16 unit and its fully-qualified spelling occupies two. Both resolve to the same fully-qualified key. The [contract and data sources](decisions.md#occurrence-contract) explain how the lookup handles qualification variants and unknown clusters.

**Catalog verification.** The seven [HTTP scenarios](../test/catalog.worker.test.ts) run in local workerd with outbound requests blocked. They exercise name and keyword search, opening the ID from the result, qualification variants, both locales, the Canada flag from derived annotations, empty results, unknown IDs and unsupported locales. A separate HTTP comparison against the pinned CLDR archive verified every short name and keyword for all 3,963 canonical entries in both locales. See the [local example](../README.md) to reproduce the lighthouse lookup.

**Next step after review.** Connect a browser search and detail view to the HTTP API. An empty query currently requests the full list. Decide how much to load or display before using it as the initial screen.

| Synthetic input | Expected sequence of matched substrings |
| --- | --- |
| `Another Friday release 🙂` | `["🙂"]` |
| `Thanks 👩🏽‍💻 for the fix 🙂` | `["👩🏽‍💻", "🙂"]` |
| `🙂🙂` | `["🙂", "🙂"]` |
| `Thanks for the fix` | `[]` |

**Verified.** After `npm ci`, run `npm run typecheck`, `npm test` (Node.js) and `npm run test:workers` (local Cloudflare Workers runtime). The same nine [module-entry tests](../test/emoji-parser.test.ts) passed in Node.js 24.14.0 and local workerd 1.20261118.1. Each match was checked against its source slice. The cases include a sequence without an editorial card and a known emoji embedded in an unlisted ZWJ cluster followed by a valid occurrence. A separate release-data audit checked all 5,235 listed spellings and all nine standalone components in both runtimes.

**Foundation acceptance.** A visitor can search by emoji or keyword and open a matching entry in the browser. An unknown query gives an empty state. Catalog requests and parser tests make zero model calls. Record the command and observed results when the implementation exists.
