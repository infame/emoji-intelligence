# Shorter answers under a 640-token cap

**Keep the current prompt for both models.** On Qwen, asking for one short sentence per reading and rewrite increased schema-valid answers from 5/8 to 7/8. Answers that met the deadline and preserved meaning fell from 5/8 to 4/8. Gemma exhausted the completion cap on all 16 attempts. Neither model met the preregistered adoption rule.

## What the 32 attempts produced

| Model | Prompt | Attempts | HTTP 200 within 60 s | Normal stop within 60 s | Schema-valid | Usable answers / attempts |
| --- | --- | ---: | ---: | ---: | ---: | ---: |
| Qwen | Current | 8 | 8 | 5 | 5 | 5/8 |
| Qwen | Concise | 8 | 7 | 7 | 7 | 4/8 |
| Gemma | Current | 8 | 8 | 0 | 0 | 0/8 |
| Gemma | Concise | 8 | 8 | 0 | 0 | 0/8 |

The exact candidates were `@cf/qwen/qwen3.8-27b` and `@cf/google/gemma-4-26b-a4b-it`. Thirty-one calls returned HTTP 200 within the deadline. Twelve finished with `stop` and valid JSON. Nineteen ended with `length`: 17 gave no visible answer and two returned incomplete JSON. One Qwen concise attempt timed out. All eight cases have an observed outcome in every condition, with no retries. The judge assessed 12 valid answers, all from Qwen. Nine passed. Gemma's semantic quality could not be assessed because it produced no valid answer.

## Paired gains and regressions

A usable answer arrived on time, passed the schema and preserved meaning. The columns compare current to concise for the **same model and case**.

| Model | Gained a usable answer | Lost a usable answer | Usable with both | Usable with neither |
| --- | --- | --- | --- | --- |
| Qwen | 0 | 1 (en1) | 4 (en2, ru1, ru2, ru4) | 3 (en3, en4, ru3) |
| Gemma | 0 | 0 | 0 | 8 (all cases) |

**The lost Qwen case was ordinary.** On en1 the message advises a first-time baker to let the loaf cool before slicing it. The current rewrite kept that advice. The concise rewrite said, “Let the loaf cool enough to touch before you slice it.” This adds a specific test for when to cut the loaf. The original supplied no such threshold. Both answers were timely and valid JSON.

Two hard Qwen cases gained valid JSON without gaining a usable answer. In en3 the concise readings acknowledged that “Bold choice” about silent end credits could express interest or teasing. The rewrite committed the writer to being curious. In ru3 the concise rewrite identified the recipient as the drummer on a rehearsal recording; the message only said the writer could recognize who was playing. Conversely, both Qwen rewrites on ru4 kept the adapter condition and the limited offer to *try* digitizing the tape. No reviewed concise rewrite introduced a new promise or dropped a condition.

On Qwen's five pairs with two valid answers, the median paired difference in visible length (concise minus current) was **−9 Unicode code points**. The shorter text met the length criterion, but there was no hard-case gain in usable answers and one ordinary-case loss. Gemma had no matched valid texts from which to estimate a length change. The [decision rule](protocol.md#frozen-measures-and-decision) therefore retains the baseline for both. Eight synthetic cases with one draw per condition and one AI judge give limited evidence outside this sample.

## Latency and estimated cost

| Model | Prompt | Median / p95 client latency | Input / completion tokens | Priced attempts | Estimated USD | USD per 1,000 priced attempts |
| --- | --- | ---: | ---: | ---: | ---: | ---: |
| Qwen | Current | 18.612 / 43.786 s | 2,057 / 3,873 | 8/8 | $0.013319 | $1.6649 |
| Qwen | Concise | 11.089 / 60.006 s | 1,906 / 2,686 | 7/8 | $0.009453 | $1.3504 |
| Gemma | Current | 14.228 / 17.941 s | 1,750 / 5,120 | 8/8 | $0.001711 | $0.2139 |
| Gemma | Concise | 14.396 / 37.750 s | 1,869 / 5,120 | 8/8 | $0.001723 | $0.2154 |

All 32 attempts have measured latency. With eight observations per condition, nearest-rank p95 is the slowest attempt. Qwen's concise condition had a lower median but also the only timeout, on en4 after 60.006 seconds. That attempt reported no usage or finish reason. All 31 other calls reported input, completion, total and cached-input tokens; cached-input counts were zero. Reasoning-token counts were unavailable. The 640-token cap includes any reasoning.

List-price estimates for the 31 priced attempts sum to **$0.026206**. The 32-attempt total and actual invoiced cost are unknown. Per million tokens, Qwen costs $0.45 input and $3.20 output; Gemma costs $0.10 input and $0.30 output at the November 20, 2026 rates in the [frozen settings](../v1/settings.json). [Cloudflare Workers AI pricing](https://developers.cloudflare.com/workers-ai/platform/pricing/).

## Budget and timing

At 22:47 UTC on November 20, the provider reported 5,629.83 Neurons of account-wide usage. The full 32-call reservation was 4,404 Neurons, giving a projection of 10,033.83 before any concurrent traffic. The first 16 calls fit at 7,831.83 including their reservation. At 22:51 UTC the collector checked the next balanced block. The conservative accounting floor plus its 2,202-Neuron reservation was 9,556.08, above the 9,000 ceiling. The second block began at 00:00:11 UTC on November 21, after a fresh reading of zero recorded Neurons for the new day. Its full reservation then fit under the ceiling. Each case and its four conditions ran in the same block. The two blocks ran on different UTC dates, so service load may have differed between blocks. The [ledger](run.json) records each block check and the fresh account reading before every dispatched call. The daily boundary check runs before the collector saves the attempt to disk. A save immediately before midnight could delay dispatch across the boundary. The recorded starts, deadlines and outcomes in this run all fell within their respective block’s metered UTC day. Reporting lag and conservative double counting preclude treating the account-wide totals as an experiment invoice.

## Reproduce offline

Run these commands from the repository root with Node 24. The first two read saved evidence. The tests use temporary ledgers and simulated HTTP.

```sh
node eval/context-checker/prompt-length/runner.mjs plan
node eval/context-checker/prompt-length/analyze.mjs summary
node --test eval/context-checker/prompt-length/*-checks.mjs
```

The [preregistration](protocol.md), [dispatch order and added sentence](design.json), and [eight cases with English grading anchors](cases.json) were frozen in `ab5c771`. The [base prompt](../v1/prompt.txt) allows up to three readings. The concise condition adds one sentence about the length of each reading and the rewrite. Model, cap, temperature, input context, schema and 60-second deadline are identical across prompts. Both locales have two ordinary and two hard cases. Every case appears once in each of the four model/prompt conditions.

`node eval/context-checker/prompt-length/analyze.mjs packet` recreates the anonymized grading material from the [receipts](run.json). A bilingual AI evaluator saw the inputs, anchors and schema-valid visible answers in hash order. The packet withheld model, condition and operating metrics. The [ratings](ratings.json) identify each answer by its opaque ID. Style or brevity could still suggest a condition. No human ratings were collected.
