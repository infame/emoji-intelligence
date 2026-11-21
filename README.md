# Emoji Intelligence

[Open the public demo](https://infame.dev/emoji) · [Engineering case study](public/engineering/index.html)

Emoji Intelligence helps writers look up an emoji, try it in a message and see how different readers might interpret it. All four modes work without an account.

| Mode | Try it | What to look for |
| --- | --- | --- |
| [Explorer](https://emoji-intelligence.emoji-intelligence.workers.dev/) | Search for `beacon` and open **lighthouse**. | The catalog lists the standard name and keywords. A separate usage note gives a conversational example. |
| [Context Checker](https://emoji-intelligence.emoji-intelligence.workers.dev/?mode=checker) | Choose **Use example**, then **Check context**. | The original Friday-release message keeps its highlighted smile. Compare it with the suggested wording. |
| [Composer](https://emoji-intelligence.emoji-intelligence.workers.dev/?mode=composer) | Enter “Bring two folders to Room 17 after nine.” Choose **Professional** and **Minimal**, then **Compose variants**. | Both variants keep the room, time and number of folders. Copy either one. |
| [Tone Simulator](https://emoji-intelligence.emoji-intelligence.workers.dev/?mode=tone) | Select **Client**, choose **Use example**, then **Simulate tone**. Repeat with **Friend**. | Each result offers a possible reading for the selected audience and identifies its source. |

Checker and Composer use rules. Tone can call Qwen on Cloudflare Workers AI and shows rule-based suggestions when the model is unavailable or the demo has reserved its daily allowance of 1,000 Neurons. Submitting a draft to a model-enabled mode sends it to Workers AI. The draft stays in browser memory when you switch tools, and the application does not write it to server storage. [Model release results](eval/demo-modes/report.md)

## Run the demo locally

With Node.js 24 and npm, build the React interface and start the local Worker:

```sh
npm ci
npm run dev -- --port 8787
```

Open [Emoji Explorer on localhost](http://127.0.0.1:8787). Search for `beacon` and choose **lighthouse** from the two results. Its CLDR name and keywords appear alongside a separately written usage note. Try the upside-down face for another note, or **police car light** for a catalog-only entry. An unmatched query shows an empty state. Clearing the field returns to the examples without loading the full catalog.

The browser uses English catalog fields. The HTTP API also accepts `locale=ru`. Both use the bundled release data and make zero model calls. Restart the command after editing the frontend to build and serve the updated assets.

In any writing tool, type a message, paste one, or use **Add emoji** to insert a symbol at the cursor. Press **Enter** to submit and **Shift+Enter** to add a line. A single emoji is enough to try all three tools. Over-limit drafts stay in the editor so you can shorten them before sending.

The default local configuration uses rules for all three writing tools.

## Try the HTTP API

In a second terminal with `curl` and `jq`, find the lighthouse and open the matching entry. The keyword also matches another entry, so select the lighthouse from the results.

```sh
id=$(curl -fsS 'http://127.0.0.1:8787/api/emojis?q=beacon&locale=en' | jq -er '.items[] | select(.name == "lighthouse") | .id') && printf '%s\n' "$id"
curl -fsS "http://127.0.0.1:8787/api/emojis/$id?locale=en" | jq '{id, name, keywords}'
```

The first command prints `1f6d9`. The second displays the English short name and its nine keywords. The JSON response also includes the canonical emoji.

## Run the checks

```sh
npm run typecheck
npm test
npm run test:workers
npx playwright install chromium webkit
npm run test:browser
```

Vitest exercises the parser in Node.js and local workerd, and the catalog API in workerd. Playwright builds the frontend, starts its own local Worker on port 8789 and drives the demo in Chromium. The [detail focus tests](e2e/detail-focus.e2e.ts), [lighthouse rendering test](e2e/lighthouse.e2e.ts), and emoji input and clipboard tests also run in WebKit. The rendering test compares screenshots of the rendered character with the same area after hiding its ink. To run only this regression, use `npm run test:browser -- lighthouse`. The WebKit project accepts `WEBKIT_EXECUTABLE_PATH` to repeat the check with a specific Playwright WebKit build.

## Project documents

- [Case study evidence](eval/demo-modes/report.md) — the preregistered release criteria, raw responses and blind ratings behind the [engineering page](public/engineering/index.html).
- [Budget implementation](src/analysis-budget.ts) and [Worker tests](test/analysis.worker.test.ts) — how concurrent requests share the public allowance.
- [Product specification](docs/specification.md) — the four modes, the first demo and its acceptance criteria.
- [Engineering decisions](docs/decisions.md) — the planned stack, the boundary between code and model, and the first technical choice.
- [Current status](docs/status.md) — what has been verified and what comes next.
- [AI development journal](docs/ai/prompt-journal.md) — requests, decisions and checks recorded during development.

See the [release and monitoring guide](docs/release.md) for pull-request checks, manual deployment, version verification and Worker logs.
