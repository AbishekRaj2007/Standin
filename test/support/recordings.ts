import path from 'node:path';
import { readdirSync } from 'node:fs';
import { readEvents, type Event } from '../../src/types/index.js';

export const RECORDINGS_DIR = path.resolve('test/recordings');

export function recordingNames(): string[] {
  return readdirSync(RECORDINGS_DIR, { withFileTypes: true })
    .filter((d) => d.isDirectory() && !d.name.startsWith('.'))
    .map((d) => d.name)
    .sort();
}

export function recording(name: string): Promise<Event[]> {
  return readEvents(path.join(RECORDINGS_DIR, name));
}
