import type { ARoll, Project, Shot } from '../types';
import { keepSegments, segsDuration, type Seg } from './speech';

export interface TimedShot { shot: Shot; index: number; start: number; end: number }

const segCache = new WeakMap<ARoll, Seg[]>();
export function segmentsOf(ar: ARoll | null): Seg[] {
  if (!ar) return [];
  let s = segCache.get(ar);
  if (!s) { s = keepSegments(ar); segCache.set(ar, s); }
  return s;
}

export const overlayMode = (p: Project) => !!p.aroll;

/** Shots placed in time. Sequential for comics-only projects, free placement over a face-cam rush. */
export function layoutShots(p: Project): TimedShot[] {
  if (!overlayMode(p)) {
    let t = 0;
    return p.shots.map((shot, index) => {
      const start = t;
      t += shot.duration;
      return { shot, index, start, end: t };
    });
  }
  return p.shots
    .map((shot, index) => ({ shot, index, start: shot.start ?? 0, end: (shot.start ?? 0) + shot.duration }))
    .sort((a, b) => a.start - b.start);
}

const laid = new WeakMap<Shot[], { over: boolean; out: TimedShot[] }>();
/** the same list, worked out once per edit: for what is asked at every image. Never change it, nor the shots of a project given here */
export function laidOut(p: Project): TimedShot[] {
  const had = laid.get(p.shots), over = overlayMode(p);
  if (had && had.over === over) return had.out;
  const out = layoutShots(p);
  laid.set(p.shots, { over, out });
  return out;
}

/** kept for compatibility with comics-only helpers */
export function layout(shots: Shot[]): TimedShot[] {
  let t = 0;
  return shots.map((shot, index) => {
    const start = t;
    t += shot.duration;
    return { shot, index, start, end: t };
  });
}

export function arollDuration(p: Project) {
  return p.aroll ? segsDuration(segmentsOf(p.aroll)) : 0;
}

export function videoDuration(p: Project) {
  const timed = layoutShots(p);
  const shotsEnd = timed.reduce((m, t) => Math.max(m, t.end), 0);
  if (p.aroll) return Math.max(arollDuration(p), shotsEnd);
  if (shotsEnd > 0) return shotsEnd;
  return p.audio.reduce((m, c) => Math.max(m, c.start + c.duration), 0);
}

export function shotAt(timed: TimedShot[], t: number, overlay = false): TimedShot | null {
  if (!timed.length) return null;
  let hit: TimedShot | null = null;
  // one shot after the other: found by halves (an hour of video holds thousands of them)
  if (!overlay && timed.length > 24) {
    let a = 0, b = timed.length;
    while (a < b) { const m = (a + b) >> 1; if (timed[m].end <= t) a = m + 1; else b = m; }
    const one = timed[a];
    if (one && t >= one.start) return one;
    if (!one) return timed[timed.length - 1];
  }
  for (const ts of timed) {
    if (t < ts.start || t >= ts.end) continue;
    // schemas and title cards placed over comic shots win
    if (!hit || ts.shot.pageId == null || hit.shot.pageId != null) hit = ts;
  }
  if (hit || overlay) return hit;
  return timed[timed.length - 1];
}

/**
 * Timeline times where a spoken word starts in the voice-over clips (a cut
 * lands best just before a word). Words outside the used part of a clip are
 * skipped; fillers too. Sorted, no duplicates closer than 1 ms.
 */
export function voiceWordTimes(p: Project): number[] {
  const out: number[] = [];
  for (const c of p.audio) {
    if (c.kind !== 'voice' || !c.words?.length) continue;
    for (const w of c.words) {
      if (w.filler || w.s < c.offset || w.s > c.offset + c.duration) continue;
      out.push(+(c.start + w.s - c.offset).toFixed(3));
    }
  }
  out.sort((a, b) => a - b);
  return out.filter((t, i) => i === 0 || t - out[i - 1] > 0.001);
}

/**
 * Roll edit between shot `i` and the next: the cut moves by `dt`, the next
 * shot gives (or takes) the same time, so every later cut stays on the voice.
 */
export function rollCut(shots: Shot[], i: number, dt: number, min = 0.4): Shot[] {
  const a = shots[i], b = shots[i + 1];
  if (!a || !b) return shots;
  const d = Math.max(min - a.duration, Math.min(b.duration - min, dt));
  return shots.map((s, k) => (k === i ? { ...s, duration: +(s.duration + d).toFixed(3) } : k === i + 1 ? { ...s, duration: +(s.duration - d).toFixed(3) } : s));
}
