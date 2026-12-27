/**
 * THE AIR OF THE ROOM — between two phrases the radio voice is cut to a perfect zero (engine/radio `closeGaps`). With no
 * music under it, headphones hear the sound go off and on again at every sentence, as if the video was broken. A film
 * lays the same very quiet air under everything: it never starts with a phrase, so it is not heard as a noise, only the
 * holes are gone. Never under a music, which already fills them. Drawn from numbers: nothing is recorded.
 */
import type { Project } from '../types';
import { hashSeed, rng } from './rng';

/** how loud, in dB under full scale: far under the voice (about -20), above the zero of a hole */
export const AIR_DB = -66;
const SECONDS = 7, FADE = 0.6, EDGE = 0.5;

/** where nothing else fills the holes: from the first word to the last one, without the music */
export function airSpans(p: Pick<Project, 'audio' | 'mix'>): { s: number; e: number }[] {
  if (!p.mix?.air || !p.mix.rich) return [];
  const v = p.audio.filter((a) => a.kind === 'voice'); if (!v.length) return [];
  let left = [{ s: Math.max(0, Math.min(...v.map((a) => a.start)) - EDGE), e: Math.max(...v.map((a) => a.start + a.duration)) + EDGE }];
  for (const m of p.audio) {
    if (m.kind !== 'music' || m.volume <= 0) continue;
    left = left.flatMap((x) => [{ s: x.s, e: Math.min(x.e, m.start) }, { s: Math.max(x.s, m.start + m.duration), e: x.e }].filter((y) => y.e - y.s > 0));
  }
  // the breath between two musics is not a room
  return left.filter((x) => x.e - x.s >= 1.5).map((x) => ({ s: +x.s.toFixed(3), e: +x.e.toFixed(3) }));
}

/** one side of the air, a loop: soft noise without hiss nor rumble, at AIR_DB */
export function airSound(side: 0 | 1, sr: number): Float32Array {
  const len = Math.round(sr * SECONDS), f = Math.round(sr * FADE), n = len + f, r = rng(hashSeed('air de la pièce') + side * 101), x = new Float32Array(n);
  let a = 0, b = 0, low = 0; const k = (hz: number) => 1 - Math.exp((-2 * Math.PI * hz) / sr), k1 = k(900), k2 = k(2600), k3 = k(120);
  for (let i = 0; i < n; i++) { const w = r() * 2 - 1; a += (w - a) * k1; b += (a - b) * k2; low += (b - low) * k3; x[i] = b - low; }
  const out = x.slice(0, len); for (let i = 0; i < f; i++) { const t = (i / f) * (Math.PI / 2); out[i] = x[i] * Math.sin(t) + x[len + i] * Math.cos(t); }
  let e = 0; for (const y of out) e += y * y;
  const g = 10 ** (AIR_DB / 20) / Math.sqrt(e / len || 1); return out.map((y) => y * g);
}
const cache = new Map<number, AudioBuffer>();
export function scheduleAir(ctx: BaseAudioContext, dest: AudioNode, p: Project, t0: number, T0: number, until = Infinity): AudioBufferSourceNode[] {
  return airSpans(p).flatMap((x) => {
    const end = Math.min(x.e, until), from = Math.max(x.s, t0); if (end <= from) return [];
    let buf = cache.get(ctx.sampleRate);
    if (!buf) { const l = airSound(0, ctx.sampleRate); buf = ctx.createBuffer(2, l.length, ctx.sampleRate); buf.getChannelData(0).set(l); buf.getChannelData(1).set(airSound(1, ctx.sampleRate)); cache.set(ctx.sampleRate, buf); }
    const src = ctx.createBufferSource(), g = ctx.createGain(), at = (t: number) => Math.max(0, Math.min(1, (t - x.s) / EDGE, (x.e - t) / EDGE));
    src.buffer = buf; src.loop = true; g.gain.value = at(from); g.gain.setValueAtTime(at(from), T0 + from - t0);
    for (const t of [x.s + EDGE, x.e - EDGE, x.e]) if (t > from) g.gain.linearRampToValueAtTime(at(t), T0 + t - t0);
    src.connect(g); g.connect(dest); src.start(T0 + from - t0, (from - x.s) % SECONDS); src.stop(T0 + end - t0); return [src];
  });
}
