/**
 * Tightening: long blanks and hesitations (« euh… », a pause while looking for the next word) slow a
 * voice-over down. Here they are shortened, never removed outright, and a recognised word is never cut:
 * the cut stays `MARGIN` away from the words around it. The recording is not changed: the voice clip is
 * split (offset / duration, as engine/breaths does the other way) and everything after moves earlier.
 * Music does not move. Comics-only edits (a face-cam rush has its own rough cut, engine/speech).
 */
import type { AudioClip, Project, Shot, Word } from '../types';
import { isFiller } from './speech';

export interface Tight { t: number; d: number; before: string; after: string; why: string }

/** what a pause keeps: a breath inside a sentence, a beat between sentences */
const KEEP_IN = 0.28, KEEP_COMMA = 0.35, KEEP_END = 0.45;
/** a pause shorter than this is the speaker's rhythm: left alone */
const MIN_IN = 0.6, MIN_COMMA = 0.75, MIN_END = 0.85;
/** distance kept from a recognised word (word timings are approximate) */
const MARGIN = 0.1;
const SENT_END = /[.!?…]["”’)]?$/;

/** the voice's words on the timeline (fillers kept: they mark where a hesitation is) */
function voiceWords(p: Project): (Word & { filler?: boolean })[] {
  const out: Word[] = [];
  for (const c of p.audio) {
    if (c.kind !== 'voice' || !c.words?.length) continue;
    for (const w of c.words) {
      if (w.s < c.offset - 1e-3 || w.e > c.offset + c.duration + 1e-3) continue;
      out.push({ ...w, s: c.start + (w.s - c.offset), e: c.start + (w.e - c.offset), filler: w.filler || isFiller(w.w) });
    }
  }
  return out.sort((a, b) => a.s - b.s);
}

/** the blanks worth shortening, in time order */
export function tightPoints(p: Project): Tight[] {
  if (p.aroll || !p.audio.some((a) => a.kind === 'voice')) return [];
  const words = voiceWords(p);
  const real = words.filter((w) => !w.filler);
  const out: Tight[] = [];
  for (let i = 0; i < real.length - 1; i++) {
    const a = real[i], b = real[i + 1];
    const gap = b.s - a.e;
    const end = SENT_END.test(a.w.trim());
    // a comma is a pause the speaker meant: shortened only when long, and it keeps more
    const comma = !end && /[,;:]["”’)]?$/.test(a.w.trim());
    if (gap < (end ? MIN_END : comma ? MIN_COMMA : MIN_IN)) continue;
    const hes = words.some((w) => w.filler && w.s >= a.e - 0.05 && w.e <= b.s + 0.05);
    const keep = end ? KEEP_END : comma ? KEEP_COMMA : KEEP_IN;
    const d = +(gap - keep).toFixed(3);
    if (d < 0.2) continue;
    // the cut sits in the middle of the blank, MARGIN away from both words
    const t = +(a.e + Math.max(MARGIN, (gap - d) / 2)).toFixed(3);
    if (t + d > b.s - MARGIN + 1e-3) continue;
    const ctx = (k: number, dir: -1 | 1) => real.slice(dir < 0 ? Math.max(0, k - 3) : k, dir < 0 ? k + 1 : k + 4).map((w) => w.w).join(' ');
    out.push({ t, d, before: ctx(i, -1), after: ctx(i + 1, 1), why: hes ? `hésitation de ${gap.toFixed(1)} s` : end ? `blanc de ${gap.toFixed(1)} s entre deux phrases` : `blanc de ${gap.toFixed(1)} s au milieu d’une phrase` });
  }
  return out;
}

/** shorten the blanks (from the last to the first, so earlier times never move under a later cut) */
export function withTightening(p: Project, pts: Tight[]): Project {
  if (!pts.length || p.aroll) return p;
  let x = p;
  for (const b of [...pts].sort((u, v) => v.t - u.t)) x = removeSpan(x, b.t, b.d);
  return x;
}

/** take [t, t + d] out of the voice timeline: the clip is split around it, everything after moves earlier by d */
export function removeSpan(p: Project, t: number, d: number): Project {
  const t1 = t + d;
  const r = (v: number) => +v.toFixed(3);
  const shift = (v: number) => (v >= t1 ? r(v - d) : v > t ? t : v);
  const audio: AudioClip[] = [];
  for (const a of p.audio) {
    if (a.kind === 'music') { audio.push(a); continue; }
    const end = a.start + a.duration;
    if (end <= t) { audio.push(a); continue; }
    if (a.start >= t1) { audio.push({ ...a, start: r(a.start - d) }); continue; }
    // the clip overlaps the span: keep what is before it and what is after it, back to back
    if (a.start < t) audio.push({ ...a, duration: r(t - a.start), fadeOut: 0 });
    if (end > t1) {
      const k = t1 - a.start;
      audio.push({ ...a, id: a.start < t ? a.id + '_t' + Math.round(t * 1000) : a.id, start: r(t), offset: r(a.offset + k), duration: r(a.duration - k), fadeIn: 0 });
    }
  }
  const subtitles = p.subtitles.map((s) => {
    if (s.e <= t) return s;
    const words = s.words.map((w) => ({ ...w, s: shift(w.s), e: Math.max(shift(w.s), shift(w.e)) }));
    return { ...s, words, s: shift(s.s), e: Math.max(shift(s.s) + 0.05, shift(s.e)) };
  });
  const fx = (p.fx ?? []).map((f) => (f.start >= t ? { ...f, start: shift(f.start) } : f));
  const stress = p.subtitleStyle.stress ? Object.fromEntries(Object.entries(p.subtitleStyle.stress).map(([k, v]) => [String(Math.round(shift(Number(k) / 1000) * 1000)), v])) : undefined;
  let shots: Shot[];
  if (p.shots.some((s) => s.start != null)) shots = p.shots.map((s) => {
    if (s.start == null) return s;
    if (s.start > t) return { ...s, start: shift(s.start) };
    // the shot on screen during the blank ends where its picture would have ended, d earlier
    const e = s.start + s.duration;
    if (e <= t) return s;
    const dur = r(Math.max(0.4, shift(e) - s.start));
    return { ...s, duration: dur, ...(s.auto && Math.abs(s.auto.duration - s.duration) < 0.05 ? { auto: { ...s.auto, duration: dur } } : {}) };
  });
  else {
    // sequential shots: the time comes out of the shots it falls in (never under 0.4 s)
    let acc = 0, left = d;
    shots = p.shots.map((s) => {
      const s0 = acc; acc += s.duration;
      if (left <= 0 || acc <= t || s0 >= t1) return s;
      const cut = Math.min(left, Math.min(acc, t1) - Math.max(s0, t), Math.max(0, s.duration - 0.4));
      if (cut <= 0) return s;
      left -= cut;
      const dur = r(s.duration - cut);
      return { ...s, duration: dur, ...(s.auto && Math.abs(s.auto.duration - s.duration) < 0.05 ? { auto: { ...s.auto, duration: dur } } : {}) };
    });
  }
  return { ...p, audio, subtitles, fx, shots, emphasis: p.emphasis?.map(shift), subtitleStyle: stress ? { ...p.subtitleStyle, stress } : p.subtitleStyle };
}
