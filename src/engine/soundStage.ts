/**
 * THE SOUND THAT ACTS — a heart alone in the silence, the voice in the place the story is in (a cave, a radio), a few
 * notes that belong to one hero, a blow that goes from one ear to the other. Everything here is worked out by Forge from
 * numbers (no recording, no download), the same each time, and only added: the voice itself is never cut nor replaced on
 * the timeline. Laid by engine/moments or by hand, played by engine/audio in the preview as in the export.
 */
import type { Project } from '../types';
import { faint } from './loudness';
import { BEAT, stopOf } from './moments';
import { countAt, COUNT } from './mix';
import { hashSeed, rng } from './rng';
import { layoutShots } from './timeline';
import { skyOf, skySounds, type SkySound } from './skySounds';
import { fillGrand, GRAND_SOUND, soundOfAct, type GrandSound } from './grandSound';

type Span = [number, number];
export type StageSound = 'heart' | 'tick' | 'last' | 'tear' | 'click' | 'ink' | 'theme' | SkySound | GrandSound;
export interface StageEvent { t: number; kind: StageSound; gain: number; /** the hero whose notes they are */ who?: string; pan?: [number, number, number] }
export interface StagePlan { /** nothing else is heard but the heart */ mute: Span[]; /** the music holds its breath before a great moment */ dips: Span[]; places: { a: number; b: number; kind: 'grotte' | 'radio' }[]; events: StageEvent[] }

const memo = new WeakMap<Project['shots'], { audio: Project['audio']; plan: StagePlan }>();
const r3 = (v: number) => Math.round(v * 1000) / 1000;
/** when the voice starts again after a silence (seconds on the timeline) */
export function phraseStarts(p: Project): number[] {
  const ws = p.audio.filter((a) => a.kind === 'voice').flatMap((a) => (a.words ?? []).filter((w) => w.s >= a.offset - 0.01 && w.e <= a.offset + a.duration + 0.01).map((w) => ({ s: a.start + w.s - a.offset, e: a.start + w.e - a.offset }))).sort((a, b) => a.s - b.s);
  return ws.filter((w, i) => !i || w.s - ws[i - 1].e >= 0.12).map((w) => w.s);
}
/** on a hit: from one ear to the other in so many seconds, the side it starts from being the shot's own */
export const crossing = (id: string, d = 0.5): [number, number, number] => (hashSeed(id + 'oreille') % 2 ? [-0.9, 0.9, d] : [0.9, -0.9, d]);

export function stagePlan(p: Project): StagePlan {
  const had = memo.get(p.shots);
  if (had?.audio === p.audio) return had.plan;
  const plan: StagePlan = { mute: [], dips: [], places: [], events: [] };
  const add = (t: number, kind: StageSound, gain: number, o: Partial<StageEvent> = {}) => plan.events.push({ t: r3(t), kind, gain, ...o });
  if (p.shots.some((s) => s.stage?.moment || s.stage?.mix || s.transition === 'dechire' || s.diagram)) for (const { shot: s, start, end } of layoutShots(p)) {
    const m = s.stage?.moment, d = end - start;
    if (m?.kind === 'coeur') {
      const last = plan.mute[plan.mute.length - 1]; if (last && start - last[1] < 0.3) last[1] = r3(end); else plan.mute.push([r3(start), r3(end)]);
      // whole beats only: the last one is over before the sound comes back
      for (let k = 0; k * BEAT + 0.42 < d; k++) add(start + k * BEAT + 0.02, 'heart', 1);
    }
    if (m?.place) { const last = plan.places[plan.places.length - 1]; if (last && last.kind === m.place && start - last.b < 0.3) last.b = r3(end); else plan.places.push({ a: r3(start), b: r3(end), kind: m.place }); }
    if (m?.theme) add(start + 0.06, 'theme', 0.5, { who: m.theme });
    if (m?.kind === 'grand' && s.sfx !== 'none') {
      const at = start + (m.at ?? 0), kind = soundOfAct(m.act ?? 'arrive'), last = plan.dips[plan.dips.length - 1], a = r3(Math.max(0, at - 0.42));
      if (last && a - last[1] < 0.75) last[1] = r3(at); else plan.dips.push([a, r3(at)]);
      // the light is heard rising under the voice only: before a phrase there is nothing but silence
      if (at >= GRAND_SOUND.charge && !phraseStarts(p).some((q) => q > at - 0.95 && q < at + 0.04)) add(at - GRAND_SOUND.charge, 'charge', 1.1);
      add(at, kind, kind === 'eclat' ? 1.9 : kind === 'choc' ? 1.7 : 1.5);
    }
    if (m?.kind === 'maree') add(Math.max(0, end - INK_TIME), 'ink', 0.85);
    if (m?.kind === 'torche') add(start + 0.03, 'click', 0.5);
    if (m?.kind === 'loupe') { const q = stopOf(m, d); if (m.pause) { add(start + q.from + 0.05, 'last', 0.45); for (let k = 1; k * 0.5 < q.found - q.from - 0.1; k++) add(start + q.from + k * 0.5, 'tick', 0.22); } }
    if (s.stage?.mix?.kind === 'vote') for (let k = 0; k < COUNT; k++) { const at = k - countAt(s, 0); if (at > 0.1) add(start + at, k === COUNT - 1 ? 'last' : 'tick', 0.5); }
    if (s.diagram && s.sfx !== 'none' && !s.sound) for (const e of skySounds(s.diagram, d)) add(start + e.t, e.kind, e.gain, e.pan ? { pan: e.pan } : {});
    if (s.transition === 'dechire') add(start + 0.05, 'tear', 0.85, { pan: crossing(s.id, 0.45) });
  }
  plan.events.sort((a, b) => a.t - b.t);
  memo.set(p.shots, { audio: p.audio, plan });
  return plan;
}

/* ------------------------------------------------------------ the sounds, made from numbers */

const made = new Map<string, AudioBuffer>();
const stereo = (ctx: BaseAudioContext, key: string, sec: number, fill: (l: Float32Array, r: Float32Array, sr: number) => void): AudioBuffer => {
  const k = `${key}:${ctx.sampleRate}`, had = made.get(k); if (had) return had;
  const b = ctx.createBuffer(2, Math.round(sec * ctx.sampleRate), ctx.sampleRate); fill(b.getChannelData(0), b.getChannelData(1), ctx.sampleRate);
  if (made.size > 40) made.delete(made.keys().next().value!);
  made.set(k, b); return b;
};
/** a smooth end, so that nothing stops on a click */
const close = (i: number, n: number, sr: number) => Math.min(1, (n - i) / (0.02 * sr));

function heart(l: Float32Array, r: Float32Array, sr: number) {
  // « lub », lower and longer, then « dub »; the knock over it (90 to 180 Hz) is what a phone lets hear
  for (const [at, f, g, long] of [[0, 52, 1, 0.13], [0.28, 63, 0.7, 0.095]] as const) {
    let ph = 0, ph2 = 0;
    for (let i = Math.round(at * sr); i < l.length; i++) {
      const t = i / sr - at, up = 1 - Math.exp(-t * 260), low = f * (1 + 0.7 * Math.exp(-t * 34)); ph += (2 * Math.PI * low) / sr; ph2 += (2 * Math.PI * low * 2.6) / sr;
      const v = (Math.sin(ph) * Math.exp(-t / long) + 0.42 * Math.sin(ph2) * Math.exp(-t / (long * 0.42))) * up * g; l[i] += v;
    }
  }
  for (let i = 0; i < l.length; i++) { l[i] = Math.tanh(l[i] * 1.5) * 0.92 * close(i, l.length, sr); r[i] = l[i]; }
}
function tick(l: Float32Array, r: Float32Array, sr: number, f: number, long: number) {
  for (let i = 0; i < l.length; i++) { const t = i / sr; l[i] = (Math.sin(2 * Math.PI * f * t) * Math.exp(-t / long) + 0.35 * Math.sin(2 * Math.PI * f * 2.76 * t) * Math.exp(-t / (long * 0.3))) * (1 - Math.exp(-t * 900)) * 0.55 * close(i, l.length, sr); r[i] = l[i]; }
}
/** paper torn: many small breaks of its fibres, closer and closer, then the last one lets go */
function tear(l: Float32Array, r: Float32Array, sr: number) {
  const q = rng(hashSeed('papier')), n = l.length, D = n / sr;
  let env = 0, low = 0, was = 0;
  for (let i = 0; i < n; i++) {
    const u = i / n; if (q() < (60 + 520 * u) / sr) env = Math.max(env, 0.35 + 0.65 * q());
    env *= Math.exp(-1 / (sr * 0.0045));
    const w = q() * 2 - 1; low = faint(low + (w - low) * (0.28 + 0.24 * u)); const v = low - was * 0.75; was = low;
    l[i] = v * (0.22 + env) * Math.min(1, u * 14) * Math.pow(1 - u, 0.6) * 1.9 * close(i, n, sr) * (D ? 1 : 0); r[i] = l[i];
  }
}
/** the ink that rises: a mass that swells from very low, bubbles closer and closer, then it closes over everything (its end is the end of the shot) */
export const INK_TIME = 2.4;
function ink(l: Float32Array, r: Float32Array, sr: number) {
  const q = rng(hashSeed('encre')), n = l.length;
  for (const ch of [l, r]) {
    let a = 0, b = 0, ph = 0;
    for (let i = 0; i < n; i++) {
      const u = i / n, up = u * u, w = q() * 2 - 1, cut = (2 * Math.PI * (70 + 520 * up)) / sr; a = faint(a + (w - a) * cut); b = faint(b + (a - b) * cut);
      ph += (2 * Math.PI * (36 + 26 * up)) / sr; ch[i] = (b * 5.2 * (0.25 + up) + Math.sin(ph) * 0.42 * up) * Math.min(1, u * 5) * (0.2 + 0.8 * up);
    }
  }
  // each bubble: a short note that climbs as it bursts, somewhere between the two ears
  for (let k = 0; k < 46; k++) {
    const at = Math.pow(q(), 0.55) * 0.94, i0 = Math.round(at * n), f = 170 + 620 * q() * q(), long = 0.03 + 0.06 * q(), g = 0.26 * (0.3 + at) * (0.4 + 0.6 * q()), side = 0.2 + 0.6 * q();
    let ph = 0; for (let i = i0; i < Math.min(n, i0 + Math.round(long * 5 * sr)); i++) { const t = (i - i0) / sr; ph += (2 * Math.PI * f * (1 + 5 * t)) / sr; const v = Math.sin(ph) * Math.exp(-t / long) * (1 - Math.exp(-t * 700)) * g; l[i] += v * (1 - side) * 1.5; r[i] += v * side * 1.5; }
  }
  // what is left of the sound goes under with the picture
  const gulp = Math.round(n - 0.26 * sr); let ph = 0;
  for (let i = gulp; i < n; i++) { const t = (i - gulp) / sr; ph += (2 * Math.PI * (48 + 120 * Math.exp(-t * 11))) / sr; const v = Math.sin(ph) * (1 - Math.exp(-t * 160)) * 0.6; l[i] = l[i] * (1 - 0.55 * t / 0.26) + v; r[i] = r[i] * (1 - 0.55 * t / 0.26) + v; }
  for (let i = 0; i < n; i++) { const e = Math.min(1, (n - i) / (0.05 * sr)); l[i] = Math.tanh(l[i] * 1.15) * 0.9 * e; r[i] = Math.tanh(r[i] * 1.15) * 0.9 * e; }
}
function click(l: Float32Array, r: Float32Array, sr: number) {
  const q = rng(hashSeed('lampe'));
  for (const [at, g] of [[0, 1], [0.055, 0.55]] as const) for (let i = Math.round(at * sr); i < l.length; i++) { const t = i / sr - at; l[i] += ((q() * 2 - 1) * Math.exp(-t * 900) + 0.6 * Math.sin(2 * Math.PI * 1900 * t) * Math.exp(-t * 420)) * g * 0.6; r[i] = l[i]; }
}

/** the notes of one hero, in the key of the music: semitones from its tonic, how long each lasts, and the instrument. Always the same for a name */
export function themeOf(name: string, tonic = 9): { notes: { f: number; at: number; long: number }[]; voice: 'cloche' | 'corde' | 'cor' } {
  const q = rng(hashSeed(`theme:${name.trim().toLowerCase()}`)), voice = (['cloche', 'corde', 'cor'] as const)[Math.floor(q() * 3)];
  // five notes that go with a minor music as with a major one: tonic, fourth, fifth, seventh, octave
  const five = [0, 5, 7, 10, 12], root = 57 + ((((tonic - 9) % 12) + 12) % 12) - (((tonic - 9 + 120) % 12) > 6 ? 12 : 0), beats = q() < 0.5 ? [0, 1, 2, 3.2] : [0, 1.5, 2, 3], start = Math.floor(q() * 3);
  let deg = start;
  const notes = beats.map((b, i) => { if (i) { const step = q() < 0.6 ? 1 : 2; deg = Math.min(4, Math.max(0, deg + (q() < 0.55 ? step : -step))); if (i === beats.length - 1) deg = q() < 0.5 ? 0 : 4; } return { f: 440 * 2 ** ((root + (voice === 'cor' ? 0 : 12) + five[deg] - 69) / 12), at: b * 0.2, long: i === beats.length - 1 ? 1.1 : 0.55 }; });
  return { notes, voice };
}
function theme(l: Float32Array, r: Float32Array, sr: number, who: string, tonic: number | undefined) {
  const { notes, voice } = themeOf(who, tonic);
  notes.forEach(({ f, at, long }, k) => {
    const a = Math.round(at * sr), side = 0.5 + 0.16 * (k % 2 ? 1 : -1);
    if (voice === 'corde') {
      // a plucked string: a burst of noise that goes round a loop as long as its note (Karplus and Strong)
      const N = Math.max(2, Math.floor(sr / f - 0.5)), frac = sr / f - 0.5 - N, loop = new Float32Array(N + 1), q = rng(hashSeed(`${who}${k}`)); let lp = 0; for (let i = 0; i <= N; i++) { lp += ((q() * 2 - 1) - lp) * 0.5; loop[i] = lp; }
      const keep = Math.pow(0.001, 1 / (f * long * 1.7)); let i0 = 0, last = 0;
      for (let i = a; i < l.length; i++) { const i1 = (i0 + 1) % (N + 1), v = loop[i0] * (1 - frac) + loop[i1] * frac, y = faint((v + last) * 0.5 * keep); last = v; loop[i0] = y; i0 = i1; l[i] += y * 4.2 * (1 - side); r[i] += y * 4.2 * side; }
      return;
    }
    for (let i = a; i < l.length; i++) {
      const t = (i - a) / sr, w = 2 * Math.PI * f * t;
      let v: number;
      if (voice === 'cloche') v = (Math.sin(w + 1.7 * Math.exp(-t * 5) * Math.sin(w * 3.5)) + 0.25 * Math.sin(w * 2.01)) * Math.exp(-t / (long * 0.62)) * (1 - Math.exp(-t * 500)) * 0.42;
      else { const on = 1 - Math.exp(-t * 26), off = t > long * 0.8 ? Math.exp(-(t - long * 0.8) * 7) : 1, vib = 1 + 0.004 * Math.sin(2 * Math.PI * 5 * t) * Math.min(1, t * 3); v = 0; for (let h = 1; h <= 7; h++) v += (Math.sin(w * h * vib) / h) * Math.exp(-(h - 1) * (0.42 + 0.5 * (1 - on))); v *= on * off * 0.27; }
      l[i] += v * (1 - side) * 1.4; r[i] += v * side * 1.4;
    }
  });
  for (let i = 0; i < l.length; i++) { const e = close(i, l.length, sr); l[i] = Math.tanh(l[i]) * e; r[i] = Math.tanh(r[i]) * e; }
}
export function soundOf(ctx: BaseAudioContext, e: Pick<StageEvent, 'kind' | 'who'>, tonic?: number): AudioBuffer {
  if (e.kind === 'theme') return stereo(ctx, `theme:${e.who}:${tonic ?? ''}`, 2.1, (l, r, sr) => theme(l, r, sr, e.who!, tonic));
  if (e.kind in GRAND_SOUND) { const k = e.kind as GrandSound; return stereo(ctx, k === 'lueur' ? `${k}:${tonic ?? ''}` : k, GRAND_SOUND[k], (l, r, sr) => fillGrand(k, l, r, sr, tonic)); }
  const sky = skyOf(e.kind); if (sky) return stereo(ctx, e.kind, sky.sec, sky.fill);
  return e.kind === 'heart' ? stereo(ctx, 'heart', 0.8, heart) : e.kind === 'tick' ? stereo(ctx, 'tick', 0.2, (l, r, sr) => tick(l, r, sr, 1320, 0.028)) : e.kind === 'last' ? stereo(ctx, 'last', 0.7, (l, r, sr) => tick(l, r, sr, 880, 0.16)) : e.kind === 'tear' ? stereo(ctx, 'tear', 0.62, tear) : e.kind === 'ink' ? stereo(ctx, 'ink', INK_TIME, ink) : stereo(ctx, 'click', 0.14, click);
}
/** what a cave gives back of a sound: a few clear returns, then a tail that gets darker (2.2 s) */
export function caveOf(ctx: BaseAudioContext): AudioBuffer {
  return stereo(ctx, 'grotte', 2.2, (l, r, sr) => {
    for (const [ch, seed] of [[l, 'g'], [r, 'd']] as const) {
      const q = rng(hashSeed('grotte' + seed)); let lp = 0;
      for (let i = Math.round(0.018 * sr); i < ch.length; i++) { const t = i / sr; lp = faint(lp + ((q() * 2 - 1) - lp) * (0.5 * Math.exp(-t * 1.6) + 0.06)); ch[i] = lp * Math.exp(-t * 3.1) * Math.min(1, (t - 0.018) * 40); }
      for (const [at, g] of [[0.031, 0.8], [0.057, 0.6], [0.083, 0.5], [0.127, 0.42], [0.19, 0.3]] as const) ch[Math.round((at + q() * 0.006) * sr)] += g;
      let e = 0; for (const v of ch) e += v * v; const k = 1 / Math.sqrt(e); for (let i = 0; i < ch.length; i++) ch[i] *= k * close(i, ch.length, sr);
    }
  });
}
/** the breath of a radio between stations: soft hiss and a few cracks, looped */
export function hissOf(ctx: BaseAudioContext): AudioBuffer {
  return stereo(ctx, 'radio', 3, (l, r, sr) => {
    const q = rng(hashSeed('radio')); let lp = 0, hp = 0, crack = 0;
    for (let i = 0; i < l.length; i++) { const w = q() * 2 - 1; lp += (w - lp) * 0.4; hp += (lp - hp) * 0.05; if (q() < 7 / sr) crack = (0.5 + 0.5 * q()) * (q() < 0.5 ? -1 : 1); crack *= 0.86; l[i] = (lp - hp) * 0.5 + crack * 0.7; r[i] = l[i]; }
  });
}
/** a small speaker driven too hard */
export const speaker = (): Float32Array<ArrayBuffer> => Float32Array.from({ length: 1025 }, (_, i) => { const x = i / 512 - 1; return Math.tanh(x * 2.4) / Math.tanh(2.4); });
