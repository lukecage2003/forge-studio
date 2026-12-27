import { arrivesAt, dominoHits, landsAt } from './mix';
import { MOSAIC } from './mosaic';
import { crossing } from './soundStage';
import { faint } from './loudness';
import { lowNote, tuneRate } from './tune';
import { timeWall, WALL } from './viz/wall';
import { isAlone } from './alone';
import type { Project, Shot } from '../types';
import { BACK_TIME, loopsBack } from './loop';
import { panOf, sideOf } from './side';
import { DROP_HIT, SAGA_TIME, stopOf, TITLE_TIME } from './moments';
import { layoutShots } from './timeline';
import { hashSeed, rng } from './rng';
import { TRANSITION } from './effects';
import { AUTO_FILES, dress, LEAD, type SfxKind, type Sound } from './sfxPack';

/**
 * Automatic sound design: an airy whoosh on moving transitions, a low impact
 * on splash pages and shake hits, a soft tick on cuts between panels, a punch
 * on shock words, a distant boom before the darkest moments. Real recorded
 * sounds (CC0 pack in public/sfx, see public/sfx/CREDITS.txt) when loaded,
 * synthesised ones otherwise (or when the project asks for them). Which recorded
 * sound an event gets is decided in sfxPack. Levels stay under the voice.
 */
type Kind = SfxKind;
const cache = new Map<string, AudioBuffer>();

/* the real sound pack: decoded once per sample rate; the synth stays the fallback */
const pack = new Map<string, AudioBuffer>();
const packTry = new Map<number, Promise<void>>();
export function loadSfxPack(sampleRate = 48000): Promise<void> {
  const had = packTry.get(sampleRate);
  if (had) return had;
  const job = (async () => {
    if (typeof fetch === 'undefined' || typeof OfflineAudioContext === 'undefined') return;
    const base = (import.meta as unknown as { env?: { BASE_URL?: string } }).env?.BASE_URL ?? '/';
    const ctx = new OfflineAudioContext(2, 1, sampleRate);
    await Promise.all(AUTO_FILES.map(async (id) => {
      try { const r = await fetch(`${base}sfx/${id}.mp3`); if (r.ok) pack.set(id + sampleRate, await ctx.decodeAudioData(await r.arrayBuffer())); } catch { /* synth fallback */ }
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
    const v = faint(b0 * x[i] + b2 * x2 - a1 * y1 - a2 * y2);
    x2 = x1; x1 = x[i]; y2 = y1; y1 = v;
    y[i] = v;
  }
  return y;
}

/** the hits whose low note is heard as a note */
const TUNED = new Set<Kind>(['impact', 'boom', 'punch', 'drop']);
const notes = new WeakMap<AudioBuffer, number | null>();
const noteOf = (b: AudioBuffer) => { let n = notes.get(b); if (n === undefined) notes.set(b, (n = lowNote(b.getChannelData(0), b.sampleRate))); return n; };

/** the sound of an event and where its strongest moment is in it */
function make(ctx: BaseAudioContext, kind: Kind, sound: Sound | null): { buf: AudioBuffer; at: number } {
  // a sound that could not be loaded is replaced by the first pack's, then by the synth
  const recorded = sound && pack.get(sound.id + ctx.sampleRate), first = sound && !recorded && pack.get(kind + ctx.sampleRate);
  if (sound && recorded) return { buf: recorded, at: sound.at };
  if (first) return { buf: first, at: LEAD[kind] };
  return { buf: synth(ctx, kind), at: LEAD[kind] };
}
function synth(ctx: BaseAudioContext, kind: Kind): AudioBuffer {
  // the synth has no punch, boom nor stamp: its impact plays them; a card laid down is its short swish
  if (kind === 'punch' || kind === 'boom' || kind === 'stamp' || kind === 'drop' || kind === 'glass') kind = 'impact';
  if (kind === 'card' || kind === 'page') kind = 'swish';
  if (kind === 'riser') kind = 'whoosh';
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


export interface SfxEvent { t: number; kind: Kind; gain: number; /** the recorded sound it plays */ sound?: Sound; /** written in the drawing: neither replaced nor counted in the budget of the transitions */ drawn?: boolean; /** paper laid down, barely heard: it takes the place of no other sound */ soft?: boolean; /** one of a series that is seen one by one: never thinned out */ each?: boolean; /** from one ear to the other: -1 left … 1 right, in so many seconds */ pan?: [number, number, number]; }

/** when the voice starts again after a silence (seconds on the timeline) */
export function phraseStarts(p: Project): number[] {
  const ws = p.audio.filter((a) => a.kind === 'voice').flatMap((a) => (a.words ?? []).filter((w) => w.s >= a.offset - 0.01 && w.e <= a.offset + a.duration + 0.01).map((w) => ({ s: a.start + w.s - a.offset, e: a.start + w.e - a.offset }))).sort((a, b) => a.s - b.s);
  return ws.filter((w, i) => !i || w.s - ws[i - 1].e >= 0.12).map((w) => w.s);
}

/** each blow told is heard on the side of the one who gets it, while his bar goes down (engine/fight) */
function barHit(start: number, s: Shot): SfxEvent | null {
  const q = s.stage?.bars; if (q?.at === undefined) return null;
  return { t: start + q.at, kind: 'punch', gain: 0.6, soft: true, pan: q.left[1] < q.left[0] ? [0.8, -0.8, 0.35] : [-0.8, 0.8, 0.35] };
}
/** the sounds of a strong moment (engine/moments), or null: what breaks, what falls, the page that turns; before a blow, what rises stops with the picture, then falls very low */
function momentSounds(start: number, s: Shot): SfxEvent[] | null {
  const m = s.stage?.moment, k = s.transition, hit = s.sfx === 'impact', td = Math.min(s.transitionDur, s.duration * 0.9), out: SfxEvent[] = [], add = (t: number, kind: Kind, gain: number, o: Partial<SfxEvent> = {}) => out.push({ t: start + t, kind, gain, soft: true, ...o }), across = crossing(s.id), mix = s.stage?.mix, n = mix?.with?.length ?? 0;
  // a blow passes from one ear to the other
  if (k === 'eclats') { add(0.02, 'glass', 0.8, { pan: across }); add(0, hit ? 'impact' : 'punch', 0.75, { pan: across }); }
  if (k === 'tombe') add(td * DROP_HIT, 'boom', 0.75);
  if (k === 'dechire' && hit) add(0.05, 'impact', 0.7);
  if (k === 'oeil') { add(0.12, 'whoosh', 0.55); add(td * 0.5, 'drop', 0.4); }
  if (k === 'visage') add(td * 0.4, 'whoosh', 0.35, { pan: across });
  if (m?.kind === 'ombre') { add(m.at ?? 0, 'impact', hit ? 0.8 : 0.5); }
  if (m?.kind === 'couleur') add((m.at ?? 0) + 0.1, 'whoosh', 0.4);
  if (m?.kind === 'popup') { add(0.12, 'page', 0.9); add(0.85, 'card', 0.5); }
  if (m?.kind === 'saga') { add(0.1, 'whoosh', 0.4); add(SAGA_TIME - 0.75, 'whoosh', 0.55, { each: true }); }
  if (m?.kind === 'souvenir') add(m.at ?? 0, 'whoosh', 0.32);
  if (m?.kind === 'maree') add(s.duration - 0.06, 'boom', 0.6);
  if (m?.kind === 'loupe') add(stopOf(m, s.duration).found + 0.1, 'swish', 0.5);
  // the light that rises, then the one it hands over to
  if (m?.kind === 'vit' && m.alive?.light !== undefined && m.alive.out && s.duration - m.alive.light > 2) add(s.duration - 2, 'riser', 0.4);
  if (m?.kind === 'vit' && m.alive?.from === 'light') add(0, 'boom', 0.45);
  if (m?.kind === 'vit' && m.alive?.eyes !== undefined) add(m.alive.eyes, 'whoosh', 0.35);
  if (m?.kind === 'vit' && m.alive?.punch !== undefined) { add(Math.max(0, m.alive.punch - 0.12), 'whoosh', 0.5); add(m.alive.punch + 0.09, 'punch', 0.7); }
  if (mix?.kind === 'dominos') dominoHits(n).forEach((t, i) => add(t, i === n - 1 ? 'impact' : 'card', i === n - 1 ? 0.7 : 0.55 + 0.05 * i, { each: true, pan: [-0.7 + (1.4 * i) / Math.max(1, n - 1), -0.7 + (1.4 * i) / Math.max(1, n - 1), 0.1] }));
  if (mix?.kind === 'couloir') { add(0.35, 'whoosh', 0.4, { pan: [0.8, -0.8, 0.6] }); add(arrivesAt(s) - 0.1, 'card', 0.5); }
  if (mix?.kind === 'diagonale') add(0.12, 'whoosh', 0.45, { pan: across });
  if (mix?.kind === 'vote') { add(0.12, 'whoosh', 0.4, { pan: across }); add(0.34, 'impact', 0.6); }
  if (mix?.kind === 'mosaique') { add(0.2, 'whoosh', 0.45); add(MOSAIC.out + 0.15, 'boom', 0.45); }
  const bar = barHit(start, s); if (bar) out.push(bar);
  if (k === 'tourne') add(0.1, 'page', 0.9);
  if (m?.kind === 'sort' || m?.kind === 'bruit') { if (hit) add(0, 'impact', 0.8); else add(m.at ?? 0, 'whoosh', 0.45); }
  if (m?.kind === 'trainee') add(m.at ?? 0, 'whoosh', 0.6);
  if (m?.kind === 'numero') { add(0.1, 'whoosh', 0.4); add(0.95, 'page', 0.9); }
  if (m?.kind === 'titre') add(TITLE_TIME.read, 'whoosh', 0.5);
  if (m?.still && s.duration > 1.2) add(s.duration - m.still, 'riser', 0.42);
  if (!out.length) return null;
  if (hit && !out.some((e) => e.kind === 'impact' || e.kind === 'boom')) add(0, 'impact', 0.8);
  return out;
}

/** the blow of an opening, alone in a silence of the voice: about as loud as the voice itself */
const OPENS_LOUD = 5.6;
export function sfxEvents(p: Project): SfxEvent[] {
  if (!p.autoSfx?.on) return [];
  const ev: SfxEvent[] = [];
  const timed = layoutShots(p);
  /** what is drawn on one side is heard from there (engine/side): everything that hits, not the air that moves */
  const HITS = new Set<Kind>(['impact', 'punch', 'glass', 'stamp']), sided = (from: number, ts: (typeof timed)[number]) => { for (const e of ev.slice(from)) { if (!HITS.has(e.kind) || e.each || ts.shot.stage?.bars) continue; const x = sideOf(p, ts.shot, e.t - ts.start); if (x !== null) e.pan = panOf(x); } };
  for (const ts of timed) {
    const s = ts.shot, first = ev.length;
    // a sound chosen in the storyboard (or by hand) wins over the automatic one
    // the sound the drawing itself makes, at the moment it is seen: it stands alone
    if (s.sound && p.autoSfx.pack !== 'synth') { ev.push({ t: ts.start + (s.sound.t ?? 0), kind: 'impact', gain: s.sound.gain ?? 0.7, sound: { id: s.sound.id, at: s.sound.at }, drawn: true }); sided(first, ts); continue; }
    if (s.sfx === 'none') { const bar = barHit(ts.start, s); if (bar) ev.push(bar); continue; }
    // the great drawing a video opens on: heard for real where the voice is silent, felt under it otherwise
    if (s.sfx === 'impact' && s.stage?.mix?.screen === 'first') { const m = s.stage.mix; ev.push({ t: ts.start + (m.hit ?? 0), kind: 'impact', gain: m.quiet ? OPENS_LOUD : 1.4, sound: { id: 'cinematic-slam-big', at: 0.011 } }); continue; }
    // a strong moment brings its own sounds, at the instant it is seen
    const own = momentSounds(ts.start, s);
    if (own) { ev.push(...own); sided(first, ts); continue; }
    if (s.sfx === 'impact') { ev.push({ t: ts.start, kind: 'impact', gain: 0.8, pan: p.staging === 'cases' ? crossing(s.id) : undefined }); sided(first, ts); continue; }
    if (s.sfx === 'whoosh') { ev.push({ t: ts.start - 0.18, kind: 'whoosh', gain: 0.7 }); continue; }
    const whoosh = TRANSITION[s.transition]?.sfx ?? 0;
    // what comes in from a side is heard from there
    const way = s.transition === 'slide' && s.stage?.way?.[0];
    if (whoosh > 0) ev.push({ t: ts.start - 0.18, kind: 'whoosh', gain: whoosh, ...(way ? { pan: [0.8 * way, -0.4 * way, 0.45] as [number, number, number] } : {}) });
    else if (s.transition === 'glide' && !isAlone(p, s)) ev.push({ t: ts.start - 0.05, kind: 'swish', gain: 0.25 });
    // on the investigation wall, each card laid down is heard, and each stamp when it lands
    if (s.diagram?.visual && s.diagram.comp === WALL && s.diagram.kind === 'network') {
      const w = timeWall(s.diagram, s.duration);
      w.at.forEach((at, i) => { if (i && at < s.duration) ev.push({ t: ts.start + at, kind: 'card', gain: 0.3 }); });
      for (const at of w.stamp) if (at != null && at < s.duration) ev.push({ t: ts.start + at + 0.1, kind: 'stamp', gain: 0.55 });
    }
    // panels laid on the ground (engine/mix), and the dive from the wall of panels
    const lands = landsAt(s);
    if (lands != null) ev.push({ t: ts.start + lands, kind: 'card', gain: 0.3, soft: true });
    // a panel that opens to the whole screen
    else if (s.stage?.mix?.screen === 'opens') ev.push({ t: ts.start - 0.05, kind: 'whoosh', gain: 0.35 });
    else if (s.stage?.mix?.kind === 'mur') ev.push({ t: ts.start + 0.3, kind: 'whoosh', gain: 0.35 });
    if (s.shake > 0.3 || s.transition === 'flash') ev.push({ t: ts.start, kind: 'impact', gain: 0.5 + 0.5 * Math.min(1, s.shake) });
    sided(first, ts);
  }
  // everything stopped just before: what follows falls very low
  timed.forEach((ts, i) => { if (timed[i - 1]?.shot.stage?.moment?.still) { const t = ts.start + (ts.shot.transition === 'tombe' ? Math.min(ts.shot.transitionDur, ts.shot.duration * 0.9) * DROP_HIT : 0); if (ts.shot.sfx !== 'none') ev.push({ t, kind: 'drop', gain: 0.6, soft: true }); } });
  for (const f of p.fx ?? []) if (f.kind === 'callout') ev.push({ t: f.start, kind: 'impact', gain: 0.6 });
  // the punches on shock words hit; a dark moment is announced by a rising whoosh just before
  for (const f of p.fx ?? []) if (f.kind === 'punch') ev.push({ t: f.start, kind: 'punch', gain: 0.55 }); else if (f.kind === 'duo') { ev.push({ t: Math.max(0, f.start - 0.5), kind: 'whoosh', gain: 0.5 }); ev.push({ t: f.start, kind: 'boom', gain: 0.45 }); }
  // the end goes back to the opening picture: what is drawn in, before the video starts again
  if (loopsBack(p) && timed.length) ev.push({ t: timed[timed.length - 1].end - BACK_TIME + 0.05, kind: 'whoosh', gain: 0.4 });
  // nothing may be heard just before a phrase but silence: a sound that rises into its first word is taken for noise
  const starts = phraseStarts(p);
  // …a drawn sound that would rise into it begins just after the word instead
  for (const e of ev) if (e.drawn) { const from = e.t - e.sound!.at, w = starts.find((t) => t > from - 0.02 && t < e.t + 0.12); if (w !== undefined) e.t = w + 0.06 + e.sound!.at; }
  const leads = (e: SfxEvent) => (e.kind === 'whoosh' || e.kind === 'swish') && starts.some((t) => t > e.t + 0.02 && t < e.t + 0.6);
  return dress(p, budget(ev.filter((e) => e.t >= 0 && !leads(e)).sort((a, b) => a.t - b.t), p.autoSfx.perMin));
}

/**
 * Sound never on every transition: at least 1.2 s between two sounds of the
 * same kind, and a creative profile's limit of sounds per minute.
 */
export function budget(ev: SfxEvent[], perMin?: number): SfxEvent[] {
  const out: SfxEvent[] = [];
  const last: Partial<Record<Kind, number>> = {};
  for (const e of ev) {
    if (e.drawn) { out.push(e); last[e.kind] = e.t; continue; }
    if (e.each) { out.push(e); last[e.kind] = e.t; continue; }
    if (e.t - (last[e.kind] ?? -1e9) < 1.2) continue;
    if (perMin != null && !e.soft && out.filter((x) => !x.drawn && !x.soft && x.t > e.t - 60).length >= Math.max(1, perMin)) continue;
    out.push(e);
    last[e.kind] = e.t;
  }
  return out;
}

/** a place between the two ears that moves: `pan` from, to, in so many seconds after `t`. On one speaker nothing is lost */
export function panned(ctx: BaseAudioContext, dest: AudioNode, [a, b, d]: [number, number, number], t: number, t0: number, T0: number): AudioNode {
  const n = ctx.createStereoPanner(), at = (u: number) => a + (b - a) * Math.min(1, Math.max(0, (u - t) / d));
  n.pan.setValueAtTime(at(t0), T0);
  if (a !== b && t + d > t0) { if (t > t0) n.pan.setValueAtTime(a, T0 + t - t0); n.pan.linearRampToValueAtTime(b, T0 + t + d - t0); }
  n.connect(dest); return n;
}

export function scheduleSfx(ctx: BaseAudioContext, dest: AudioNode, p: Project, t0: number, T0: number, until = Infinity) {
  const nodes: AudioBufferSourceNode[] = [];
  const vol = p.autoSfx?.volume ?? 0.6;
  for (const e of sfxEvents(p)) {
    const { buf, at } = make(ctx, e.kind, p.autoSfx?.pack !== 'synth' ? e.sound ?? null : null);
    // the strongest moment of every sound falls where the event wants it, whatever its length
    const speed = TUNED.has(e.kind) && !e.drawn ? tuneRate(noteOf(buf), p.autoSfx?.key) : 1, t = Math.max(0, e.t + LEAD[e.kind] - at / speed);
    if (t < t0 - 0.05 || t >= until) continue;
    const src = ctx.createBufferSource();
    src.buffer = buf;
    if (speed !== 1) src.playbackRate.value = speed;
    const g = ctx.createGain();
    g.gain.value = vol * e.gain * 0.5;
    src.connect(g);
    g.connect(e.pan ? panned(ctx, dest, e.pan, e.t, t0, T0) : dest);
    src.start(T0 + Math.max(0, Math.round(t * ctx.sampleRate) / ctx.sampleRate - t0));
    nodes.push(src);
  }
  return nodes;
}
