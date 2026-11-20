# Emoji Intelligence

An emoji can change how a short message lands. Emoji Intelligence is a planned public web app for people who want to check how a message might sound before sending it. The product brief calls for four modes and access without a required account.

**First demo · Emoji Explorer.** Search for 🙃 or a keyword, open the matching entry, and compare its standard name with a possible conversational use. The Worker serves the catalog without a model call. Context Checker follows once the catalog and parser work.

**Available locally.** The Worker serves the bundled catalog in both supported locales. You can search by emoji, localized name or keyword, then open a result by ID. The browser interface is planned.

With Node.js 24 and npm, start the Worker:

```sh
npm ci
npm run dev -- --port 8787
```

In a second terminal with `curl` and `jq`, find the lighthouse and open the matching entry. The keyword also matches another entry, so select the lighthouse from the results.

```sh
id=$(curl -fsS 'http://127.0.0.1:8787/api/emojis?q=beacon&locale=en' | jq -er '.items[] | select(.name == "lighthouse") | .id') && printf '%s\n' "$id"
curl -fsS "http://127.0.0.1:8787/api/emojis/$id?locale=en" | jq '{id, name, keywords}'
```

The first command prints `1f6d9`. The second displays the English short name and its nine keywords. The JSON response also includes the canonical emoji.

**Tests.** Run `npm run typecheck`, `npm test` for the parser's Node.js tests, and `npm run test:workers` for the parser and HTTP contract tests in local workerd.

- [Product specification](docs/specification.md) — the four modes, the first demo and its acceptance criteria.
- [Engineering decisions](docs/decisions.md) — the planned stack, the boundary between code and model, and the first technical choice.
- [Current status](docs/status.md) — what has been verified and what comes next.
- [AI development journal](docs/ai/prompt-journal.md) — requests, decisions and checks recorded during development.
