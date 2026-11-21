# Releasing the public Worker

Pull requests run **Checks / verify** on Node 24.14.0. It installs the lockfile, checks types, runs unit tests, builds the frontend, exercises the local Worker and runs the configured Chromium and WebKit suites. Evaluation tests and summaries read committed evidence. The last step compiles the public configuration with Wrangler in dry-run mode. These checks use local bindings and injected providers. Merging a PR does not release it.

## Before the first manual release

1. In GitHub Settings > Environments, create **production**. Restrict deployments to the **main branch** only (branch rule, no tag rule). Configure a required reviewer if available. Keep the release token at environment scope so a modified workflow on another branch cannot use it. See [GitHub environment protection](https://docs.github.com/en/actions/how-tos/deploy/configure-and-manage-deployments/manage-environments).
2. Set the environment secret `CLOUDFLARE_API_TOKEN` and environment variable `CLOUDFLARE_ACCOUNT_ID`. Use a deploy token for the existing Worker in its account, with access to inspect Worker versions and deploy the script, assets and bindings. Scope Workers Editor to this Worker where supported. This workers.dev release needs no DNS or billing access. The GitHub token only reads repository contents. See [Workers permissions](https://developers.cloudflare.com/workers/authorization/workers/) and [Wrangler in GitHub Actions](https://developers.cloudflare.com/workers/ci-cd/external-cicd/github-actions/).
3. Keep automatic deployments for this repository disabled. After the final release changes merge, review the full 40-character SHA at the tip of main and the public configuration in [wrangler.jsonc](../wrangler.jsonc).

## Provision the portfolio signing key

The portfolio operator generates an Ed25519 pair and stages the single-line base64 PKCS#8 DER private key as `EMOJI_PROXY_PRIVATE_KEY` in Fly secret storage. The operator's provisioning command prints only the 32-byte raw public key as 64 lowercase hex characters. Place that value in [the reviewed Worker configuration](../src/proxy-public-key.ts). The release requires a configured public key. GitHub Actions and Cloudflare need only their existing deployment credentials.

The public key is compiled into the Worker. Before and after upload, the release script verifies exactly the existing five bindings, including the budget namespace, the Tone model and the 1,000-Neuron allowance. Release the Worker first and run its direct smoke checks. Activate the tested portfolio image next. Send a synthetic Checker request through `/emoji/api/analyze` and require HTTP 200, `source: rules`, the expected original and variants, and `X-Emoji-Proxy-Verified: v2`. Only a verified signature produces that acknowledgement. This check exercises both ends without invoking Workers AI. Missing or mismatched keys leave mounted analysis on labeled rules. Key rotation requires a coordinated update of the Fly signer and reviewed Worker public key.

For the first rollout, retain the previous Fly image and Worker version `5f45d1ff-c248-4eb8-888b-0b6ab687317a`. Restore the previous Fly image first, then, if needed, roll the Worker back to the recorded version with `npx --no-install wrangler rollback 5f45d1ff-c248-4eb8-888b-0b6ab687317a --env public`. Verify one active version at 100%, the original five bindings including the same namespace, the direct smoke checks and the portfolio's previous routes. Later releases use the actual previous version in the Actions summary. Preserve the budget storage throughout. [Cloudflare rollback behavior](https://developers.cloudflare.com/workers/versions-and-deployments/rollbacks/)

## Release and verify

In Actions > **Release public Worker** > **Run workflow**, select **main** and enter that SHA. The workflow validates the same revision with the PR checks, waits for configured environment approval, rebuilds the assets and confirms the current main tip immediately before deployment. Releases run one at a time.

The target is `emoji-intelligence` in Wrangler's **public** environment. The release requires one active version serving 100% of traffic. It checks the AI binding, Tone-only mode, selected model, the 1,000-Neuron daily limit and the budget Durable Object. After deploy it compares the bindings, including the budget namespace, and matches Wrangler's upload receipt to the version serving traffic.

The Actions run summary records the Git SHA, previous and uploaded Worker version IDs, traffic verification and each successful HTTPS check:

- The homepage references the JavaScript entry from this build and both return HTTP 200.
- Context Checker preserves “Please reply with” followed by U+1F642 and returns no variants.
- It preserves “Okay” followed by U+1F642 and returns the single variant “Okay”.
- The same Checker request with a deliberately invalid signature returns the rules result without a verification acknowledgement.

All three POSTs must return HTTP 200 and `source: rules`. Only Checker is exercised. To rehearse these requests against a local build, start `npm run dev -- --ip 127.0.0.1 --port 8787` and run `node scripts/release-smoke.mjs http://127.0.0.1:8787` in another terminal.

If validation or the main-tip check fails, correct the failing check and review the current main SHA before a new dispatch. If the upload started, inspect the active deployment in Cloudflare and compare its ID with the run summary before taking action. A failing smoke check can leave the uploaded version serving traffic. Use the previous version ID to identify the last deployment when deciding whether to roll back.

## Monitor Worker requests

Open Workers & Pages > emoji-intelligence > Observability > Logs. Filter custom events by `event = worker_request`. Group by `route` and `status` to locate failures. Compare the 95th percentile of `durationMs` for the same route across releases. A static asset served directly by Cloudflare does not produce this Worker event.

Tone can fall back to a usable rules response with HTTP 200. Filter by `mode = tone`, group by `fallback`, and compare counts to total Tone requests in the same window. `none` means no fallback was recorded. Check HTTP status separately. A client hitting `rate` can try again in the next minute. When the daily reservation limit is reached, `budget` keeps Tone on rules until the next UTC day. If it persists, check the limit and reservation size. `configuration` and `budget_error` identify configuration or budget-service problems. `timeout`, `provider_error`, `length` and `invalid_output` distinguish model request and response failures.

The application emits only the fixed event name, route category, status, duration, validated mode, source and fallback category. Unknown paths share one category. Cloudflare invocation logs and traces are disabled in the public configuration, and query strings are redacted. Cloudflare can attach platform metadata to custom events. This privacy boundary applies to application fields. [Workers Logs](https://developers.cloudflare.com/workers/observability/logs/workers-logs/)
