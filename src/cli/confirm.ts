import { createInterface } from 'node:readline/promises';

export interface Io {
  out: (line: string) => void;
  err: (line: string) => void;
  /** Ask a yes/no question; resolves false when there is no terminal to ask on. */
  confirm: (question: string) => Promise<boolean>;
}

export const consoleIo: Io = {
  out: (l) => console.log(l),
  err: (l) => console.error(l),
  async confirm(question) {
    if (!process.stdin.isTTY) return false;
    const rl = createInterface({ input: process.stdin, output: process.stdout });
    try {
      const a = (await rl.question(`${question} [y/N] `)).trim().toLowerCase();
      return a === 'y' || a === 'yes';
    } finally {
      rl.close();
    }
  },
};
