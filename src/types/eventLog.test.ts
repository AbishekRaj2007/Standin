import { mkdtemp, appendFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { appendEvent, EventLogError, readEvents, EVENTS_FILE } from './eventLog.js';
import { sampleEnd, sampleStart, sampleStep } from '../../test/support/samples.js';

let dir: string;
beforeEach(async () => {
  dir = await mkdtemp(path.join(tmpdir(), 'standin-log-'));
});
afterEach(async () => {
  await rm(dir, { recursive: true, force: true });
});

describe('event log', () => {
  it('round-trips three events', async () => {
    const events = [sampleStart(), sampleStep(1), sampleEnd()];
    for (const e of events) await appendEvent(dir, e);
    expect(await readEvents(dir)).toEqual(events);
  });

  it('refuses to write an invalid event', async () => {
    await expect(appendEvent(dir, { kind: 'step' } as never)).rejects.toThrow();
  });

  it('names the line number of a corrupt line', async () => {
    await appendEvent(dir, sampleStart());
    await appendFile(path.join(dir, EVENTS_FILE), '{not json\n');
    await expect(readEvents(dir)).rejects.toThrow(EventLogError);
    await expect(readEvents(dir)).rejects.toThrow(/line 2/);
  });

  it('names the line number of a schema-invalid line', async () => {
    await appendEvent(dir, sampleStart());
    await appendEvent(dir, sampleStep(1));
    await appendFile(path.join(dir, EVENTS_FILE), '{"kind":"step"}\n');
    await expect(readEvents(dir)).rejects.toThrow(/line 3 is not a valid event/);
  });
});
