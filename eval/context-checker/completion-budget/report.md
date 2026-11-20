# Completion budget under a 60-second deadline

Raising the completion cap from 640 to 1,280 produced two more complete pairs under the 60-second deadline. On these six selected cases the count went from 2/6 to 4/6. After a blind semantic screen, usable pairs rose from 1/6 to 3/6. Neither locale recovered a previously incomplete hard pair that also passed the screen. The preregistered outcome is **mixed**. Each planned cell received one attempt.

## What changed for each case

Each response column lists Qwen first and Gemma second. Both columns come from this run. In v1, Gemma truncated on en01. In the contemporary 640 comparison it returned a valid answer. **Valid** means the answer met the v1 JSON contract within 60 seconds. **Length** means the provider exhausted its completion budget without a valid answer. A usable pair also requires both answers to pass the semantic screen.

| Case | 640 Qwen / Gemma | 1,280 Qwen / Gemma | Pair screen at 640 | Pair screen at 1,280 |
| --- | --- | --- | --- | --- |
| en01, ambiguous acknowledgment | Valid / Valid | Valid / Valid | Failed screen | Passed |
| ru08, qualifying for the final (ordinary) | Valid / Length | Valid / Valid | Incomplete | Passed |
| en09, acknowledgment of a proposal | Valid / Length | Length / Valid | Incomplete | Incomplete |
| ru11, idea awaiting approval | Valid / Length | Valid / Valid | Incomplete | Failed screen |
| en10, train delay (ordinary) | Valid / Valid | Valid / Valid | Passed | Passed |
| ru05, conditional reservation | Length / Length | Valid / Length | Incomplete | Incomplete |

Two cases gained a complete pair, two retained one, two stayed incomplete and none lost a complete pair. Only one ordinary control (en10) was complete at both caps. At en09 the model that returned valid JSON switched from Qwen to Gemma. The larger cap recovered Qwen's answer on ru05. Its rewrite retained the application condition, the three places and the Wednesday deadline. Gemma still exhausted its budget.

One bilingual AI evaluator screened all 17 valid answers. Eleven passed. Six had at least one material finding: unsupported certainty in three, an ungrounded reading in two and a changed fact or commitment in four. Findings can overlap. No human ratings were collected.

- In the newly complete hard pair, ru11, both models treated private intent as known. Qwen inferred that the writer was personally unready to approve. Gemma inferred doubts about implementation details. The supplied context established only that the idea was awaiting approval.
- Gemma's recovered en09 rewrite said, "Noted, I'll review this." The sender had acknowledged a proposal and had made no commitment to review it.
- Both 1,280-token answers to ru08 retained qualification for the final. Neither rewrite claimed the team had won. On en01 the pair was already complete at 640, but one rewrite added "sounds good." The higher-cap answers both kept the acknowledgment.

The frozen rule required a newly complete, usable hard pair in each locale, retention of complete and usable hard pairs, two ordinary controls complete at both caps, and semantic passes for every newly complete pair. Only retention passed. A single draw per condition on six cases selected using v1 failures cannot rank the models or predict how often a larger cap will help. Any selected configuration needs validation on fresh cases.

## Completion and cost

All 24 calls returned HTTP 200. At 640 tokens, 7/12 answers passed the JSON contract. At 1,280, 10/12 passed. Each of the seven failures finished with `length` and supplied no visible answer. There were zero timeouts, interrupted attempts or unobserved cells.

| Model | Cap | Valid / attempted | Finish reasons | p95 client time | Input / completion tokens | Estimated USD per 1,000 calls |
| --- | ---: | ---: | --- | ---: | ---: | ---: |
| Qwen | 640 | 5/6 | 5 stop, 1 length | 23.377 s | 1,471 / 2,636 | $1.5162 |
| Qwen | 1,280 | 5/6 | 5 stop, 1 length | 58.838 s | 1,471 / 3,289 | $1.8645 |
| Gemma | 640 | 2/6 | 2 stop, 4 length | 16.834 s | 1,242 / 3,746 | $0.2080 |
| Gemma | 1,280 | 5/6 | 5 stop, 1 length | 38.541 s | 1,243 / 4,877 | $0.2646 |

The candidates were `@cf/qwen/qwen3.8-27b` and `@cf/google/gemma-4-26b-a4b-it`. Each p95 is the largest of six measured request-to-body latencies (nearest rank). All 24 responses reported input, completion, total and cached-input counts. Gemma reported 128 cached input tokens at 1,280. All other cached counts were zero. Neither model reported a reasoning-token breakdown. The one-token difference between the two Gemma input totals appears in the provider receipts for identical input messages.

At the November 20, 2026 list rates, the estimated cost of the 24 calls was **$0.0231193** from reported tokens. The six-call estimates in the table are scaled to 1,000 attempts. Gemma's cached tokens use its published input rate. Invoiced cost is unknown. The account-wide analytics reading was 3,528.66 Neurons at preflight and 5,072.50 at 22:24:25 UTC, immediately before the last call. Reporting lag and other activity prevent attributing that difference to this experiment. [Cloudflare pricing](https://developers.cloudflare.com/workers-ai/platform/pricing/) and [frozen rates](../v1/settings.json).

## Reproduce offline

From the repository root, with Node 24, the following commands read committed data. The tests use a simulated provider and temporary ledgers.

```sh
node eval/context-checker/completion-budget/runner.mjs plan
node eval/context-checker/completion-budget/analyze.mjs summary
node --test eval/context-checker/*-checks.mjs eval/context-checker/completion-budget/*-checks.mjs
```

The [protocol](protocol.md) and [24-cell dispatch order](design.json) were committed before inference. Each locale contributed two previously difficult cases and an ordinary comparison case. All four conditions used the same [v1 messages and anchors](../v1/cases.json), [prompt](../v1/prompt.txt) and [model settings](../v1/settings.json). No-emoji controls from v1 were outside the model sample. Models were called serially through the Workers AI chat completions endpoint using the account's existing authorization. The [ledger](run.json) contains visible output, deadlines and provider receipts for audit. The app has no dependency on this experiment.

Collection paused between the third and fourth calls to strengthen the budget guard. The [collector](runner.mjs) adds local charges to the peak account reading for the UTC day, allowing double counting when analytics already includes some local traffic. Attempts without receipts keep their full reservation. The first three account readings were identical, so both guard calculations would have admitted the same three calls. Both collector hashes are in the ledger. This change affected dispatch eligibility only. The selected cases, request bodies, ordering, deadline and decision rule were already frozen.

The [offline audit](offline-audit.json) pins the SHA-256 of the completed ledger, the final collector that produced it, and the source annotated after collection. Only the read-only `plan` command uses this mapping. Live resume still requires the executing source to match the ledger.

The semantic evaluator received the output of `node eval/context-checker/completion-budget/analyze.mjs packet`. It contains visible answers in hash order, the original input and case anchors. It omits the model ID, cap, position and transport metadata. The [ratings](ratings.json) identify individual answers by hash. Running the summary joins those ratings to their receipts and applies the preregistered rule.
