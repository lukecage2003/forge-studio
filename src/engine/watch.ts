import type { Project } from '../types';
import { layoutShots, videoDuration } from './timeline';

/**
 * THE ANALYST — how a video the user likes is edited, measured: where the cuts are, how long shots last, how
 * fast it opens, how the picture moves, whether cuts fall on the music. The idea of a measured « style sheet »
 * comes from ReelMimic (MIT); no code of it is used. Only the way of editing is kept: no picture, no sound and
 * no text of the video. The file never leaves the computer.
 */
export interface Rhythm {
  /** middle shot length, short and long shots (10 % and 90 %), seconds */
  mid: number; short: number; long: number;
  /** shots per minute */
  perMin: number;
  /** middle shot length of the first 10 seconds */
  open: number;
  /** when the first cut comes */
  first: number;
}
export interface WatchedVideo {
  v: 1; id: string; name: string; added: string;
  duration: number; width: number; height: number;
  /** end of each shot, seconds; soft = dissolve, slide… (not a straight cut) */
  cuts: { t: number; soft: boolean }[];
  rhythm: Rhythm;
  /** share of soft transitions, 0..1 */
  soft: number;
  /** shots by what the camera does, shares adding up to 1 */
  camera: { still: number; push: number; pull: number; pan: number };
  bpm: number | null;
  /** share of cuts on a beat, and what chance alone would give */
  onBeat: { share: number; chance: number } | null;
  /** how the cuts were found: the model, or the simple measure when it could not be loaded */
  by: 'transnet' | 'mesure';
}

export const FW = 48, FH = 27;
/** pictures read per second (the model was trained on 24 to 30) */
export const WATCH_FPS = 30;

const mid = (a: number[]) => { const s = [...a].sort((x, y) => x - y); return s.length ? s[s.length >> 1] : 0; };
const at = (a: number[], q: number) => { const s = [...a].sort((x, y) => x - y); return s.length ? s[Math.min(s.length - 1, Math.floor(s.length * q))] : 0; };

/** the answer of TransNetV2 → cuts. 0.3: measured on 69 known transitions, 67 found and none invented (0.5: 65) */
export function cutsFrom(one: ArrayLike<number>, many: ArrayLike<number>, fps = WATCH_FPS, limit = 0.3): { t: number; soft: boolean }[] {
  const out: { t: number; soft: boolean }[] = [], n = one.length;
  for (let i = 0; i < n; i++) {
    if (one[i] <= limit) continue;
    let j = i;
    while (j + 1 < n && one[j + 1] > limit) j++;
    // how long the transition lasts: the second answer around it
    let a = i, b = j;
    while (a > 0 && many[a - 1] > 0.5) a--;
    while (b + 1 < n && many[b + 1] > 0.5) b++;
    const t = ((i + j) / 2 + 1) / fps;
    if (t > 0.1 && t < n / fps - 0.1 && (!out.length || t - out[out.length - 1].t > 0.12)) out.push({ t: +t.toFixed(3), soft: b - a + 1 >= 5 });
    i = j;
  }
  return out;
}

/** without the model: PySceneDetect's adaptive rule (BSD-3), a jump three times larger than around it. Straight cuts only */
export function simpleCuts(frames: Uint8Array, fps = WATCH_FPS): { t: number; soft: boolean }[] {
  const F = FW * FH * 3, n = Math.floor(frames.length / F), d = new Float32Array(n);
  const hsv = (o: number) => {
    const r = frames[o], g = frames[o + 1], b = frames[o + 2], M = Math.max(r, g, b), c = M - Math.min(r, g, b);
    const h = !c ? 0 : M === r ? ((g - b) / c + 6) % 6 : M === g ? (b - r) / c + 2 : (r - g) / c + 4;
    return [h * 42.5, M ? (c / M) * 255 : 0, M];
  };
  for (let i = 1; i < n; i++) {
    let s = 0;
    for (let k = 0; k < F; k += 3) { const a = hsv(i * F + k), b = hsv((i - 1) * F + k), h = Math.abs(a[0] - b[0]); s += Math.min(h, 255 - h) + Math.abs(a[1] - b[1]) + Math.abs(a[2] - b[2]); }
    d[i] = s / F;
  }
  const out: { t: number; soft: boolean }[] = [];
  for (let i = 2; i < n - 2; i++) {
    const around = (d[i - 2] + d[i - 1] + d[i + 1] + d[i + 2]) / 4;
    if (d[i] >= 15 && d[i] >= 3 * around && (!out.length || i / fps - out[out.length - 1].t > 0.3)) out.push({ t: +(i / fps).toFixed(3), soft: false });
  }
  return out;
}

/** move of the whole picture between two grey pictures: zoom per step and shift in shares of the width (least squares on the gradients) */
export function globalMove(a: Float32Array, b: Float32Array, w = FW, h = FH): { zoom: number; dx: number; dy: number } {
  let z = 0, u = 0, v = 0;
  const px = (g: Float32Array, x: number, y: number) => {
    x = Math.max(0, Math.min(w - 1.001, x)); y = Math.max(0, Math.min(h - 1.001, y));
    const i = Math.floor(x), j = Math.floor(y), f = x - i, k = y - j, o = j * w + i;
    return (g[o] * (1 - f) + g[o + 1] * f) * (1 - k) + (g[o + w] * (1 - f) + g[o + w + 1] * f) * k;
  };
  for (let it = 0; it < 12; it++) {
    const A = [0, 0, 0, 0, 0, 0], B = [0, 0, 0];
    for (let y = 2; y < h - 2; y++) for (let x = 2; x < w - 2; x++) {
      const cx = x - w / 2, cy = y - h / 2, X = x + z * cx + u, Y = y + z * cy + v;
      const gx = (px(b, X + 1, Y) - px(b, X - 1, Y)) / 2, gy = (px(b, X, Y + 1) - px(b, X, Y - 1)) / 2, e = a[y * w + x] - px(b, X, Y);
      const k = 1 / (1 + Math.abs(e) / 12), J = [gx * cx + gy * cy, gx, gy]; // a part that moves alone counts less
      A[0] += k * J[0] * J[0]; A[1] += k * J[0] * J[1]; A[2] += k * J[0] * J[2]; A[3] += k * J[1] * J[1]; A[4] += k * J[1] * J[2]; A[5] += k * J[2] * J[2];
      for (let q = 0; q < 3; q++) B[q] += k * J[q] * e;
    }
    const [p, q, r, s, t, o] = [A[0] + 1e-3, A[1], A[2], A[3] + 1e-3, A[4], A[5] + 1e-3];
    const det = p * (s * o - t * t) - q * (q * o - t * r) + r * (q * t - s * r);
    if (Math.abs(det) < 1e-9) break;
    z += (B[0] * (s * o - t * t) - q * (B[1] * o - t * B[2]) + r * (B[1] * t - s * B[2])) / det;
    u += (p * (B[1] * o - B[2] * t) - B[0] * (q * o - t * r) + r * (q * B[2] - B[1] * r)) / det;
    v += (p * (s * B[2] - t * B[1]) - q * (q * B[2] - B[1] * r) + B[0] * (q * t - s * r)) / det;
  }
  return { zoom: z, dx: u / w, dy: v / h };
}

/** what the camera does in a shot, from its first to its last steady picture */
export function cameraOf(grey: (i: number) => Float32Array, from: number, to: number): 'still' | 'push' | 'pull' | 'pan' {
  const step = 5;
  let zoom = 0, dx = 0, dy = 0;
  for (let i = from; i + step <= to; i += step) { const m = globalMove(grey(i), grey(i + step)); zoom += m.zoom; dx += m.dx; dy += m.dy; }
  const pan = Math.hypot(dx, dy);
  if (Math.abs(zoom) < 0.03 && pan < 0.03) return 'still';
  // a zoom moves the edges by half of itself
  return Math.abs(zoom) / 2 >= pan ? (zoom > 0 ? 'push' : 'pull') : 'pan';
}

export function rhythmOf(ends: number[], duration: number): Rhythm {
  const t = [0, ...ends, duration], len = t.slice(1).map((x, i) => x - t[i]);
  const open = len.filter((_, i) => t[i] < 10);
  return { mid: +mid(len).toFixed(2), short: +at(len, 0.1).toFixed(2), long: +at(len, 0.9).toFixed(2), perMin: +((len.length / Math.max(1, duration)) * 60).toFixed(1), open: +mid(open).toFixed(2), first: +(ends[0] ?? duration).toFixed(2) };
}

/** share of cuts within 70 ms of a beat, next to the share chance would give */
export function onBeats(cuts: number[], beats: number[]): { share: number; chance: number } | null {
  if (beats.length < 8 || cuts.length < 4) return null;
  const inside = cuts.filter((c) => c > beats[0] - 0.1 && c < beats[beats.length - 1] + 0.1);
  if (inside.length < 4) return null;
  const hit = inside.filter((c) => beats.some((b) => Math.abs(b - c) <= 0.07)).length;
  return { share: hit / inside.length, chance: Math.min(1, (0.14 * beats.length) / (beats[beats.length - 1] - beats[0])) };
}

/** the same measures on the open project, to put them side by side */
export function rhythmOfProject(p: Project): Rhythm | null {
  const tl = layoutShots(p), d = videoDuration(p);
  return tl.length > 1 && d > 0 ? rhythmOf(tl.slice(1).map((x) => x.start).filter((x) => x > 0.05 && x < d), d) : null;
}

/** what to change to get closer, in plain words, the largest gap first */
export function advice(mine: Rhythm, model: WatchedVideo): string[] {
  const s = (n: number) => `${n.toLocaleString('fr-FR', { maximumFractionDigits: 1 })} s`, out: [number, string][] = [];
  const gap = (a: number, b: number) => Math.abs(Math.log(Math.max(0.1, a) / Math.max(0.1, b)));
  const g = gap(mine.mid, model.rhythm.mid), o = gap(mine.open, model.rhythm.open), f = gap(mine.first, model.rhythm.first);
  if (g > 0.25) out.push([g, `Tes plans durent ${s(mine.mid)}, ceux du modèle ${s(model.rhythm.mid)} : ${mine.mid > model.rhythm.mid ? 'coupe plus souvent' : 'laisse les images plus longtemps'}.`]);
  if (o > 0.3) out.push([o, `Ouverture : ${s(mine.open)} par plan chez toi, ${s(model.rhythm.open)} dans le modèle.`]);
  if (f > 0.4) out.push([f, `Première coupe à ${s(mine.first)} chez toi, à ${s(model.rhythm.first)} dans le modèle.`]);
  return out.sort((a, b) => b[0] - a[0]).map((x) => x[1]);
}

/** a video that fell on the beat far more than by chance */
export const cutsOnBeat = (w: Pick<WatchedVideo, 'onBeat'>) => !!w.onBeat && w.onBeat.share > Math.max(0.5, w.onBeat.chance * 1.6);

/* ------------------------------------------------------------ reading a file (browser) */

export async function watchVideo(blob: Blob, name: string, on: (label: string, p: number) => void, checkpoint: () => Promise<void> = async () => {}): Promise<WatchedVideo> {
  const { Input, BlobSource, ALL_FORMATS, CanvasSink, AudioBufferSink } = await import('mediabunny');
  const input = new Input({ source: new BlobSource(blob), formats: ALL_FORMATS });
  try {
    const vt = await input.getPrimaryVideoTrack();
    if (!vt) throw new Error('ce fichier ne contient pas de vidéo');
    if (!(await vt.canDecode())) throw new Error('ce navigateur ne sait pas lire cette vidéo : convertis-la en MP4 (H.264)');
    const duration = Math.min(await input.computeDuration(), 20 * 60), n = Math.max(1, Math.floor(duration * WATCH_FPS)), F = FW * FH * 3;
    // 1. every picture, tiny
    const frames = new Uint8Array(n * F), sink = new CanvasSink(vt, { width: FW * 4, height: FH * 4, fit: 'fill', poolSize: 2 });
    const c = document.createElement('canvas'); c.width = FW; c.height = FH;
    const x = c.getContext('2d', { willReadFrequently: true })!;
    x.imageSmoothingQuality = 'high';
    let i = 0;
    for await (const w of sink.canvasesAtTimestamps((function* () { for (let k = 0; k < n; k++) yield k / WATCH_FPS; })())) {
      if (w) {
        x.drawImage(w.canvas as HTMLCanvasElement, 0, 0, FW, FH);
        const d = x.getImageData(0, 0, FW, FH).data;
        for (let q = 0, o = i * F; q < d.length; q += 4) { frames[o++] = d[q]; frames[o++] = d[q + 1]; frames[o++] = d[q + 2]; }
      } else if (i) frames.copyWithin(i * F, (i - 1) * F, i * F);
      if (++i % 60 === 0) { on(`Lecture des images : ${Math.round((i / n) * 100)} %`, (i / n) * 0.45); await checkpoint(); }
    }
    // 2. the cuts
    let cuts: WatchedVideo['cuts'], by: WatchedVideo['by'] = 'transnet';
    const { shotChances, musicBeats } = await import('./mediaAI');
    try {
      const r = await shotChances(frames, (s, p) => on(s === 'load' ? `Téléchargement du modèle : ${Math.round(p * 100)} %` : `Recherche des coupes : ${Math.round(p * 100)} %`, 0.45 + (s === 'step' ? p * 0.35 : 0)));
      cuts = cutsFrom(r.one, r.many);
    } catch { cuts = simpleCuts(frames); by = 'mesure'; }
    await checkpoint();
    // 3. the camera inside each shot
    on('Mouvements de caméra', 0.82);
    const grey = (k: number) => { const g = new Float32Array(FW * FH), o = Math.max(0, Math.min(n - 1, k)) * F; for (let q = 0; q < g.length; q++) g[q] = frames[o + q * 3] * 0.299 + frames[o + q * 3 + 1] * 0.587 + frames[o + q * 3 + 2] * 0.114; return g; };
    const ends = [0, ...cuts.map((q) => q.t), duration], cam = { still: 0, push: 0, pull: 0, pan: 0 };
    for (let k = 0; k + 1 < ends.length; k++) {
      // the transition itself is left out; 4 seconds are enough to know
      const a = Math.round(ends[k] * WATCH_FPS) + 5, b = Math.min(a + 120, Math.round(ends[k + 1] * WATCH_FPS) - 6);
      cam[b - a >= 10 ? cameraOf(grey, a, b) : 'still']++;
      if (k % 20 === 0) await checkpoint();
    }
    const shots = ends.length - 1;
    // 4. the music
    let bpm: number | null = null, beat: WatchedVideo['onBeat'] = null;
    const track = await input.getPrimaryAudioTrack();
    if (track && (await track.canDecode())) {
      try {
        on('Écoute de la musique', 0.88);
        const SR = 22050, pcm = new Float32Array(Math.ceil(duration * SR));
        for await (const { buffer, timestamp } of new AudioBufferSink(track).buffers(0, duration)) {
          // box resampling is enough for beats; the model reads up to 11 kHz
          const ch = Array.from({ length: buffer.numberOfChannels }, (_, q) => buffer.getChannelData(q)), k = buffer.sampleRate / SR, o = Math.round(timestamp * SR);
          for (let j = 0; j < Math.floor(buffer.length / k); j++) {
            let s = 0; const a = Math.floor(j * k), b = Math.max(a + 1, Math.floor((j + 1) * k));
            for (let q = a; q < b; q++) for (const y of ch) s += y[q];
            if (o + j >= 0 && o + j < pcm.length) pcm[o + j] = s / (b - a) / ch.length;
          }
        }
        const ab = new AudioBuffer({ length: pcm.length, sampleRate: SR, numberOfChannels: 1 }); ab.copyToChannel(pcm, 0);
        const { beats } = await musicBeats(ab, 0, ab.duration, (_, p) => on('Écoute de la musique', 0.88 + p * 0.1));
        const { gridOf } = await import('./beats'), g = gridOf(beats);
        // spoken words give scattered « beats »: only a steady pulse is a music
        if (g && g.confidence > 2) { bpm = Math.round(g.bpm); beat = onBeats(cuts.map((q) => q.t), beats); }
      } catch { /* the picture alone is still useful */ }
    }
    on('Terminé', 1);
    return {
      v: 1, id: 'w' + Date.now().toString(36), name, added: new Date().toISOString(), duration, width: vt.displayWidth, height: vt.displayHeight, cuts, by,
      rhythm: rhythmOf(cuts.map((q) => q.t), duration), soft: cuts.length ? cuts.filter((q) => q.soft).length / cuts.length : 0,
      camera: { still: cam.still / shots, push: cam.push / shots, pull: cam.pull / shots, pan: cam.pan / shots }, bpm, onBeat: beat,
    };
  } finally { (input as unknown as { dispose?: () => void }).dispose?.(); }
}

/* ------------------------------------------------------------ the videos already analysed (this browser) */
const KEY = 'forge.watched';
export const watched = (): WatchedVideo[] => { try { const a = JSON.parse(localStorage.getItem(KEY) || '[]'); return Array.isArray(a) ? a.filter((w) => w?.v === 1) : []; } catch { return []; } };
const write = (a: WatchedVideo[]) => { try { localStorage.setItem(KEY, JSON.stringify(a.slice(0, 30))); } catch { /* storage blocked */ } window.dispatchEvent(new Event(KEY)); };
export const keepWatched = (w: WatchedVideo) => write([w, ...watched().filter((x) => x.name !== w.name)]);
export const forgetWatched = (id: string) => write(watched().filter((x) => x.id !== id));
export const onWatched = (f: () => void) => { window.addEventListener(KEY, f); return () => window.removeEventListener(KEY, f); };
