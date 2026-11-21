#!/usr/bin/env bash
set -euo pipefail
node --test eval/context-checker/*-checks.mjs eval/context-checker/{completion-budget,prompt-length}/*-checks.mjs eval/demo-modes/*-checks.mjs
node eval/context-checker/compare.mjs summary >/dev/null
for study in completion-budget prompt-length; do
  node "eval/context-checker/$study/runner.mjs" plan
  node "eval/context-checker/$study/analyze.mjs" summary >/dev/null
done
node eval/demo-modes/compare.mjs summary >/dev/null
