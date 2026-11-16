/**
 * Writes scripted recordings to test/recordings/ for detector tests (PLAN.md 5.x).
 *
 * Each scenario drives the real zoo in a real browser through runOnce, so every
 * harness measurement (changes, element sizes, errors, timings) is genuine. The
 * persona's side (thoughts, expectation_met, unknown_terms, give_up) is scripted
 * to what a persona plausibly says at that step. No model is called.
 *
 * These stand in until Phase 4 runs with Claude produce real recordings (PLAN.md
 * 5.1 asks for those); they are labelled "scripted" in test/recordings/README.md.
 *
 *   pnpm tsx scripts/record-fixtures.ts [scenario...]
 */
import { mkdir, rm, rename, readdir } from 'node:fs/promises';
import path from 'node:path';
import { chromium, type Browser, type Page } from 'playwright';
import { startZoo } from '../fixtures/zoo/server.js';
import type { DefectId } from '../fixtures/zoo/defectIds.js';
import type { ModelRequest, ModelResult, StepModel } from '../src/agent/claude.js';
import { ZERO_USAGE } from '../src/agent/claude.js';
import { runOnce } from '../src/agent/run.js';
import { openSession } from '../src/browser/open.js';
import { downscaledSight } from '../src/persona/sight.js';
import { chargeSeconds } from '../src/persona/time.js';
import { loadPersona } from '../src/persona/load.js';
import { varyTraits } from '../src/persona/traits.js';
import { createRunDir, type Action, type StepOutput } from '../src/types/index.js';

type Met = StepOutput['expectation_met'];
interface Say {
  met?: Met;
  thought?: string;
  expect?: string;
  unknown?: string[];
  sees?: string;
}
type StepFn = (page: Page, scale: number) => Promise<StepOutput>;

const out = (action: Action, s: Say = {}): StepOutput => ({
  sees: s.sees ?? 'the page',
  expectation_met: s.met ?? 'yes',
  thought: s.thought ?? 'keep going',
  expectation: s.expect ?? 'it works',
  action,
  notes: '',
  unknown_terms: s.unknown ?? [],
});

async function centre(page: Page, selector: string, scale: number) {
  const b = await page.locator(selector).first().boundingBox();
  if (!b) throw new Error(`no box for ${selector}`);
  return { x: (b.x + b.width / 2) * scale, y: (b.y + b.height / 2) * scale };
}

const click =
  (selector: string, target: string, s: Say = {}): StepFn =>
  async (page, scale) =>
    out({ type: 'click', ...(await centre(page, selector, scale)), target }, s);
const type =
  (text: string, submit = false, s: Say = {}): StepFn =>
  async () =>
    out({ type: 'type', text, submit }, s);
const act =
  (action: Action, s: Say = {}): StepFn =>
  async () =>
    out(action, s);
const readAt =
  (selector: string, s: Say = {}): StepFn =>
  async (page, scale) => {
    const c = await centre(page, selector, scale);
    return out(
      {
        type: 'read_closely',
        region: { x: Math.max(0, c.x - 150), y: Math.max(0, c.y - 60), width: 300, height: 120 },
      },
      s,
    );
  };

const signUp = (submitSay: Say = {}): StepFn[] => [
  click('#signup-link', 'Sign up', { met: 'first_step', expect: 'a sign-up form' }),
  click('#name', 'name field'),
  type('Sam Lee'),
  click('#email', 'email field'),
  type('sam@example.com'),
  click('#password', 'password field'),
  type('password123'),
  click('#signup-submit', 'Create account', { expect: 'my account is created', ...submitSay }),
];

const createProject = (desc = 'A test project'): StepFn[] => [
  click('#create-project', 'Create project', { expect: 'a new project form' }),
  click('#pname', 'project name'),
  type('Apollo'),
  ...(desc ? [click('#pdesc', 'description'), type(desc)] : []),
  click('#project-submit', 'Create project button', { expect: 'my project page' }),
];

const invite: StepFn[] = [
  click('#invite-link', 'Invite teammate', { expect: 'an invite form' }),
  click('#iemail', 'email field'),
  type('teammate@example.com', true, { expect: 'the invitation is sent' }),
  act({ type: 'done', summary: 'invited my teammate' }, { expect: 'done' }),
];

interface Scenario {
  persona: string;
  defects: DefectId[];
  task: string;
  steps: StepFn[];
}

const SCENARIOS: Record<string, Scenario> = {
  'clean-rush': {
    persona: 'rush',
    defects: [],
    task: 'Sign up, create a project and invite a teammate',
    steps: [...signUp(), ...createProject(), ...invite],
  },
  'clean-signal': {
    persona: 'signal',
    defects: [],
    task: 'Sign up, create a project and invite a teammate',
    steps: [...signUp(), ...createProject(), ...invite],
  },
  'dead-button-rush': {
    persona: 'rush',
    defects: ['dead-button'],
    task: 'Sign up for an account',
    steps: [
      ...signUp(),
      click('#signup-submit', 'Create account again', {
        met: 'no',
        thought: 'nothing happened, try again',
        expect: 'account created this time',
      }),
      click('#signup-submit', 'Create account once more', {
        met: 'no',
        thought: 'still nothing',
        expect: 'something, anything',
      }),
      act(
        { type: 'give_up', reason: 'The Create account button does nothing.' },
        { met: 'no', thought: 'broken, leaving' },
      ),
    ],
  },
  'slow-endpoint-signal': {
    persona: 'signal',
    defects: ['slow-endpoint'],
    task: 'Sign up and create your first project',
    steps: [
      ...signUp(),
      ...createProject(),
      act({ type: 'done', summary: 'project created, but it took forever' }, { met: 'partly' }),
    ],
  },
  'silent-form-error-rush': {
    persona: 'rush',
    defects: ['silent-form-error'],
    task: 'Sign up and create your first project',
    steps: [
      ...signUp(),
      ...createProject(''),
      click('#project-submit', 'Create project button again', {
        met: 'no',
        thought: 'it just reloaded the form',
        expect: 'my project page',
      }),
      act(
        { type: 'give_up', reason: 'The form keeps coming back with no explanation.' },
        { met: 'no' },
      ),
    ],
  },
  'tiny-tap-target-signal': {
    persona: 'signal',
    defects: ['tiny-tap-target'],
    task: 'Sign up for an account',
    steps: [...signUp(), act({ type: 'done', summary: 'signed up' })],
  },
  'tiny-tap-target-rush': {
    persona: 'rush',
    defects: ['tiny-tap-target'],
    task: 'Sign up for an account',
    steps: [...signUp(), act({ type: 'done', summary: 'signed up' })],
  },
  'misleading-link-asha': {
    persona: 'asha',
    defects: ['misleading-link'],
    task: 'Sign up, create a project and invite a teammate',
    steps: [
      ...signUp(),
      click('header a[href="/pricing"]', 'Invite your team', {
        expect: 'a page to invite people',
      }),
      act(
        { type: 'back' },
        { met: 'no', thought: 'this is a pricing page, not invites', expect: 'my dashboard' },
      ),
      click('header a[href="/pricing"]', 'Invite your team', {
        thought: 'maybe I missed something',
        expect: 'an invite page',
      }),
      act({ type: 'back' }, { met: 'no', thought: 'pricing again', expect: 'dashboard' }),
      ...createProject(),
      ...invite,
    ],
  },
  'jargon-label-asha': {
    persona: 'asha',
    defects: ['jargon-label'],
    task: 'Sign up and create your first project',
    steps: [
      ...signUp(),
      readAt('#create-project', {
        thought: 'what does this button mean?',
        unknown: ['Provision tenant workspace'],
        expect: 'to understand the button',
      }),
      readAt('#create-project', {
        unknown: ['tenant', 'provision'],
        thought: 'still not sure',
        met: 'partly',
      }),
      readAt('main h1', { thought: 'looking for a create button', met: 'no' }),
      act(
        {
          type: 'give_up',
          reason:
            'I do not know what "Provision tenant workspace" means and I cannot find a way to create a project.',
        },
        { met: 'no', unknown: ['tenant'] },
      ),
    ],
  },
  'below-fold-rush': {
    persona: 'rush',
    defects: ['below-fold-submit'],
    task: 'Sign up for an account',
    steps: [
      ...signUp().slice(0, 7),
      readAt('main h1', { thought: 'where is the submit button?', met: 'no' }),
      act(
        { type: 'give_up', reason: 'I filled it in but there is no button to submit.' },
        { met: 'no' },
      ),
    ],
  },
};

class ScriptModel implements StepModel {
  readonly model = 'scripted';
  private i = 0;
  constructor(
    private readonly page: Page,
    private readonly scale: number,
    private readonly steps: StepFn[],
  ) {}
  async call(_req: ModelRequest): Promise<ModelResult> {
    const fn = this.steps[Math.min(this.i++, this.steps.length - 1)]!;
    return {
      json: await fn(this.page, this.scale),
      usage: ZERO_USAGE,
      modelMs: 0,
      model: this.model,
    };
  }
}

async function record(browser: Browser, name: string, s: Scenario, dest: string) {
  const persona = loadPersona(s.persona);
  const zoo = await startZoo({ port: 0, defects: s.defects });
  const o = await openSession({ device: persona.device, browser, tracing: false });
  const tmp = path.join(dest, `.tmp-${name}`);
  await rm(tmp, { recursive: true, force: true });
  await mkdir(tmp, { recursive: true });
  try {
    const run = await createRunDir({
      root: tmp,
      persona: persona.name,
      n: 1,
      now: new Date(Date.UTC(2026, 10, 16)),
    });
    const r = await runOnce(
      {
        url: zoo.url,
        task: s.task,
        persona,
        traits: { ...varyTraits(persona, 1), patienceSeconds: 10_000 },
        seed: 1,
        maxSteps: s.steps.length + 1,
        maxCostUsd: 1,
        effort: 'medium',
        run,
        platform: { os: 'scripted', arch: 'scripted', chip: null, node: process.version },
        cpuSlowdown: null,
      },
      {
        model: new ScriptModel(o.page, persona.screenshotScale, s.steps),
        browser: o.session,
        charge: chargeSeconds,
        sight: downscaledSight,
      },
    );
    const final = path.join(dest, name);
    await rm(final, { recursive: true, force: true });
    await mkdir(final, { recursive: true });
    await rename(path.join(run.dir, 'events.jsonl'), path.join(final, 'events.jsonl'));
    console.log(`${name}: ${r.outcome} after ${r.steps} steps`);
  } finally {
    await o.close();
    await zoo.close();
    await rm(tmp, { recursive: true, force: true });
  }
}

const dest = path.resolve('test/recordings');
const wanted = process.argv.slice(2);
const browser = await chromium.launch();
try {
  for (const [name, s] of Object.entries(SCENARIOS)) {
    if (wanted.length && !wanted.includes(name)) continue;
    await record(browser, name, s, dest);
  }
} finally {
  await browser.close();
}
console.log((await readdir(dest)).filter((f) => !f.startsWith('.')).join('\n'));
