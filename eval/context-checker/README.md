# Context Checker model comparison

This standalone experiment compares two Workers AI candidates on synthetic messages. Start with the [report](report.md) and the [frozen comparison procedure](v1/protocol.md). Node.js 24 runs the harness, using the same local Emoji 18.0 parser as the app. The only external calls made by the experiment are explicit live inference requests.

## Inspect the plan offline

From the repository root:

```sh
node eval/context-checker/runner.mjs dry-run
node --test eval/context-checker/*-checks.mjs
```

The dry run validates the cases and identifies the two controls locally. [Cases and English scoring anchors](v1/cases.json), [prompt](v1/prompt.txt), [settings](v1/settings.json) and [rubric](v1/protocol.md) were fixed before inference. Only locale, message, audience and context from each row enter the user message. JSON Unicode escapes preserve the original localized inputs and outputs when decoded.

## Collect an independent run

Use a new local output directory for a new experiment. Each run needs an authorized account with Workers AI access and a verified free allowance. The provider resets the shared allowance at 00:00 UTC. On a paid account, confirm unused free allowance and account for other callers before dispatch. The local reservation cannot see concurrent account usage. No paid quota change is part of this experiment.

Set `CLOUDFLARE_ACCOUNT_ID` and `CLOUDFLARE_API_TOKEN` in the process environment. An existing authorized Wrangler session can supply both in memory, for example with command substitution using `wrangler whoami --json` for the chosen account and `wrangler auth token --json` for the token. Do not enable shell tracing or write credentials into the results directory.

```sh
run_dir="$(mktemp -d)"
node eval/context-checker/compare.mjs assign "$run_dir"
node eval/context-checker/runner.mjs live --out "$run_dir" --available-neurons "$AVAILABLE_NEURONS"
```

Set `AVAILABLE_NEURONS` to the current remaining free allocation before running the command. The runner reserves the worst-case output charge and estimates an input bound from UTF-8 bytes plus a template allowance. It limits this version to 9,500 Neurons. Each slot is recorded before dispatch. On an interruption, reuse the same directory and the updated free balance. An in-flight slot has unknown delivery and is never retried. If a process dies holding the lock, verify that the PID in `.run.lock` is no longer the writer before removing the stale lock. `--limit N` stops after at most N new requests. The runner stops after a transport or HTTP error; inspect its status before deciding whether to resume the remaining slots. Run fingerprints protect against accidental changes to inputs, runner or parser.

## Score and reproduce the report

Generate the judge's packet from the coordinator's run. Provide the judge with the packet and rubric only. Exclude the orientation key, request ledger and operating metrics. Save one independently graded JSON line per complete pair as `grades.jsonl`, then lock the ratings and the packet hash before computing model-level comparisons.

```sh
node eval/context-checker/compare.mjs packet "$run_dir" > "$run_dir/blind-packet.json"
node eval/context-checker/compare.mjs packet-hash "$run_dir" > "$run_dir/graded-packet.sha256"
node eval/context-checker/compare.mjs summary "$run_dir"
```

The summary checks pair IDs, dimensions and preference consistency. It preserves incomplete attempts in the operational denominator. Unknown counters appear as `null`. Only the observed provider tokens enter cost estimates. For the recorded study, use `eval/context-checker/results/v1` in place of the temporary directory.
