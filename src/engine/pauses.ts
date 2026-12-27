/**
 * THE PAUSES OF THE VOICE that belong to a shot — « Tu l'as vu ? » stops the video two seconds, « Qui gagne ? » leaves
 * three seconds to answer. The silence is opened in the edit (voice, subtitles, effects and shots after it go later) and
 * written on the shot that asked for it, so that it is closed again, exactly, when the shot changes its mind. A silence
 * someone has filled since then stays. The recording itself is never touched: a clip is cut in two, and joined again.
 */
import type { AudioClip, Project, Shot } from '../types';
import { withBreaths } from './breaths';
import { layoutShots } from './timeline';

export interface Pause { at: number; d: number }
const r3 = (v: number) => +v.toFixed(3);
export const pauseOf = (s: Shot): Pause | undefined => s.stage?.moment?.pause ?? s.stage?.mix?.pause;
const noted = (s: Shot, pause: Pause | undefined): Shot => {
  const st = s.stage; if (!st) return s;
  if (st.moment && (st.moment.pause || (pause && !st.mix))) { const { pause: _p, ...m } = st.moment; return { ...s, stage: { ...st, moment: { ...m, ...(pause ? { pause } : {}) } } }; }
  if (st.mix) { const { pause: _p, ...m } = st.mix; return { ...s, stage: { ...st, mix: { ...m, ...(pause ? { pause } : {}) } } }; }
  return s;
};

/** the music goes on under a silence: one that ran to the end of the video still does, and its curve follows the story */
export function carry(p: Project, t: number, d: number, end: number): Pick<Project, 'audio' | 'musicCurve'> {
  const audio = p.audio.map((a) => (a.kind === 'music' && Math.abs(a.start + a.duration - end) < 0.08 && a.offset + a.duration + d <= a.sourceDuration + 0.01 && a.duration + d > 0.5 ? { ...a, duration: r3(a.duration + d) } : a));
  return { audio, ...(p.musicCurve?.length ? { musicCurve: p.musicCurve.map(([x, v]): [number, number] => [d > 0 ? (x >= t ? r3(x + d) : x) : x >= t - d - 0.02 ? r3(x + d) : Math.min(x, t), v]) } : {}) };
}
const endOf = (p: Project) => layoutShots(p).at(-1)?.end ?? 0;

/** a silence of `d` seconds taken out at `t`; the project itself when something is heard there */
export function removeSilence(p: Project, t: number, d: number): Project {
  const e = 0.02, end = t + d;
  if (d <= 0 || p.audio.some((a) => a.kind !== 'music' && a.start < end - e && a.start + a.duration > t + e)) return p;
  const audio: AudioClip[] = [];
  for (const a of p.audio) {
    if (a.kind === 'music') { audio.push(a); continue; }
    const b = a.start >= end - e ? { ...a, start: r3(a.start - d) } : a;
    // the two halves of a clip that the silence had cut are one again
    const k = b === a ? -1 : audio.findIndex((q) => q.kind === a.kind && q.mediaId === a.mediaId && Math.abs(q.start + q.duration - b.start) < e && Math.abs(q.offset + q.duration - a.offset) < e && a.id.startsWith(q.id));
    if (k >= 0) audio[k] = { ...audio[k], duration: r3(audio[k].duration + a.duration), fadeOut: a.fadeOut }; else audio.push(b);
  }
  const shift = (v: number) => (v >= end - e ? r3(v - d) : v > t ? t : v);
  const subtitles = p.subtitles.map((s) => { if (s.e <= t) return s; const words = s.words.map((w) => ({ ...w, s: shift(w.s), e: shift(w.e) })); return { ...s, words, s: shift(s.s), e: shift(s.e) }; });
  const stress = p.subtitleStyle.stress ? Object.fromEntries(Object.entries(p.subtitleStyle.stress).map(([k, v]) => [String(Math.round(shift(Number(k) / 1000) * 1000)), v])) : undefined;
  let acc = 0, left = d;
  const shots = p.shots.map((s): Shot => {
    const a = s.start ?? acc, b = a + s.duration; acc = b;
    const cut = Math.max(0, Math.min(b, end) - Math.max(a, t)), keep = Math.max(0.1, s.duration - cut); left -= cut;
    return { ...s, duration: r3(keep), ...(s.start != null ? { start: shift(s.start) } : {}), ...(s.auto && cut && Math.abs(s.auto.duration - s.duration) < 0.05 ? { auto: { ...s.auto, duration: r3(keep) } } : {}) };
  });
  return { ...p, ...carry({ ...p, audio }, t, -d, endOf(p)), subtitles, shots, fx: (p.fx ?? []).map((f) => (f.start > t ? { ...f, start: shift(f.start) } : f)), ...(p.emphasis ? { emphasis: p.emphasis.map(shift) } : {}), ...(stress ? { subtitleStyle: { ...p.subtitleStyle, stress } } : {}) };
}

/** the pauses of these shots closed again */
export function closePauses(p: Project, which: (s: Shot) => boolean): Project {
  let x = p;
  // from the last to the first: what comes before never moves
  for (const { shot, start } of [...layoutShots(p)].reverse()) {
    const q = pauseOf(shot);
    if (!q || !which(shot)) continue;
    x = removeSilence(x, start + q.at, q.d);
    x = { ...x, shots: x.shots.map((s) => (s.id === shot.id ? noted(s, undefined) : s)) };
  }
  return x;
}
/** a pause opened in a shot, `at` seconds after its start: no voice may be cut there, only a silence made longer */
export function openPause(p: Project, id: string, at: number, d: number): Project {
  const ts = layoutShots(p).find((t) => t.shot.id === id);
  if (!ts || p.aroll || d <= 0.05) return p;
  // the last shot too: the silence comes just before its end, so that the shot holds it
  const t = Math.min(ts.start + at, ts.end - 0.001), x = withBreaths(p, [{ t: r3(t), d: r3(d), text: '', why: '' }]);
  return { ...x, ...carry(x, r3(t), r3(d), endOf(p)), shots: x.shots.map((s) => (s.id === id ? noted(s, { at: r3(t - ts.start), d: r3(d) }) : s)) };
}
