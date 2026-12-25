/**
 * The French words list (public/data/francais.txt, 90 KB over the network), read once when a voice in French
 * has been transcribed, and the correction of the words of the voice with it (engine/french).
 */
import { getState, update } from '../store';
import { detectLang } from '../engine/lang';
import { spellFrench, unpackFrench, type FrenchWords } from '../engine/french';

const baseUrl = () => (import.meta as unknown as { env?: { BASE_URL?: string } }).env?.BASE_URL ?? '/';
let kept: Promise<FrenchWords | null> | null = null;
export const frenchWords = () => (kept ??= fetch(baseUrl() + 'data/francais.txt').then(async (r) => (r.ok ? unpackFrench(await r.text()) : null)).catch(() => null).then((x) => { if (!x) kept = null; return x; }));

/** accents and plurals of the words heard, in every voice clip; the names of the story are left as they are. Gives the words changed. */
export async function spellVoice(names: string[] = []): Promise<string[]> {
  const heard = getState().project.audio.filter((a) => a.kind === 'voice').flatMap((a) => a.words ?? []);
  if (heard.length < 3 || detectLang(heard.map((w) => w.w).join(' ')) !== 'fr') return [];
  const fr = await frenchWords();
  if (!fr) return [];
  const all: string[] = [], p = getState().project;
  const audio = p.audio.map((a) => { if (a.kind !== 'voice' || !a.words?.length) return a; const r = spellFrench(a.words, fr, names); all.push(...r.fixed); return r.fixed.length ? { ...a, words: r.words } : a; });
  if (all.length) update((x) => ({ ...x, audio }));
  return all;
}
