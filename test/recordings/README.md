# Recordings

Event logs that detector tests run against (`CLAUDE.md`: a new detector needs a
recording that triggers it and one that does not). Keep both kinds: the scripted ones
pin harness behaviour, the real ones keep detectors honest about what personas say.

## Real (`real-*`)

Copied unchanged from persona runs with Claude on 2026-11-16 (PLAN.md 4.9, 4.10 and the
first Haiku run). Only `events.jsonl`; screenshots stay in `runs/`.

| Recording | Model | Persona | Zoo defects | Ends | Signals |
|---|---|---|---|---|---|
| `real-clean-asha` | Opus 5.5 | asha | none | done | none |
| `real-below-fold-rush` | Opus 5.5 | rush | below-fold-submit | done | expectation mismatch |
| `real-jargon-label-asha` | Opus 5.5 | asha | jargon-label | gave up | unknown term, backtrack, dead click, expectation mismatch, gave up |
| `real-slow-endpoint-signal` | Opus 5.5 | signal | slow-endpoint | done | slow load |
| `real-haiku-clean-signal` | Haiku 5.5 | signal | none | done | false positives from a mis-tap: expectation mismatch, backtrack, small tap target |

## Scripted

Made by `scripts/record-fixtures.ts`: a real browser drives the real zoo through
`runOnce`, so every harness measurement (change reports, element sizes, errors, timings)
is genuine, but the persona's side (thoughts, `expectation_met`, `unknown_terms`,
`give_up`) is scripted to what a persona plausibly says at that step. No model was
called. They cover defects the real runs have not yet hit.

| Recording | Persona | Zoo defects | Ends |
|---|---|---|---|
| `clean-rush` | rush | none | done |
| `clean-signal` | signal | none | done |
| `dead-button-rush` | rush | dead-button | gave up |
| `slow-endpoint-signal` | signal | slow-endpoint | done |
| `silent-form-error-rush` | rush | silent-form-error | gave up |
| `tiny-tap-target-signal` | signal | tiny-tap-target | done |
| `tiny-tap-target-rush` | rush | tiny-tap-target | done |
| `misleading-link-asha` | asha | misleading-link | done |
| `jargon-label-asha` | asha | jargon-label | gave up |
| `below-fold-rush` | rush | below-fold-submit | gave up |
