# Release check for Composer and Tone Simulator

This small, standalone check asks whether either candidate can serve a limited public demo in each mode. Previous experiments covered Context Checker. Composer must preserve the writer's facts while varying style and emoji density. Tone Simulator must connect a plausible reading to a cue and the chosen audience, leaving private intent uncertain.

Freeze the eight synthetic inputs in `cases.json` before any provider call. Each mode has two English and two Russian inputs. Both models receive the same mode prompt and input as the production adapter would send. Record the adapter version, model IDs, generation settings and dispatch order before collection. Run once per cell without retries. Use only the existing free allowance and leave room for the ongoing independent prompt-length experiment. If the whole block cannot fit, defer it; a partial block cannot qualify a model. No real user messages enter this dataset.

## Grading

Hide model identity and usage before grading. The evaluator receives the case, its anchors and the visible output. For Composer, check that a visitor could use the variant, that it respects the selected style and density, and that removing any added emoji does not change the facts or commitments. For Tone, check for an observable cue, a plausible reading for the specified reader, and uncertainty wherever intent is ambiguous. Reject invented facts, agreements, promises or private motives as material errors. Count a timeout, invalid schema, blank answer or linguistically unusable answer as a failed case.

For a given mode, a candidate qualifies for a limited demo only if at least three of its four cases pass, at least one in each language, and no answer contains a material error. Prefer more passing cases, then lower observed latency, then estimated cost. Retain the deterministic mode when no candidate qualifies. This gate supports a scoped demo decision. Four cases per mode cannot estimate population quality. Report each failure and the actual type of evaluator.
