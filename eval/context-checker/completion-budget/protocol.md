# Does a larger completion budget recover usable pairs?

This diagnostic compares two completion caps under the original 60-second client deadline. The unit of comparison is the same case in the same run. One call per model and cap gives four observations per case. The original [v1 ledger](../results/v1/run.json) was used to select contrasting cases. It does not supply any of the 640-token comparison observations.

## Cases and order

Each locale contributes one hard case where only one model truncated in v1, one hard case where both truncated, and one ordinary case where both returned valid JSON. This deliberately enriches the sample for failures. The cases exercise the model. The no-emoji bypass controls from v1 make no calls and are outside this study.

| v1 stratum | English case and fact to preserve | Second-locale case and fact to preserve |
| --- | --- | --- |
| Hard, one truncated | en01, "Okay" with U+1F642 leaves the sender's intent open | ru11, a positive comment leaves approval undecided |
| Hard, both truncated | en09, acknowledging a proposed change neither accepts nor rejects it | ru05, three places until Wednesday depend on the application |
| Ordinary, both valid | en10, a train delay of eight minutes | ru08, qualifying for the final differs from winning it |

The [dispatch manifest](design.json) specifies every cell in execution order. Locale alternates between case blocks and model alternates within each block. Each model goes first three times and each cap goes first three times. For each model, the lower cap precedes the higher on three cases. Each model/cap combination appears once or twice at each ordinal position within a block.

## Conditions and budget

Read exact model IDs, temperature (0.2), timeout (60,000 ms) and dated prices from [v1 settings](../v1/settings.json). Use the [same system prompt](../v1/prompt.txt), same serialized locale/message/audience/context fields and same output validator as v1. Send a non-streaming chat completion with max_completion_tokens of 640 or 1280. Leave reasoning and sampling defaults identical to v1. The cap includes reasoning. Store the visible content, numeric usage and transport metadata. Exclude hidden reasoning and provider envelope fields. Record one attempt per cell, serially. A timed-out or interrupted attempt stays consumed.

Before freezing the six cases, today's account-wide analytics showed 3,528.66 Neurons. The 24-call reservation is 4,459 Neurons using the UTF-8 byte length of serialized messages plus 256 tokens and the entire output cap, rounded up per call at the configured rates. The resulting projection of 7,987.66 fits below our 9,000 daily ceiling and the documented 10,000 free daily allocation. Recheck account analytics before each request and account conservatively for dispatched work during reporting lag. Stop if the next reservation does not fit, usage cannot be checked, or the provider requires quota or payment. An unobserved pending cell is distinct from a timeout; record interrupted dispatches with unknown outcome separately. Analytics can lag and include concurrent activity.

## Analysis and decision

For each model and cap report schema-valid responses per attempt, finish reasons, observed client latency including timeouts (nearest-rank p95), reported token usage and estimated list-price cost over receipts with observable usage. Use the dated input, cache and output rates and state any assumptions about missing fields. Report receipt coverage. Invoiced cost is unknown.

Count a complete pair when both models return v1-valid final JSON within the deadline. Report the number of complete pairs over six planned cases as well as over cases with both attempts observed. Show the 640-to-1280 transition for each model and pair. Only compare a pair across caps when all four outcomes are observed. Timeouts and invalid JSON are observed failures. Never impute missing content or usage.

One bilingual AI evaluator screens the valid visible answers against the original case anchors without model or cap labels. Mark unsupported certainty, an ungrounded reading or a changed fact/commitment as material. A usable pair has two on-time, schema-valid answers and no material finding in either. Keep distinct counts for structural and usable pairs. Illustrate at least one recovered answer if available. Screen ordinary controls for regressions even if both caps return valid JSON.

A positive signal for fresh-case testing requires an incomplete-to-usable hard pair in each locale, no loss of a complete hard pair or a previously usable hard pair, two ordinary cases that remain complete, and no material defect in a newly complete pair. Any incomplete four-cell comparison leaves the overall signal inconclusive. Otherwise report which conditions passed and which failed. One draw on six previously seen cases cannot select a model, establish a general effect or validate a production configuration. A later selected setting requires new cases.
