/**
 * Breaths: after a punch line (« But one of them would die for it. »), an
 * editor leaves the picture on screen a beat longer, in silence, before the
 * next sentence. Here: a short silence is inserted into the voice-over
 * timeline right after such sentences. The recording itself is never cut or
 * changed: the voice clip is split in two (offset / duration) and everything
 * after the breath moves later. Comics-only edits (no face-cam rush).
 */
import type { AudioClip, Project, Shot } from '../types';
import { phrasesOf, STRESS } from './lettering';

export interface Breath { t: number; d: number; text: string; why: string }

const SENT_END = /[.!?…]["”’)]?$/;
const tok = (w: string) => w.toLowerCase().replace(/[^\p{L}\p{N}'’-]/gu, '');

/** where a breath would help: short sentences that land (a strong word, a figure, an exclamation), not followed by a pause already */
export function breathPoints(p: Project, d = 0.45): Breath[] {
  if (p.aroll || !p.subtitles.length || !p.audio.some((a) => a.kind === 'voice')) return [];
  const ph = phrasesOf(p.subtitles);
  const out: Breath[] = [];
  let last = -Infinity;
  for (let i = 0; i < ph.length - 1; i++) {
    const a = ph[i], b = ph[i + 1];
    if (!SENT_END.test(a.text.trim())) continue;
    const words = a.text.split(/\s+/).filter(Boolean);
    const gap = b.s - a.e;
    if (gap >= 0.6 || words.length > 10) continue;
    const strong = /!$/.test(a.text.trim()) || words.some((w) => /\d/.test(w) || STRESS.has(tok(w)));
    // the turn of a story: the next sentence opens a new beat (« But… », « And then… »)
    const turn = /^(but|and|then|so|until|now|mais|et|puis|alors|jusqu|pourtant|sauf|maintenant|or)\b/i.test(b.text.trim());
    if (!strong && !turn) continue;
    // never two breaths close together, never in the first 3 s (the hook keeps its pace)
    if (a.e < 3 || a.e - last < 6) continue;
    out.push({ t: +(a.e + Math.min(gap, 0.15) / 2).toFixed(3), d, text: a.text, why: strong ? 'phrase forte : on la laisse retomber' : 'tournant du récit : un temps avant la suite' });
    last = a.e;
  }
  return out;
}

/** insert the breaths: voice split at each point, everything after it later by `d`; the shot on screen at the point holds longer */
export function withBreaths(p: Project, pts: Breath[]): Project {
  if (!pts.length || p.aroll) return p;
  let x = p;
  // from the last to the first: earlier times never move under a later insertion
  for (const b of [...pts].sort((u, v) => v.t - u.t)) x = insertSilence(x, b.t, b.d);
  return x;
}

function insertSilence(p: Project, t: number, d: number): Project {
  const audio: AudioClip[] = [];
  for (const a of p.audio) {
    if (a.kind === 'music') { audio.push(a); continue; }
    const end = a.start + a.duration;
    if (a.start < t && end > t + 0.01) {
      // split the clip at t: the second half starts d later and continues from the same place in the file
      const k = t - a.start;
      audio.push({ ...a, duration: +k.toFixed(3), fadeOut: 0 });
      audio.push({ ...a, id: a.id + '_b' + Math.round(t * 1000), start: +(t + d).toFixed(3), offset: +(a.offset + k).toFixed(3), duration: +(a.duration - k).toFixed(3), fadeIn: 0 });
    } else audio.push(a.start >= t ? { ...a, start: +(a.start + d).toFixed(3) } : a);
  }
  const shift = (v: number) => (v >= t ? +(v + d).toFixed(3) : v);
  // word by word: a subtitle line can run across the breath (lines are cut by word count, not by sentence)
  const subtitles = p.subtitles.map((s) => {
    if (s.e < t) return s;
    if (!s.words.length) return { ...s, s: shift(s.s), e: shift(s.e) };
    const words = s.words.map((w) => ({ ...w, s: shift(w.s), e: w.s >= t ? shift(w.e) : w.e }));
    return { ...s, words, s: Math.min(...words.map((w) => w.s)), e: Math.max(...words.map((w) => w.e)) };
  });
  const fx = (p.fx ?? []).map((f) => (f.start >= t ? { ...f, start: shift(f.start) } : f));
  // stressed words keyed by phrase start (ms) follow their phrase
  const stress = p.subtitleStyle.stress ? Object.fromEntries(Object.entries(p.subtitleStyle.stress).map(([k, v]) => [String(Number(k) / 1000 >= t ? Math.round((Number(k) / 1000 + d) * 1000) : k), v])) : undefined;
  let shots: Shot[];
  if (p.shots.some((s) => s.start != null)) shots = p.shots.map((s) => (s.start != null && s.start >= t ? { ...s, start: shift(s.start) } : s));
  else {
    let acc = 0, done = false;
    shots = p.shots.map((s) => {
      const s0 = acc; acc += s.duration;
      if (done || !(t >= s0 && t < acc)) return s;
      done = true;
      // the picture holds the breath; an automatic shot stays « automatic » (its planned length follows)
      return { ...s, duration: +(s.duration + d).toFixed(3), ...(s.auto && Math.abs(s.auto.duration - s.duration) < 0.05 ? { auto: { ...s.auto, duration: +(s.duration + d).toFixed(3) } } : {}) };
    });
  }
  return { ...p, audio, subtitles, fx, shots, emphasis: p.emphasis?.map(shift), subtitleStyle: stress ? { ...p.subtitleStyle, stress } : p.subtitleStyle };
}
