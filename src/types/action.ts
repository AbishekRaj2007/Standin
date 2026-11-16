import { z } from 'zod';

/**
 * Everything a persona can do: what a hand can do (CLAUDE.md rule 3).
 * Coordinates are in the downscaled screenshot space the persona sees; the
 * browser layer maps them back to real pixels.
 */
export const Point = z.object({
  x: z.number().describe('x in screenshot pixels'),
  y: z.number().describe('y in screenshot pixels'),
});

export const Rect = z.object({
  x: z.number(),
  y: z.number(),
  width: z.number(),
  height: z.number(),
});
export type Rect = z.infer<typeof Rect>;

export const ClickAction = z.object({
  type: z.literal('click'),
  x: z.number().describe('x in screenshot pixels'),
  y: z.number().describe('y in screenshot pixels'),
  target: z.string().describe('what you are clicking, in your own words'),
});

export const TypeAction = z.object({
  type: z.literal('type'),
  text: z.string().describe('text typed into the focused field'),
  submit: z.boolean().describe('press Enter after typing'),
});

export const ScrollAction = z.object({
  type: z.literal('scroll'),
  direction: z.enum(['up', 'down']),
  amount: z.number().describe('wheel notches, 1 to 10'),
});

export const BackAction = z.object({ type: z.literal('back') });

export const WaitAction = z.object({
  type: z.literal('wait'),
  seconds: z.number().describe('seconds to wait, 1 to 30'),
});

export const ReadCloselyAction = z.object({
  type: z.literal('read_closely'),
  region: Rect.describe('region of the screenshot to read closely, in screenshot pixels'),
});

export const GiveUpAction = z.object({
  type: z.literal('give_up'),
  reason: z.string(),
});

export const DoneAction = z.object({
  type: z.literal('done'),
  summary: z.string(),
});

export const Action = z.discriminatedUnion('type', [
  ClickAction,
  TypeAction,
  ScrollAction,
  BackAction,
  WaitAction,
  ReadCloselyAction,
  GiveUpAction,
  DoneAction,
]);
export type Action = z.infer<typeof Action>;
export type ActionType = Action['type'];
export const ACTION_TYPES = [
  'click',
  'type',
  'scroll',
  'back',
  'wait',
  'read_closely',
  'give_up',
  'done',
] as const satisfies readonly ActionType[];
