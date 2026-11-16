# Standin

Standin sends AI personas through your web app in a real browser and reports where they
got stuck, ranked by severity, with a step-by-step replay of every run.

Point it at an app on localhost or a staging URL, give it a task ("sign up and create
your first project"), and three personas try it: one in a hurry, one who is not
technical, and one on a slow phone. The personas run on Claude through the Anthropic
API.

**What it is not.** Standin is not user research and does not replace testing with real
people. Every finding is a _simulated hypothesis_ backed by a replay you can check. The
report never claims that real users will do anything.

## Quick start (about two minutes)

You need Node 22 or newer, pnpm, and an Anthropic API key. Works on macOS (Apple
Silicon and Intel), Linux and Windows.

```bash
git clone https://github.com/AbishekRaj2007/Standin.git
cd Standin
pnpm install
pnpm exec playwright install chromium
export ANTHROPIC_API_KEY=sk-ant-...   # Windows PowerShell: $env:ANTHROPIC_API_KEY="sk-ant-..."
pnpm standin doctor
```

Try it on the bundled test app (the "zoo"), which has switchable usability defects:

```bash
ZOO_DEFECTS=dead-button pnpm zoo      # serves http://localhost:4100
```

In a second terminal:

```bash
pnpm standin run --url http://localhost:4100 --task "Sign up for an account" --persona rush,asha
```

It prints a cost estimate and asks before spending anything. When the session ends it
writes `runs/<timestamp>-session/report.html` and opens it.

To look at a report without spending anything, build a scripted demo session (real
browser, scripted personas, no model calls):

```bash
pnpm tsx scripts/demo-session.ts
```

## Your own app

Create `standin.config.ts` (gitignored; see `standin.config.example.ts`):

```ts
import { defineConfig } from './src/index.js';

export default defineConfig({
  url: 'http://localhost:3000',
  tasks: ['Sign up and create your first project'],
  personas: ['rush', 'asha', 'signal'],
  runs: 2,
  allowedOrigins: [], // add 'staging.example.com' to test a non-localhost host
  maxSteps: 40,
  maxCostUsd: 2,
  model: 'claude-opus-5-5',
});
```

Then `pnpm standin run`. Flags override the file.

- **Login.** `pnpm standin login --url http://localhost:3000/login` opens a visible
  browser; log in with a _test_ account and press Enter. The session is saved to
  `.standin/auth.json` (gitignored); pass `--storage-state .standin/auth.json` or set
  `storageState` in config.
- **Same starting data.** Set `reset` in config to a command that resets your app's test
  data; it runs before every run.
- **Rebuild a report** from saved events, with no browser and no model:
  `pnpm standin report runs/<session>`. Add `--bundle` for one shareable HTML file.

Only test apps you own or have permission to test. The browser is confined to localhost
and the hosts you list; anything else is blocked and recorded.

## How the personas work

An AI agent with a browser is a perfect bot: it reads every word and never gets bored.
So Standin enforces human limits in code wherever it can, and only falls back to the
prompt where it cannot.

| Limit                       | How it is enforced                                                                                                                      |
| --------------------------- | --------------------------------------------------------------------------------------------------------------------------------------- |
| Sees only the screen        | The persona gets a viewport screenshot. No DOM, no accessibility tree. The harness reads the DOM for measurements only.                 |
| Skims                       | The screenshot is downscaled per persona, so small text blurs. Reading properly needs a `read_closely` action, which costs time.        |
| Runs out of patience        | Every action costs simulated seconds (reading by word count, real waiting time). When the budget is spent the run ends as "gave up".    |
| Slow phone                  | Real CPU and network throttling through Chrome DevTools Protocol, calibrated per machine so the "phone" is equally slow everywhere.     |
| Forgets                     | Each step is a fresh request with only the persona's own short, capped notes. No history.                                               |
| Does not know jargon        | Prompt only: the non-technical persona has a list of unknown concepts. This is the weakest mechanism, and the report treats it as such. |
| Cannot do superhuman things | Click, type, scroll, back, wait, read closely, give up, done. No typing URLs.                                                           |

Time spent waiting for Claude is never charged to a persona.

| Persona    | Device                  | Patience                    | Reading                            |
| ---------- | ----------------------- | --------------------------- | ---------------------------------- |
| **Rush**   | Desktop                 | 90 s                        | Skims hard (40% scale)             |
| **Asha**   | Desktop                 | 300 s                       | Slow and careful; jargon stops her |
| **Signal** | 375 px phone, throttled | 150 s, waiting hurts double | Normal                             |

Each persona varies its patience and reading speed by up to 20% per run (seeded). A
finding's confidence is the share of runs that hit it. A finding is only a **blocker**
when a harness measurement (dead click, error, slow load…) and the persona's own report
(an unmet expectation, an unknown term, giving up) agree at the same step.

## Zoo scores

`pnpm score` runs the personas against every row of the zoo matrix (the clean build,
each of the eight planted defects alone, and three combinations) and reports recall,
false positives on the clean build and give-up rate per persona. `pnpm score --dry-run`
prints the plan and cost estimate.

**Not measured yet.** The baseline needs a scoring run with the API (PLAN.md 8.5). This
section will hold recall per defect, clean-build false positives and give-up rates,
reproducible with one command.

## Cost

Each persona step is one Claude request with a screenshot. Before any run Standin prints
an estimate and asks. Step and cost caps are on by default (40 steps, $2 per run).

**Not measured yet.** Cost per session for each model (Opus 5.5, Sonnet 5.5, Haiku 5.5)
comes from PLAN.md 3.6 and 8.7 and will be recorded here.

## Limits

- Findings are simulated hypotheses, not observations of people.
- Non-technical behaviour (not knowing jargon) is enforced only by the prompt.
- CAPTCHAs, email verification and real payments are out of scope; use test accounts
  and saved logins.
- Results vary between runs; read findings across runs, never from one.
- `test/recordings/` currently holds scripted recordings for the detector tests; recordings
  from real persona runs will be added when they exist.

## Development

```bash
pnpm build          # TypeScript to dist/
pnpm lint           # eslint and prettier
pnpm test           # unit tests: no browser, no API calls
pnpm test:e2e       # browser tests against the zoo: no model calls
pnpm zoo            # the zoo on localhost:4100 (ZOO_DEFECTS=a,b to switch defects on)
pnpm score          # zoo scoring: calls the API and costs money
```

`PLAN.md` holds the design and build plan; `CLAUDE.md` the rules the code must keep.
