import type { Project } from '../types';
import { differ, frozenRuns, sharpness } from './pictureCheck';

/**
 * DELIVERY — what a finished MP4 really contains, and whether it fits each
 * platform. The file itself is read back (not the project): resolution, frame
 * rate, duration, codecs, black frames, loudness, true peak, clipped samples.
 * Platform limits are guidelines published by the platforms at the time of
 * writing; they change, so every message names the rule it applies.
 */

export type PlatformId = 'tiktok' | 'shorts' | 'reels';
export interface Platform {
  id: PlatformId; label: string;
  w: number; h: number;
  /** longest video the platform accepts in this format, seconds */
  maxSec: number;
  /** interface bands drawn over the video (share of the height / width) */
  safe: { top: number; bottom: number; right: number };
  loudness: number;
  hashtagsMax: number;
}
export const PLATFORMS: Record<PlatformId, Platform> = {
  tiktok: { id: 'tiktok', label: 'TikTok', w: 1080, h: 1920, maxSec: 600, safe: { top: 0.08, bottom: 0.2, right: 0.13 }, loudness: -14, hashtagsMax: 5 },
  shorts: { id: 'shorts', label: 'YouTube Shorts', w: 1080, h: 1920, maxSec: 180, safe: { top: 0.08, bottom: 0.16, right: 0.12 }, loudness: -14, hashtagsMax: 3 },
  reels: { id: 'reels', label: 'Instagram Reels', w: 1080, h: 1920, maxSec: 180, safe: { top: 0.1, bottom: 0.2, right: 0.12 }, loudness: -14, hashtagsMax: 5 },
};

export interface FileReport {
  width: number; height: number; fps: number; duration: number; sizeMB: number; mbps: number;
  videoCodec: string; audioCodec: string | null; sampleRate: number | null;
  /** runs of black picture longer than 0.4 s (seconds) */
  black: { s: number; e: number }[];
  /** runs of 4 s or more where nothing moves at all */
  frozen?: { s: number; e: number }[];
  /** the encoded picture against the drawn one, flashes (engine/export onPicture) */
  picture?: import('./export').PictureCheck;
  /** audio */
  lufs: number | null; truePeakDb: number | null; clipped: number; silentStart: number;
  /** loudness lost on a phone: without its lows, and with both sides played as one (dB) */
  phone?: { low: number; mono: number };
}
export interface DeliveryIssue { level: 'error' | 'warn' | 'ok'; text: string }

/** under this likeness the encoder has damaged the picture (measured: a clean export stays above 0.95) */
export const LIKE_BAD = 0.8;

/* ---------------------------------------------------------------- pure checks (tested) */

/** mean luma of RGBA pixels, 0..1 */
export function meanLuma(px: Uint8ClampedArray): number {
  let s = 0;
  for (let i = 0; i < px.length; i += 4) s += 0.2126 * px[i] + 0.7152 * px[i + 1] + 0.0722 * px[i + 2];
  return s / (px.length / 4) / 255;
}
/** runs of black samples (luma under 0.035) at least `min` seconds long */
export function blackRuns(samples: { t: number; luma: number }[], step: number, min = 0.4) {
  const out: { s: number; e: number }[] = [];
  let start: number | null = null;
  for (const x of samples) {
    if (x.luma < 0.035) start ??= x.t;
    else if (start != null) { if (x.t - start >= min) out.push({ s: start, e: x.t }); start = null; }
  }
  if (start != null && samples.length && samples[samples.length - 1].t + step - start >= min) out.push({ s: start, e: samples[samples.length - 1].t + step });
  return out;
}
/**
 * True peak, dBTP: 4× oversampling with a windowed-sinc interpolator (the
 * method of ITU-R BS.1770). Only computed around samples louder than −8 dBFS:
 * quieter parts can't reach the ceiling, and the check stays fast.
 */
const TAPS = 16;
const KERNEL = [0.25, 0.5, 0.75].map((f) => Array.from({ length: 2 * TAPS }, (_, k) => {
  const x = k - TAPS + 1 - f; // distance from the interpolated point
  const sinc = x === 0 ? 1 : Math.sin(Math.PI * x) / (Math.PI * x);
  const w = 0.5 + 0.5 * Math.cos((Math.PI * x) / (TAPS + 1));
  return sinc * w;
}));
export function truePeakDb(ch: Float32Array[]): number {
  let peak = 0;
  const gate = 10 ** (-8 / 20);
  for (const c of ch) {
    for (let i = 0; i < c.length; i++) {
      const v = Math.abs(c[i]);
      if (v > peak) peak = v;
      if (v < gate || i < TAPS || i + TAPS >= c.length) continue;
      for (const kern of KERNEL) {
        let acc = 0;
        for (let k = 0; k < kern.length; k++) acc += kern[k] * c[i - TAPS + 1 + k];
        if (Math.abs(acc) > peak) peak = Math.abs(acc);
      }
    }
  }
  return peak > 0 ? 20 * Math.log10(peak) : -Infinity;
}
export const clippedSamples = (ch: Float32Array[]) => ch.reduce((n, c) => { let k = 0; for (let i = 0; i < c.length; i++) if (Math.abs(c[i]) >= 0.9995) k++; return n + k; }, 0);

/** what the file needs before it is posted on a platform */
export function checkDelivery(r: FileReport, pf: Platform, p?: Project): DeliveryIssue[] {
  const out: DeliveryIssue[] = [];
  const err = (text: string) => out.push({ level: 'error', text }), warn = (text: string) => out.push({ level: 'warn', text });
  if (r.width !== pf.w || r.height !== pf.h) err(`${pf.label} attend ${pf.w}×${pf.h} (vertical) : le fichier fait ${r.width}×${r.height}.`);
  if (Math.abs(r.fps - Math.round(r.fps)) > 0.05 || ![24, 25, 30, 50, 60].includes(Math.round(r.fps))) warn(`Cadence inhabituelle (${r.fps.toFixed(2)} images/s) : 30 ou 60 images/s conseillées.`);
  if (r.duration > pf.maxSec) err(`${pf.label} : ${Math.round(r.duration)} s dépasse la durée maximale de ${pf.maxSec / 60} min de ce format.`);
  if (r.duration < 3) warn('Vidéo de moins de 3 secondes.');
  if (!r.audioCodec) err('Le fichier n’a pas de piste son.');
  else if (!/mp4a|aac/i.test(r.audioCodec)) warn(`Son encodé en ${r.audioCodec} : l’AAC est le format le plus sûr pour ${pf.label} (ce navigateur ne propose pas d’encodeur AAC).`);
  if (r.black.length) err(`${r.black.length} passage${r.black.length > 1 ? 's' : ''} noir${r.black.length > 1 ? 's' : ''} : ${r.black.slice(0, 3).map((b) => `${b.s.toFixed(1)}–${b.e.toFixed(1)} s`).join(', ')}.`);
  if (r.frozen?.length) warn(`Image immobile ${r.frozen.slice(0, 3).map((b) => `de ${b.s.toFixed(1)} à ${b.e.toFixed(1)} s`).join(', ')} : ajoute un mouvement ou coupe.`);
  if (r.picture && r.picture.worst < LIKE_BAD) err(`À ${r.picture.worstAt.toFixed(1)} s, l’image du fichier ne ressemble pas à celle du montage : relance l’export avec un autre codec.`);
  if (r.picture?.flashes.length) warn(`Flashs trop rapides à ${r.picture.flashes.slice(0, 3).map((t) => `${t.toFixed(1)} s`).join(', ')} (plus de 3 par seconde) : gênant pour certaines personnes, TikTok peut masquer la vidéo.`);
  if (r.lufs != null && Math.abs(r.lufs - pf.loudness) > 2) warn(`Volume moyen ${r.lufs.toFixed(1)} LUFS : ${pf.label} normalise autour de ${pf.loudness} LUFS.`);
  if (r.truePeakDb != null && r.truePeakDb > -1) warn(`Crête à ${r.truePeakDb.toFixed(1)} dBTP : au-dessus de −1 dBTP, la conversion de la plateforme peut saturer.`);
  if (r.phone && r.phone.low > 5) warn(`Sur un téléphone, le son perd ${r.phone.low.toFixed(0)} dB : trop de graves, pas assez de voix claire. Choisis la voix « Naturelle » ou baisse la musique.`);
  if (r.phone && r.phone.mono > 3) warn(`La musique s’efface sur un téléphone (${r.phone.mono.toFixed(0)} dB perdus quand la gauche et la droite se mélangent) : change de morceau.`);
  if (r.clipped > 0) err(`${r.clipped} échantillon${r.clipped > 1 ? 's' : ''} saturé${r.clipped > 1 ? 's' : ''} dans le son.`);
  if (r.silentStart > 1.5) warn(`${r.silentStart.toFixed(1)} s de silence au début : l’accroche arrive tard.`);
  if (p) {
    const inBand = (y: number) => y > 1 - pf.safe.bottom || y < pf.safe.top;
    if (p.subtitles.length && p.subtitleStyle.on !== false && inBand(p.subtitleStyle.y)) err(`Sous-titres sous l’interface de ${pf.label} (position ${Math.round(p.subtitleStyle.y * 100)} % de la hauteur, zone sûre ${Math.round(pf.safe.top * 100)}–${Math.round((1 - pf.safe.bottom) * 100)} %).`);
    const caps = p.shots.filter((s) => s.caption.text.trim() && inBand(s.caption.y)).length;
    if (caps) warn(`${caps} texte${caps > 1 ? 's' : ''} à l’écran dans une zone couverte par l’interface de ${pf.label}.`);
  }
  if (!out.length) out.push({ level: 'ok', text: `Conforme pour ${pf.label}.` });
  return out;
}

/* ---------------------------------------------------------------- reading a file (browser) */

export async function analyzeFile(blob: Blob, onProgress?: (p: number) => void): Promise<FileReport> {
  const { Input, BlobSource, ALL_FORMATS, CanvasSink, AudioBufferSink } = await import('mediabunny');
  const input = new Input({ source: new BlobSource(blob), formats: ALL_FORMATS });
  const vt = await input.getPrimaryVideoTrack();
  const at = await input.getPrimaryAudioTrack();
  const duration = await input.computeDuration();
  const stats = vt ? await vt.computePacketStats(300) : null;
  const report: FileReport = {
    width: vt?.displayWidth ?? 0, height: vt?.displayHeight ?? 0, fps: stats?.averagePacketRate ?? 0, duration,
    sizeMB: blob.size / 1e6, mbps: (blob.size * 8) / Math.max(0.001, duration) / 1e6,
    videoCodec: (vt && (await vt.getCodecParameterString())) ?? '?', audioCodec: at ? ((await at.getCodecParameterString()) ?? at.codec ?? '?') : null, sampleRate: at?.sampleRate ?? null,
    black: [], lufs: null, truePeakDb: null, clipped: 0, silentStart: 0,
  };
  // picture: a small frame every 0.2 s; every second in a long film, where each part has its own key image (an hour is then read in a few minutes)
  if (vt) {
    const step = duration > 600 ? 1 : 0.2, sink = new CanvasSink(vt, { width: 48, height: 85, fit: 'fill', poolSize: 2 });
    const times = Array.from({ length: Math.max(1, Math.floor(duration / step)) }, (_, i) => i * step);
    const samples: { t: number; luma: number }[] = [], moves: { t: number; diff: number }[] = [];
    let i = 0, before: Uint8ClampedArray | null = null;
    for await (const w of sink.canvasesAtTimestamps(times)) {
      const c = w?.canvas as HTMLCanvasElement | OffscreenCanvas | undefined;
      if (c) { const x = (c as HTMLCanvasElement).getContext('2d') as CanvasRenderingContext2D; const px = x.getImageData(0, 0, c.width, c.height).data; samples.push({ t: times[i], luma: meanLuma(px) }); if (before) moves.push({ t: times[i], diff: differ(before, px) }); before = px; }
      i++;
      if (i % 25 === 0) onProgress?.(0.5 * i / times.length);
    }
    report.black = blackRuns(samples, step);
    report.frozen = frozenRuns(moves, step);
  }
  // sound: the whole track
  if (at) {
    const sink = new AudioBufferSink(at);
    // measured as it is read, five seconds at a time: an hour of sound is never held whole
    const { yieldToUI } = await import('./resources'), { PhoneMeter } = await import('./mixCheck');
    let sr = at.sampleRate, phone: InstanceType<typeof PhoneMeter> | null = null, got: Float32Array[][] = [], n = 0, before: Float32Array[] = [], tp = -Infinity, quiet = 0, begun = false;
    const thr = 10 ** (-50 / 20);
    const take = async () => {
      if (!n) return;
      const ch = got[0].map((_, c) => { const out = new Float32Array(n); let o = 0; for (const p of got) { out.set(p[c], o); o += p[c].length; } return out; });
      (phone ??= new PhoneMeter(sr)).feed(ch);
      report.clipped += clippedSamples(ch);
      // overlapping by the length of the filter, on both sides of the seam
      tp = Math.max(tp, truePeakDb(ch.map((c, i) => { const b = before[i]; if (!b) return c; const o = new Float32Array(b.length + c.length); o.set(b); o.set(c, b.length); return o; })));
      before = ch.map((c) => c.slice(-4 * TAPS));
      if (!begun) { let k = 0; while (k < n && Math.abs(ch[0][k]) < thr) k++; quiet += k; begun = k < n; }
      got = []; n = 0; await yieldToUI();
    };
    for await (const { buffer } of sink.buffers()) {
      sr = buffer.sampleRate;
      got.push(Array.from({ length: buffer.numberOfChannels }, (_, c) => buffer.getChannelData(c).slice())); n += buffer.length;
      if (n >= sr * 5) await take();
    }
    await take();
    if (phone) {
      const heard = (phone as InstanceType<typeof PhoneMeter>).result();
      report.lufs = heard.full; report.truePeakDb = tp; report.phone = { low: heard.low, mono: heard.mono }; report.silentStart = quiet / sr;
    }
  }
  (input as unknown as { dispose?: () => void }).dispose?.();
  onProgress?.(1);
  return report;
}

/** the sharpest picture around a moment: never the one caught in the middle of a move or a transition */
export async function sharpNear(blob: Blob, t: number, reach = 0.6): Promise<number> {
  const { Input, BlobSource, ALL_FORMATS, CanvasSink } = await import('mediabunny');
  const input = new Input({ source: new BlobSource(blob), formats: ALL_FORMATS }), vt = await input.getPrimaryVideoTrack();
  if (!vt) return t;
  const end = await input.computeDuration(), times = Array.from({ length: Math.round(reach / 0.1) * 2 + 1 }, (_, i) => t - reach + i * 0.1).filter((x) => x >= 0 && x < end - 0.05);
  let best = t, top = -1, i = 0;
  for await (const w of new CanvasSink(vt, { width: 270, height: Math.round((270 * vt.displayHeight) / vt.displayWidth), fit: 'fill', poolSize: 2 }).canvasesAtTimestamps(times)) {
    const c = w?.canvas as HTMLCanvasElement | undefined, at = times[i++];
    if (!c) continue;
    // the moment asked for wins a near tie
    const v = sharpness((c.getContext('2d') as CanvasRenderingContext2D).getImageData(0, 0, c.width, c.height).data, c.width, c.height) * (1 - 0.1 * Math.abs(at - t) / reach);
    if (v > top) { top = v; best = at; }
  }
  (input as unknown as { dispose?: () => void }).dispose?.();
  return best;
}

/** one picture of the finished video (cover image of the post), PNG */
export async function frameAt(blob: Blob, t: number): Promise<Blob | null> {
  const { Input, BlobSource, ALL_FORMATS, CanvasSink } = await import('mediabunny');
  const input = new Input({ source: new BlobSource(blob), formats: ALL_FORMATS });
  const vt = await input.getPrimaryVideoTrack();
  if (!vt) return null;
  const sink = new CanvasSink(vt, { poolSize: 1 });
  const w = await sink.getCanvas(t);
  const c = w?.canvas as HTMLCanvasElement | undefined;
  const out = c ? await new Promise<Blob | null>((r) => (c.toBlob ? c.toBlob(r, 'image/png') : r(null))) : null;
  (input as unknown as { dispose?: () => void }).dispose?.();
  return out;
}
