import type { AudioClip, Project } from '../types';
import { audioCtx, ensureClean, getAudio, voiceBuffer, voiceReady, type VoiceProcessing } from './media';

/** how the voice of this project is processed (radio by default; « voiceClean: false » of old projects = untouched) */
export function voiceOf(p: Project): VoiceProcessing {
  const preset = p.mix?.voice ?? (p.mix?.voiceClean === false ? 'off' : 'radio');
  return { denoise: p.mix?.denoise ?? 'auto', preset, mic: p.mix?.mic ?? 'studio', eq: p.mix?.voiceEq, rich: !!p.mix?.rich, disguise: p.mix?.disguise };
}
import { segmentsOf } from './timeline';
import { castSound, voicesAt, type CastVoice } from './castVoice';
import { loadSfxPack, panned, scheduleSfx } from './sfx';
import { scheduleBeds } from './ambience';
import { scheduleAir } from './roomTone';
import { soundPlan, withoutDrums } from './soundMoments';
import { roomNodes } from './voiceRoom';
import { caveOf, hissOf, soundOf, speaker, stagePlan } from './soundStage';

type KF = [number, number];

/** value of a keyframed level at time t; several keyframes at the same time: the last one wins (a step) */
export function valueAt(kfs: KF[], t: number) {
  if (!kfs.length) return 1;
  if (t < kfs[0][0]) return kfs[0][1];
  let i = 0;
  while (i + 1 < kfs.length && kfs[i + 1][0] <= t) i++;
  if (i + 1 >= kfs.length) return kfs[i][1];
  const [t0, v0] = kfs[i], [t1, v1] = kfs[i + 1];
  return v0 + ((v1 - v0) * (t - t0)) / (t1 - t0);
}

function fadeKfs(c: AudioClip): KF[] {
  const s = c.start, e = c.start + c.duration, v = c.volume;
  const fi = Math.min(c.fadeIn, c.duration / 2), fo = Math.min(c.fadeOut, c.duration / 2);
  return [[s, fi > 0 ? 0 : v], [s + fi, v], [e - fo, v], [e, fo > 0 ? 0 : v]];
}

export function voiceIntervals(p: Project) {
  const iv = [
    ...p.audio.filter((c) => c.kind === 'voice').map((c) => [c.start, c.start + c.duration] as [number, number]),
    ...segmentsOf(p.aroll).map((g) => [g.t, g.t + g.e - g.s] as [number, number]),
  ].sort((a, b) => a[0] - b[0]);
  const out: [number, number][] = [];
  for (const i of iv) {
    const last = out[out.length - 1];
    if (last && i[0] <= last[1] + 0.4) last[1] = Math.max(last[1], i[1]);
    else out.push([...i]);
  }
  return out;
}

function duckKfs(p: Project, level = p.duckLevel): KF[] {
  const k: KF[] = [[0, 1]];
  for (const [s, e] of voiceIntervals(p)) {
    k.push([Math.max(0, s - 0.2), 1], [s, level], [e, level], [e + 0.45, 1]);
  }
  return k;
}

/** only the heart is heard: the rest goes in a fifth of a second and comes back in a third */
const muteKfs = (spans: [number, number][]): KF[] => (spans.length ? [[0, spans[0][0] <= 0.2 ? 0 : 1] as KF, ...spans.flatMap(([a, b]): KF[] => [[Math.max(0, a - 0.2), a <= 0.2 ? 0 : 1], [a, 0], [b, 0], [b + 0.35, 1]])] : []);

/** the music holds its breath before a great moment, and comes back behind it */
const dipKfs = (spans: [number, number][]): KF[] => (spans.length ? [[0, spans[0][0] <= 0.16 ? 0.05 : 1] as KF, ...spans.flatMap(([a, b]): KF[] => [...(a <= 0.16 ? [] : [[a - 0.16, 1] as KF, [a, 0.05] as KF]), [b, 0.05], [b + 0.55, 1]])] : []);
/** the level a clip is really played at: its volume, its fades and, for the music, its curve and the lowering under the voice */
export function musicGainAt(p: Project, c: AudioClip, t: number): number {
  const g = valueAt(fadeKfs(c), t);
  return c.kind === 'music' ? g * valueAt(muteKfs(stagePlan(p).mute), t) * valueAt(dipKfs(stagePlan(p).dips), t) * (p.musicCurve?.length ? valueAt(p.musicCurve, t) : 1) * (p.ducking ? valueAt(duckKfs(p), t) : 1) : g;
}

/** sound effects stay under the voice too (less than the music: they are short accents) */
const SFX_UNDER_VOICE = 0.6;

/**
 * Voice priority: rumble cut under 80 Hz, a gentle compressor that evens out
 * the words, a presence lift around 3 kHz and make-up gain. Returns the input node.
 */
function voiceChain(ctx: BaseAudioContext, dest: AudioNode): AudioNode {
  const hp = ctx.createBiquadFilter();
  hp.type = 'highpass'; hp.frequency.value = 80; hp.Q.value = 0.7;
  const comp = ctx.createDynamicsCompressor();
  comp.threshold.value = -24; comp.knee.value = 10; comp.ratio.value = 3; comp.attack.value = 0.006; comp.release.value = 0.2;
  const pres = ctx.createBiquadFilter();
  pres.type = 'peaking'; pres.frequency.value = 3200; pres.Q.value = 0.9; pres.gain.value = 2.5;
  const make = ctx.createGain();
  make.gain.value = 1.45;
  hp.connect(comp); comp.connect(pres); pres.connect(make); make.connect(dest);
  return hp;
}

function applyKfs(param: AudioParam, kfs: KF[], t0: number, T0: number) {
  param.setValueAtTime(valueAt(kfs, t0), T0);
  for (const [t, v] of kfs) if (t > t0) param.linearRampToValueAtTime(v, T0 + (t - t0));
}

/** the music heard as through a wall: the high end closes in a third of a second, and opens again */
function hushKfs(param: AudioParam, spans: [number, number][], t0: number, T0: number) {
  const k: KF[] = [[0, 20000]];
  for (const [a, b] of spans) k.push([Math.max(0, a - 0.12), 20000], [a + 0.22, 620], [Math.max(a + 0.23, b - 0.1), 620], [b + 0.3, 20000]);
  // the ear hears pitch as ratios: each ramp is an exponential one
  const at = valueAt(k, t0); param.setValueAtTime(Math.max(40, at), T0);
  for (const [t, v] of k) if (t > t0) param.exponentialRampToValueAtTime(v, T0 + (t - t0));
}

/**
 * The voice in the place it speaks of: in a cave it comes back from the walls, in a radio it goes through a small
 * speaker, with its hiss. Outside these passages it goes straight through, untouched. Returns the node the voice enters.
 */
function placed(ctx: BaseAudioContext, dest: AudioNode, places: { a: number; b: number; kind: 'grotte' | 'radio' }[], t0: number, T0: number, until: number, nodes: AudioBufferSourceNode[]): AudioNode {
  const into = ctx.createGain(), dry = ctx.createGain(), E = 0.025, on = (kind: string, v: number, off: number): KF[] => [[0, off], ...places.filter((q) => q.kind === kind).flatMap((q): KF[] => [[Math.max(0, q.a - E), off], [q.a + E, v], [Math.max(q.a + E, q.b - E), v], [q.b + E, off]])];
  into.connect(dry); dry.connect(dest);
  // its own level is a little lower in a cave, nothing of it is left behind the radio
  const d: KF[] = [[0, 1], ...places.flatMap((q): KF[] => { const v = q.kind === 'grotte' ? 0.86 : 0; return [[Math.max(0, q.a - E), 1], [q.a + E, v], [Math.max(q.a + E, q.b - E), v], [q.b + E, 1]]; })].sort((x, y) => x[0] - y[0]) as KF[];
  applyKfs(dry.gain, d, t0, T0);
  if (places.some((q) => q.kind === 'grotte' && q.b + 2.3 > t0 && q.a < until)) {
    const send = ctx.createGain(), hp = ctx.createBiquadFilter(), room = ctx.createConvolver(); hp.type = 'highpass'; hp.frequency.value = 240; room.normalize = false; room.buffer = caveOf(ctx);
    applyKfs(send.gain, on('grotte', 0.34, 0), t0, T0); into.connect(send); send.connect(hp); hp.connect(room); room.connect(dest);
  }
  if (places.some((q) => q.kind === 'radio' && q.b > t0 - 1 && q.a < until)) {
    const send = ctx.createGain(), hp = ctx.createBiquadFilter(), lp = ctx.createBiquadFilter(), sp = ctx.createWaveShaper(), hp2 = ctx.createBiquadFilter(), mid = ctx.createBiquadFilter(), out = ctx.createGain();
    hp.type = hp2.type = 'highpass'; hp.frequency.value = hp2.frequency.value = 420; hp.Q.value = hp2.Q.value = 0.8; lp.type = 'lowpass'; lp.frequency.value = 3300; mid.type = 'peaking'; mid.frequency.value = 1700; mid.Q.value = 1; mid.gain.value = 5; sp.curve = speaker(); out.gain.value = 0.62;
    applyKfs(send.gain, on('radio', 1, 0), t0, T0); into.connect(send); send.connect(hp); hp.connect(mid); mid.connect(sp); sp.connect(lp); lp.connect(hp2); hp2.connect(out); out.connect(dest);
    const hiss = hissOf(ctx), L = hiss.duration;
    for (const q of places) { if (q.kind !== 'radio' || q.b <= t0 || q.a >= until) continue; const g = ctx.createGain(), s = ctx.createBufferSource(), a = Math.max(q.a, t0), z = Math.min(q.b, until); s.buffer = hiss; s.loop = true; applyKfs(g.gain, [[q.a, 0], [q.a + 0.04, 0.035], [q.b - 0.04, 0.035], [q.b, 0]], t0, T0); s.connect(g); g.connect(dest); s.start(T0 + a - t0, (((Math.round(a * ctx.sampleRate) - Math.round(q.a * ctx.sampleRate)) / ctx.sampleRate) % L + L) % L); s.stop(T0 + z - t0); nodes.push(s); }
  }
  return into;
}

/* ---- the drums that stop: the passage of the music without them is worked out once, before it is played */
const SWAP = 0.03;
interface Break { at: number; len: number; buf: AudioBuffer }
const dryMusic = new Map<string, AudioBuffer>();
function spansOf(p: Project, c: AudioClip): { at: number; len: number; key: string; from: number }[] {
  return c.kind !== 'music' ? [] : soundPlan(p).drums.flatMap(([a, b]) => { const at = Math.max(a, c.start), z = Math.min(b, c.start + c.duration), from = c.offset + at - c.start; return z - at < 0.8 ? [] : [{ at, len: z - at, from, key: `${c.mediaId}:${from.toFixed(3)}:${(z - at).toFixed(3)}` }]; });
}
const breaksOf = (p: Project, c: AudioClip): Break[] => spansOf(p, c).flatMap((s) => { const buf = dryMusic.get(s.key); return buf ? [{ at: s.at, len: s.len, buf }] : []; });
/* ---- the balloons read in the voice of the one who speaks (engine/castVoice): each passage is worked out once, from the voice as it will be heard */
interface Cast { at: number; len: number; buf: AudioBuffer }
const castMade = new Map<string, AudioBuffer>();
/** the change from one voice to the other, in the silence before and after the words */
const TURN = 0.02;
function castSpans(p: Project, c: AudioClip): { at: number; len: number; from: number; voice: CastVoice; key: string }[] {
  if (c.kind !== 'voice' || !p.castVoices?.on) return [];
  const v = voiceOf(p); return voicesAt(p).flatMap((q) => { const at = Math.max(q.s, c.start), z = Math.min(q.e, c.start + c.duration), from = c.offset + at - c.start; return z - at < 0.3 ? [] : [{ at, len: z - at, from, voice: q.voice, key: `${c.mediaId}:${v.denoise}:${v.preset}:${v.mic ?? ''}:${v.rich ? 1 : 0}:${v.disguise ?? ''}:${(v.eq ?? []).map((b) => `${b.f}${b.g}`).join()}:${from.toFixed(3)}:${(z - at).toFixed(3)}:${q.voice}` }]; });
}
const castOf = (p: Project, c: AudioClip): Cast[] => castSpans(p, c).flatMap((s) => { const buf = castMade.get(s.key); return buf ? [{ at: s.at, len: s.len, buf }] : []; });
async function prepareCast(p: Project) {
  for (const c of p.audio) for (const s of castSpans(p, c)) {
    const v = voiceOf(p); if (castMade.has(s.key) || !voiceReady(c.mediaId, v)) continue;
    const src = voiceBuffer(c.mediaId, v); if (!src) continue;
    const sr = src.sampleRate, a = Math.round(s.from * sr), n = Math.min(src.length - a, Math.round(s.len * sr)); if (n < sr * 0.2) continue;
    const out = castSound(Array.from({ length: Math.min(2, src.numberOfChannels) }, (_, i) => src.getChannelData(i).slice(a, a + n)), sr, s.voice), buf = new AudioBuffer({ length: out[0].length, numberOfChannels: out.length, sampleRate: sr });
    out.forEach((x, i) => buf.copyToChannel(new Float32Array(x), i));
    if (castMade.size > 60) castMade.delete(castMade.keys().next().value!);
    castMade.set(s.key, buf);
    await new Promise((r) => setTimeout(r));
  }
}
/** the passages without drums this edit asks for, made ready */
export async function prepareBreaks(p: Project) {
  for (const c of p.audio) for (const s of spansOf(p, c)) {
    if (dryMusic.has(s.key)) continue;
    const src = getAudio(c.mediaId); if (!src) continue;
    // a little more on both sides: the edges of the picture of the sound are less sure
    const sr = src.sampleRate, pad = Math.round(0.25 * sr), a = Math.round(s.from * sr), n = Math.round(s.len * sr), from = Math.max(0, a - pad), to = Math.min(src.length, a + n + pad);
    if (to - from < sr / 2) continue;
    const cut = Array.from({ length: Math.min(2, src.numberOfChannels) }, (_, i) => src.getChannelData(i).slice(from, to)), out = withoutDrums(cut, sr), buf = new AudioBuffer({ length: n, numberOfChannels: out.length, sampleRate: sr });
    out.forEach((x, i) => buf.copyToChannel(new Float32Array(x.subarray(a - from, a - from + n)), i));
    if (dryMusic.size > 40) dryMusic.delete(dryMusic.keys().next().value!);
    dryMusic.set(s.key, buf);
    await new Promise((r) => setTimeout(r));
  }
}

/**
 * Where a sound already playing is taken up again: the browser rounds the place it reads from to a whole sample of the
 * FILE, so between a 44.1 kHz file and a 48 kHz mix it would come back a fraction of a sample away. A place where both
 * grids meet (at most a few milliseconds later) gives exactly the sound that would have been there: that is what lets
 * engine/longMix put its minutes end to end.
 */
export function takenUp(begin: number, t0: number, file: number, mix: number): number {
  if (t0 <= begin) return begin;
  let a = Math.round(file), b = Math.round(mix); while (b) [a, b] = [b, a % b];
  // never a hair before `t0`: a sound asked for before zero is refused by the browser
  return Math.max(t0, begin + Math.ceil((t0 - begin) * a - 1e-6) / a);
}

/**
 * Schedule every clip of the project on `ctx`, as if timeline time `t0` happens at context time `T0`.
 * Returns the created source nodes so preview playback can stop them.
 */
export function schedule(ctx: BaseAudioContext, dest: AudioNode, p: Project, t0: number, T0: number, until = Infinity, o: { raw?: boolean } = {}) {
  const nodes: AudioBufferSourceNode[] = [];
  const duck = p.ducking ? duckKfs(p) : null;
  // radio: the processed take is already finished; natural: the light live chain; off: as recorded
  const radioReady = (id?: string) => !!id && voiceReady(id, voiceOf(p));
  const vpre = voiceOf(p).preset;
  const voiceOut = o.raw ? dest : vpre === 'natural' || (vpre === 'radio' && !radioReady(p.aroll?.mediaId ?? p.audio.find((c) => c.kind === 'voice')?.mediaId)) ? voiceChain(ctx, dest) : dest;
  const stage = stagePlan(p), voiceIn = o.raw || !stage.places.length ? voiceOut : placed(ctx, voiceOut, stage.places, t0, T0, until, nodes), mute = muteKfs(stage.mute), dips = dipKfs(stage.dips);
  const vp = voiceOf(p), plan = soundPlan(p), grid = (t: number) => Math.round(t * ctx.sampleRate) / ctx.sampleRate;
  for (const c of p.audio) {
    const buf = c.kind === 'voice' ? (o.raw ? getAudio(c.repairedFrom ?? c.mediaId) ?? getAudio(c.mediaId) : voiceBuffer(c.mediaId, vp)) : getAudio(c.mediaId);
    if (!buf) continue;
    const begin = grid(c.start), end = Math.min(c.start + c.duration, until), from = takenUp(begin, t0, buf.sampleRate, ctx.sampleRate);
    // over already, or not begun when the passage ends (a sound laid after the last image would stop the export)
    if (end <= from) continue;
    const src = ctx.createBufferSource();
    src.buffer = buf;
    const g = ctx.createGain();
    applyKfs(g.gain, fadeKfs(c), t0, T0);
    let tail: AudioNode = g;
    src.connect(g);
    if (c.kind === 'music' && p.musicCurve?.length) {
      const mg = ctx.createGain();
      applyKfs(mg.gain, p.musicCurve, t0, T0);
      tail.connect(mg);
      tail = mg;
    }
    if (mute.length && c.kind === 'music') { const qg = ctx.createGain(); applyKfs(qg.gain, mute, t0, T0); tail.connect(qg); tail = qg; }
    if (dips.length && c.kind === 'music') { const qg = ctx.createGain(); applyKfs(qg.gain, dips, t0, T0); tail.connect(qg); tail = qg; }
    if (duck && c.kind === 'music') {
      const dg = ctx.createGain();
      applyKfs(dg.gain, duck, t0, T0);
      tail.connect(dg);
      tail = dg;
    }
    if (c.kind === 'music') {
      tail = roomNodes(ctx, tail, p, (g, kfs) => applyKfs(g, kfs, t0, T0));
      if (plan.hush.length) { const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.Q.value = 0.5; hushKfs(lp.frequency, plan.hush, t0, T0); tail.connect(lp); tail = lp; }
      // a few seconds without the drums: the same music, passed from one to the other in a thirtieth of a second
      const dry = breaksOf(p, c).filter((b) => b.at + b.len > t0 && b.at < until);
      if (dry.length) {
        const main = ctx.createGain(), into = g; src.disconnect(); src.connect(main); main.connect(into);
        applyKfs(main.gain, dry.flatMap((b): KF[] => [[b.at, 1], [b.at + SWAP, 0], [b.at + b.len - 0.004, 0], [b.at + b.len, 1]]), t0, T0);
        for (const b of dry) {
          const s2 = ctx.createBufferSource(), g2 = ctx.createGain(), at = grid(b.at), a = takenUp(at, t0, b.buf.sampleRate, ctx.sampleRate), z = Math.min(b.at + b.len, until);
          if (z <= a) continue;
          s2.buffer = b.buf; applyKfs(g2.gain, [[b.at, 0], [b.at + SWAP, 1], [b.at + b.len - 0.004, 1], [b.at + b.len, 0]], t0, T0);
          s2.connect(g2); g2.connect(into); s2.start(T0 + (a - t0), a - at, z - a); nodes.push(s2);
        }
      }
    }
    // a balloon read: the narrator goes silent, the character speaks from the same instant
    const cast = o.raw ? [] : castOf(p, c).filter((b) => b.at + b.buf.duration > t0 && b.at < until);
    if (cast.length) {
      const main = ctx.createGain(); src.disconnect(); src.connect(main); main.connect(g);
      applyKfs(main.gain, cast.flatMap((b): KF[] => [[b.at, 1], [b.at + TURN, 0], [b.at + b.len - TURN, 0], [b.at + b.len, 1]]), t0, T0);
      for (const b of cast) {
        const s2 = ctx.createBufferSource(), at = grid(b.at), a = takenUp(at, t0, b.buf.sampleRate, ctx.sampleRate), z = Math.min(b.at + b.buf.duration, until);
        if (z <= a) continue;
        // the end of the clip fades its own voice: the character's is not cut with it
        const g2 = ctx.createGain(); g2.gain.value = c.volume; s2.buffer = b.buf; s2.connect(g2); g2.connect(voiceIn); s2.start(T0 + (a - t0), a - at, z - a); nodes.push(s2);
      }
    }
    tail.connect(c.kind === 'voice' ? voiceIn : dest);
    src.start(T0 + (from - t0), c.offset + (from - begin), end - from);
    nodes.push(src);
  }
  // the last word again, further and further, gone before the next one
  if (!o.raw) for (const x of plan.echo) {
    const buf = voiceBuffer(x.clip.mediaId, vp);
    if (!buf || x.until <= t0 || x.s >= until) continue;
    const hp = ctx.createBiquadFilter(), lp = ctx.createBiquadFilter(), out = ctx.createGain(), len = x.e - x.s + 0.05;
    hp.type = 'highpass'; hp.frequency.value = 260; lp.type = 'lowpass'; lp.frequency.value = 3400; hp.connect(lp); lp.connect(out); out.connect(voiceIn);
    applyKfs(out.gain, [[0, 1], [x.until - 0.08, 1], [x.until, 0]], t0, T0);
    for (let k = 1; k <= 5; k++) {
      const at = grid(x.s + k * x.step); if (at >= x.until || at < t0) continue;
      // each repeat is heard after the word itself: what overlaps it comes in softly
      const s2 = ctx.createBufferSource(), g2 = ctx.createGain(), dur = Math.min(len, x.until - at); s2.buffer = buf; g2.gain.value = x.clip.volume * 0.42 * Math.pow(0.62, k - 1);
      s2.connect(g2); g2.connect(hp); s2.start(T0 + (at - t0), x.clip.offset + (x.s - x.clip.start), dur); nodes.push(s2);
    }
  }
  // face-cam rush: each kept segment, with 6 ms micro-fades so jump cuts never click
  const ar = p.aroll;
  const abuf = ar && (o.raw ? getAudio(ar.mediaId) : voiceBuffer(ar.mediaId, vp));
  if (ar && abuf) {
    const bus = ctx.createGain();
    bus.gain.value = ar.volume;
    bus.connect(voiceIn);
    for (const g of segmentsOf(ar)) {
      const len = g.e - g.s, begin = grid(g.t), end = Math.min(g.t + len, until), from = takenUp(begin, t0, abuf.sampleRate, ctx.sampleRate);
      if (end <= from) continue;
      const src = ctx.createBufferSource();
      src.buffer = abuf;
      const gn = ctx.createGain();
      const at = T0 + (from - t0), stop = T0 + (end - t0);
      const f = Math.min(0.006, (stop - at) / 3);
      gn.gain.value = 0; gn.gain.setValueAtTime(0, at);
      gn.gain.linearRampToValueAtTime(1, at + f);
      gn.gain.setValueAtTime(1, stop - f);
      gn.gain.linearRampToValueAtTime(0, stop);
      src.connect(gn);
      gn.connect(bus);
      src.start(at, g.s + (from - begin), end - from);
      nodes.push(src);
    }
  }
  // sound effects: one bus, lowered while someone speaks
  const sfxBus = ctx.createGain();
  if (voiceIntervals(p).length) applyKfs(sfxBus.gain, duckKfs(p, SFX_UNDER_VOICE), t0, T0);
  if (mute.length) { const qg = ctx.createGain(); applyKfs(qg.gain, mute, t0, T0); sfxBus.connect(qg); qg.connect(dest); } else sfxBus.connect(dest);
  nodes.push(...scheduleSfx(ctx, sfxBus, p, t0, T0, until));
  // what Forge plays itself: the heart, the countdown, the notes of a hero (engine/soundStage)
  if (p.autoSfx?.on && stage.events.length) {
    const own = ctx.createGain(), vol = p.autoSfx.volume ?? 0.6; if (voiceIntervals(p).length) applyKfs(own.gain, duckKfs(p, SFX_UNDER_VOICE), t0, T0); own.connect(dest);
    for (const e of stage.events) {
      const buf = soundOf(ctx, e, p.autoSfx.key), at = grid(e.t), from = takenUp(at, t0, buf.sampleRate, ctx.sampleRate), z = Math.min(at + buf.duration, until);
      if (z <= from) continue;
      const src = ctx.createBufferSource(), g = ctx.createGain(); src.buffer = buf; g.gain.value = vol * e.gain * 0.8; src.connect(g); g.connect(e.pan ? panned(ctx, own, e.pan, e.t, t0, T0) : own);
      src.start(T0 + (from - t0), from - at, z - from); nodes.push(src);
    }
  }
  // the sound of the places, on the same lowered bus
  nodes.push(...scheduleBeds(ctx, sfxBus, p, t0, T0, until));
  // the air of the room, when no music fills the holes between the phrases (never on the raw voice, which has its own)
  if (!o.raw) nodes.push(...scheduleAir(ctx, dest, p, t0, T0, until));
  return nodes;
}

/* ----------------------------------------------------- preview transport */

let live: AudioBufferSourceNode[] = [];
let master: GainNode | null = null;
/** « Avant / Après »: the preview plays the voice as recorded (never the export, which has no such switch) */
let rawVoice = false;
const rawSubs = new Set<() => void>();
export const rawVoicePreview = () => rawVoice;
export const onRawVoice = (f: () => void) => { rawSubs.add(f); return () => { rawSubs.delete(f); }; };
export function setRawVoicePreview(on: boolean) { rawVoice = on; rawSubs.forEach((f) => f()); }

export function startPreviewAudio(p: Project, t0: number) {
  stopPreviewAudio();
  const ctx = audioCtx();
  if (ctx.state === 'suspended') void ctx.resume();
  // the recorded sounds load in the background; until then the synth plays
  if (p.autoSfx?.on) void loadSfxPack(ctx.sampleRate);
  master = ctx.createGain();
  master.connect(ctx.destination);
  const T0 = ctx.currentTime + 0.05;
  live = schedule(ctx, master, p, t0, T0, Infinity, { raw: rawVoice });
  return T0;
}

export function stopPreviewAudio() {
  for (const n of live) {
    try { n.stop(); } catch { /* already stopped */ }
    n.disconnect();
  }
  live = [];
  master?.disconnect();
  master = null;
}

/** clean every voice of the project (rush and voice-overs) before mixing */
export async function prepareVoices(p: Project, sampleRate = 48000) {
  if (p.autoSfx?.on) await loadSfxPack(sampleRate);
  await prepareBreaks(p);
  const v = voiceOf(p);
  const ids = [...(p.aroll ? [p.aroll.mediaId] : []), ...p.audio.filter((c) => c.kind === 'voice').map((c) => c.mediaId)];
  const done = await Promise.all(ids.map((id) => ensureClean(id, v)));
  await prepareCast(p);
  return done;
}

/** the voices ready to be written in a file */
async function voicesReady(p: Project, sampleRate: number) {
  await prepareVoices(p, sampleRate);
  // anonymity asked for: never the real voice in a file, even by accident
  const v = voiceOf(p);
  if (v.disguise && [...(p.aroll ? [p.aroll.mediaId] : []), ...p.audio.filter((c) => c.kind === 'voice').map((c) => c.mediaId)].some((id) => !voiceReady(id, v))) throw new Error('Ta voix n’a pas pu être masquée : l’export est arrêté pour ne pas publier ta vraie voix.');
}
/** what the project is brought to: a loudness, or nothing when it only has noises (they keep their own level) */
export function targetOf(p: Project): { level: number | null; alone: boolean } {
  const alone = !p.aroll && !p.audio.some((c) => c.kind === 'voice' || c.kind === 'music');
  return { alone, level: alone ? null : p.mix?.target ?? null };
}
/** one passage of the mix (engine/longMix): started ten seconds earlier, so what is already playing is heard across the seam */
export async function renderPart(p: Project, from: number, to: number, duration: number, sampleRate = 48000): Promise<AudioBuffer> {
  await voicesReady(p, sampleRate);
  const lead = Math.min(from, 10), a = Math.round(lead * sampleRate), n = Math.max(1, Math.ceil(to * sampleRate) - Math.round(from * sampleRate)), ctx = new OfflineAudioContext(2, a + n, sampleRate);
  // planned a second further than it is kept: a cut made to end the passage would be heard at the seam
  schedule(ctx, ctx.destination, p, from - lead, 0, Math.min(duration, to + 1));
  const all = await ctx.startRendering();
  if (!a) return all;
  const out = new AudioBuffer({ length: n, numberOfChannels: 2, sampleRate });
  for (let c = 0; c < 2; c++) out.copyToChannel(all.getChannelData(c).subarray(a), c);
  return out;
}
/** Mix the full soundtrack offline. */
async function renderMix(p: Project, duration: number, sampleRate = 48000) {
  await voicesReady(p, sampleRate);
  const len = Math.max(1, Math.ceil(duration * sampleRate));
  const ctx = new OfflineAudioContext(2, len, sampleRate);
  schedule(ctx, ctx.destination, p, 0, 0, duration);
  return ctx.startRendering();
}

export interface MixInfo { before: number; after: number; peakDb: number; lra: number; gainDb: number; target: number | null }

/** The export mix: rendered offline, then brought to the loudness target (see engine/loudness). */
export async function masterMix(p: Project, duration: number, sampleRate = 48000): Promise<{ buffer: AudioBuffer; info: MixInfo }> {
  const raw = await renderMix(p, duration, sampleRate);
  const { measureLoudness, normalize } = await import('./loudness');
  const chans = [raw.getChannelData(0), raw.getChannelData(1)];
  // only sound effects (no voice, no music): they keep their own level, never raised to a loudness target
  const { alone: bedOnly, level: target } = targetOf(p);
  if (target == null) {
    if (bedOnly) { const m0 = measureLoudness(chans, sampleRate); if (m0.peakDb > -1.5) { const g = Math.pow(10, (-1.5 - m0.peakDb) / 20); for (const c of chans) for (let i = 0; i < c.length; i++) c[i] *= g; } }
    const m = measureLoudness(chans, sampleRate);
    return { buffer: raw, info: { before: m.integrated, after: m.integrated, peakDb: m.peakDb, lra: m.lra, gainDb: 0, target } };
  }
  const r = normalize(chans, sampleRate, target, -1.5);
  const out = new AudioBuffer({ length: raw.length, numberOfChannels: 2, sampleRate });
  r.channels.forEach((c, i) => out.copyToChannel(c as Float32Array<ArrayBuffer>, i));
  return { buffer: out, info: { before: r.before.integrated, after: r.after.integrated, peakDb: r.after.peakDb, lra: r.after.lra, gainDb: r.gainDb, target } };
}

/** Peak data for waveform drawing. */
const peakCache = new Map<string, Float32Array>();
export function peaks(mediaId: string, buckets = 2000) {
  const key = mediaId + ':' + buckets;
  if (peakCache.has(key)) return peakCache.get(key)!;
  const b = getAudio(mediaId);
  if (!b) return null;
  const ch = b.getChannelData(0);
  const out = new Float32Array(buckets);
  const step = ch.length / buckets;
  for (let i = 0; i < buckets; i++) {
    let m = 0;
    const s = Math.floor(i * step), e = Math.floor((i + 1) * step);
    for (let j = s; j < e; j += 8) m = Math.max(m, Math.abs(ch[j]));
    out[i] = m;
  }
  peakCache.set(key, out);
  return out;
}
