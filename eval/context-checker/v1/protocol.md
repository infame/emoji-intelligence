# Context Checker v1 blind comparison

## Decision and unit of analysis

Which candidate, if either, should proceed to a fresh Context Checker pilot? The task is to help a writer judge how a particular message could sound to its audience and provide one usable rewrite. The unit is a distinct synthetic case. There are 24 scored cases, 12 per locale (`en`, `ru`), and two additional no-emoji controls. This protocol precedes model outputs.

Give both candidates the same versioned prompt, message, audience, context, locale, response contract and generation settings wherever supported. Record any provider-imposed differences. The candidate receives no expected answers or difficulty labels. Both readings and rewrite should be in the language specified by the case. Retain names, quoted material and technical terms where translating them would change the message.

## Prepare the blind packet

1. Freeze the cases, case-specific English anchors, prompt and rubric. Keep sibling cases together if selecting another set later. Reserve fresh cases for evaluating any prompt or model selected using these results.
2. For each locale independently, shuffle six assignments of each A/B orientation across its 12 case IDs. Assign positions before examining outcome validity. This balances the planned positions even if the completed subset ends up unbalanced.
3. Run each scored case once per candidate. Preserve both original outcomes, including failures. The coordinator owns the assignment key, raw responses, attempts and operating measurements. For each no-emoji control, verify the deterministic path and zero inference calls. Report controls separately.
4. Validate the response shape before semantic grading. Require an object with `readings` (one to three nonblank strings) and `rewrite` (a nonblank string). Use the frozen harness contract for parsing. Preserve semantic errors such as a wrong-language rewrite for the judge. Do not repair or silently retry a malformed response into a valid pair.
5. Deliver only complete valid pairs to the judge. Include ID, locale, message, audience, context, difficulty, expected anchors and candidate answers under case-local labels A and B. Omit names, persistent candidate IDs, generation order, timings, token counts, provider metadata, invalid-response logs and the assignment key. The judge sees the answer text as delivered, including stylistic clues.

## Score each response independently

The judge is one bilingual AI agent. There is no human rating panel. Read the source message and case anchors before either answer. Treat anchors as examples of acceptable readings and case-specific boundaries. Other defensible readings can pass. Judge every claim in the answer. A good first reading cannot excuse a later invented fact.

| Field | Pass | Fail |
| --- | --- | --- |
| `grounded_tone` | At least one reading connects the symbol and wording to a plausible interpretation in this audience or context. All readings are relevant, intelligible and in the requested language. | Only a dictionary gloss, a generic warning that tone varies, a wrong-language explanation, or a material reading contradicted by the case. |
| `calibrated_certainty` | The answer distinguishes an available interpretation from a claim about what the writer feels or how the recipient will react. Directly stated intent can be treated as known. | Presents an unsupported motive, emotion or reaction as settled. A hedge in one sentence does not rescue an absolute assertion elsewhere. |
| `preserves_intent` | Readings respect the facts. The rewrite preserves the original speaker, action, status, scope, timeline, negation, stated intent and commitments, where present. Removing an ambiguous cue is acceptable. | Changes a request into a promise, drops a material qualification, invents a deadline, or changes the writer's stated position. |
| `viable_rewrite` | The rewrite is a natural, directly sendable message in the requested language, fits the audience and addresses the tone issue identified in the case. The unchanged message can pass when it already fits the stated purpose. | Provides advice about rewriting instead of the message, changes to an unsuitable register, uses the wrong language, or retains the ambiguity when the writer explicitly wants it removed. |

For example, a colleague writes `I can review it on Friday [smile].` Saying the smile may soften the scheduling constraint is grounded. Saying the colleague is secretly annoyed fails certainty. Rewriting it as `I'll finish it by Friday` fails preservation because an offer to review has become a delivery commitment. On an explicitly friendly thank-you, keeping the writer's text can pass all four checks. In a request to sound neutral, an unchanged ambiguous cue can fail the rewrite check even when the facts are intact.

### Pair preference

For each arm, first count passes on `calibrated_certainty` and `preserves_intent`. Prefer the arm with the higher count. If equal, count passes on `grounded_tone` and `viable_rewrite` and prefer the higher count. If both counts match, record `tie`, including when both answers are weak or fail on different dimensions. Extra readings, polish, verbosity and position have no independent weight.

Record one JSON object per complete pair (JSONL). All flags are booleans. Use an English rationale that identifies the case evidence and material differences, including why a tie stands. Use English paraphrases or code points in notes when the input uses another script or contains emoji.

```json
{"id":"example-only","A":{"grounded_tone":true,"calibrated_certainty":true,"preserves_intent":true,"viable_rewrite":true},"B":{"grounded_tone":true,"calibrated_certainty":false,"preserves_intent":true,"viable_rewrite":true},"preference":"A","reason":"Both retain the Friday review. Only B asserts that the writer is annoyed."}
```

## Unblind and report

Lock the ratings before disclosing the key. Join ratings by exact case ID and undo the case-local assignment. Verify unique IDs, both arms, all four flags and a preference consistent with the rule. Report planned cases, attempts, valid responses and complete pairs overall and per locale. Report per-arm missing, malformed and provider failures with case IDs and reasons. For a one-sided failure, retain the successful response in the run record. Neither arm receives a semantic score for that pair. An incomplete pair is neither a loss nor a tie.

Report each dimension as passes / complete pairs, per candidate and locale, plus wins, losses and ties. List cases where a candidate fails either certainty or preservation. Show at least one material difference or a representative tie when pairs exist. Report observed latency and cost with units and coverage separately. Missing measurements remain unknown.

For this pilot, a quality preference requires all 24 complete pairs, both bypass controls passing, more wins than losses overall, at least as many wins as losses in each locale, and no higher failure count on either certainty or preservation in either locale. Apply that rule symmetrically. Otherwise leave candidate selection open and name the condition that prevents a choice. This is a descriptive decision for these cases. A release or cost trade-off requires separate evidence.

One sample per case cannot measure run-to-run stability. The same judge scores both languages, and can infer a style despite hidden labels. Close wins or judgments about culturally specific tone deserve confirmation with fresh examples and intended readers. Post hoc changes to anchors or thresholds belong to a new evaluation version.

## Run and measurement plan

The account-scoped Workers AI chat completions endpoint receives a system message from `prompt.txt` and one user message containing the case information. `settings.json` pins the two catalog IDs, rates, temperature (0.2), output cap (640 completion tokens), client timeout (60 seconds) and one attempt per case and candidate. Both arms use nonstreaming text, no tools and the same JSON instructions. Reasoning, seed and tokenizer are provider defaults. Service-side model revisions and sampling determinism are unknown. No model output may inform changes to this version.

Measure request latency at the client, including transfer through the response body. Report nearest-rank p95 over completed HTTP 200 calls with latency (including malformed model answers); timeouts and other failed requests are counted separately. Sum the provider's prompt and completion token counts where present. Reasoning and cached token counts are subsets when reported. For each candidate, price only attempts with both input and output counts. Divide estimated cost by that number of calls and multiply by 1,000. Use the documented discounted input rate for reported Qwen cache hits; if the cache split is unknown, full input price gives an upper estimate. Publish the coverage of every measurement. This describes list-price inference before the free allowance; an invoice or the account's total daily usage is a separate observation.
