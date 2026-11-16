import type { Action, ChangeReport, PatienceLevel, Persona } from '../types/index.js';
import { loadPrompt, render } from './prompts.js';

export interface SystemPromptInput {
  persona: Persona;
  task: string;
  shotWidth: number;
  shotHeight: number;
}

/**
 * The byte-stable prefix: persona, task and rules only. No timestamps, run IDs or
 * per-run variation, so that it caches across steps and runs (CLAUDE.md).
 */
export function buildSystemPrompt(i: SystemPromptInput): string {
  const p = i.persona;
  const unknown = p.unknownConcepts.length
    ? `# Things you do not know\n\nYou do not know what these mean, and you do not pretend to: ${p.unknownConcepts.join(', ')}. When you meet one of these, or any other word you do not understand, say so in \`unknown_terms\` and do not guess what it does.`
    : '';
  return render(loadPrompt('system'), {
    displayName: p.displayName,
    description: p.description.trim(),
    voice: p.voice.trim(),
    unknownConceptsBlock: unknown,
    task: i.task.trim(),
    shotWidth: i.shotWidth,
    shotHeight: i.shotHeight,
    deviceName: p.device.isMobile ? 'phone' : 'computer',
    notesCap: p.notesCap,
  }).replace(/\n{3,}/g, '\n\n');
}

export interface StepPromptInput {
  step: number;
  notes: string;
  lastAction: Action | null;
  lastExpectation: string | null;
  change: ChangeReport | null;
  patience: PatienceLevel;
  closeRead: boolean;
}

export function describeAction(a: Action | null): string {
  if (!a) return 'nothing yet (this is your first look)';
  switch (a.type) {
    case 'click':
      return `clicked ${a.target}`;
    case 'type':
      return `typed "${a.text}"${a.submit ? ' and pressed Enter' : ''}`;
    case 'scroll':
      return `scrolled ${a.direction}`;
    case 'back':
      return 'pressed back';
    case 'wait':
      return `waited ${a.seconds} seconds`;
    case 'read_closely':
      return 'read part of the screen closely';
    case 'give_up':
      return 'gave up';
    case 'done':
      return 'said you were done';
  }
}

/**
 * What a person could tell changed, in plain words. Never URLs, selectors or
 * request details (CLAUDE.md rule 1).
 */
export function describeChange(c: ChangeReport | null, last: Action | null): string {
  if (!last) return 'nothing yet';
  if (last.type === 'read_closely') return 'you looked more closely; the close-up is attached';
  if (!c) return 'nothing to report';
  switch (c.kind) {
    case 'navigation':
      return 'a new page loaded';
    case 'network':
    case 'dom':
      return 'something on the page changed';
    case 'input':
      return 'your typing appeared in the field';
    case 'focus':
      return 'the thing you clicked is now selected (for a text field, the cursor is in it)';
    case 'none':
      return 'nothing on the screen seemed to change';
  }
}

const PATIENCE_TEXT: Record<PatienceLevel, string> = {
  fine: 'fine, you have time',
  restless: 'getting restless; this is taking longer than you wanted',
  about_to_leave: 'about to leave; you will not put up with much more',
  gone: 'out of patience',
};

export function buildStepPrompt(i: StepPromptInput): string {
  return render(loadPrompt('step'), {
    step: i.step,
    notes: i.notes.trim() || '(none)',
    lastAction: describeAction(i.lastAction),
    lastExpectation: i.lastExpectation ?? '(nothing yet)',
    changeReport: describeChange(i.change, i.lastAction),
    patience: PATIENCE_TEXT[i.patience],
    closeReadBlock: i.closeRead
      ? 'The first picture is the close-up you asked for, at full sharpness. The second is your whole screen.\n\n'
      : '',
    closeReadSuffix: i.closeRead ? ' after the close-up' : '',
  });
}
