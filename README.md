# Emoji Intelligence

An emoji can change how a short message lands. Emoji Intelligence is a planned public web app for people who want to check how a message might sound before sending it. The product brief calls for four modes and access without a required account.

## Run Emoji Explorer locally

With Node.js 24 and npm, build the React interface and start the local Worker:

```sh
npm ci
npm run dev -- --port 8787
```

Open [Emoji Explorer on localhost](http://127.0.0.1:8787). Search for `beacon` and choose **lighthouse** from the two results. Its CLDR name and keywords appear alongside a separately written usage note. Try the upside-down face for another note, or **police car light** for a catalog-only entry. An unmatched query shows an empty state. Clearing the field returns to the examples without loading the full catalog.

The browser uses English catalog fields. The HTTP API also accepts `locale=ru`. Both use the bundled release data and make zero model calls. Restart the command after editing the frontend to build and serve the updated assets.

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

Vitest exercises the parser in Node.js and local workerd, and the catalog API in workerd. Playwright builds the frontend, starts its own local Worker on port 8789 and drives the demo in Chromium. The [detail focus tests](e2e/detail-focus.e2e.ts) and [lighthouse rendering test](e2e/lighthouse.e2e.ts) also run in WebKit. The rendering test compares screenshots of the rendered character with the same area after hiding its ink. To run only this regression, use `npm run test:browser -- lighthouse`. The WebKit project accepts `WEBKIT_EXECUTABLE_PATH` to repeat the check with a specific Playwright WebKit build.

## Project documents

- [Product specification](docs/specification.md) — the four modes, the first demo and its acceptance criteria.
- [Engineering decisions](docs/decisions.md) — the planned stack, the boundary between code and model, and the first technical choice.
- [Current status](docs/status.md) — what has been verified and what comes next.
- [AI development journal](docs/ai/prompt-journal.md) — requests, decisions and checks recorded during development.
