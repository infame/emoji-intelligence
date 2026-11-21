# Product specification

## Who uses it

A writer drafting a chat message, post or email wants to understand how an emoji may affect the reader’s interpretation. A person looking up an unfamiliar emoji can also start with the catalog.

## Planned public product

| Mode | What the user does | What they get |
| --- | --- | --- |
| Emoji Explorer | Look up an emoji. | A catalog entry with its available localized name and keywords. An editorial card adds informal meanings, examples and alternatives when available. |
| Context Checker | Paste a message containing emoji. | The emoji in context, possible ambiguity or sarcasm, and suggestions for keeping or replacing them. |
| Emoji Composer | Supply text, a style (professional, casual, friendly or playful) and an intensity. | A version with emoji that preserves the original meaning. |
| Tone Simulator | Read the overall tone of a message, with or without emoji, and explore a selected audience’s perspective. | A wording-based reading with an excerpt when supported, followed by a possible reading for a colleague, manager, client or friend. |

The owner’s release brief includes all four modes in a public interface without mandatory registration, backed by a tested API, model integration, monitoring and CI/CD. The intended portfolio artifacts are a live demo, an open repository, architecture decisions, a model evaluation report and an engineering case study. Performance, cost and quality claims require measurements.

## First demo · Emoji Explorer

The foundation milestone delivers a working Explorer with a React interface, a Worker, a Unicode parser, catalog lookup and search. As an illustrative acceptance case, search for `🙃` or an indexed keyword, open the matching entry and read its standard name, contextual meaning, example and related emoji. A query with no matches should show an empty result. Both paths should complete with zero AI calls.

Context Checker follows the foundation. Composer and Tone follow the AI integration. Evaluation, release hardening and public deployment complete the plan. The writing tools let visitors select the response language and copy a suggested variant. Composer offers variants by style and density (minimal, moderate or expressive). Rewrites leave the original intact until the writer chooses a variant.

## Second demo · Context Checker

**Synthetic input:** `Another Friday release 🙂`

**One acceptable result:** The smile can suggest that the writer welcomes the release. Paired with “another,” it could also read as weary or sarcastic. If the writer wants a neutral announcement, “Another Friday release” keeps the information and removes that cue. The interface shows the original text alongside the interpretation.

### Checks for the proposed slice

| Input or condition | Observable result |
| --- | --- |
| Submit the Friday example. | The result identifies exactly `🙂`, ties a possible reading to the wording, and offers a change that keeps the Friday release. It leaves the writer’s intent open. |
| Submit `Okay 🙂` with no other context. | A friendly or strained reading is plausible. A neutral alternative is `Okay`. An answer that declares the writer is being sarcastic fails the check. |
| Submit `Thanks 👩🏽‍💻 for the fix 🙂`. | The result identifies exactly two occurrences, in order. The first preserves the skin-tone modifier, joiner and laptop as one sequence. |
| Submit `Thanks for the fix`. | The result reports zero emoji. The backend makes zero model calls. |
| The model times out or returns data outside its schema. | The original text and detected emoji stay visible. The interface reports that interpretation is unavailable and offers another attempt. |

Use deterministic fixtures for recognition and provider failure. For interpretation, allow multiple sensible answers and review whether each preserves the message and supports its reading with context. A schema check alone cannot establish either property. Start with synthetic examples. Any real messages used in evaluation need permission for their intended use.

## Optional backlog

- **Revisit drafts across a session.** Browser history for past analyses, side-by-side result comparison and feedback on a suggestion are follow-up features.

- **Show when an emoji entered the standard.** An Explorer card could show the release version and year for its sequence, such as “Emoji 18.0 · 2026” for lighthouse. Use the age label in the pinned emoji data and the [Unicode release table](https://www.unicode.org/reports/tr51/tr51-31.html#Versioning). For early labels such as E0.6 and E0.7, show the corresponding Unicode Standard release. This item is unscheduled.
- **Revisit font coverage when another emoji fails to render.** The [lighthouse font](decisions.md#rendering-the-lighthouse-as-text) fixes one confirmed WebKit issue with a small download. Maintaining a separate asset for every missing glyph would add work with each release. Compare one shared fallback for newer emoji with smaller subsets grouped by Emoji release. Measure the bytes a visitor downloads and check both a new character and a sequence that a system font might display as separate parts. Use those results to choose coverage.
