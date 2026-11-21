#!/usr/bin/env bash
set -euo pipefail
: "${CLOUDFLARE_API_TOKEN:?Missing production token}" "${CLOUDFLARE_ACCOUNT_ID:?Missing production account}"
umask 077
dir=$(mktemp -d)
trap 'rm -rf "$dir"' EXIT
wrangler=./node_modules/.bin/wrangler
node scripts/release-checks.mjs config wrangler.jsonc
node scripts/release-checks.mjs portfolio-key

# Record both sides of the change without putting binding details in the Actions log.
snapshot() {
  "$wrangler" deployments status --env public --json >"$dir/status.json" || return 1
  local version
  version=$(node scripts/release-checks.mjs active "$dir/status.json") || return 1
  "$wrangler" versions view "$version" --env public --json >"$dir/$1.json" || return 1
  node scripts/release-checks.mjs bindings "$dir/$1.json" "$version" || return 1
  printf '%s\n' "$version"
}

previous=$(snapshot before)
printf 'Reviewed commit `%s` · previous Worker version `%s`\n\n' "$GITHUB_SHA" "$previous" >>"$GITHUB_STEP_SUMMARY"
main=$(gh api "repos/$GITHUB_REPOSITORY/git/ref/heads/main" --jq .object.sha)
[[ "$main" == "$GITHUB_SHA" && "$(git rev-parse HEAD)" == "$GITHUB_SHA" ]] || {
  echo "Main or checkout changed. Review the current main SHA before dispatching again." >&2
  exit 1
}
WRANGLER_OUTPUT_FILE_PATH="$dir/receipt.jsonl" "$wrangler" deploy --env public --keep-vars --message "Release $GITHUB_SHA"
uploaded=$(node scripts/release-checks.mjs receipt "$dir/receipt.jsonl")
printf 'Uploaded Worker version `%s`\n\n' "$uploaded" >>"$GITHUB_STEP_SUMMARY"
current=$(snapshot after)
[[ "$uploaded" == "$current" ]] || { echo "Uploaded version is not serving 100% of traffic." >&2; exit 1; }
node scripts/release-checks.mjs compare "$dir/before.json" "$dir/after.json"
echo 'Active at 100%. Budget namespace and binding definitions verified.' >>"$GITHUB_STEP_SUMMARY"
