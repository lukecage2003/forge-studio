/**
 * FIND — a command from what is typed, whole words or not, with a typing mistake or two; the ones used lately come
 * first. After uFuzzy (Leon Sorokin, MIT: one mistake per word, inside the word) and cmdk (Paco Coursey, MIT: a score
 * by where the letters fall, the last ones run kept on top); written anew. Pure, except the memory at the end.
 */
export const plain = (s: string) => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[’]/g, "'");
const cut = (s: string) => plain(s).split(/[^a-z0-9]+/).filter(Boolean);

/** one letter wrong, missing, added, or two swapped */
export function oneOff(a: string, b: string): boolean {
  if (Math.abs(a.length - b.length) > 1) return false;
  let i = 0; while (i < a.length && a[i] === b[i]) i++;
  if (i === a.length || i === b.length) return true;
  return a.slice(i + 1) === b.slice(i + 1) || a.slice(i) === b.slice(i + 1) || a.slice(i + 1) === b.slice(i)
    || (a[i] === b[i + 1] && a[i + 1] === b[i] && a.slice(i + 2) === b.slice(i + 2));
}
/** how well a typed word answers to a word of the label: 0 = not at all */
function hit(q: string, w: string): number {
  if (w === q) return 10;
  if (w.startsWith(q)) return 7 + q.length / w.length;
  if (q.length >= 3 && w.includes(q)) return 4;
  // a mistake is forgiven from four letters, on the start of the word too (« soustitre », « exprot »)
  if (q.length >= 4 && (oneOff(q, w) || [q.length - 1, q.length, q.length + 1].some((n) => n < w.length && n >= 4 && oneOff(q, w.slice(0, n))))) return 3;
  return 0;
}
/** how well a label answers to what is typed; 0 = one of the words is nowhere */
export function score(query: string, label: string, group = ''): number {
  const qs = cut(query); if (!qs.length) return 1;
  const ls = cut(label), gs = cut(group), whole = ls.join('');
  let sum = 0;
  for (const q of qs) {
    let best = 0;
    ls.forEach((w, i) => { const s = hit(q, w); if (s) best = Math.max(best, s + (i === 0 ? 1 : 0)); });
    if (!best) for (const w of gs) best = Math.max(best, hit(q, w) * 0.5);
    // words run together: « montageauto »
    if (!best && q.length >= 5 && whole.includes(q)) best = 3;
    if (!best) return 0;
    sum += best;
  }
  return sum / qs.length + Math.min(1, qs.length / Math.max(1, ls.length));
}
/** the list for what is typed: best answers first; with nothing typed, the last ones used, then the usual order */
export function find<T extends { id: string; label: string; group: string }>(list: T[], query: string, recent: string[] = []): T[] {
  const age = (id: string) => { const i = recent.indexOf(id); return i < 0 ? recent.length : i; };
  if (!query.trim()) return list.map((c, i) => ({ c, i })).sort((a, b) => age(a.c.id) - age(b.c.id) || a.i - b.i).map((x) => x.c);
  return list.map((c, i) => ({ c, i, s: score(query, c.label, c.group) + (recent.includes(c.id) ? 0.6 : 0) })).filter((x) => x.s >= 1).sort((a, b) => b.s - a.s || a.i - b.i).map((x) => x.c);
}

const KEY = 'forge.commands';
export function recentCommands(): string[] { try { const a = JSON.parse(localStorage.getItem(KEY) || '[]'); return Array.isArray(a) ? a.filter((x) => typeof x === 'string').slice(0, 5) : []; } catch { return []; } }
export function noteCommand(id: string) { try { localStorage.setItem(KEY, JSON.stringify([id, ...recentCommands().filter((x) => x !== id)].slice(0, 5))); } catch { /* storage off */ } }
