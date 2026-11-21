# Does a separate whole-message reading help?

On twelve fresh synthetic messages, a bilingual evaluator preferred the new result on six and judged six ties. Four gains were in English and two in Russian. The new section added no clear value to the three completed model answers in this sample. We kept the existing audience prompt and added the local reading to Tone.

| Matched comparison | Pairs | Added reading preferred | Tie | Previous result preferred |
| --- | ---: | ---: | ---: | ---: |
| Saved Qwen audience answer | 3 | 0 | 3 | 0 |
| Saved Qwen truncation, rendered as rules fallback | 1 | 0 | 1 | 0 |
| Fresh rules, English | 6 | 4 | 2 | 0 |
| Fresh rules, Russian | 6 | 2 | 4 | 0 |

## What the visitor sees

In fresh case `en3`, “Please call right away if the side door is locked,” the earlier rules explain that the call is conditional. The new section quotes “right away if the side door is locked” and explains how urgency and a condition can coexist. It makes no claim that the door is locked. The audience reading below it is identical in both versions.

The Russian conditional case `ru3` shows the limit of this approach. Its new reading recognized the condition but missed the word meaning “immediately.” On `ru6` the local reading left the tone open, missing wording that explicitly removed pressure. Neither case earned a gain.

## Case judgments

| Cases | Judgment | Reason |
| --- | --- | --- |
| t1, t2, t4 | Tie on each | The stored audience answers already handled uncertainty, possible irony or a brief acknowledgment. |
| t3 | Tie | Both adapters received the same truncated receipt. The existing rules already explained the approval condition. |
| en1, ru1 | Added reading | A hedge makes each suggestion tentative without implying a decision. |
| en2, ru2 | Added reading | A courteous question leaves the timing open. |
| en3 | Added reading | The quoted timing remains attached to its condition. |
| en4, ru4 | Tie | A factual location supports little inference about tone. |
| en5, ru5 | Tie | The earlier result already allowed ambiguity in a short reply. |
| en6 | Added reading | The wording explicitly releases pressure despite mentioning a date. |
| ru3, ru6 | Tie | The condition or the uncertainty was safe, but the extra reading missed a timing cue. |

One bilingual AI agent assessed the pairs against [predefined anchors and criteria](protocol.md). A/B order alternated. Readers could recognize the new version from its headings, and no human preference study was run. There were no material regressions in the scored sample. The unchanged rules for the audience can still frame a colleague's reading in terms of a team even when the message gives little context. These results describe the product presentation on this sample and do not measure a change in model quality.

## Verification

The [replay](replay.mjs) builds both interfaces, submits each case through Chromium, and routes the browser POST to the matching Worker running in local workerd. For the four archived requests it verifies the hash of the outgoing model request and supplies the saved [provider content and finish reason](../demo-modes/run.json). Admission is stubbed for the replay. The twelve fresh messages run on local rules. No network model requests are made.

All 16 pairs preserved the original, emoji occurrences, audience readings, variants, notice and audience source. The new section carried its own rules attribution. Every displayed excerpt matched the original, and both sections carried the selected response language. Separate HTTP and mounted-browser tests cover the two waiting examples, switching languages and audiences, and returning a result without emoji.

Exploratory checks found that reported urgency and questions about urgency could be read as pressure from the writer. They also exposed false urgency in descriptions of the present and negative subjects. The rules now skip reported cues, narrow ambiguous patterns and handle explicit corrections conservatively. A later run of the same scored cases changed only the explanation for `en3`; its judgment remained a gain. Fresh checks confirmed the fixes on neighboring examples. Rechecking the same pairs adds no new independent observations.

With Node 24, Chromium installed for the project's Playwright version, and the baseline Git commit available locally, run from the repository root:

```sh
npm ci
node eval/whole-message-tone/replay.mjs > /tmp/whole-message-tone-pairs.json
```

The command prints the actual before/after result text in balanced order. The final packet SHA-256 was `fafbe0ec5aecfc942eba9be5cfd45182ddcd0ff1ead1ad9f5e025d4369fe107e`. The baseline is `428e75d0c37a2546a1c381873785235f3b974023`. The comparison adds zero inference calls or Neuron reservations. It does not measure live latency or invoiced cost.
