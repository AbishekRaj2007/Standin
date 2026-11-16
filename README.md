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

## Web app

Prefer clicking to typing commands? Start the local web app:

```bash
pnpm ui        # builds Standin, then serves http://localhost:4400
```

- **Sessions:** every past run, newest first, with completion, cost and findings by
  severity, a link to each report, and Markdown and PDF downloads.
- **New run:** app address, task, personas, model and caps, with a live cost estimate.
  Nothing is spent until you press Start.
- **Live run:** the persona's latest screen and its thinking, streamed as it happens.
- **Setup:** the same checks as `standin doctor`, plus how to get started.

The web app is a Next.js project in `web/` that calls Standin's own code (`src/ui/api.ts`).
It listens on 127.0.0.1 only and refuses requests from other sites, so a page you visit
elsewhere cannot start a paid run. Defaults for the form come from `standin.config.*`.

## Your own app

Create `standin.config.ts` (gitignored; see `standin.config.example.ts`):

```ts
import { defineConfig } from './src/index.js';

export default defineConfig({
  url: 'http://localhost:3000',
  tasks: ['Sign up and create your first project'],
  personas: ['rush', 'asha', 'signal'],
  runs: 2,
  allowedOrigins: [], // extra sites the personas may navigate to, e.g. a login site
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
- **Export** a report as Markdown or PDF: `pnpm standin report runs/<session> --md --pdf`
  writes `report.md` and `report.pdf` (with the key screenshots) into the session folder.
  In the web app, every session and finished run has Markdown and PDF download buttons.

**Any address can be tested**: localhost, staging or a deployed site. The site you enter is
allowed automatically, and pages load their fonts, scripts and APIs from anywhere. The
personas stay on that site: if they would navigate to another website, it is blocked and
recorded. List extra sites in `allowedOrigins` (for example a separate login site). Only
test sites you own or have permission to test; for a non-local site the web app asks you
to confirm, because the personas create real accounts and submit real forms.

## Data after a run

When a session finishes, Standin keeps a small report and deletes the raw data:

- **Kept** in `runs/<session>/`: `report.html` (one file, with its screenshots built in),
  `report.pdf`, `report.md`, `report.json` and `session.json`.
- **Deleted**: each run's screenshots, step logs (`events.jsonl`) and browser traces.

A cleaned-up session cannot be rebuilt with `standin report`. To keep everything, pass
`--keep-raw`, set `keepRawData: true` in `standin.config`, or tick "Keep screenshots and raw
data" in the web app.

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

Measured on the zoo (2026-11-16), one run per persona:

| Session                                                | Opus 5.5    | Haiku 5.5     |
| ------------------------------------------------------ | ----------- | ------------- |
| Rush, Asha and Signal sign up (clean app)              | $0.21       | $0.0075       |
| Four personas sign up and create a project, per defect | $0.37–$0.52 | not measured  |
| One step                                               | about $0.01 | about $0.0003 |

Haiku is about 28 times cheaper. In its first run it also tapped about 200 px off target
on the phone screen and reported three false "major" findings on a bug-free app, so use it
for quick smoke checks and Opus 5.5 for reports you act on, until the model comparison
(`PLAN.md` 8.7) settles the default. Pick the model with `--model` or `model` in config.
Sonnet 5.5 is not measured yet.

## Limits

- Findings are simulated hypotheses, not observations of people.
- Non-technical behaviour (not knowing jargon) is enforced only by the prompt.
- CAPTCHAs, email verification and real payments are out of scope; use test accounts
  and saved logins.
- Results vary between runs; read findings across runs, never from one.
- In early runs, only one persona gave up across three planted defects; the enforced
  limits may still be too loose, which the zoo scores will show.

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
