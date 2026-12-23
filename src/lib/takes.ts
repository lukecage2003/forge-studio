import { isTakeId, TAKE_IDS, type TakeId } from '../engine/cuts';

/** what the user kept from the three versions of their last videos, on this computer */
const KEY = 'forge.takes';
interface Kept { p: string; n: Partial<Record<TakeId, number>> }
const all = (): Kept[] => { try { const v = JSON.parse(localStorage.getItem(KEY) || '[]'); return Array.isArray(v) ? v.filter((k) => k && typeof k.p === 'string' && k.n && typeof k.n === 'object') : []; } catch { return []; } };
/** counted once per video, with the last choice; the passages Forge chose alone and nobody touched teach nothing */
export function noteTakes(id: string, pick: TakeId[], advised: TakeId[]) {
  if (!pick.length || pick.every((t, i) => t === advised[i])) return;
  const n: Kept['n'] = {};
  for (const t of pick) n[t] = +((n[t] ?? 0) + 1 / pick.length).toFixed(4);
  try { localStorage.setItem(KEY, JSON.stringify([{ p: id, n }, ...all().filter((k) => k.p !== id)].slice(0, 12))); } catch { /* storage off */ }
}
/** the taste of the last videos, the latest weighing most: share of each version above or below an even third */
export function takesTaste(exceptId?: string): Partial<Record<TakeId, number>> {
  const list = all().filter((k) => k.p !== exceptId);
  if (!list.length) return {};
  const out: Partial<Record<TakeId, number>> = {}, w = list.map((_, i) => 0.7 ** i), sum = w.reduce((a, b) => a + b, 0);
  // one video says little: full weight from the third on
  const trust = Math.min(1, list.length / 3);
  for (const t of TAKE_IDS) if (isTakeId(t)) out[t] = +(((list.reduce((a, k, i) => a + w[i] * (Number(k.n[t]) || 0), 0) / sum) - 1 / 3) * 1.5 * trust).toFixed(4);
  return out;
}
