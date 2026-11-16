import type { ModelRequest, ModelResult, StepModel } from './claude.js';
import { ZERO_USAGE } from './claude.js';

/**
 * A StepModel for tests: returns scripted JSON outputs in order and records every
 * request so tests can assert on what would have been sent.
 */
export class FakeStepModel implements StepModel {
  readonly model = 'fake';
  readonly requests: ModelRequest[] = [];
  private i = 0;

  constructor(
    private readonly outputs: (unknown | ((req: ModelRequest) => unknown))[],
    private readonly opts: { costPerCall?: number; modelMs?: number } = {},
  ) {}

  async call(req: ModelRequest): Promise<ModelResult> {
    this.requests.push(req);
    const next = this.outputs[Math.min(this.i++, this.outputs.length - 1)];
    const json = typeof next === 'function' ? (next as (r: ModelRequest) => unknown)(req) : next;
    if (json instanceof Error) throw json;
    return {
      json,
      usage: {
        ...ZERO_USAGE,
        inputTokens: 100,
        outputTokens: 50,
        costUsd: this.opts.costPerCall ?? 0.01,
      },
      modelMs: this.opts.modelMs ?? 5,
      model: this.model,
    };
  }
}
