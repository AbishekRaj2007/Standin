import Anthropic from '@anthropic-ai/sdk';
import { describe, expect, it, vi } from 'vitest';
import { z } from 'zod';
import {
  buildParams,
  ClaudeStepModel,
  costUsd,
  ModelApiError,
  ModelMaxTokensError,
  ModelRefusalError,
  type ClaudeOptions,
} from './claude.js';
import { FakeStepModel } from './fakeModel.js';

const schema = z.object({ answer: z.string() });

describe('refusal fallback', () => {
  const req = { system: 'S', images: [], text: 't' };
  it('is sent to Opus 5.5 and Sonnet 5.5 but not to Haiku 5.5, which has none', () => {
    for (const [model, expected] of [
      ['claude-opus-5-5', true],
      ['claude-sonnet-5-5', true],
      ['claude-haiku-5-5', false],
    ] as const) {
      const p = buildParams({ model, effort: 'medium', schema }, req) as unknown as Record<
        string,
        unknown
      >;
      expect('fallbacks' in p, model).toBe(expected);
      expect('betas' in p, model).toBe(expected);
    }
  });
});

function fakeClient(message: Partial<Anthropic.Beta.BetaMessage> | Error) {
  const stream = vi.fn(() => ({
    finalMessage: async () => {
      if (message instanceof Error) throw message;
      return {
        model: 'claude-opus-5-5',
        stop_reason: 'end_turn',
        stop_details: null,
        content: [{ type: 'text', text: '{"answer":"hi"}' }],
        usage: {
          input_tokens: 1000,
          output_tokens: 200,
          cache_read_input_tokens: 3000,
          cache_creation_input_tokens: 0,
        },
        ...message,
      } as Anthropic.Beta.BetaMessage;
    },
  }));
  return {
    client: { beta: { messages: { stream } } } as unknown as Pick<Anthropic, 'beta'>,
    stream,
  };
}

function model(client: Pick<Anthropic, 'beta'>, over: Partial<ClaudeOptions> = {}) {
  let t = 0;
  return new ClaudeStepModel({
    model: 'claude-opus-5-5',
    effort: 'medium',
    schema,
    client,
    now: () => (t += 1500),
    ...over,
  });
}

const req = { system: 'SYSTEM', images: [{ png: Buffer.from('png') }], text: 'step' };

describe('ClaudeStepModel', () => {
  it('returns json, usage, cost and model time', async () => {
    const { client, stream } = fakeClient({});
    const r = await model(client).call(req);
    expect(r.json).toEqual({ answer: 'hi' });
    expect(r.modelMs).toBe(1500);
    expect(r.usage.cacheReadTokens).toBe(3000);
    expect(r.usage.costUsd).toBeCloseTo((1000 * 4 + 3000 * 0.2 + 200 * 20) / 1e6);
    const params = (stream.mock.calls[0] as unknown[])[0] as Record<string, unknown>;
    expect(params.model).toBe('claude-opus-5-5');
    expect(params).not.toHaveProperty('tool_choice');
  });

  it('turns refusal into a typed error', async () => {
    const { client } = fakeClient({
      stop_reason: 'refusal',
      stop_details: { type: 'refusal', category: 'cyber', explanation: 'no' },
    } as Partial<Anthropic.Beta.BetaMessage>);
    await expect(model(client).call(req)).rejects.toBeInstanceOf(ModelRefusalError);
  });

  it('turns max_tokens into a typed error', async () => {
    const { client } = fakeClient({ stop_reason: 'max_tokens' });
    await expect(model(client).call(req)).rejects.toBeInstanceOf(ModelMaxTokensError);
  });

  it('maps SDK errors to one-line explanations', async () => {
    const err = new Anthropic.RateLimitError(429, { type: 'error' }, 'slow down', new Headers());
    const { client } = fakeClient(err);
    const e = await model(client)
      .call(req)
      .catch((x: unknown) => x);
    expect(e).toBeInstanceOf(ModelApiError);
    expect((e as ModelApiError).retryable).toBe(true);
    const conn = fakeClient(new Anthropic.APIConnectionError({ message: 'down' }));
    expect(
      (
        (await model(conn.client)
          .call(req)
          .catch((x: unknown) => x)) as Error
      ).message,
    ).toMatch(/Could not reach/);
  });

  it('marks unparseable text instead of throwing', async () => {
    const { client } = fakeClient({ content: [{ type: 'text', text: 'oops', citations: null }] });
    expect((await model(client).call(req)).json).toEqual({ __unparseable: 'oops' });
  });

  it('builds a cacheable request with images before text', () => {
    const p = buildParams({ model: 'claude-opus-5-5', effort: 'low', schema }, req) as unknown as {
      system: { cache_control: unknown }[];
      messages: { content: { type: string }[] }[];
      output_config: { effort: string; format: unknown };
      thinking: unknown;
    };
    expect(p.system[0]!.cache_control).toEqual({ type: 'ephemeral' });
    expect(p.messages[0]!.content.map((c) => c.type)).toEqual(['image', 'text']);
    expect(p.output_config.effort).toBe('low');
    expect(p.output_config.format).toBeTruthy();
    expect(p.thinking).toEqual({ type: 'adaptive' });
  });

  it('prices unknown models as Opus', () => {
    const u = { inputTokens: 1e6, outputTokens: 0, cacheReadTokens: 0, cacheWriteTokens: 0 };
    expect(costUsd('mystery', u)).toBe(4);
    expect(costUsd('claude-haiku-5-5', u)).toBe(0.1);
  });
});

describe('FakeStepModel', () => {
  it('replays outputs and records requests', async () => {
    const f = new FakeStepModel([{ a: 1 }, { a: 2 }]);
    expect((await f.call(req)).json).toEqual({ a: 1 });
    expect((await f.call(req)).json).toEqual({ a: 2 });
    expect((await f.call(req)).json).toEqual({ a: 2 });
    expect(f.requests).toHaveLength(3);
  });
});
