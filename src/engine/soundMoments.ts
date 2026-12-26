/**
 * WHAT THE SOUND DOES WITH THE STORY — three gestures of a sound editor, laid by the plan of the moments (engine/moments)
 * or by hand: the music heard through a wall during a memory, the last word that echoes before a blow, the drums that
 * stop a few seconds and come back on it. The voice is never changed: the echo is added after the word and is always
 * gone before the next one. Pure functions; engine/audio plays them, in the preview as in the export.
 */
import type { AudioClip, Project } from '../types';
import { fft } from './denoise';
import { layoutShots } from './timeline';

export interface Echo { /** the word in the video, seconds */ s: number; e: number; clip: AudioClip; /** seconds between two repeats */ step: number; /** nothing of it is heard after this */ until: number }
export interface SoundPlan { hush: [number, number][]; echo: Echo[]; drums: [number, number][] }

const memo = new WeakMap<Project['shots'], { audio: Project['audio']; plan: SoundPlan }>();
const r3 = (v: number) => Math.round(v * 1000) / 1000;

export function soundPlan(p: Project): SoundPlan {
  const had = memo.get(p.shots);
  if (had && had.audio === p.audio) return had.plan;
  const plan: SoundPlan = { hush: [], echo: [], drums: [] };
  if (p.shots.some((s) => { const m = s.stage?.moment; return m && (m.hush || m.echo || m.drums || m.edge === 'doux'); })) {
    const timed = layoutShots(p), words = p.audio.filter((c) => c.kind === 'voice').flatMap((c) => (c.words ?? []).filter((w) => w.s >= c.offset - 0.02 && w.s < c.offset + c.duration).map((w) => ({ s: c.start + w.s - c.offset, e: Math.min(c.start + c.duration, c.start + w.e - c.offset), clip: c }))).sort((a, b) => a.s - b.s);
    let k = 0;
    for (const { shot, start, end } of timed) {
      const m = shot.stage?.moment;
      while (k < words.length && words[k].s < end - 0.02) k++;
      if (!m) continue;
      if (m.hush || m.edge === 'doux') { const last = plan.hush[plan.hush.length - 1]; if (last && start - last[1] < 0.6) last[1] = end; else plan.hush.push([start, end]); }
      if (m.drums && start > 1) plan.drums.push([r3(Math.max(0, start - m.drums)), r3(start)]);
      if (m.echo && k) {
        const w = words[k - 1], next = words[k]?.s ?? timed[timed.length - 1].end, room = next - w.e - 0.04;
        if (w.s >= start - 0.3 && w.e > w.s && room >= 0.3) plan.echo.push({ s: r3(w.s), e: r3(w.e), clip: w.clip, step: r3(Math.min(0.27, room / 3)), until: r3(next - 0.03) });
      }
    }
  }
  memo.set(p.shots, { audio: p.audio, plan });
  return plan;
}

/* ------------------------------------------------------- the music without its drums */

const middle = (v: Float32Array, n: number) => { for (let i = 1; i < n; i++) { const x = v[i]; let j = i - 1; while (j >= 0 && v[j] > x) { v[j + 1] = v[j]; j--; } v[j + 1] = x; } return v[n >> 1]; };

/**
 * What lasts in the music (notes, voices of the instruments) without what strikes (drums): in the picture of the sound,
 * a note is a horizontal line and a hit a vertical one; each point keeps the share of the line it belongs to
 * (Fitzgerald's median filtering). Works on any track, with no model to download.
 */
export function withoutDrums(channels: Float32Array[], sr: number): Float32Array[] {
  const N = 4096, hop = 1024, len = channels[0].length, frames = Math.ceil(len / hop) + 4, bins = N / 2 + 1, win = Float32Array.from({ length: N }, (_, i) => Math.sin((Math.PI * (i + 0.5)) / N));
  const spec = channels.map((x) => { const R = new Float32Array(frames * bins), I = new Float32Array(frames * bins), re = new Float64Array(N), im = new Float64Array(N); for (let f = 0; f < frames; f++) { const at = (f - 3) * hop; for (let i = 0; i < N; i++) { const q = at + i; re[i] = q >= 0 && q < len ? x[q] * win[i] : 0; im[i] = 0; } fft(re, im); R.set(re.subarray(0, bins), f * bins); I.set(im.subarray(0, bins), f * bins); } return { R, I }; });
  const mag = new Float32Array(frames * bins);
  for (const { R, I } of spec) for (let i = 0; i < mag.length; i++) mag[i] += Math.hypot(R[i], I[i]);
  const keep = new Float32Array(frames * bins), across = 17, up = 17, buf = new Float32Array(Math.max(across, up)), low = Math.round((140 * N) / sr);
  for (let f = 0; f < frames; f++) for (let b = 0; b < bins; b++) {
    let n = 0; for (let q = Math.max(0, f - (across >> 1)); q <= Math.min(frames - 1, f + (across >> 1)); q++) buf[n++] = mag[q * bins + b];
    const h = middle(buf, n); n = 0;
    for (let q = Math.max(0, b - (up >> 1)); q <= Math.min(bins - 1, b + (up >> 1)); q++) buf[n++] = mag[f * bins + q];
    // the kick lives under 140 Hz, where lines are too close to tell: what is there goes down with the hits
    const v = middle(buf, n) * (b < low ? 2.2 : 1.5), m = mag[f * bins + b];
    // and nothing louder than what lasts around it: the blow under a held note goes too
    keep[f * bins + b] = Math.min((h * h) / (h * h + v * v + 1e-12), (1.1 * h) / (m + 1e-9));
  }
  return spec.map(({ R, I }) => {
    const out = new Float32Array(len), re = new Float64Array(N), im = new Float64Array(N);
    for (let f = 0; f < frames; f++) {
      for (let b = 0; b < bins; b++) { const k = keep[f * bins + b]; re[b] = R[f * bins + b] * k; im[b] = I[f * bins + b] * k; if (b && b < bins - 1) { re[N - b] = re[b]; im[N - b] = -im[b]; } }
      fft(re, im, true);
      const at = (f - 3) * hop; for (let i = 0; i < N; i++) { const q = at + i; if (q >= 0 && q < len) out[q] += (re[i] * win[i]) / 2; }
    }
    return out;
  });
}
