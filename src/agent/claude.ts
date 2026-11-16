/**
 * All Claude calls live here (CLAUDE.md "Claude API usage").
 *
 * Docs read for this file (2026-11-16), from the Anthropic `claude-api` reference
 * bundled with Claude Code and the pages it points to:
 *   - TypeScript SDK README: client init, vision (base64 images), prompt caching,
 *     adaptive thinking + effort, typed errors, stop reasons
 *     https://platform.claude.com/docs/en/build-with-claude/vision
 *     https://platform.claude.com/docs/en/build-with-claude/prompt-caching
 *     https://platform.claude.com/docs/en/api/messages/create
 *   - Structured outputs: `output_config.format`, JSON-schema limits (numeric and
 *     string constraints are stripped by the SDK and must be checked client-side),
 *     `zodOutputFormat` from `@anthropic-ai/sdk/helpers/zod`
 *     https://platform.claude.com/docs/en/build-with-claude/structured-outputs
 *   - Streaming: `messages.stream(...)` + `finalMessage()`
 *     https://platform.claude.com/docs/en/build-with-claude/streaming
 *   - Errors: `Anthropic.APIConnectionError` before `Anthropic.APIError`; 429/5xx retryable
 *     https://platform.claude.com/docs/en/api/errors
 *   - Refusals and server-side fallback (`fallbacks: "default"`, beta
 *     `server-side-fallback-2026-07-01`), `stop_details`
 *     https://platform.claude.com/docs/en/build-with-claude/refusals-and-fallback
 *
 * Exact request shape for one persona step (CLAUDE.md rule 6: one request per step):
 *
 *   client.beta.messages.stream({
 *     model,                                  // from config, default claude-opus-5-5
 *     max_tokens: 16000,
 *     thinking: { type: 'adaptive' },         // left adaptive; Opus 5.5 rejects 'disabled'
 *     output_config: { effort, format: zodOutputFormat(StepOutput) },
 *     betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default',   // opt-out in config
 *     system: [{ type: 'text', text: <persona + task + rules>,           // byte-stable prefix
 *                cache_control: { type: 'ephemeral' } }],                // cache breakpoint
 *     messages: [{ role: 'user', content: [
 *       { type: 'image', source: { type: 'base64', media_type: 'image/png', data } }, ...,
 *       { type: 'text', text: <notes, last expectation, change report, patience> },
 *     ]}],
 *   }).finalMessage()
 *
 * No forced tool_choice (current models reject it). stop_reason is checked before
 * content is read: 'refusal' and 'max_tokens' become typed errors. Token usage,
 * cost and model time come back with every call; model time is never charged to
 * the persona (PLAN.md A10).
 */
import Anthropic from '@anthropic-ai/sdk';
import { zodOutputFormat } from '@anthropic-ai/sdk/helpers/zod';
import type { z } from 'zod';
import type { Effort, Usage } from '../types/index.js';

// ---------- pricing ----------

/** USD per million tokens. Cache writes (5-minute TTL) bill at 1.25x input. */
interface Price {
  input: number;
  output: number;
  cacheRead: number;
}
const PRICES: Record<string, Price> = {
  'claude-opus-5-5': { input: 4, output: 20, cacheRead: 0.2 },
  'claude-sonnet-5-5': { input: 2, output: 10, cacheRead: 0.1 },
  'claude-haiku-5-5': { input: 0.1, output: 0.5, cacheRead: 0.01 },
};
/** Unknown models are priced as Opus so that estimates err high. */
const FALLBACK_PRICE: Price = PRICES['claude-opus-5-5']!;

export const KNOWN_MODELS = Object.keys(PRICES);

export function priceFor(model: string): Price {
  return PRICES[model] ?? FALLBACK_PRICE;
}

export function costUsd(model: string, u: Omit<Usage, 'costUsd'>): number {
  const p = priceFor(model);
  return (
    (u.inputTokens * p.input +
      u.cacheWriteTokens * p.input * 1.25 +
      u.cacheReadTokens * p.cacheRead +
      u.outputTokens * p.output) /
    1_000_000
  );
}

export function addUsage(a: Usage, b: Usage): Usage {
  return {
    inputTokens: a.inputTokens + b.inputTokens,
    outputTokens: a.outputTokens + b.outputTokens,
    cacheReadTokens: a.cacheReadTokens + b.cacheReadTokens,
    cacheWriteTokens: a.cacheWriteTokens + b.cacheWriteTokens,
    costUsd: a.costUsd + b.costUsd,
  };
}

export const ZERO_USAGE: Usage = {
  inputTokens: 0,
  outputTokens: 0,
  cacheReadTokens: 0,
  cacheWriteTokens: 0,
  costUsd: 0,
};

// ---------- errors ----------

export class ModelRefusalError extends Error {
  constructor(
    readonly category: string | null,
    readonly explanation: string | null,
    readonly usage: Usage,
  ) {
    super(`Claude declined the request${category ? ` (${category})` : ''}`);
    this.name = 'ModelRefusalError';
  }
}

export class ModelMaxTokensError extends Error {
  constructor(readonly usage: Usage) {
    super('Claude hit max_tokens before finishing the step output');
    this.name = 'ModelMaxTokensError';
  }
}

export class ModelApiError extends Error {
  constructor(
    message: string,
    readonly status: number | null,
    readonly retryable: boolean,
    override readonly cause?: unknown,
  ) {
    super(message);
    this.name = 'ModelApiError';
  }
}

/** One-line explanation of an SDK error, most specific class first. */
export function explainSdkError(err: unknown): ModelApiError {
  if (err instanceof Anthropic.AuthenticationError)
    return new ModelApiError(
      'The Anthropic API key was rejected. Check ANTHROPIC_API_KEY.',
      401,
      false,
      err,
    );
  if (err instanceof Anthropic.PermissionDeniedError)
    return new ModelApiError('This API key is not allowed to use that model.', 403, false, err);
  if (err instanceof Anthropic.NotFoundError)
    return new ModelApiError(
      'Model not found. Check the model ID in your config.',
      404,
      false,
      err,
    );
  if (err instanceof Anthropic.BadRequestError)
    return new ModelApiError(`The API rejected the request: ${err.message}`, 400, false, err);
  if (err instanceof Anthropic.RateLimitError)
    return new ModelApiError('Rate limited by the Anthropic API.', 429, true, err);
  if (err instanceof Anthropic.InternalServerError)
    return new ModelApiError(`Anthropic API error ${err.status}.`, err.status ?? 500, true, err);
  if (err instanceof Anthropic.APIConnectionError)
    return new ModelApiError('Could not reach the Anthropic API.', null, true, err);
  if (err instanceof Anthropic.APIError)
    return new ModelApiError(`Anthropic API error: ${err.message}`, err.status ?? null, false, err);
  return new ModelApiError(String(err), null, false, err);
}

// ---------- the StepModel seam ----------

export interface ModelImage {
  png: Buffer;
}

export interface ModelRequest {
  /** Byte-stable prefix: persona, task, rules. Cached. */
  system: string;
  images: ModelImage[];
  /** Volatile per-step text, after the cache breakpoint. */
  text: string;
}

export interface ModelResult {
  /** Parsed JSON from the structured output; validated by the caller. */
  json: unknown;
  usage: Usage;
  modelMs: number;
  model: string;
}

/** The small type other code depends on, so unit tests can pass a fake. */
export interface StepModel {
  readonly model: string;
  call(req: ModelRequest): Promise<ModelResult>;
}

export interface ClaudeOptions {
  model: string;
  effort: Effort;
  /** JSON schema for the output, as a zod schema. */
  schema: z.ZodType;
  maxTokens?: number;
  refusalFallback?: boolean;
  /** Injectable for tests. */
  client?: Pick<Anthropic, 'beta'>;
  now?: () => number;
  /** Logs one line of token usage per request (CLAUDE.md). */
  onUsage?: (u: Usage, model: string) => void;
}

/**
 * Server-side refusal fallback exists for Fable, Opus 5 / 5.5 and Sonnet 5.5;
 * Haiku 5.5 has none (claude-api docs, Migrating to Claude Haiku 5.5), so the
 * parameter is left off there rather than risk a 400.
 */
export function supportsRefusalFallback(model: string): boolean {
  return /^claude-(fable|mythos)-5|^claude-opus-5|^claude-sonnet-5-5/.test(model);
}

type StreamParams = Parameters<Anthropic['beta']['messages']['stream']>[0];

export function buildParams(opts: ClaudeOptions, req: ModelRequest): StreamParams {
  const content: Anthropic.Beta.BetaContentBlockParam[] = [
    ...req.images.map((img): Anthropic.Beta.BetaImageBlockParam => ({
      type: 'image',
      source: { type: 'base64', media_type: 'image/png', data: img.png.toString('base64') },
    })),
    { type: 'text', text: req.text },
  ];
  const fallback = (opts.refusalFallback ?? true) && supportsRefusalFallback(opts.model);
  return {
    model: opts.model,
    max_tokens: opts.maxTokens ?? 16000,
    thinking: { type: 'adaptive' },
    output_config: { effort: opts.effort, format: zodOutputFormat(opts.schema) },
    ...(fallback
      ? { betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default' as const }
      : {}),
    system: [{ type: 'text', text: req.system, cache_control: { type: 'ephemeral' } }],
    messages: [{ role: 'user', content }],
  };
}

function usageOf(model: string, u: Anthropic.Beta.BetaUsage | undefined): Usage {
  const base = {
    inputTokens: u?.input_tokens ?? 0,
    outputTokens: u?.output_tokens ?? 0,
    cacheReadTokens: u?.cache_read_input_tokens ?? 0,
    cacheWriteTokens: u?.cache_creation_input_tokens ?? 0,
  };
  return { ...base, costUsd: costUsd(model, base) };
}

export class ClaudeStepModel implements StepModel {
  readonly model: string;
  private readonly client: Pick<Anthropic, 'beta'>;

  constructor(private readonly opts: ClaudeOptions) {
    this.model = opts.model;
    this.client = opts.client ?? new Anthropic();
  }

  async call(req: ModelRequest): Promise<ModelResult> {
    const now = this.opts.now ?? Date.now;
    const t0 = now();
    let message: Anthropic.Beta.BetaMessage;
    try {
      message = await this.client.beta.messages.stream(buildParams(this.opts, req)).finalMessage();
    } catch (err) {
      throw explainSdkError(err);
    }
    const modelMs = now() - t0;
    const served = message.model ?? this.model;
    const usage = usageOf(served, message.usage);
    this.opts.onUsage?.(usage, served);

    if (message.stop_reason === 'refusal') {
      throw new ModelRefusalError(
        message.stop_details?.category ?? null,
        message.stop_details?.explanation ?? null,
        usage,
      );
    }
    if (message.stop_reason === 'max_tokens') throw new ModelMaxTokensError(usage);

    const text = message.content
      .filter((b): b is Anthropic.Beta.BetaTextBlock => b.type === 'text')
      .map((b) => b.text)
      .join('');
    let json: unknown;
    try {
      json = JSON.parse(text);
    } catch {
      json = { __unparseable: text.slice(0, 2000) };
    }
    return { json, usage, modelMs, model: served };
  }
}

export function formatUsage(u: Usage, model: string): string {
  return (
    `[tokens] ${model} in=${u.inputTokens} out=${u.outputTokens} ` +
    `cache_read=${u.cacheReadTokens} cache_write=${u.cacheWriteTokens} $${u.costUsd.toFixed(4)}`
  );
}

// ---------- estimates ----------

/**
 * Rough per-step cost before any run has been measured. Assumptions, stated so
 * they can be replaced by measured numbers (PLAN.md 8.2): about 1,500 cached
 * system tokens, an image of ceil(w/28) * ceil(h/28) visual tokens (computer-use
 * docs, Opus 4.7 and later), 300 tokens of step text, and 1,500 output tokens
 * including thinking at medium effort.
 */
export function estimateStepCostUsd(
  model: string,
  shot: { width: number; height: number },
): number {
  const imageTokens = imageTokensFor(shot);
  return costUsd(model, {
    inputTokens: imageTokens + 300,
    cacheReadTokens: 1500,
    cacheWriteTokens: 0,
    outputTokens: 1500,
  });
}

export function imageTokensFor(shot: { width: number; height: number }): number {
  return Math.ceil(shot.width / 28) * Math.ceil(shot.height / 28);
}

// ---------- click-accuracy spike (PLAN.md 3.7) ----------

/**
 * Asks Claude to click a named target using Anthropic's computer toolset
 * (`computer_toolset_20260801`, GA, no beta header; docs:
 * https://platform.claude.com/docs/en/agents-and-tools/tool-use/computer-use-tool).
 * The screenshot goes in the first user message; the first `left_click`
 * tool_use's `input.coordinate` ([x, y] in screenshot pixels) is the answer.
 * Used only by the spike script to compare against plain coordinates.
 */
export async function computerToolsetClick(opts: {
  model: string;
  effort: Effort;
  png: Buffer;
  instruction: string;
  client?: Pick<Anthropic, 'messages'>;
}): Promise<{ point: { x: number; y: number } | null; usage: Usage; modelMs: number }> {
  const client = opts.client ?? new Anthropic();
  const t0 = Date.now();
  let message: Anthropic.Message;
  try {
    message = await client.messages
      .stream({
        model: opts.model,
        max_tokens: 16000,
        thinking: { type: 'adaptive' },
        output_config: { effort: opts.effort },
        tools: [{ type: 'computer_toolset_20260801' }],
        messages: [
          {
            role: 'user',
            content: [
              {
                type: 'image',
                source: {
                  type: 'base64',
                  media_type: 'image/png',
                  data: opts.png.toString('base64'),
                },
              },
              {
                type: 'text',
                text: `This is the current screenshot. ${opts.instruction} Do it with a single left_click; do not take another screenshot.`,
              },
            ],
          },
        ],
      })
      .finalMessage();
  } catch (err) {
    throw explainSdkError(err);
  }
  const usage = usageOf(message.model ?? opts.model, message.usage as Anthropic.Beta.BetaUsage);
  if (message.stop_reason === 'refusal') throw new ModelRefusalError(null, null, usage);
  if (message.stop_reason === 'max_tokens') throw new ModelMaxTokensError(usage);
  for (const block of message.content) {
    if (
      block.type === 'tool_use' &&
      block.toolset_name === 'computer' &&
      block.name === 'left_click'
    ) {
      const c = (block.input as { coordinate?: unknown }).coordinate;
      if (Array.isArray(c) && c.length === 2 && c.every((n) => typeof n === 'number'))
        return { point: { x: c[0] as number, y: c[1] as number }, usage, modelMs: Date.now() - t0 };
    }
  }
  return { point: null, usage, modelMs: Date.now() - t0 };
}
