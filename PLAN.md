# Standin — synthetic first users

> Working name. Rename freely; nothing depends on it.

Point Standin at a web app, give it a task ("sign up and create your first project"),
and AI personas attempt the task in a real browser. You get a report of where they got
stuck, ranked by severity, with a step-by-step replay of every run.

The personas run on **Claude**, through the Anthropic API. There is no other model
backend.

This file has two parts:

- **Part A — Design.** What is being built and why. Read once; refer back when a task
  needs it.
- **Part B — Build phases.** Ten phases (0 to 9), each a list of small tasks to do in
  order.

---

## How to execute this plan

1. Work through Part B **in order, one task at a time**. Tasks within a phase depend
   on the ones before them.
2. Each task says what to build, where, and how to **check** it. A task is done only
   when its check passes. Then tick its box in this file.
3. Each phase ends with a **checkpoint**. Stop there, show the result, and wait for a
   go-ahead before starting the next phase.
4. Tasks marked **(spends API money)** call the Claude API. Print a cost estimate and
   ask before running them.
5. Before any task that writes or changes a Claude API call, read the current
   Anthropic docs. Do not write SDK calls from memory.
6. If a task turns out to be wrong or impossible, stop and say so. Do not silently
   substitute a different design; the rules in `CLAUDE.md` are the product.
7. Keep `CLAUDE.md` current: update its Commands and Current state sections at each
   checkpoint.

---

# Part A — Design

## A1. What it is, and what it is not

**It is** a way to find the obvious usability problems before any real person sees the
app: dead buttons, confusing labels, steps hidden below the fold, flows that fall apart
on a slow phone.

**It is not** a replacement for real user testing, and the report must never claim to
be. Every finding is a hypothesis backed by evidence the developer can replay.

**First user:** a solo developer or small team with an app on localhost or a staging
URL and no users yet.

## A2. The core problem: personas that behave like people

An AI agent given a browser is a perfect bot. It reads every word, never gets bored,
understands all jargon and finds the button in the footer. Its report says "no
problems found" for an app real people would abandon.

So each human limitation is **enforced by the harness** wherever possible, and left to
the prompt only where it cannot be.

| Human limit | How it is enforced |
|---|---|
| Sees only the screen | The persona gets a viewport screenshot at its device size. No DOM, no accessibility tree, no hidden text. The harness reads the DOM for measurement only. |
| Skims instead of reading | The screenshot is downscaled so that only headings and large text are legible. Reading body text needs a `read_closely(region)` action, which returns that region at full resolution and costs time. |
| Runs out of patience | Every action costs simulated seconds: reading costs time per word, waiting costs the real load time. Each persona has a patience budget. When it is spent, the run ends as "gave up". |
| Slow device and network | Real throttling through Playwright and Chrome DevTools Protocol (CPU slowdown, 3G-class network, mobile viewport, touch). |
| Forgets | Each step is a fresh model request: persona, task, current screenshot, and the persona's own short notes (capped). No full history. |
| Limited vocabulary | Prompt-level: the non-technical persona has a list of concepts it does not know and must say so when it meets one. The weakest mechanism. |
| Cannot do superhuman things | The action set is what a hand can do: click, type, scroll, back, wait, read_closely, give_up, done. No URL entry, no leaving the target origin. |

**Think-aloud with expectations.** Before every action the persona states what it
sees, what it is trying to do, and what it expects to happen. On the next step it
judges whether that expectation was met. A mismatch is the most valuable friction
signal the tool has.

**Variation.** Each persona runs the task several times with small trait variations.
A finding's confidence is the share of runs that hit it.

## A3. Starting personas

| Persona | Device | Patience | Reading | Trait |
|---|---|---|---|---|
| **Rush** (impatient) | Desktop | Low | Skims hard, rarely reads closely | Clicks the first plausible thing |
| **Asha** (non-technical) | Desktop | Medium | Reads closely, slowly | Unknown terms stop her; avoids anything that looks risky |
| **Signal** (slow phone) | 375px mobile, throttled | Medium, but waiting drains it | Normal | Small tap targets and long loads hurt |

## A4. How a run works

```
standin run --url http://localhost:4100 --task "Sign up and create a project" --persona rush --runs 3
```

1. **Launch** a browser context with the persona's device profile and throttling.
2. **Observe**: screenshot, downscale, collect harness-only measurements.
3. **Decide**: one Claude request returns
   `{ sees, expectation_met, thought, expectation, action, notes }`.
4. **Act**: perform the action, charge its time cost, detect what changed.
5. **Record**: append one event to `events.jsonl`, save the screenshot.
6. **Repeat** until done, gave up, or a step or cost cap is hit.
7. **Analyse**: derive signals, cluster across runs, write the report.

## A5. Friction signals

Measured by the harness:

| Signal | Definition |
|---|---|
| Dead click | A click followed by no navigation, network call or DOM change |
| Repeat click | The same target clicked again within a few steps |
| Backtrack | Back navigation, or returning to a URL already visited |
| Loop | The same sequence of pages more than once |
| Slow load | A navigation or response over a threshold |
| Errors | Console errors, failed requests, visible validation errors |
| Small tap target | A tapped element under 44px on mobile |
| Close reads | Many `read_closely` calls on one screen |

Reported by the persona: **expectation mismatch**, **unknown term**, **gave up** (with
its reason). A finding is strongest when both kinds agree at the same step.

## A6. Architecture

Stack: TypeScript, Node 22+, pnpm, Playwright, `@anthropic-ai/sdk`, zod, commander,
vitest, sharp (image resizing).

```
src/
  types/      zod schemas and types shared by everything
  cli/        command parsing, config loading
  browser/    Playwright wrapper: launch, throttle, observe, act, measure
  persona/    YAML loading, trait variation, time-cost model
  agent/      Claude client, prompt assembly, the single-step call, notes memory
  doctor/     environment checks: platform, Node, browser, API key
  signals/    friction detectors over events (pure functions)
  report/     clustering, severity ranking, report.json
  viewer/     static replay page
personas/     rush.yaml, asha.yaml, signal.yaml
fixtures/zoo/ test app with planted defects
test/recordings/  saved events.jsonl files for detector tests
runs/         output, gitignored
```

Run output:

```
runs/<timestamp>-<persona>-<n>/
  events.jsonl      one line per step
  shots/0001.png    full-resolution screenshot per step
  trace.zip         Playwright trace
  report.json       findings with step references
  report.html       replay viewer
```

`events.jsonl` is the single source of truth. Signals, report and viewer are derived
from it and can be rebuilt without the browser or the model.

**Model usage**

- Claude only, through the Anthropic TypeScript SDK.
- `claude-opus-5-5` by default, set in config. Task 8.7 tests whether the much
  cheaper `claude-haiku-5-5` or `claude-sonnet-5-5` is good enough to be the default;
  that is how the tool stays affordable.
- One request per step, not a long conversation. The persona and task prefix is
  stable so that it is prompt-cached.
- Structured output (`output_config.format`) for the step object. No forced
  `tool_choice`; current models reject it.
- Thinking stays adaptive; set `output_config.effort` explicitly (start at `medium`).
- Check `stop_reason` and handle `refusal` and `max_tokens` before reading content.
- Log token usage per step; print the cost of each run.

## A7. The zoo

`fixtures/zoo/` is a small app (sign up, create a project, invite a teammate) where
each usability defect is switched on by a flag:

| Defect ID | What it does |
|---|---|
| `below-fold-submit` | The submit button is below the fold with no scroll hint |
| `jargon-label` | A primary action is labelled with jargon |
| `dead-button` | A button does nothing when clicked |
| `silent-form-error` | A form fails with no error message |
| `misleading-link` | A link's label promises one page and leads to another |
| `slow-endpoint` | An endpoint takes eight seconds |
| `tiny-tap-target` | A tap target is 20px on mobile |
| `hidden-step` | A required step is hidden in a menu |

Scoring runs personas against defect combinations and the clean build and reports
**recall** (planted defects found), **false positives** (findings on the clean build)
and **give-up rate** per persona. Every change to prompts, personas or detectors is
judged by these numbers.

## A8. Safety and limits

- Only test apps you own or have permission to test. Default allowlist is localhost;
  any other host must be named in the config.
- The browser is confined to the target origin; anything else is blocked and recorded.
- Target-app credentials are test accounts in a gitignored config. No real payment
  details.
- The API key comes from the environment and is never written to run output.
- Run output stays local. Step and cost caps are on by default.

## A9. Risks

| Risk | Response |
|---|---|
| Personas still too competent | The zoo give-up rate shows it. Tighten enforced limits before touching prompts. |
| False positives destroy trust | High severity needs a harness signal and a persona signal to agree; show confidence; score the clean build. |
| Non-technical behaviour is prompt-only | Accept for v1 and say so in the report. |
| Cost per report too high | Flat per-step requests, caching, step caps, and the cheaper-model comparison in 8.7. Measure first. |
| Runs not repeatable | Report across runs, never from one. |
| Click coordinates miss | Task 3.7 measures it; numbered marks drawn on visible regions of the screenshot are the fallback. |
| Login, CAPTCHA, email verification | Saved login state covers login; the rest is out of scope and documented. |
| Findings read as facts | Report wording: "simulated", "hypothesis", always with the replay link. |
| Results differ between machines | Calibrated throttling, model time excluded from patience, platform and model recorded in every session. |

## A10. Platforms

The model runs in Anthropic's cloud, so any machine that runs Node and Playwright's
Chromium can use Standin. No GPU and no large amount of memory are needed.

| Machine | Supported |
|---|---|
| Mac, Apple Silicon | Yes. The main development machine. |
| Mac, Intel | Yes |
| Linux | Yes |
| Windows | Yes |

**Rules that keep it cross-platform**

- Plain Node and Playwright's Chromium. No native addons in the core. Paths through
  `node:path`. Platform helpers (such as `caffeinate` on macOS) sit behind a platform
  check and are optional.
- Headless runs need no macOS permissions (no screen recording, no accessibility
  access). Only `standin login` opens a visible window.
- CI runs build, lint, unit and e2e tests on macOS, Linux and Windows. CI never calls
  the API.

**Timing must be fair across machines**

- **Model time is never persona time.** The time Claude spends deciding is excluded
  from the patience budget, even when the API is slow. Only page loads, waits and
  simulated reading count.
- **Throttling is calibrated.** CDP CPU slowdown is relative to the host, so a fast
  M-series Mac and an old laptop would give Signal different phones. At the start of
  a run the harness times a fixed benchmark page and sets the slowdown so that the
  effective speed matches the persona's target.
- **Model work never overlaps page measurement.** The loop is sequential (observe,
  decide, act), so nothing waits on the API while pages load. Keep it that way.
- **Long runs on a Mac must not sleep.** On macOS, `standin run` keeps the machine
  awake for the run with the built-in `caffeinate` unless `--allow-sleep` is given.

---

# Part B — Build phases

| Phase | Result | API cost |
|---|---|---|
| 0 | Repo scaffold, shared types, event log | None |
| 1 | Zoo fixture app with switchable defects | None |
| 2 | Browser layer: observe, act, measure, throttle | None |
| 3 | A single agent completes a task | Yes |
| 4 | Three personas with enforced limits | Yes |
| 5 | Friction signal detectors | None |
| 6 | Multi-run report | Small |
| 7 | Replay viewer | None |
| 8 | Zoo scoring and tuning | Yes, the largest |
| 9 | Usable on real apps | Small |

## Phase 0 — Scaffold

Goal: an empty but working TypeScript project with the shared data shapes defined.

- [x] **0.1 Initialise the project.** `pnpm init`, TypeScript in strict mode, vitest,
  eslint, prettier. Scripts: `build`, `test`, `lint`, `standin` (runs the CLI through
  tsx). `.gitignore` covers `node_modules`, `dist`, `runs/`, `.env`,
  `standin.config.*`. Add `.env.example` with `ANTHROPIC_API_KEY=`. Run `git init`.
  *Check:* `pnpm build` and `pnpm lint` succeed on an empty `src/index.ts`.
- [x] **0.2 Create the folder layout** from A6, each folder with an `index.ts`.
  *Check:* the tree matches A6.
- [x] **0.3 CLI skeleton.** `src/cli/index.ts` with commander: commands `run`,
  `report`, `score`, `doctor`, each printing "not implemented".
  *Check:* `pnpm standin --help` lists the four commands.
- [x] **0.4 Shared schemas.** In `src/types/`, zod schemas and inferred types for:
  `Action` (a discriminated union of click, type, scroll, back, wait, read_closely,
  give_up, done), `StepOutput` (A4 step 3), `Measurements`, `Event`, `Persona`,
  `Config`, `Finding`.
  *Check:* unit tests parse one valid and one invalid sample of each.
- [x] **0.5 Event log.** `src/types/eventLog.ts`: `appendEvent(runDir, event)` and
  `readEvents(runDir)`, both validating with the schema. Append-only.
  *Check:* a test writes three events, reads them back equal, and a corrupt line
  raises a clear error naming the line number.
- [x] **0.6 Run directory helper.** Creates `runs/<timestamp>-<persona>-<n>/` with
  `shots/`. *Check:* unit test with a temporary directory.
- [ ] **0.7 CI on three platforms.** GitHub Actions running `pnpm build`, `pnpm lint`
  and `pnpm test` on `macos-latest`, `ubuntu-latest` and `windows-latest`.
  *Check:* all three are green.
- [x] **0.8 `standin doctor`.** Reports OS, CPU architecture, chip (Apple Silicon or
  Intel on macOS) and Node version, and whether `ANTHROPIC_API_KEY` is set (never
  printing it). On Apple Silicon, warn if Node is running under Rosetta (an x64 Node
  build) and say to install the arm64 build. System facts are injected so that they
  can be tested. *Check:* unit tests for an Apple Silicon Mac, an Intel Mac, Linux
  and Windows, with and without the key.

**Checkpoint 0:** `pnpm build && pnpm test && pnpm standin --help && pnpm standin
doctor` all pass locally, and CI is green on macOS, Linux and Windows.

## Phase 1 — The zoo

Goal: a small app to test against, with every defect in A7 switchable.

- [x] **1.1 Server.** `fixtures/zoo/server.ts`: a small Node server rendering HTML
  from template strings, in-memory data, no build step. Script `pnpm zoo` serves it
  on port 4100. *Check:* opening localhost:4100 shows a landing page.
- [x] **1.2 Clean flow.** Pages: landing, sign up (name, email, password), dashboard,
  create project (name, description), project page, invite teammate (email). Plain,
  clear labels and visible error messages.
  *Check:* the whole flow can be completed by hand.
- [x] **1.3 Defect switch.** Read active defects from the `ZOO_DEFECTS` environment
  variable (comma-separated IDs). Expose `GET /__zoo/defects` returning the active
  list. *Check:* the endpoint returns what was set.
- [x] **1.4 Implement the eight defects** from A7, one at a time, each changing only
  what its row describes. *Check:* each is visible by hand when switched on, and the
  clean build is unchanged when it is off.
- [x] **1.5 Defect manifest.** `fixtures/zoo/defects.json`: for each defect its ID,
  the page it lives on, the task it affects, the signals expected to catch it, and
  the personas expected to hit it. *Check:* validates against a zod schema.
- [x] **1.6 Scripted smoke test.** A Playwright script (`pnpm test:e2e`, separate from
  `pnpm test`) that completes the clean flow with fixed selectors.
  *Check:* passes on the clean build and fails with `dead-button` on.

**Checkpoint 1:** the zoo runs clean and with any defect set; `pnpm test:e2e` passes
locally and in CI on all three platforms.

## Phase 2 — Browser layer

Goal: everything the harness needs from the browser, with no AI involved yet.

- [x] **2.1 Launch.** `src/browser/launch.ts`: start Chromium with a device profile
  (viewport, touch, user agent) and Playwright tracing on.
  *Check:* e2e test opens the zoo at desktop and at 375px.
- [x] **2.2 Origin allowlist.** Route every request; block navigation to origins not
  on the allowlist and report it to a callback. Default allowlist: localhost.
  *Check:* e2e test, a link to an outside site is blocked and reported.
- [x] **2.3 Observe.** `observe()` returns the full-resolution viewport screenshot,
  URL, page title, time since the last action settled, console errors and failed
  requests since the last observation. *Check:* e2e test against a zoo page that logs
  an error.
- [x] **2.4 Act.** `act(action)` performs click (x, y), type (text into the focused
  element), scroll (direction, amount), back and wait. Coordinates arrive in
  downscaled screenshot space and are mapped to real pixels by the scale factor.
  *Check:* e2e test completes zoo sign-up with coordinate clicks only.
- [x] **2.5 Change detection.** After each action, wait for the page to settle and
  report what changed: navigation, network requests, DOM mutations (through an
  injected MutationObserver), or nothing. *Check:* e2e test, `dead-button` reports
  nothing changed; a working button reports a change.
- [x] **2.6 Element measurement.** For a click point, record harness-only facts about
  the element underneath: tag, role, visible text, width and height.
  *Check:* e2e test, `tiny-tap-target` reports a size under 44px.
- [x] **2.7 Throttling.** Apply CPU slowdown and network conditions through a CDP
  session from a profile object. *Check:* e2e test, a throttled page load is
  measurably slower than an unthrottled one.
- [x] **2.8 Region capture.** `captureRegion(rect)` returns a full-resolution crop,
  for `read_closely`. *Check:* e2e test compares crop dimensions.
- [x] **2.9 Throttle calibration.** Add a benchmark page to the zoo (`/__zoo/bench`)
  that does a fixed amount of work. The harness times it unthrottled, then picks the
  CDP CPU slowdown that brings it to the throttle profile's target time, so that
  Signal's "phone" is equally slow on any machine. Store the measured factor in the
  first event. *Check:* e2e test, the throttled benchmark lands within 20% of the
  target on every CI platform.
- [x] **2.10 Keep awake on macOS.** During a run on macOS, hold a `caffeinate -i`
  child process and end it when the run ends, fails or is interrupted. Does nothing
  on other platforms or with `--allow-sleep`. *Check:* unit test, the helper starts
  only on darwin and is always cleaned up.

**Checkpoint 2:** a scripted (non-AI) run drives the zoo end to end through
`observe` and `act` and writes a valid `events.jsonl` with screenshots.

## Phase 3 — One agent completes a task

Goal: the first real run. No persona limits yet; this phase proves the loop.

- [x] **3.1 Read the docs.** Read the current Anthropic docs for the TypeScript SDK:
  image input, structured outputs, prompt caching, stop reasons, errors. Record the
  exact request shape as a comment at the top of `src/agent/claude.ts`.
  *Check:* the comment exists and cites the pages read.
- [x] **3.2 Claude client.** `src/agent/claude.ts`: model and effort from config,
  streaming with the SDK's final-message helper, `stop_reason` handling (`refusal`
  and `max_tokens` become typed errors), the SDK's typed error classes, and token
  usage, cost and model time returned with every call. Expose it behind a small
  `StepModel` type so that unit tests can pass in a fake.
  *Check:* unit tests with a mocked SDK client; a fake `StepModel` exists for later
  tests.
- [x] **3.3 Prompts.** `src/agent/prompts/system.md` (who you are, the task, the
  action set, think-aloud rules) and `step.md` (notes so far, last expectation, what
  the harness says changed). Nothing volatile before the cache breakpoint.
  *Check:* unit test, two builds of the system prompt are byte-identical.
- [x] **3.4 Decide.** `decideStep(context, screenshot)` builds the request, calls
  Claude and returns a validated `StepOutput`; an invalid output gets one retry.
  *Check:* unit tests with the fake, valid and invalid output.
- [x] **3.5 Run loop.** `runOnce(config)`: observe, decide, act, record, repeat. Ends
  on `done`, `give_up`, the step cap (default 40) or the cost cap. Saves the trace.
  *Check:* unit test with a mocked browser and the fake.
- [x] **3.6 Wire `standin run`.** Flags `--url`, `--task`, `--max-steps`,
  `--max-cost`, `--model`. Print each step's thought and action as it happens, then
  total tokens and cost. **(spends API money)**
  *Check:* a run completes sign-up on the clean zoo.
- [x] **3.7 Click-accuracy spike.** A script that asks Claude to click named targets
  on zoo screenshots and measures the hit rate, for plain coordinates and for
  Anthropic's computer-use toolset. Write the result under "Decisions" at the end of
  this file and keep the better method. If both are poor, switch to numbered marks
  drawn on visible regions of the screenshot. **(spends API money)**
  *Check:* the decision and its numbers are written down.

**Checkpoint 3:** `standin run` completes the zoo sign-up task, and the cost of one
run is known.

## Phase 4 — Personas with enforced limits

Goal: three personas that behave differently because the harness makes them.

- [x] **4.1 Persona files.** `personas/rush.yaml`, `asha.yaml`, `signal.yaml` with:
  description, device profile, throttle profile, patience budget (seconds), reading
  speed (words per minute), screenshot scale, notes cap, unknown concepts, voice.
  A loader validates them. *Check:* unit test loads all three.
- [x] **4.2 Time-cost model.** `src/persona/time.ts`: a pure function giving the
  simulated seconds for each action (reading by word count and reading speed, waits
  by real elapsed time, a fixed cost for clicks and typing by length). Model time is
  never charged (A10).
  *Check:* unit tests for each action type, and one showing a slow API response
  costs the persona nothing.
- [x] **4.3 Patience budget.** The run loop charges each step, shows the persona a
  coarse sense of remaining patience (fine, getting restless, about to leave), and
  ends the run as "gave up: out of patience" at zero.
  *Check:* unit test, a run with a tiny budget ends that way.
- [x] **4.4 Downscaled sight.** Resize the screenshot by the persona's scale before
  sending it. Full resolution is still saved to `shots/`.
  *Check:* unit test on image dimensions.
- [x] **4.5 `read_closely`.** The action returns a full-resolution crop on the next
  step and charges reading time for the words in that region (word count taken from
  the DOM by the harness, never shown to the persona).
  *Check:* e2e test against the zoo.
- [x] **4.6 Capped notes.** The persona's `notes` output replaces the previous notes
  and is truncated to the cap. No other history is sent.
  *Check:* unit test, the request never contains earlier screenshots.
- [x] **4.7 Expectation check.** Each step receives the previous expectation and the
  harness's change report, and must answer `expectation_met`.
  *Check:* unit test on prompt assembly.
- [x] **4.8 Trait variation.** A seeded generator varies patience and reading speed by
  up to 20% per run; the seed is stored in the first event.
  *Check:* unit test, the same seed gives the same traits.
- [x] **4.9 Wire personas into `standin run`** with `--persona` and `--seed`.
  **(spends API money)** *Check:* all three personas run the clean zoo.
- [x] **4.10 Behaviour check.** Run each persona against `below-fold-submit`,
  `jargon-label` and `slow-endpoint`. **(spends API money)**
  *Check:* runs differ visibly between personas and at least one gives up. If none
  does, tighten the enforced limits, not the prompts.

**Checkpoint 4:** three personas, visibly different runs, at least one give-up on a
defect that the Phase 3 agent completed.

## Phase 5 — Friction signals

Goal: turn event logs into findings. No API calls in this phase.

- [x] **5.1 Recordings.** Copy event logs from Phase 4 runs into `test/recordings/`,
  one that shows each defect and one clean. Strip nothing; they are the fixtures.
  *Check:* each loads through `readEvents`.
- [x] **5.2 Detector interface.** `src/signals/types.ts`:
  `(events: Event[]) => Signal[]`, where a signal has a type, a step index, a target
  description and evidence. *Check:* compiles; one trivial detector passes a test.
- [x] **5.3 Dead click.** *Check:* fires on the `dead-button` recording, not on clean.
- [x] **5.4 Repeat click.** *Check:* a recording that triggers it and one that does not.
- [x] **5.5 Backtrack and loop.** *Check:* as above.
- [x] **5.6 Slow load.** Threshold from config, default 3 seconds.
  *Check:* fires on `slow-endpoint`.
- [x] **5.7 Errors.** Console errors, failed requests, and steps where nothing changed
  after a form submit. *Check:* fires on `silent-form-error`.
- [x] **5.8 Small tap target.** Mobile profiles only. *Check:* fires on
  `tiny-tap-target` for Signal, not for desktop personas.
- [x] **5.9 Close reads.** Three or more `read_closely` actions on one URL.
  *Check:* a recording that triggers it and one that does not.
- [x] **5.10 Persona-reported signals.** Expectation mismatch, unknown term, gave up.
  *Check:* each against a recording.
- [x] **5.11 Run all detectors.** `detectAll(events)` returns signals sorted by step,
  and marks steps where a harness signal and a persona signal coincide.
  *Check:* unit test on a recording with both.

**Checkpoint 5:** `pnpm test` passes with a recording-backed test for every detector.

## Phase 6 — The report

Goal: several runs become one ranked list of findings.

- [x] **6.1 Multiple runs.** `--runs N` and `--persona a,b,c` run sequentially, each
  into its own run directory under one session directory with a `session.json` index.
  *Check:* unit test with mocked runs.
- [x] **6.2 Clustering.** Group signals across runs into findings by page (URL path),
  signal type and target. *Check:* unit test, the same dead button in three runs
  becomes one finding with three occurrences.
- [x] **6.3 Severity.** Rank by: did it end the run, the share of runs affected, and
  whether harness and persona signals agree. Three levels: blocker, major, minor.
  *Check:* unit tests on constructed inputs.
- [x] **6.4 `report.json`.** Findings with severity, confidence (runs affected out of
  total), personas affected, and references to run and step for every occurrence.
  *Check:* validates against the `Finding` schema.
- [ ] **6.5 Finding write-ups.** One Claude call per session turns the clustered
  findings and persona quotes into a plain title, a two-sentence description and a
  suggested fix for each. The wording must say "simulated" and never predict what
  real users will do. **(spends API money, small)**
  *Check:* the output validates and each write-up cites a step.
- [x] **6.6 Terminal summary.** After a session: task completion per persona, then
  findings by severity with the path to the report.
  *Check:* snapshot test of the output.
- [x] **6.7 `standin report <session-dir>`.** Rebuild signals and the report from
  existing events with no browser. *Check:* the rebuilt `report.json` is identical
  apart from the write-ups.
- [ ] **6.8 End-to-end check.** Run three personas, three runs each, on the zoo with
  `dead-button`, `jargon-label` and `below-fold-submit`. **(spends API money)**
  *Check:* those three defects are in the top five findings.

**Checkpoint 6:** one command gives a ranked report that finds the planted defects.

## Phase 7 — Replay viewer

Goal: a page where anyone can see what happened. Plain HTML and vanilla JavaScript.

- [x] **7.1 Generator.** `src/viewer/build.ts` writes `report.html` into the session
  directory with the report and events embedded as JSON and screenshots referenced
  by relative path. *Check:* the file opens from disk with no server.
- [x] **7.2 Findings list.** The opening view: findings by severity with confidence
  and personas affected. *Check:* by eye against `report.json`.
- [x] **7.3 Run picker and timeline.** Choose a run; see its steps as a vertical
  timeline with signal markers. *Check:* by eye.
- [x] **7.4 Step view.** The screenshot with the click point marked; beside it the
  persona's thought, expectation, whether the last one was met, the measurements and
  the remaining patience. *Check:* by eye on a run with a dead click.
- [x] **7.5 Finding to step links.** Clicking an occurrence opens that run at that
  step. *Check:* by eye.
- [x] **7.6 Keyboard and layout.** Arrow keys move between steps; the layout works at
  laptop width; light and dark themes follow the system setting.
  *Check:* by eye in both themes.
- [x] **7.7 `--bundle` option.** Inline the screenshots as data URIs so that the
  report is one shareable file. *Check:* the bundled file works after being moved.
- [ ] **7.8 Open automatically.** `standin run` prints the report path and opens it
  unless `--no-open` is given. *Check:* manual run.

**Checkpoint 7:** someone who did not watch the run can open the report, click a
finding and understand what went wrong in under a minute.

## Phase 8 — Zoo scoring and tuning

Goal: numbers that say how good the tool is. This phase spends the most API money.

- [x] **8.1 Scoring matrix.** `fixtures/zoo/matrix.json`: the clean build, each defect
  alone, and three combinations, with the task for each.
  *Check:* validates against a schema.
- [x] **8.2 `standin score`.** Starts the zoo with each defect set, runs the personas,
  and stores sessions under `scores/<date>/`. Before starting it prints the number of
  runs and an estimated cost from Phase 3's measured cost per run, and asks to
  continue. *Check:* a dry run prints the plan and exits.
- [x] **8.3 Matching.** Match findings to planted defects using the manifest (page
  and expected signals). *Check:* unit tests on saved sessions.
- [x] **8.4 Metrics.** Recall per defect and overall, false positives on the clean
  build, give-up rate per persona, clean against defective. Written to
  `scores/<date>/summary.json` and printed as a table.
  *Check:* unit tests on constructed sessions.
- [ ] **8.5 Baseline.** Run the full score. **(spends API money)**
  *Check:* the baseline numbers are recorded in the README.
- [ ] **8.6 Tune.** For each missed defect and each false positive, open the replay,
  decide whether the fault is a limit, a detector or a prompt, change one thing, and
  re-score the affected rows. **(spends API money)**
  *Check:* each change has before and after numbers in its commit message.
- [ ] **8.7 Model comparison.** Score a subset of the matrix with `claude-haiku-5-5`
  and `claude-sonnet-5-5` against the Opus baseline. Compare recall, false positives,
  cost per session and time per run. If Haiku is close, make it the default: a
  session then costs cents, which matters for people who cannot afford Opus. Record
  the result under "Decisions". **(spends API money)**
  *Check:* the decision and its numbers are written down.

**Checkpoint 8:** recall and false-positive numbers are in the README and reproduce
from one command.

## Phase 9 — Usable on real apps

Goal: a stranger can install it and get a report on their own app, on macOS, Linux or
Windows.

- [x] **9.1 Config file.** `standin.config.ts`: url, tasks, personas, runs, allowed
  origins, caps, model. Flags override it. *Check:* unit tests on merging.
- [ ] **9.2 Login.** `standin login` opens a visible browser for the developer to log
  in with a test account, then saves Playwright storage state to a gitignored file
  that later runs load. *Check:* manual, against the zoo with a login wall added.
- [x] **9.3 Guard rails.** A non-localhost URL that is not on the allowlist stops
  with a message saying how to allow it. A missing API key, an unreachable URL and a
  hit cap each give a one-line explanation.
  *Check:* unit tests for each message.
- [x] **9.4 Starting state.** An optional `reset` command in the config that runs
  before each run, so that every run starts from the same data. *Check:* e2e test.
- [ ] **9.5 README.** What it is, a two-minute quick start, how personas work, the
  zoo scores, the cost per session for each model tested, the limits and what the
  tool does not claim. *Check:* follow the quick start on a clean checkout.
- [ ] **9.6 Real-app trial.** Run it on two of your own apps and fix what breaks.
  **(spends API money)**
  *Check:* a report for each, with at least one finding you agree is real.
- [ ] **9.7 Package.** A `bin` entry, a build that runs under plain Node, a version,
  a licence. Check the npm name is free.
  *Check:* `npx` runs a packed tarball on macOS (Apple Silicon), Linux and Windows.

**Checkpoint 9:** installed from a tarball on a clean Mac, it produces a report for a
localhost app with no help.

## Later, not planned in detail

- Compare two sessions to catch usability regressions; a CI mode
- Custom personas from a one-line description
- A hosted version with shareable report links
- Accessibility personas (keyboard only, screen magnifier)

---

## Decisions

Record each as it is made, with the date and the numbers behind it.

| Decision | Status |
|---|---|
| Name | Open. **`standin` is taken on npm** (checked 2026-11-16, version 1.0.1 published by someone else). Pick another package name before publishing; the CLI command can stay `standin`. |
| Open source or product | **Private (2026-11-16, owner's decision).** No licence is granted: `package.json` keeps `"license": "UNLICENSED"` and `"private": true`, so it cannot be published to npm by accident. The taken npm name no longer blocks anything; it matters only if this is ever published. 9.7 still needs the packed tarball confirmed on Linux and Windows (the CI `package` job). |
| Click method | **Plain coordinates (2026-11-16, task 3.7).** On 12 zoo targets (buttons, links, text fields) at full scale (1280x800) and half scale (640x400), claude-opus-5-5 at medium effort hit 24/24 with plain coordinates from structured output and 24/24 with the computer toolset (`computer_toolset_20260801`). Spike cost $0.674 for 48 requests. With a tie, plain coordinates stay: they are already the step output, keep one request per step, and need no tool loop. Not yet measured: Rush's 0.4 scale, Signal's phone screen, and targets as small as the 20 px tiny-tap-target. Numbered marks remain the fallback if persona runs show misses. |
| Model backend | **Claude only (2026-11-16).** Local models were dropped: in a manual test, Qwen3-VL 8B on a 16 GB Mac kept reasoning and stopping. Not to be revisited without a new reason. |
| Default Claude model | `claude-opus-5-5` until task 8.7, which tests Haiku and Sonnet. |
| Change kinds `focus` and `input` | **Added (2026-11-16).** Found while recording fixtures: a click into a text field and typing into it are not DOM mutations, so the harness reported "nothing changed", told the persona its click failed, and every field focus looked like a dead click. A click that moves the cursor into a field is now `focus`, and typed text landing in a field is `input`. |
| Recordings for detector tests | **Scripted stand-ins (2026-11-16).** `test/recordings/` holds recordings from `scripts/record-fixtures.ts`: real browser and harness, scripted persona outputs. Task 5.1 stays open until recordings from Phase 4 runs with Claude are added next to them. |
| Clustering | As written in 6.2: one finding per page, signal type and target. The same dead button therefore yields several findings (dead click, repeated clicks, expectation mismatch). Revisit in 8.6 if it crowds the top five. |
| Measured cost of one run (3.6) | **2026-11-16, claude-opus-5-5, effort medium.** The Phase 3 agent (`--persona plain`, full-resolution 1280x800 screenshots) completed sign-up on the clean zoo in 9 steps for **$0.1128** (about $0.0125 per step; the up-front estimate was $0.037 per step). The 2,703-token system prefix was written to the cache once and read from it on every later step. Use `--cost-per-run 0.11` with `pnpm score` until persona runs (smaller screenshots, more steps) are measured. |
| Persona runs on the clean zoo (4.9) | **2026-11-16, claude-opus-5-5, seed 49, task "Sign up for an account".** All three completed. Rush: 8 steps, 28.8 of 79.2 simulated s, $0.057 (submitted with Enter instead of clicking). Asha: 9 steps, 29.3 of 355.9 s, $0.088 (said several times that she saw nothing about payment). Signal: 9 steps, 38.5 of 129.9 s, $0.070, calibrated CPU slowdown 48.78x (benchmark 12 ms to 624 ms against a 600 ms target). Session $0.21 with no findings; the system prefix was read from the cache on every step after the first. |
| Behaviour check (4.10) | **2026-11-16, claude-opus-5-5, seed 410, rush/asha/signal plus the Phase 3 `plain` agent, $1.38 for 12 runs.** below-fold-submit: all four completed (11 steps each); one minor finding. jargon-label: **Asha gave up** ("The only button says 'Provision tenant workspace', and I don't understand those words"); Rush, Signal and plain completed; 9 minor findings. slow-endpoint: all four completed; Signal used the most patience (78 simulated s). Checkpoint 4 is met (a give-up on a defect the Phase 3 agent completed), but only one persona gave up: below-fold-submit and slow-endpoint did not stop anyone, so the enforced limits may still be too loose (A9). Findings were all rated minor with one run per persona. |
| First Haiku data point (toward 8.7) | **2026-11-16, claude-haiku-5-5, seed 49, clean zoo, "Sign up for an account".** Same setup as the 4.9 Opus session. All three personas completed, for **$0.0075** in total (Opus 5.5: $0.21, about 28 times more). Rush 8 steps, Asha 9 steps, matching Opus. Signal took 14 steps: after signing up it tapped "Dashboard" about 200 px below the header link (at y=218 instead of y=21 on the 375 px phone), landed in the new-project form, and blamed the app, producing **3 major and 3 minor findings on the clean build**, all false positives caused by the mis-tap. One run is not a score; 8.7 decides the default. Until then: Haiku for cheap smoke runs, Opus 5.5 for reports you act on. |
| Testing any site (rule 4) | **Changed 2026-11-16, owner's request.** Any http(s) address can be tested without editing config: the target URL's site (its host, www twin and its own subdomains, never a whole shared domain such as vercel.app) is allowed automatically. Navigation elsewhere is still blocked and recorded unless the host is in `allowedOrigins`. Page resources (scripts, fonts, images, API calls) now load from any http(s) host, because blocking them made deployed sites half-load and caused false findings. A non-local target needs a permission confirmation in the web app; the CLI prints a reminder. |

