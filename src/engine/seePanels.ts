import type { Project, Shot } from '../types';
import { comicNames } from './lexicon';
import { getImage } from './media';

/**
 * What each panel SHOWS, told by a local model that looks at pictures (the PC app's own on its graphics card, else
 * Qwen3-VL on the processor). The
 * balloons say what is spoken; this says who is drawn and what happens, which is what a narration talks about.
 * Measured on thirteen panels of recent Marvel pages: left free, the model invents names (Black Panther became
 * « Batman »); choosing among the names of the episode, 14 of its 21 names were right, and 13 of 15
 * when it gives one or two (it lists three when someone unknown is drawn). So: known names only, none when it gives three,
 * and they stay inside the text (`shot.seen`), a clue for the matching: never written as the panel's characters.
 */
export interface Seen { seen: string; names: string[] }

/** names the model may choose from: the characters of the research, the script and the gallery */
const namesFor = (p: Project): string[] =>
  [...new Set([...(p.cast ?? []).map((c) => c.name), ...comicNames(p).filter((n) => n.strong).map((n) => n.name)])].slice(0, 24);

export const seenSchema = (names: string[]) => ({
  type: 'object',
  properties: { description: { type: 'string', maxLength: 240 }, ...(names.length ? { characters: { type: 'array', items: { type: 'string', enum: names }, maxItems: 3 } } : {}) },
  required: ['description', ...(names.length ? ['characters'] : [])], additionalProperties: false,
});
// in English: the model is clearly better at it, and the similarity model compares both languages
const seenPrompt = (names: string[]) => [
  'This is one panel of a superhero comic book. In "description", write one or two sentences: who is drawn (costume, colours), what they do, the place. Do not copy the speech balloons.',
  names.length ? `In "characters", list only the ones clearly drawn in this panel among: ${names.join(', ')}. Leave it empty if unsure.` : 'Do not guess names.',
].join(' ');

/** the answer checked: only known names, no cut word at the end */
export function readSeen(text: string, names: string[]): Seen | null {
  let d: { description?: unknown; characters?: unknown };
  try { d = JSON.parse(text); } catch { return null; }
  if (typeof d.description !== 'string') return null;
  let seen = d.description.replace(/\s+/g, ' ').trim();
  // stopped by the length limit: back to the last whole word
  if (!/[.!?]$/.test(seen)) seen = seen.replace(/[^\p{L}\p{N}]*[^\s]*$/u, '');
  if (seen.length < 12) return null;
  const chars = Array.isArray(d.characters) ? d.characters.filter((x): x is string => typeof x === 'string' && names.includes(x)) : [];
  const sure = [...new Set(chars)];
  return { seen, names: sure.length > 2 ? [] : sure };
}

/** panels worth looking at: on a page that is used, not described yet */
export const panelsToSee = (p: Project): Shot[] =>
  p.shots.filter((s) => s.pageId && !s.desc && !s.seen && !p.pages.find((x) => x.id === s.pageId)?.skip);

const kept = new Map<string, Seen>();

/** the model that looks: how large a picture it is shown, and one question to it (picture as a data: address) */
export interface Looker { size: number; ask: (q: { prompt: string; picture: Blob; schema: Record<string, unknown>; maxTokens: number }) => Promise<{ text: string }> }
export async function lookerOf(pc: boolean): Promise<Looker> {
  if (pc) {
    const { askPc } = await import('../ai/providers/pc');
    const url = (b: Blob) => new Promise<string>((ok, no) => { const r = new FileReader(); r.onload = () => ok(r.result as string); r.onerror = () => no(r.error); r.readAsDataURL(b); });
    return { size: 896, ask: async ({ picture, ...q }) => askPc({ ...q, images: [await url(picture)] }) };
  }
  const { askLocal } = await import('../ai/providers/wllama');
  return { size: 512, ask: async ({ picture, ...q }) => askLocal('qwen3-vl-2b', { ...q, images: [await picture.arrayBuffer()] }) };
}

/** look at the panels one by one; what is done stays done if the task is stopped and started again */
export async function seePanels(p: Project, { size, ask }: Looker, onStep: (i: number, n: number, ms: number) => Promise<void>): Promise<[string, Seen][]> {
  const list = panelsToSee(p), names = namesFor(p), out: [string, Seen][] = [];
  let t0 = performance.now(), asked = 0;
  for (let i = 0; i < list.length; i++) {
    await onStep(i, list.length, asked ? (performance.now() - t0) / asked : 0);
    const s = list[i], pg = p.pages.find((x) => x.id === s.pageId)!, a = getImage(pg.mediaId);
    if (!a) continue;
    const key = [pg.mediaId, s.rect.x, s.rect.y, s.rect.w, s.rect.h, size, names.join()].join('|');
    let r = kept.get(key) ?? null;
    if (!r) {
      const c = document.createElement('canvas'), k = Math.min(1, size / Math.max(s.rect.w, s.rect.h));
      c.width = Math.max(28, Math.round(s.rect.w * k)); c.height = Math.max(28, Math.round(s.rect.h * k));
      const x = c.getContext('2d')!; x.imageSmoothingQuality = 'high';
      x.drawImage(a.img, s.rect.x, s.rect.y, s.rect.w, s.rect.h, 0, 0, c.width, c.height);
      const blob = await new Promise<Blob | null>((ok) => c.toBlob(ok, 'image/jpeg', 0.9));
      if (!blob) continue;
      if (!asked) t0 = performance.now();
      r = readSeen((await ask({ prompt: seenPrompt(names), picture: blob, schema: seenSchema(names), maxTokens: 160 })).text, names);
      asked++;
      if (r) kept.set(key, r);
    }
    if (r) out.push([s.id, r]);
  }
  return out;
}

/** the descriptions put on their panels; a panel described meanwhile is left alone */
export function withSeen(p: Project, got: [string, Seen][]): Project {
  const m = new Map(got);
  return { ...p, shots: p.shots.map((s) => { const r = m.get(s.id); return r && !s.desc && !s.seen ? { ...s, seen: [r.names.filter((n) => !r.seen.includes(n)).join(', '), r.seen].filter(Boolean).join('. ') } : s; }) };
}
