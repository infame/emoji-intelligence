# Releasing the public Worker

Pull requests run **Checks / verify** on Node 24.14.0. It installs the lockfile, checks types, runs unit tests, builds the frontend, exercises the local Worker and runs the configured Chromium and WebKit suites. Evaluation tests and summaries read committed evidence. The last step compiles the public configuration with Wrangler in dry-run mode. These checks use local bindings and injected providers. Merging a PR does not release it.

## Before the first manual release

1. In GitHub Settings > Environments, create **production**. Restrict deployments to the **main branch** only (branch rule, no tag rule). Configure a required reviewer if available. Keep the release token at environment scope so a modified workflow on another branch cannot use it. See [GitHub environment protection](https://docs.github.com/en/actions/how-tos/deploy/configure-and-manage-deployments/manage-environments).
2. Set the environment secret `CLOUDFLARE_API_TOKEN` and environment variable `CLOUDFLARE_ACCOUNT_ID`. Use a deploy token for the existing Worker in its account, with access to inspect Worker versions and deploy the script, assets and bindings. Scope Workers Editor to this Worker where supported. This workers.dev release needs no DNS or billing access. The GitHub token only reads repository contents. See [Workers permissions](https://developers.cloudflare.com/workers/authorization/workers/) and [Wrangler in GitHub Actions](https://developers.cloudflare.com/workers/ci-cd/external-cicd/github-actions/).
3. Keep automatic deployments for this repository disabled. After the final release changes merge, review the full 40-character SHA at the tip of main and the public configuration in [wrangler.jsonc](../wrangler.jsonc).

## Provision the portfolio signing key

Generate 32 random bytes once (for example, run `openssl rand -hex 32 > "$proxy_key_file"` with `umask 077` and a new private file). Store the resulting 64 lowercase hexadecimal characters in a credential manager. The release job reads it from the GitHub `production` environment secret `EMOJI_PROXY_KEY`. For example, with a private file containing the single key and shell tracing disabled:

```sh
tr -d '\n' < "$proxy_key_file" | gh secret set EMOJI_PROXY_KEY --repo infame/emoji-intelligence --env production
```

On the first release the active Worker must be version `5f45d1ff-c248-4eb8-888b-0b6ab687317a`, at 100%, with exactly its five verified bindings. The release uploads the secret and the code in the same Wrangler deploy using a temporary, owner-only JSON file. A separate `wrangler secret put` would create a different starting version. The new version must have the same five binding definitions (including the Durable Object namespace), plus exactly one `secret_text` binding named `EMOJI_PROXY_KEY`. Both Worker versions use the same budget object and stored reservations. Subsequent releases verify all six bindings and check that the existing Worker acknowledges the configured key before uploading. A key mismatch requires a coordinated rotation. [Wrangler deploy options](https://developers.cloudflare.com/workers/wrangler/commands/workers/#deploy)

After upload, the release sends a signed synthetic Checker request. It must receive `X-Emoji-Proxy-Verified: v1`, `source: rules`, the original text and its expected neutral variant. This verifies the key without invoking Workers AI. Only after the signed and direct smoke checks succeed should the portfolio operator stage the same key on Fly and deploy the reviewed image. [Fly secrets](https://fly.io/docs/apps/secrets/)

For the first rollout, retain the previous Fly image and Worker version above. Restore the previous Fly image first, then, if needed, roll the Worker back to the recorded version with `npx --no-install wrangler rollback 5f45d1ff-c248-4eb8-888b-0b6ab687317a --env public`. Verify one active version at 100%, the original five bindings including the same namespace, the direct smoke checks and the portfolio's previous routes. Later releases use the actual previous version in the Actions summary. Preserve the budget storage throughout. [Cloudflare rollback behavior](https://developers.cloudflare.com/workers/versions-and-deployments/rollbacks/)

## Release and verify

In Actions > **Release public Worker** > **Run workflow**, select **main** and enter that SHA. The workflow validates the same revision with the PR checks, waits for configured environment approval, rebuilds the assets and confirms the current main tip immediately before deployment. Releases run one at a time.

The target is `emoji-intelligence` in Wrangler's **public** environment. The release requires one active version serving 100% of traffic. It checks the AI binding, Tone-only mode, selected model, the 1,000-Neuron daily limit and the budget Durable Object. After deploy it compares the bindings, including the budget namespace, and matches Wrangler's upload receipt to the version serving traffic.

The Actions run summary records the Git SHA, previous and uploaded Worker version IDs, traffic verification and each successful HTTPS check:

- The homepage references the JavaScript entry from this build and both return HTTP 200.
- Context Checker preserves “Please reply with” followed by U+1F642 and returns no variants.
- It preserves “Okay” followed by U+1F642 and returns the single variant “Okay”.

Both POSTs must return HTTP 200 and `source: rules`. Only Checker is exercised. To rehearse these requests against a local build, start `npm run dev -- --ip 127.0.0.1 --port 8787` and run `node scripts/release-smoke.mjs http://127.0.0.1:8787` in another terminal.

If validation or the main-tip check fails, correct the failing check and review the current main SHA before a new dispatch. If the upload started, inspect the active deployment in Cloudflare and compare its ID with the run summary before taking action. A failing smoke check can leave the uploaded version serving traffic. Use the previous version ID to identify the last deployment when deciding whether to roll back.

## Monitor Worker requests

Open Workers & Pages > emoji-intelligence > Observability > Logs. Filter custom events by `event = worker_request`. Group by `route` and `status` to locate failures. Compare the 95th percentile of `durationMs` for the same route across releases. A static asset served directly by Cloudflare does not produce this Worker event.

Tone can fall back to a usable rules response with HTTP 200. Filter by `mode = tone`, group by `fallback`, and compare counts to total Tone requests in the same window. `none` means no fallback was recorded. Check HTTP status separately. A client hitting `rate` can try again in the next minute. When the daily reservation limit is reached, `budget` keeps Tone on rules until the next UTC day. If it persists, check the limit and reservation size. `configuration` and `budget_error` identify configuration or budget-service problems. `timeout`, `provider_error`, `length` and `invalid_output` distinguish model request and response failures.

The application emits only the fixed event name, route category, status, duration, validated mode, source and fallback category. Unknown paths share one category. Cloudflare invocation logs and traces are disabled in the public configuration, and query strings are redacted. Cloudflare can attach platform metadata to custom events. This privacy boundary applies to application fields. [Workers Logs](https://developers.cloudflare.com/workers/observability/logs/workers-logs/)
