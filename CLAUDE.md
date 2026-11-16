# Standin

A CLI that sends AI personas through a web app in a real browser and reports where
they got stuck, with a replay. Read `PLAN.md` for the full design, milestones and the
reasoning behind the rules below.

## Stack

TypeScript (strict), Node 22+, pnpm, Playwright, `@anthropic-ai/sdk`, zod, commander,
vitest, sharp. The report viewer is plain HTML and vanilla JavaScript, with no
framework. The local web app in `web/` is Next.js (owner's choice, 2026-11-16); it calls
`src/ui/api.ts` and adds no framework to the CLI.

The personas run on Claude only, through the Anthropic API. There are no local
models and no other model backends; that was decided and is recorded under
"Decisions" in `PLAN.md`. Do not add one.

Runs on macOS, Linux and Windows. See `PLAN.md` A10.

## Commands


```bash
pnpm install
pnpm exec playwright install chromium
pnpm build                # tsc to dist/ plus prompts and viewer assets
pnpm lint                 # eslint and prettier --check
pnpm test                 # unit tests, no browser, no API calls
pnpm test:e2e             # browser tests against the zoo, no model calls
pnpm standin doctor       # checks platform, Node, browser and API key
pnpm zoo                  # serve the fixture app on localhost:4100 (ZOO_DEFECTS=a,b)
pnpm standin run --url http://localhost:4100 --task "Sign up" --persona rush
pnpm standin report runs/<session>      # rebuild report.json and report.html, no browser
pnpm standin report runs/<session> --md --pdf   # also write report.md and report.pdf
pnpm standin login --url <login page>   # save a test-account login
pnpm ui                   # web app on http://localhost:4400 (Next.js in web/)
pnpm score --dry-run      # zoo scoring plan and estimate
pnpm score                # zoo scoring pass: calls the API and costs money
pnpm tsx scripts/record-fixtures.ts     # regenerate scripted test/recordings
pnpm tsx scripts/demo-session.ts        # scripted demo session and report.html, no API
pnpm tsx scripts/click-spike.ts         # PLAN.md 3.7: calls the API and costs money
```

## Layout

```
src/cli       command parsing, config
src/browser   Playwright wrapper: launch, throttle, observe, act, measure
src/persona   YAML loading, trait variation, time-cost model
src/agent     Claude client (claude.ts), prompts, single-step call, notes memory
src/doctor    environment checks
src/signals   friction detectors (pure functions over events)
src/report    clustering, ranking, report.json
src/viewer    static replay page
src/ui        back end for the web app (framework-free; called by web/)
web/          Next.js web app: sessions, new run, live run, setup
personas/     persona definitions (YAML)
fixtures/zoo  test app with planted usability defects
runs/         run output, gitignored
```

## Rules that must not be broken

These are the product. A change that violates one makes the personas behave like bots.

1. **The persona never sees the DOM.** Its only input from the page is the viewport
   screenshot, downscaled per its reading setting, plus regions it asked to read
   closely. DOM and network data are for harness measurements only and never go into
   a prompt.
2. **Human limits are enforced in code, not requested in prompts.** Patience is a
   budget the harness charges; slowness is real throttling; forgetting is a capped
   notes field. Add a prompt instruction only when no mechanism is possible, and note
   it as a weakness.
3. **The action set is what a hand can do**: click, type, scroll, back, wait,
   read_closely, give_up, done. No URL entry, no script evaluation on the persona's
   behalf.
4. **The browser stays on the site under test.** Any http(s) address can be tested, and
   its site is allowed automatically; navigation elsewhere is allowed only to localhost and
   hosts in the user's config, and anything else is blocked and recorded. Page resources
   (scripts, fonts, API calls) may load from any http(s) host. A non-local site needs the
   user's confirmation of permission. (Changed 2026-11-16 at the owner's request; see
   Decisions in `PLAN.md`.)
5. **`events.jsonl` is the source of truth.** It is append-only, one line per step.
   Signals, reports and the viewer are derived from it and must be rebuildable
   without re-running the browser or the model.
6. **One model request per step.** No long conversation, no trimming of history.
7. **Findings are hypotheses.** Report text says "simulated" and links to the step.
   Never state that real users will do something.

## Claude API usage

- All model calls live in `src/agent/claude.ts` and use only the Anthropic SDK. Never
  call Claude through an OpenAI-compatible shim or raw HTTP.
- Other code depends on the small `StepModel` type, so that unit tests can use a fake.
- Model time is never charged to a persona's patience budget.
- Default model `claude-opus-5-5`, read from config. Do not hard-code model IDs
  elsewhere, and do not change the default without zoo scores.
- Step output uses structured output (`output_config.format`). Do not use forced
  `tool_choice`; current models reject it.
- Leave thinking adaptive and set `output_config.effort` explicitly.
- Check `stop_reason` before reading content; handle `refusal` and `max_tokens`.
- Keep the persona and task prefix byte-stable so that it caches: no timestamps or
  run IDs before the screenshot.
- Use the SDK's own types and error classes. Before writing or changing any SDK call,
  read the current docs; do not write it from memory.
- Log token usage for every request.

## Conventions

- Validate everything that crosses a boundary with zod: persona files, config, model
  output, event lines.
- Signal detectors are pure functions `(events) => findings` with tests built on
  recorded event files in `test/recordings/`. A new detector needs a recording that
  triggers it and one that does not.
- No real API calls or browsers in `pnpm test`. Anything that spends money is a
  separate command that prints an estimate and asks first.
- Prompts live in `src/agent/prompts/` as files, not inline strings.
- Any change to prompts, personas or detectors is judged by `pnpm score` (recall,
  false positives, give-up rate). Record the before and after numbers in the commit
  message.

## Platforms

- Code must run unchanged on macOS (Apple Silicon and Intel), Linux and Windows. Use
  `node:path` for paths, no native addons in the core, no shell commands except
  optional platform helpers behind a platform check (such as `caffeinate` on macOS).
- Anything that reads system facts (OS, chip, Node build) takes them as an injectable
  argument so that it can be unit-tested for every platform.
- CI must stay green on macOS, Linux and Windows. CI never calls a model.
- Throttling is calibrated per machine (`PLAN.md` task 2.9); never hard-code a CPU
  slowdown factor.

## Secrets

- `ANTHROPIC_API_KEY` comes from the environment. Never write it to run output, logs
  or fixtures.
- Target-app credentials are test accounts in a gitignored config file.
- `runs/` may contain screenshots of private apps. Never commit it.

## Working through the plan

- `PLAN.md` Part B lists the build as phases 0 to 9, each a list of tasks. Do them in
  order, one task at a time.
- A task is done only when its check passes. Then tick its box in `PLAN.md`.
- Stop at each phase checkpoint, show the result and wait for a go-ahead.
- Tasks marked "(spends API money)" need a cost estimate and a yes before they run.
- If a task cannot be done as written, stop and say so; do not swap in another design.

## Current state

All code for phases 0 to 9 is built. Done with the API so far: 3.6, 3.7, 4.9, 4.10;
5.1 has real recordings (`test/recordings/real-*`) next to the scripted ones. Measured
costs are in `README.md` and under Decisions in `PLAN.md`.

Still open in `PLAN.md`, none of it building work:

- Runs that spend API money: 6.5 check, 6.8, 8.5, 8.6, 8.7, 9.6.
- Manual checks: 7.8 (a real `standin run` opening the report), 9.2 (a person logging in
  through `standin login`).
- 9.5: README zoo scores wait on 8.5.
- 9.7: the project is private and unlicensed (decided); the packed tarball still needs
  confirming on Linux and Windows through the CI `package` job.
- 0.7: CI on GitHub has not been confirmed green from here (the repository is private).

The local, gitignored `standin.config.mjs` sets Haiku 5.5 for cheap runs; the project
default stays Opus 5.5 until 8.7.
