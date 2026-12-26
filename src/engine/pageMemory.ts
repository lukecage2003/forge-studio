/**
 * HOW MANY PAGES STAY DECODED. A decoded page weighs its pixels times four: about 24 MB, 5 GB for the two hundred pages
 * of an hour-long video. Past a budget the pages nobody looked at for a while « sleep »: only the file is kept, and the
 * browser decodes it again the moment it is drawn (slower, never missing). What is about to be filmed is woken first.
 */
export interface Held { id: string; /** decoded size */ bytes: number; /** the later, the more recently looked at */ used: number }

/** decoded pages kept at once, for the memory this computer says it has (null: it does not say) */
export const pageBudget = (memoryGb: number | null | undefined) => ((memoryGb ?? 8) >= 8 ? 1600 : (memoryGb ?? 8) >= 4 ? 800 : 400) * 1024 * 1024;

/** the pages to put to sleep: the least recently looked at first, never one that is about to be filmed */
export function toSleep(awake: Held[], budget: number, keep: ReadonlySet<string> = new Set()): string[] {
  let total = awake.reduce((n, a) => n + a.bytes, 0);
  const out: string[] = [];
  for (const a of [...awake].sort((x, y) => x.used - y.used)) { if (total <= budget) break; if (keep.has(a.id)) continue; out.push(a.id); total -= a.bytes; }
  return out;
}
