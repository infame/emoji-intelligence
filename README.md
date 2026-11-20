# Emoji Intelligence

An emoji can change how a short message lands. Emoji Intelligence is a planned public web app for people who want to check how a message might sound before sending it. The product brief calls for four modes and access without a required account.

**First demo · Emoji Explorer.** Search for 🙃 or a keyword, open the matching entry, and compare its standard name with a possible conversational use. The Worker serves the catalog without a model call. Context Checker follows once the catalog and parser work.

**Project stage.** The [Emoji 18.0 parser](src/emoji-parser.ts) is ready for review. The search interface and catalog API are planned.

To check the parser locally, use Node.js 24 and npm:

```sh
npm ci
npm run typecheck
npm test
npm run test:workers
```

Both test commands exercise the same module entry point. The second runs the suite in local workerd.

- [Product specification](docs/specification.md) — the four modes, the first demo and its acceptance criteria.
- [Engineering decisions](docs/decisions.md) — the planned stack, the boundary between code and model, and the first technical choice.
- [Current status](docs/status.md) — what has been verified and what comes next.
- [AI development journal](docs/ai/prompt-journal.md) — requests, decisions and checks recorded during development.
