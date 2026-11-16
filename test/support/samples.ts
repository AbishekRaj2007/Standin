import type {
  Event,
  Measurements,
  Persona,
  StepOutput,
  Finding,
  Usage,
} from '../../src/types/index.js';

export function samplePersona(overrides: Partial<Persona> = {}): Persona {
  return {
    name: 'rush',
    displayName: 'Rush',
    description: 'Impatient',
    device: {
      name: 'desktop',
      viewport: { width: 1280, height: 800 },
      deviceScaleFactor: 1,
      isMobile: false,
      hasTouch: false,
    },
    throttle: { cpuBenchTargetMs: null, network: null },
    patienceSeconds: 120,
    readingWpm: 400,
    screenshotScale: 0.5,
    notesCap: 200,
    unknownConcepts: [],
    voice: 'terse',
    waitPenalty: 1,
    ...overrides,
  };
}

export function sampleStepOutput(overrides: Partial<StepOutput> = {}): StepOutput {
  return {
    sees: 'A landing page',
    expectation_met: 'first_step',
    thought: 'Find sign up',
    expectation: 'A sign-up form appears',
    action: { type: 'click', x: 10, y: 20, target: 'Sign up button' },
    notes: '',
    unknown_terms: [],
    ...overrides,
  };
}

export function sampleMeasurements(overrides: Partial<Measurements> = {}): Measurements {
  return {
    url: 'http://localhost:4100/',
    title: 'Zoo',
    viewport: { width: 1280, height: 800 },
    isMobile: false,
    sinceSettledMs: 100,
    consoleErrors: [],
    failedRequests: [],
    slowResponses: [],
    blockedRequests: [],
    visibleErrorTexts: [],
    element: null,
    formSubmit: false,
    sameFormAfter: false,
    change: null,
    regionWordCount: null,
    loadMs: null,
    ...overrides,
  };
}

export const zeroUsage: Usage = {
  inputTokens: 0,
  outputTokens: 0,
  cacheReadTokens: 0,
  cacheWriteTokens: 0,
  costUsd: 0,
};

export function sampleStart(): Extract<Event, { kind: 'start' }> {
  return {
    kind: 'start',
    runId: 'r1',
    at: '2026-11-16T00:00:00.000Z',
    url: 'http://localhost:4100/',
    task: 'Sign up',
    persona: samplePersona(),
    traits: { patienceSeconds: 120, readingWpm: 400 },
    seed: 1,
    cpuSlowdown: null,
    model: 'fake',
    effort: 'medium',
    platform: { os: 'darwin', arch: 'arm64', chip: 'Apple Silicon', node: 'v22.0.0' },
  };
}

export function sampleStep(
  step: number,
  overrides: Partial<Extract<Event, { kind: 'step' }>> = {},
): Extract<Event, { kind: 'step' }> {
  return {
    kind: 'step',
    step,
    at: '2026-11-16T00:00:01.000Z',
    screenshot: `shots/${String(step).padStart(4, '0')}.png`,
    screenshotScale: 0.5,
    closeReadShot: null,
    output: sampleStepOutput(),
    measurements: sampleMeasurements(),
    usage: zeroUsage,
    modelMs: 1000,
    retries: 0,
    personaSeconds: 2,
    patienceRemaining: 100,
    patienceLevel: 'fine',
    ...overrides,
  };
}

export function sampleEnd(): Extract<Event, { kind: 'end' }> {
  return {
    kind: 'end',
    at: '2026-11-16T00:00:05.000Z',
    outcome: 'done',
    reason: 'finished',
    steps: 1,
    totalUsage: zeroUsage,
    personaSeconds: 2,
  };
}

export function sampleFinding(): Finding {
  return {
    id: 'f1',
    simulated: true,
    page: '/signup',
    target: 'Create account',
    signalTypes: ['dead_click'],
    severity: 'major',
    endedRun: false,
    agreement: true,
    confidence: { runsAffected: 2, totalRuns: 3, share: 2 / 3 },
    personas: ['rush'],
    occurrences: [{ runId: 'r1', persona: 'rush', step: 3, signalType: 'dead_click', quote: null }],
    summary: 'Dead click on Create account',
    writeUp: null,
  };
}
