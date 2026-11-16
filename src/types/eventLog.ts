import { appendFile, readFile } from 'node:fs/promises';
import path from 'node:path';
import { Event } from './event.js';

export const EVENTS_FILE = 'events.jsonl';

export class EventLogError extends Error {
  constructor(
    message: string,
    readonly file: string,
    readonly line: number,
  ) {
    super(message);
    this.name = 'EventLogError';
  }
}

/** Append one validated event. The log is append-only (CLAUDE.md rule 5). */
export async function appendEvent(runDir: string, event: Event): Promise<void> {
  const parsed = Event.parse(event);
  await appendFile(path.join(runDir, EVENTS_FILE), JSON.stringify(parsed) + '\n', 'utf8');
}

export function parseEvents(text: string, file = EVENTS_FILE): Event[] {
  const events: Event[] = [];
  const lines = text.split(/\r?\n/);
  lines.forEach((line, i) => {
    if (line.trim() === '') return;
    let json: unknown;
    try {
      json = JSON.parse(line);
    } catch (err) {
      throw new EventLogError(
        `${file}: line ${i + 1} is not valid JSON (${(err as Error).message})`,
        file,
        i + 1,
      );
    }
    const result = Event.safeParse(json);
    if (!result.success) {
      const issue = result.error.issues[0];
      const where = issue ? `${issue.path.join('.') || '(root)'}: ${issue.message}` : 'invalid';
      throw new EventLogError(
        `${file}: line ${i + 1} is not a valid event (${where})`,
        file,
        i + 1,
      );
    }
    events.push(result.data);
  });
  return events;
}

export async function readEvents(runDir: string): Promise<Event[]> {
  const file = path.join(runDir, EVENTS_FILE);
  return parseEvents(await readFile(file, 'utf8'), file);
}
