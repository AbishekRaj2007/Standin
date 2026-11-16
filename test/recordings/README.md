# Recordings

Event logs that detector tests run against (`CLAUDE.md`: a new detector needs a
recording that triggers it and one that does not).

**Every recording here is currently scripted**, made by `scripts/record-fixtures.ts`:
a real browser drives the real zoo through `runOnce`, so every harness measurement
(change reports, element sizes, errors, timings) is genuine, but the persona's side
(thoughts, `expectation_met`, `unknown_terms`, `give_up`) is scripted to what a
persona plausibly says at that step. No model was called.

PLAN.md task 5.1 asks for logs copied from Phase 4 runs with Claude. When those
exist, add them here (one per defect and one clean) next to these and keep both:
the scripted ones pin harness behaviour, the real ones keep detectors honest about
what personas actually say.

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
