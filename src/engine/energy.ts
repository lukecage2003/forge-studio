/**
 * THE ENERGY OF THE EDIT — how strong each moment of the video is, from what is said, how fast the pictures change and
 * what happens in them. It draws the curve of the timeline, points at the passages where nothing happens for too long,
 * and gives the ground its shade. Pure and tested; one pass over the shots, whatever the length of the video.
 */
import type { Project, Shot } from '../types';
import { beatOf, beatWeight } from './narrative';
import { layoutShots } from './timeline';
import { isBreaking } from './moments';

const clamp = (v: number) => Math.min(1, Math.max(0, v));
const HELD: ReadonlySet<string> = new Set(['coeur', 'torche', 'popup', 'loupe', 'ombre', 'vit', 'maree']);
/** what one shot weighs by itself, 0..1 */
export function weightOf(s: Shot, said = ''): number {
  const pace = clamp((4.2 - s.duration) / 3.2), word = beatWeight(beatOf(said)) / 2, m = s.stage?.moment;
  // a moment that holds its breath is no blow
  const event = (m?.kind && HELD.has(m.kind) ? 0.12 : m?.kind || m?.ink !== undefined ? 0.6 : 0) + (isBreaking(s.transition) ? 0.7 : s.transition !== 'cut' && s.transition !== 'glide' && s.transition !== 'fade' ? 0.25 : 0) + (s.stage?.mix ? 0.35 : 0) + (s.stage?.bars ? 0.3 : 0) + (s.sfx === 'impact' ? 0.4 : 0) + (s.sound ? 0.3 : 0) + (s.shake > 0.3 ? 0.3 : 0) + (s.diagram ? 0.4 : 0);
  return clamp(0.36 * pace + 0.26 * word + 0.5 * clamp(event));
}
export interface Energy { /** middle of each shot, seconds */ t: number[]; /** 0..1, smoothed over about four seconds */ v: number[]; /** what each shot weighs alone */ own: number[]; start: number[]; end: number[] }
const memo = new WeakMap<Shot[], { subs: unknown; e: Energy }>();
export function energyOf(p: Project): Energy {
  const had = memo.get(p.shots);
  if (had && had.subs === p.subtitles) return had.e;
  const timed = layoutShots(p), subs = p.subtitles, t: number[] = [], own: number[] = [], start: number[] = [], end: number[] = [];
  let k = 0;
  for (const ts of timed) {
    while (k < subs.length && subs[k].e <= ts.start) k++;
    let said = '';
    for (let i = k; i < subs.length && subs[i].s < ts.end; i++) said += ' ' + subs[i].text;
    t.push((ts.start + ts.end) / 2); start.push(ts.start); end.push(ts.end); own.push(weightOf(ts.shot, said));
  }
  // each shot counts for the time it lasts, less and less with the distance
  const v = own.map((_, i) => {
    let sum = 0, w = 0;
    for (const dir of [-1, 1]) for (let j = dir < 0 ? i : i + 1; j >= 0 && j < own.length; j += dir) { const d = Math.abs(t[j] - t[i]); if (d > 9) break; const q = Math.exp(-(d * d) / 14) * (end[j] - start[j]); sum += q * own[j]; w += q; }
    return w ? sum / w : own[i];
  });
  const e = { t, v, own, start, end };
  memo.set(p.shots, { subs, e });
  return e;
}
/** index of the last value not after `x` in a rising list, -1 before the first */
export function lastBefore(list: number[], x: number): number { let a = 0, b = list.length; while (a < b) { const m = (a + b) >> 1; if (list[m] <= x) a = m + 1; else b = m; } return a - 1; }
/** the energy at one instant, between the middles of the shots */
export function energyAt(e: Energy, t: number): number {
  if (!e.t.length) return 0.4;
  const i = lastBefore(e.t, t);
  if (i < 0) return e.v[0];
  if (i >= e.t.length - 1) return e.v[e.v.length - 1];
  const k = (t - e.t[i]) / Math.max(1e-6, e.t[i + 1] - e.t[i]);
  return e.v[i] + (e.v[i + 1] - e.v[i]) * k;
}
export interface Soft { from: number; to: number; /** how far under the rest of the video, 0..1 */ depth: number }
/** the passages where nothing happens for too long: clearly under the rest of the video, for more than `least` seconds */
export function softSpots(p: Project, least = 7): Soft[] {
  const e = energyOf(p), n = e.v.length;
  if (n < 6) return [];
  const mid = [...e.v].sort((a, b) => a - b)[Math.floor(n / 2)], line = Math.min(0.3, mid * 0.72), out: Soft[] = [];
  for (let i = 0; i < n; i++) {
    if (e.v[i] >= line) continue;
    let j = i, sum = 0;
    while (j < n && e.v[j] < line) sum += line - e.v[j++];
    if (e.end[j - 1] - e.start[i] >= least) out.push({ from: e.start[i], to: e.end[j - 1], depth: clamp(sum / (j - i) / Math.max(0.01, line)) });
    i = j;
  }
  return out;
}
