/**
 * ONE SHADE PER CHARACTER — the name of a character is written in the same shade of the channel's colour every time it
 * is said, a different one for each of the most named: whoever watches follows who is who without reading twice. Always
 * light enough to be read on its dark edge. Pure.
 */
import type { Project } from '../types';
import { heroesSaid, type Heard } from './heroes';
import { fromHsl, hsl } from './shades';

/** turns of the colour, for the most named character first: itself, towards the next colour, towards the one before… */
const TURNS = [0, -30, 32, -14];
/** named once, a character is a passer-by: the channel's colour is enough */
const OFTEN = 2;
export function shadeOfRank(accent: string, k: number): string {
  const [h, s, l] = hsl(accent); if (!k) return accent;
  return fromHsl(h + TURNS[k % TURNS.length], s, Math.min(0.82, Math.max(k === 3 ? 0.82 : 0.68, l)));
}
/** the most named characters and their shade, in order */
export function heroShades(heard: Heard[], accent: string): Map<string, string> {
  const n = new Map<string, number>(); for (const h of heard) n.set(h.name, (n.get(h.name) ?? 0) + 1);
  const top = [...n].filter(([, c]) => c >= OFTEN).sort((a, b) => b[1] - a[1]).slice(0, TURNS.length);
  // a single character has nobody to be told from
  return top.length < 2 ? new Map() : new Map(top.map(([name], k) => [name, shadeOfRank(accent, k)]));
}
const memo = new WeakMap<Project['subtitles'], { accent: string; heard: Heard[]; by: Map<string, string> }>();
/** the shade of the character named between two instants of the video, else null */
export function shadeAtName(p: Project, from: number, to: number): string | null {
  let m = memo.get(p.subtitles);
  if (!m || m.accent !== p.accent) { const heard = heroesSaid(p, p.subtitles.flatMap((s) => s.words)); memo.set(p.subtitles, m = { accent: p.accent, heard, by: heroShades(heard, p.accent) }); }
  if (!m.by.size) return null;
  const h = m.heard.find((x) => x.e > from + 0.01 && x.s < to - 0.01);
  return h ? m.by.get(h.name) ?? null : null;
}
