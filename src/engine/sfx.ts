import { timeWall, WALL } from './viz/wall';
import { isAlone } from './alone';
import type { Project } from '../types';
import { layoutShots } from './timeline';
import { hashSeed, rng } from './rng';
import { TRANSITION } from './effects';

/**
 * Automatic sound design: an airy whoosh on moving transitions, a low impact
 * on splash pages and shake hits, a soft tick on cuts between panels, a punch
 * on shock words, a distant boom before the darkest moments. Real recorded
 * sounds (CC0 pack in public/sfx, see public/sfx/CREDITS.txt) when loaded,
 * synthesised ones otherwise (or when the project asks for them). Levels stay
 * under the voice.
 */
type Kind = 'whoosh' | 'impact' | 'swish' | 'punch' | 'boom';
const cache = new Map<string, AudioBuffer>();

/* the real sound pack: decoded once per sample rate; the synth stays the fallback */
const PACK: Record<Kind, string> = { whoosh: 'whoosh.mp3', impact: 'impact.mp3', swish: 'swish.mp3', punch: 'punch.mp3', boom: 'boom.mp3' };
const pack = new Map<string, AudioBuffer>();
const packTry = new Map<number, Promise<void>>();
export function loadSfxPack(sampleRate = 48000): Promise<void> {
  const had = packTry.get(sampleRate);
  if (had) return had;
  const job = (async () => {
    if (typeof fetch === 'undefined' || typeof OfflineAudioContext === 'undefined') return;
    const base = (import.meta as unknown as { env?: { BASE_URL?: string } }).env?.BASE_URL ?? '/';
    const ctx = new OfflineAudioContext(2, 1, sampleRate);
    await Promise.all(Object.entries(PACK).map(async ([k, file]) => {
      try { const r = await fetch(`${base}sfx/${file}`); if (r.ok) pack.set(k + sampleRate, await ctx.decodeAudioData(await r.arrayBuffer())); } catch { /* synth fallback */ }
    }));
  })();
  packTry.set(sampleRate, job);
  return job;
}

function biquadBP(x: Float32Array, sr: number, f0At: (i: number) => number, q: number) {
  const y = new Float32Array(x.length);
  let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
  for (let i = 0; i < x.length; i++) {
    const w0 = (2 * Math.PI * f0At(i)) / sr, al = Math.sin(w0) / (2 * q), c = Math.cos(w0);
    const a0 = 1 + al;
    const b0 = al / a0, b2 = -al / a0, a1 = (-2 * c) / a0, a2 = (1 - al) / a0;
    const v = b0 * x[i] + b2 * x2 - a1 * y1 - a2 * y2;
    x2 = x1; x1 = x[i]; y2 = y1; y1 = v;
    y[i] = v;
  }
  return y;
}

function make(ctx: BaseAudioContext, kind: Kind, real = true): AudioBuffer {
  const recorded = real && pack.get(kind + ctx.sampleRate);
  if (recorded) return recorded;
  // the synth has no punch nor boom: its impact plays both
  if (kind === 'punch' || kind === 'boom') kind = 'impact';
  const key = kind + ctx.sampleRate;
  const hit = cache.get(key);
  if (hit) return hit;
  const sr = ctx.sampleRate;
  const dur = kind === 'impact' ? 0.9 : kind === 'whoosh' ? 0.55 : 0.22;
  const n = Math.round(sr * dur);
  const buf = ctx.createBuffer(2, n, sr);
  const rnd = rng(hashSeed(kind));
  const noise = Float32Array.from({ length: n }, () => rnd() * 2 - 1);
  let out: Float32Array;
  if (kind === 'impact') {
    out = new Float32Array(n);
    let ph = 0;
    for (let i = 0; i < n; i++) {
      const t = i / sr;
      const f = 38 + 70 * Math.exp(-t * 14); // pitch drop
      ph += (2 * Math.PI * f) / sr;
      const body = Math.sin(ph) * Math.exp(-t * 4.2);
      const crack = noise[i] * Math.exp(-t * 38) * 0.45;
      out[i] = Math.tanh((body + crack) * 1.6) * 0.9;
    }
  } else {
    const sweepUp = kind === 'whoosh';
    const filt = biquadBP(noise, sr, (i) => {
      const p = i / n;
      return sweepUp ? 350 + 3200 * Math.sin(p * Math.PI) ** 1.5 : 2500 + 3500 * p;
    }, 1.2);
    out = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      const p = i / n;
      const env = sweepUp ? Math.sin(Math.PI * Math.min(1, p * 1.15)) ** 2 : Math.exp(-p * 9) * (1 - Math.exp(-p * 300));
      out[i] = filt[i] * env * (sweepUp ? 1.6 : 1.1);
    }
  }
  // gentle stereo movement for whooshes
  for (let c = 0; c < 2; c++) {
    const ch = buf.getChannelData(c);
    for (let i = 0; i < n; i++) {
      const pan = kind === 'whoosh' ? (c === 0 ? 1 - (i / n) * 0.6 : 0.4 + (i / n) * 0.6) : 1;
      ch[i] = out[i] * pan;
    }
  }
  cache.set(key, buf);
  return buf;
}


export interface SfxEvent { t: number; kind: Kind; gain: number }

/** when the voice starts again after a silence (seconds on the timeline) */
export function phraseStarts(p: Project): number[] {
  const ws = p.audio.filter((a) => a.kind === 'voice').flatMap((a) => (a.words ?? []).filter((w) => w.s >= a.offset - 0.01 && w.e <= a.offset + a.duration + 0.01).map((w) => ({ s: a.start + w.s - a.offset, e: a.start + w.e - a.offset }))).sort((a, b) => a.s - b.s);
  return ws.filter((w, i) => !i || w.s - ws[i - 1].e >= 0.12).map((w) => w.s);
}

export function sfxEvents(p: Project): SfxEvent[] {
  if (!p.autoSfx?.on) return [];
  const ev: SfxEvent[] = [];
  const timed = layoutShots(p);
  for (const ts of timed) {
    const s = ts.shot;
    // a sound chosen in the storyboard (or by hand) wins over the automatic one
    if (s.sfx === 'none') continue;
    if (s.sfx === 'impact') { ev.push({ t: ts.start, kind: 'impact', gain: 0.8 }); continue; }
    if (s.sfx === 'whoosh') { ev.push({ t: ts.start - 0.18, kind: 'whoosh', gain: 0.7 }); continue; }
    const whoosh = TRANSITION[s.transition]?.sfx ?? 0;
    if (whoosh > 0) ev.push({ t: ts.start - 0.18, kind: 'whoosh', gain: whoosh });
    else if (s.transition === 'glide' && !isAlone(p, s)) ev.push({ t: ts.start - 0.05, kind: 'swish', gain: 0.25 });
    // a stamp slammed on the investigation wall is heard when it lands
    if (s.diagram?.visual && s.diagram.comp === WALL && s.diagram.kind === 'network') for (const at of timeWall(s.diagram, s.duration).stamp) if (at != null && at < s.duration) ev.push({ t: ts.start + at + 0.1, kind: 'impact', gain: 0.55 });
    if (s.shake > 0.3 || s.transition === 'flash') ev.push({ t: ts.start, kind: 'impact', gain: 0.5 + 0.5 * Math.min(1, s.shake) });
  }
  for (const f of p.fx ?? []) if (f.kind === 'callout') ev.push({ t: f.start, kind: 'impact', gain: 0.6 });
  // the punches on shock words hit; a dark moment is announced by a rising whoosh just before
  for (const f of p.fx ?? []) if (f.kind === 'punch') ev.push({ t: f.start, kind: 'punch', gain: 0.55 }); else if (f.kind === 'duo') { ev.push({ t: Math.max(0, f.start - 0.5), kind: 'whoosh', gain: 0.5 }); ev.push({ t: f.start, kind: 'boom', gain: 0.45 }); }
  // nothing may be heard just before a phrase but silence: a sound that rises into its first word is taken for noise
  const starts = phraseStarts(p), leads = (e: SfxEvent) => (e.kind === 'whoosh' || e.kind === 'swish') && starts.some((t) => t > e.t + 0.02 && t < e.t + 0.6);
  return budget(ev.filter((e) => e.t >= 0 && !leads(e)).sort((a, b) => a.t - b.t), p.autoSfx.perMin);
}

/**
 * Sound never on every transition: at least 1.2 s between two sounds of the
 * same kind, and a creative profile's limit of sounds per minute.
 */
export function budget(ev: SfxEvent[], perMin?: number): SfxEvent[] {
  const out: SfxEvent[] = [];
  const last: Partial<Record<Kind, number>> = {};
  for (const e of ev) {
    if (e.t - (last[e.kind] ?? -1e9) < 1.2) continue;
    if (perMin != null && out.filter((x) => x.t > e.t - 60).length >= Math.max(1, perMin)) continue;
    out.push(e);
    last[e.kind] = e.t;
  }
  return out;
}

export function scheduleSfx(ctx: BaseAudioContext, dest: AudioNode, p: Project, t0: number, T0: number, until = Infinity) {
  const nodes: AudioBufferSourceNode[] = [];
  const vol = p.autoSfx?.volume ?? 0.6;
  for (const e of sfxEvents(p)) {
    if (e.t < t0 - 0.05 || e.t >= until) continue;
    const src = ctx.createBufferSource();
    src.buffer = make(ctx, e.kind, p.autoSfx?.pack !== 'synth');
    const g = ctx.createGain();
    g.gain.value = vol * e.gain * 0.5;
    src.connect(g);
    g.connect(dest);
    src.start(T0 + Math.max(0, e.t - t0));
    nodes.push(src);
  }
  return nodes;
}
