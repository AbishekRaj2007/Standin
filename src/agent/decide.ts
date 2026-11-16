import { StepOutput, type Usage } from '../types/index.js';
import { addUsage, ZERO_USAGE, type ModelImage, type StepModel } from './claude.js';

export class InvalidStepOutputError extends Error {
  constructor(
    readonly issues: string,
    readonly usage: Usage,
  ) {
    super(`Claude returned an invalid step twice: ${issues}`);
    this.name = 'InvalidStepOutputError';
  }
}

export interface DecideContext {
  system: string;
  stepText: string;
  /** Screenshot space, used to check coordinates. */
  shot: { width: number; height: number };
}

export interface Decision {
  output: StepOutput;
  usage: Usage;
  modelMs: number;
  retries: number;
  model: string;
}

/**
 * Checks the zod schema plus the constraints that structured outputs cannot
 * enforce (numeric ranges are stripped from the JSON schema sent to the API).
 */
export function validateStep(
  json: unknown,
  shot: { width: number; height: number },
): { ok: true; value: StepOutput } | { ok: false; issues: string } {
  const r = StepOutput.safeParse(json);
  if (!r.success) {
    return {
      ok: false,
      issues: r.error.issues.map((i) => `${i.path.join('.') || '(root)'}: ${i.message}`).join('; '),
    };
  }
  const a = r.data.action;
  const inShot = (x: number, y: number) => x >= 0 && y >= 0 && x <= shot.width && y <= shot.height;
  if (a.type === 'click' && !inShot(a.x, a.y))
    return {
      ok: false,
      issues: `click (${a.x}, ${a.y}) is outside the ${shot.width}x${shot.height} picture`,
    };
  if (a.type === 'scroll' && (a.amount < 1 || a.amount > 10))
    return { ok: false, issues: 'scroll amount must be 1 to 10' };
  if (a.type === 'wait' && (a.seconds < 1 || a.seconds > 30))
    return { ok: false, issues: 'wait seconds must be 1 to 30' };
  if (
    a.type === 'read_closely' &&
    (a.region.width <= 0 || a.region.height <= 0 || !inShot(a.region.x, a.region.y))
  )
    return { ok: false, issues: 'read_closely region must lie on the picture and have a size' };
  return { ok: true, value: r.data };
}

/** One model request per step; an invalid output gets exactly one retry. */
export async function decideStep(
  model: StepModel,
  ctx: DecideContext,
  images: ModelImage[],
): Promise<Decision> {
  let usage = ZERO_USAGE;
  let modelMs = 0;
  let text = ctx.stepText;
  for (let attempt = 0; attempt < 2; attempt++) {
    const r = await model.call({ system: ctx.system, images, text });
    usage = addUsage(usage, r.usage);
    modelMs += r.modelMs;
    const v = validateStep(r.json, ctx.shot);
    if (v.ok) return { output: v.value, usage, modelMs, retries: attempt, model: r.model };
    if (attempt === 1) throw new InvalidStepOutputError(v.issues, usage);
    text = `${ctx.stepText}\n\nYour previous answer could not be used (${v.issues}). Answer again.`;
  }
  throw new Error('unreachable');
}
