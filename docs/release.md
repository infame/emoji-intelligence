# Releasing the public Worker

Pull requests run **Checks / verify** on Node 24.14.0. It installs the lockfile, checks types, runs unit tests, builds the frontend, exercises the local Worker and runs the configured Chromium and WebKit suites. Evaluation tests and summaries read committed evidence. The last step compiles the public configuration with Wrangler in dry-run mode. These checks use local bindings and injected providers. Merging a PR does not release it.

## Before the first manual release

1. In GitHub Settings > Environments, create **production**. Restrict deployments to the **main branch** only (branch rule, no tag rule). Configure a required reviewer if available. Keep the release token at environment scope so a modified workflow on another branch cannot use it. See [GitHub environment protection](https://docs.github.com/en/actions/how-tos/deploy/configure-and-manage-deployments/manage-environments).
2. Set the environment secret `CLOUDFLARE_API_TOKEN` and environment variable `CLOUDFLARE_ACCOUNT_ID`. Use a deploy token for the existing Worker in its account, with access to inspect Worker versions and deploy the script, assets and bindings. Scope Workers Editor to this Worker where supported. This workers.dev release needs no DNS or billing access. The GitHub token only reads repository contents. See [Workers permissions](https://developers.cloudflare.com/workers/authorization/workers/) and [Wrangler in GitHub Actions](https://developers.cloudflare.com/workers/ci-cd/external-cicd/github-actions/).
3. Keep automatic deployments for this repository disabled. After the final release changes merge, review the full 40-character SHA at the tip of main and the public configuration in [wrangler.jsonc](../wrangler.jsonc).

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
