# Context Checker pilot evaluation

**Keep model selection open.** All 48 live requests returned HTTP 200. Qwen returned a usable JSON shape on 20/24 cases and Gemma on 8/24. Only 8/24 pairs could be graded. Every complete pair was an ordinary case. None of the 12 hard cases produced two valid answers, so this run cannot distinguish the candidates on the ambiguous messages that motivated Context Checker. The preregistered pilot rule required 24/24 complete pairs.

## Study and coverage

The November 20, 2026 run compared `@cf/qwen/qwen3.8-27b` and `@cf/google/gemma-4-26b-a4b-it` on 12 English and 12 Russian synthetic messages. Each locale contributed six ordinary and six hard cases. Each candidate received the same four input fields and system prompt, with one attempt per case. Two additional messages with no recognized emoji bypassed inference. The dataset, scoring anchors, prompt, settings, rubric and A/B assignments were fixed in `0e989c1` before the first request. The experiment used the account-scoped Workers AI chat completions endpoint with temperature 0.2, a 640-token completion cap, a 60-second deadline and provider-default reasoning.

| Locale | Planned pairs | Qwen valid / attempted | Gemma valid / attempted | Both valid |
| --- | ---: | ---: | ---: | ---: |
| en | 12 | 11/12 | 5/12 | 5/12 |
| ru | 12 | 9/12 | 3/12 | 3/12 |
| Both locales | 24 | 20/24 | 8/24 | 8/24 |

Qwen passed the schema on 12/12 ordinary and 8/12 hard cases. Gemma passed on 8/12 ordinary and 0/12 hard cases. Both no-emoji controls passed locally (2/2, zero model requests). Each valid answer had exactly the required fields, with one to three nonblank readings and one nonblank rewrite.

## Blind semantic review

One bilingual AI agent rated both arms of each complete pair using the [frozen rubric](v1/protocol.md). No human ratings were collected. A/B positions were randomized and balanced six each way within each locale before eligibility was known. Grades were locked against the packet hash before the key was used to calculate these results. The four fractions are passes / complete pairs.

| Candidate | Locale | Grounded tone | Calibrated certainty | Preserved facts and intent | Usable rewrite | Wins / losses / ties |
| --- | --- | ---: | ---: | ---: | ---: | ---: |
| Qwen | en | 4/5 | 5/5 | 5/5 | 5/5 | 2 / 0 / 3 |
| Qwen | ru | 2/3 | 3/3 | 3/3 | 3/3 | 1 / 1 / 1 |
| Qwen | all | 6/8 | 8/8 | 8/8 | 8/8 | 3 / 1 / 4 |
| Gemma | en | 2/5 | 5/5 | 5/5 | 5/5 | 0 / 2 / 3 |
| Gemma | ru | 2/3 | 3/3 | 3/3 | 3/3 | 1 / 1 / 1 |
| Gemma | all | 4/8 | 8/8 | 8/8 | 8/8 | 1 / 3 / 4 |

**Where the judge saw a difference.** On `en10`, both candidates kept the eight-minute train delay. Qwen connected the train emoji to a lighter tone for the person waiting. Gemma described the message as informative without explaining the cue. On `ru02`, Gemma explained how the raised hands added celebration to a thank-you for class notes. Qwen restated the thanks. On `en04`, both preserved the invitation to the museum at noon, but neither explained what the framed picture added. That pair was a tie with a grounding failure on both sides.

**The ambiguous reply.** For `en01` (Okay plus U+1F642), Qwen offered neutral, potentially curt and friendly readings and suggested “Okay, understood.” Gemma returned no final text at the length limit. This case has an observed Qwen answer and no paired semantic score. The 8/8 certainty and preservation scores above apply only to the completed ordinary pairs.

## Service measurements

| Candidate | HTTP 200 latency sample / attempts | p95 (ms) | Reported input / completion tokens | Calls with both counts | Estimated USD / 1,000 measured calls |
| --- | ---: | ---: | ---: | ---: | ---: |
| Qwen | 24 / 24 | 38,807 | 5,905 / 9,813 | 24 / 24 | $1.4191 |
| Gemma | 24 / 24 | 16,475 | 4,997 / 14,189 | 24 / 24 | $0.1982 |

Latency measures client wall-clock time through receipt of the response body. The nearest-rank p95 uses all 24 HTTP 200 responses per candidate, including malformed completions. All 48 responses reported input, completion and total tokens. Qwen reported 15,718 total tokens and Gemma 19,186. Cached input was zero on 48/48 calls. Neither candidate reported a reasoning-token breakdown.

At the list rates checked November 20, 2026, Qwen input/output cost $0.45/$3.20 per million tokens ($0.05 for cached input); Gemma cost $0.10/$0.30. Pricing the receipts gives **$0.03406 for Qwen and $0.00476 for Gemma**, or $0.03882 for the entire run before the free allowance. The table divides each estimate by 24 attempted calls and scales to 1,000. Invoiced cost is unknown. The preflight projection of 6,482 Neurons fit the 6,500-Neuron collection limit. The request receipts did not report billed Neurons. [Qwen model card](https://developers.cloudflare.com/workers-ai/models/qwen3.8-27b/) · [Gemma model card](https://developers.cloudflare.com/workers-ai/models/gemma-4-26b-a4b-it/) · [Cloudflare pricing](https://developers.cloudflare.com/workers-ai/platform/pricing/)

## Missing and invalid responses

- Qwen, `invalid`: 4/24 — en09, ru03, ru05, ru09.
- Gemma, `invalid`: 16/24 — en01, en03, en05, en06, en07, en09, en11, ru01, ru03, ru04, ru05, ru06, ru07, ru09, ru10, ru11.

All 20 invalid responses had finish reason `length`. Gemma returned no final text in all 16. Qwen returned no final text for `ru09` and incomplete JSON for `en09`, `ru03` and `ru05`. No requests were dropped, timed out, retried or lost to HTTP or transport errors (0/48 in each category). The 16 incomplete pairs remain in the coverage table. There is no token breakdown to show how much of the completion budget went to reasoning.

## Reproduction and limits

Run `node eval/context-checker/compare.mjs summary` from the repository root. The [request ledger](results/v1/run.json), [ratings](results/v1/grades.jsonl), [case anchors](v1/cases.json) and [collection instructions](README.md) allow inspection of each comparison. The ledger keeps returned final text, token receipts and finish reasons when reported. Provider-internal reasoning is outside the output contract.

One draw per candidate per case cannot measure run-to-run stability. Complete-pair scores describe only cases on which both candidates produced valid output. Synthetic inputs and one agent judge do not establish what intended readers would prefer. The next comparison should use new cases, especially for any changed prompt, settings or model. No model was integrated into the app.
