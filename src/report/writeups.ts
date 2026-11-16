import { z } from 'zod';
import type { StepModel } from '../agent/claude.js';
import { loadPrompt } from '../agent/prompts.js';
import type { Finding, Usage, WriteUp } from '../types/index.js';
import type { Report } from './build.js';

export const WriteUpItem = z.object({
  id: z.string(),
  title: z.string(),
  description: z.string(),
  suggestedFix: z.string(),
  citedStep: z.object({ runId: z.string(), step: z.number().int() }),
});
export const WriteUpBatch = z.object({ items: z.array(WriteUpItem) });

export const MAX_WRITEUPS = 15;

/** Phrases that predict real-user behaviour (CLAUDE.md rule 7). */
const FORBIDDEN =
  /\b(real )?(users|customers|people|visitors) (will|would always|are going to)\b|\breal users\b/i;

export function writeUpRequestText(findings: Finding[]): string {
  const items = findings.slice(0, MAX_WRITEUPS).map((f) => ({
    id: f.id,
    page: f.page,
    target: f.target,
    measured: f.summary,
    severity: f.severity,
    endedRun: f.endedRun,
    personas: f.personas,
    occurrences: f.occurrences.slice(0, 6).map((o) => ({
      runId: o.runId,
      step: o.step,
      persona: o.persona,
      said: o.quote,
    })),
  }));
  return `Findings:\n${JSON.stringify(items, null, 2)}`;
}

export function validateWriteUp(item: z.infer<typeof WriteUpItem>, f: Finding): WriteUp | null {
  if (!/simulated/i.test(item.description)) return null;
  const text = `${item.title} ${item.description} ${item.suggestedFix}`;
  if (FORBIDDEN.test(text)) return null;
  const cited = f.occurrences.some(
    (o) => o.runId === item.citedStep.runId && o.step === item.citedStep.step,
  );
  if (!cited) return null;
  return {
    title: item.title.trim(),
    description: item.description.trim(),
    suggestedFix: item.suggestedFix.trim(),
    citedStep: item.citedStep,
  };
}

/** One Claude call per session turns clustered findings into write-ups (PLAN.md 6.5). */
export async function addWriteUps(
  report: Report,
  model: StepModel,
): Promise<{ report: Report; usage: Usage | null; rejected: number }> {
  if (report.findings.length === 0) return { report, usage: null, rejected: 0 };
  const r = await model.call({
    system: loadPrompt('writeup'),
    images: [],
    text: writeUpRequestText(report.findings),
  });
  const parsed = WriteUpBatch.safeParse(r.json);
  const items = parsed.success ? parsed.data.items : [];
  let rejected = parsed.success ? 0 : 1;
  const byId = new Map(items.map((i) => [i.id, i]));
  const findings = report.findings.map((f) => {
    const item = byId.get(f.id);
    if (!item) return f;
    const w = validateWriteUp(item, f);
    if (!w) rejected++;
    return { ...f, writeUp: w };
  });
  return { report: { ...report, findings }, usage: r.usage, rejected };
}

/** For `standin report`: compare rebuilt reports ignoring write-ups (PLAN.md 6.7). */
export function withoutWriteUps(report: Report): Report {
  return { ...report, findings: report.findings.map((f) => ({ ...f, writeUp: null })) };
}
