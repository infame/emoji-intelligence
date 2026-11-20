# Engineering decisions

## Architecture in the owner's brief

| Choice | Reason or consequence |
| --- | --- |
| TypeScript modular monolith, one repository and deployment | The UI and API can ship together. Modules keep catalog operations and interpretation independently testable. |
| React, Vite, Tailwind and shadcn/ui for the frontend. Hono on Cloudflare Workers for the backend. | Workers Static Assets serves the SPA in the same deployment. The browser handles drafting and presentation. The Worker owns validation, lookup and model calls. |
| Versioned JSON derived from Unicode and CLDR | Parsing, catalog search and lookup run in ordinary code. The initial catalog can ship with the application without a database. Conversational readings need their own provenance beyond catalog names and keywords. |
| Workers AI behind a provider boundary, with Zod validation | A model interprets tone and generates text. The service validates structured responses before displaying them. The provider boundary supports later comparison of Qwen and Llama candidates. |
| Vitest, Playwright and a separate AI evaluation set | Unit tests check exact sequences and failure handling. Browser tests check the user journey. Evaluation measures semantic quality, latency and inference cost. |
| GitHub Actions and deployment to Cloudflare | The public release plan includes request validation, rate limits, error handling, AI budget controls and observability. Limits and telemetry are still to be defined. |

## Catalog, parser and API

Build the versioned catalog from Unicode and CLDR at build time. Keep editable conversational meanings and examples in a separate JSON source. The planned Emoji Core uses `Intl.Segmenter` and Unicode data. Segmenting into grapheme clusters also returns ordinary text, so the parser still needs catalog-based recognition. Preserve the exact original substring and position of each occurrence, as well as its canonical sequence for lookup. Normalization must allow the UI to highlight the original input.

| Planned API | Modules and behavior |
| --- | --- |
| `GET /api/emojis`, `GET /api/emojis/:id` | `emoji-catalog` handles search, localization and entry lookup. Both routes use zero model calls. |
| `POST /api/analyze` | `emoji-parser` locates occurrences. `context-analyzer` sends the whole message, audience/language settings and relevant entries in one normal model call, even with several emoji. Validate suggested replacements and references to the original text before highlighting. |
| `POST /api/compose`, `POST /api/tone` | `emoji-composer` and `tone-analyzer` use the same provider boundary. Checker and Tone may reuse a structured analysis. |

The sixth module, `ai-provider`, owns versioned prompts and validates structured responses. The first parser contract still needs a choice of offset units and a policy for unknown sequences. Use the [fixtures](status.md) to check the chosen contract against the intended Worker runtime.

## Privacy and operating budget

Keep session history in the browser. By default the service does not persist submitted messages, including in application logs. AI-backed modes send text to the provider for inference. Feedback or aggregate quality statistics could justify D1 later. Keep the catalog usable when the daily AI allowance is exhausted and explain the limit in AI-backed modes. Enforce input length, request limits and a separate daily inference budget; a per-location rate limit alone cannot enforce the global ceiling.

The launch target is to operate within the free allowance. The original planning example used a 1,000-character Russian message, 1,300 total input tokens and 500 output tokens per analysis. The discussion suggested 200–300 analyses per day as a planning envelope. Prices, quotas, token counts and actual capacity need verification before launch.

## Model selection and evaluation

The prototype shortlist in the discussion was Qwen3 30B A3B and Llama 3.1 8B Fast on Workers AI. Check availability before running the comparison. Benchmark the same versioned prompts on a proposed 100–200 Russian and English messages spanning workplace communication, formality, irony, slang and ambiguity. Include an interpretation rubric and a meaning-preservation check. Report schema pass rate, p95 latency, token usage and cost per 1,000 analyses. Track errors and quota refusals after launch. A model selection and measured results are still pending.

## Development workflow

I defined the four modes and the boundary between catalog logic and model interpretation in the project brief. I work through engineering choices before handing a decision or an open question to the implementation agent. The journal records that brief, what the agent contributed and what was checked. I review each step.
