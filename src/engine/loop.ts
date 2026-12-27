/**
 * THE END JOINS THE BEGINNING — on TikTok a video starts again by itself. In its last second the picture goes back to
 * the opening one, played the other way: its last frame is the very first frame of the video, so nobody sees where it
 * starts again. The voice is never covered: the last shot is held as long as it takes, and the length added is
 * written on it, so that it is given back exactly when the loop is taken away. Pure.
 */
import type { Project, Shot } from '../types';
import { narrationWords } from './narration';
import { carry } from './pauses';
import { layoutShots } from './timeline';

/** seconds: the way back, and how long the last picture takes to melt into it */
export const BACK_TIME = 0.9, BACK_MELT = 0.32;
const r3 = (v: number) => +v.toFixed(3);
const endOf = (p: Project) => layoutShots(p).at(-1)?.end ?? 0;

export const canLoopBack = (p: Project): boolean => !p.aroll && !!p.shots[0]?.pageId && p.shots.length > 2 && endOf(p) >= 8;
/** the video goes back to its first picture */
export const loopsBack = (p: Project): boolean => !p.aroll && p.shots.at(-1)?.back !== undefined;

/** the last shot as long as it was, and the music with it */
export function withoutLoopBack(p: Project): Project {
  if (!p.shots.some((s) => s.back !== undefined)) return p;
  const n = p.shots.length - 1, d = p.shots[n].back ?? 0, t = endOf(p) - d;
  const free = (s: Shot, i: number): Shot => { if (s.back === undefined) return s; const { back: _b, ...x } = s; return i === n && d ? { ...x, duration: r3(Math.max(0.3, x.duration - d)), ...(x.auto ? { auto: { ...x.auto, duration: r3(Math.max(0.3, x.auto.duration - d)) } } : {}) } : x; };
  return { ...p, ...(d ? carry(p, t, -d, endOf(p)) : {}), shots: p.shots.map(free), loopEnd: undefined };
}

export function withLoopBack(p0: Project): Project {
  const p = withoutLoopBack(p0);
  if (!canLoopBack(p)) return p0;
  const total = endOf(p), n = p.shots.length - 1, said = narrationWords(p).at(-1)?.e ?? 0;
  const heard = Math.max(said, said ? 0 : Math.max(0, ...p.audio.filter((a) => a.kind === 'voice').map((a) => a.start + a.duration)));
  // the last word is over when the picture starts to leave
  const d = r3(Math.max(0, heard + 0.05 + BACK_TIME - total));
  return {
    ...p, ...(d ? carry(p, total, d, total) : {}), loopEnd: true,
    shots: p.shots.map((s, i) => (i === n ? { ...s, back: d, duration: r3(s.duration + d), ...(s.auto ? { auto: { ...s.auto, duration: r3(s.auto.duration + d) } } : {}) } : s)),
  };
}
/** which instant of the opening is seen at `t`, or null; and how much of it */
export function backAt(total: number, t: number): { at: number; a: number } | null {
  const left = total - t;
  if (left > BACK_TIME || total < 3) return null;
  const k = Math.min(1, Math.max(0, (BACK_TIME - left) / BACK_MELT));
  return { at: Math.max(0, left), a: k * k * (3 - 2 * k) };
}
