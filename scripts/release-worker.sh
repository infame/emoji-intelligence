#!/usr/bin/env bash
set -euo pipefail
: "${CLOUDFLARE_API_TOKEN:?Missing production token}" "${CLOUDFLARE_ACCOUNT_ID:?Missing production account}"
umask 077
dir=$(mktemp -d)
trap 'rm -rf "$dir"' EXIT
wrangler=./node_modules/.bin/wrangler
node scripts/release-checks.mjs config wrangler.jsonc
node --input-type=module - "$dir/key.json" <<'JS'
import { writeFileSync } from "node:fs";
const key = process.env.EMOJI_PROXY_KEY;
if (!/^[a-f0-9]{64}$/.test(key ?? "")) throw Error("Expected a 32-byte lowercase hex proxy key.");
writeFileSync(process.argv[2], JSON.stringify({ EMOJI_PROXY_KEY: key }), { flag: "wx", mode: 0o600 });
JS
unset EMOJI_PROXY_KEY

# Record both sides of the change without putting binding details in the Actions log.
snapshot() {
  "$wrangler" deployments status --env public --json >"$dir/status.json" || return 1
  local version
  version=$(node scripts/release-checks.mjs active "$dir/status.json") || return 1
  "$wrangler" versions view "$version" --env public --json >"$dir/$1.json" || return 1
  node scripts/release-checks.mjs bindings "$dir/$1.json" "$1" "$version" || return 1
  printf '%s\n' "$version"
}

previous=$(snapshot before)
printf 'Reviewed commit `%s` · previous Worker version `%s`\n\n' "$GITHUB_SHA" "$previous" >>"$GITHUB_STEP_SUMMARY"
node scripts/release-proof.mjs "$dir/key.json" "$dir/before.json"
main=$(gh api "repos/$GITHUB_REPOSITORY/git/ref/heads/main" --jq .object.sha)
[[ "$main" == "$GITHUB_SHA" && "$(git rev-parse HEAD)" == "$GITHUB_SHA" ]] || {
  echo "Main or checkout changed. Review the current main SHA before dispatching again." >&2
  exit 1
}
WRANGLER_OUTPUT_FILE_PATH="$dir/receipt.jsonl" "$wrangler" deploy --env public --keep-vars --secrets-file "$dir/key.json" --message "Release $GITHUB_SHA"
uploaded=$(node scripts/release-checks.mjs receipt "$dir/receipt.jsonl")
printf 'Uploaded Worker version `%s`\n\n' "$uploaded" >>"$GITHUB_STEP_SUMMARY"
current=$(snapshot after)
[[ "$uploaded" == "$current" ]] || { echo "Uploaded version is not serving 100% of traffic." >&2; exit 1; }
node scripts/release-checks.mjs compare "$dir/before.json" "$dir/after.json"
echo 'Active at 100%. Budget namespace and binding definitions verified.' >>"$GITHUB_STEP_SUMMARY"
node scripts/release-proof.mjs "$dir/key.json"
echo 'Proxy key verified with a signed rules-based Checker request.' >>"$GITHUB_STEP_SUMMARY"
