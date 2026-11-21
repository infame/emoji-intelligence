# Public model release check

Only Qwen in Tone Simulator met the [frozen release criteria](protocol.md). It produced three usable answers on four cases, covering English and Russian. The public Worker enables this configuration and reserves at most 1,000 Neurons per UTC day for the app. Context Checker and Composer use their built-in rules. Tone also falls back to labeled rules if the model times out, returns an invalid answer or cannot be called within the app's budget.

## Results by mode

Each row covers four different synthetic messages. Valid answers arrived within 60 seconds, finished normally and passed the public adapter's output checks. One bilingual AI evaluator graded the seven valid responses without model names or transport metadata. Usable answers also passed the semantic screen. Zero material errors in a row with no valid answer means there was nothing to grade.

| Mode | Model | Valid | Usable | Material errors | p95 client time |
| --- | --- | ---: | ---: | ---: | ---: |
| Context Checker | Qwen | 3/4 | 1/4 | 1 | 60.005 s |
| Context Checker | Gemma | 0/4 | 0/4 | 0 | 17.408 s |
| Composer | Qwen | 1/4 | 1/4 | 0 | 46.298 s |
| Composer | Gemma | 0/4 | 0/4 | 0 | 60.002 s |
| Tone Simulator | Qwen | 3/4 | 3/4 | 0 | 25.797 s |
| Tone Simulator | Gemma | 0/4 | 0/4 | 0 | 24.705 s |

On Checker case k3 the answer turned signing after a review into a bilateral agreement. On k2 the readings allowed genuine praise and sarcasm, but the rewrite added explicit gratitude. Composer produced only one contract-valid response across both candidates. In Tone, Qwen passed t1, t2 and t4 and ran out of completion tokens on t3. Four cases per combination support a limited release decision. They do not establish the success rate on public traffic. With four observations, nearest-rank p95 is the slowest attempt.

## Collection and recovery

The [dispatch plan](design.json) reserved 3,086 Neurons. All 24 planned cells received one attempt: seven valid normal stops, fifteen responses truncated at the 640-token cap and two client timeouts. The account usage query returned HTTP 401 after the first nineteen attempts. The runner stopped before sending the next model request. The first nineteen receipts were preserved, including both timeouts. Refreshed authorization restored access to analytics. The remaining five calls reserved 745 Neurons, with a combined projection of 7,790.60 under the 9,000 ceiling. All nineteen earlier slot records stayed identical on resume.

The 22 provider receipts with usage imply an estimated $0.0205122 at the frozen list rates before the free allowance. Usage for the two timeouts and the invoiced amount are unknown. The public app's reservation counter and the account-wide accounting used for this experiment are separate.

## Public verification

After deployment, an anonymous Chromium visitor selected Tone Simulator, entered a new English message about sending diagrams after approval and received HTTP 200 with `source: "model"` after 12.36 seconds. The browser displayed the result, and the API returned the original message unchanged. This observation verifies the real Worker binding and public path. It is separate from the twelve preselected evaluation cases.

## Reproduce offline

From the repository root, compare the frozen design, reproduce the result table, and run the two regression checks:

```sh
node eval/demo-modes/plan.mjs | cmp - eval/demo-modes/design.json
node eval/demo-modes/compare.mjs summary
node --test eval/demo-modes/compare-checks.mjs
```

The [receipts](run.json), [blind ratings](grades.json) and [case anchors](cases.json) are committed. The receipts do not contain credentials or hidden reasoning.
