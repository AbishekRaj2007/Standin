/** The persona's notes replace the previous ones and are cut to the cap (PLAN.md 4.6). */
export function capNotes(notes: string, cap: number): string {
  const n = notes.trim();
  return n.length <= cap ? n : n.slice(0, cap);
}
