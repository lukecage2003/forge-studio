import {
  ALL_FORMATS, AudioBufferSource, StreamTarget, EncodedPacketSink, EncodedVideoPacketSource, type WrappedCanvas, BlobSource, BufferTarget, CanvasSink, CanvasSource, Input, Mp4OutputFormat, Output,
  Quality, getFirstEncodableAudioCodec, getFirstEncodableVideoCodec,
} from 'mediabunny';
import type { Project } from '../types';
import { FORMATS } from '../types';
import { masterMix, type MixInfo } from './audio';
import { createRenderer, loadFonts, loadRare } from './render';
import { layoutShots, segmentsOf, videoDuration } from './timeline';
import { ensureMedia, ensureVideo, mediaBlob, wakeImages } from './media';
import { filmFile, type FilmFile } from './filmFile';
import { LONG, longMix } from './longMix';
import { toSource } from './speech';
import { overlaySourceTime } from './overlays';
import { validateProject } from './validate';
import { sfxEvents } from './sfx';
import { detectLang } from './lang';
import { setFrench } from './french';
import { loadSegmenter } from './segment';
import { flashes, glance, restless, ssim, type Glance } from './pictureCheck';
import { closeParts, exportKey, foundOn, oddParts, openParts, partsOf, savedFound, withFound, type PartOpts, type PartStore } from './exportParts';
import { stopwatch, type ExportTimes } from './exportTimes';

/** the video codec asked for: H.264 (plays everywhere, the default), H.265 or AV1 (same picture in a smaller file, by the graphics card when it can) */
export type CodecPref = 'avc' | 'hevc' | 'av1';
export const PHONE_SCALE = 0.6667;
export interface ExportOpts {
  quality: 'publish' | 'high' | 'max';
  fps: number;
  codec?: CodecPref;
  onProgress: (p: number, label: string) => void;
  signal: AbortSignal;
  /** 2 = 4K (2160p); 2/3 = 720p, for the phone preview only (lib/phone) */
  scale?: 1 | 2 | typeof PHONE_SCALE;
  /** false = subtitles not drawn in the picture (deliver them as .srt / .ass) */
  burnSubtitles?: boolean;
  /** sync check of the finished file: track lengths and the gap between picture and sound */
  onCheck?: (c: SyncCheck) => void;
  /** what the encoder really uses (codec, bitrate, graphics card or not, audio codec) */
  onEncoder?: (e: { codec: string; mbps: number; hardware: boolean; audio: string | null }) => void;
  /** the encoded picture against the one that was drawn, and flashes too fast for some viewers */
  onPicture?: (c: PictureCheck) => void;
  /** where the time went, once the file is made (engine/exportTimes) */
  onTimes?: (t: ExportTimes) => void;
  /** loudness of the exported mix, once measured */
  onMix?: (info: MixInfo) => void;
  /** parts of the film that could not be joined to the others and were drawn again: how many, out of how many */
  onRedrawn?: (n: number, of: number) => void;
  /** keep the finished parts on this computer: the same export, stopped, starts again where it was (engine/exportParts) */
  resume?: boolean;
  /** awaited between frames: pause point and a turn for the interface (production orchestrator) */
  step?: () => Promise<void>;
}

export interface PictureCheck { /** likeness with what was drawn, 0..1: mean, and the worst moment looked at */ like: number; worst: number; worstAt: number; looked: number; /** moments with more than three flashes a second */ flashes: number[] }
/** moments where the light can jump: cuts, and the effects that flash */
export function lightEvents(p: Project): number[] {
  const out: number[] = [];
  for (const { shot, start } of layoutShots(p)) {
    out.push(start);
    const c = shot.cutout;
    if (c?.slam) for (const b of c.beats?.length ? c.beats : [0]) out.push(start + b * shot.duration);
    if (shot.transition === 'flash' || shot.transition === 'glitch') out.push(start + 0.05, start + 0.1);
  }
  for (const f of p.fx ?? []) out.push(f.start, ...(f.kind === 'punch' ? [f.start + 0.05] : []));
  return out;
}
export interface SyncCheck { video: number; audio: number | null; expected: number; startGap: number; ok: boolean }

/** read the exported MP4 back and compare its tracks (the check a delivery department does) */
async function checkSync(film: Blob, expected: number): Promise<SyncCheck> {
  const input = open(film);
  const vt = await input.getPrimaryVideoTrack();
  const at = await input.getPrimaryAudioTrack();
  const video = vt ? await vt.computeDuration() : 0;
  const audio = at ? await at.computeDuration() : null;
  const startGap = vt && at ? Math.abs((await vt.getFirstTimestamp()) - (await at.getFirstTimestamp())) : 0;
  const ok = Math.abs(video - expected) < 0.1 && (audio == null || (Math.abs(audio - video) < 0.1 && startGap < 0.05));
  (input as unknown as { dispose?: () => void }).dispose?.();
  return { video, audio, expected, startGap, ok };
}

/** video bitrate (Mb/s): « high » 16 at 1080p30, « max » 30 (visually lossless); scaled by pixels and frame rate */
export function videoBitrate(W: number, H: number, fps: number, q: 'publish' | 'high' | 'max'): number {
  // 'publish': what TikTok, Shorts and YouTube keep after their own re-encoding (about 8 Mb/s in 1080p),
  // half the file of 'high' with no visible difference once uploaded
  const base = q === 'max' ? 30 : q === 'publish' ? 8 : 16;
  const px = (W * H) / (1920 * 1080);
  return Math.round(base * Math.pow(px, 0.85) * (fps > 30 ? 1.5 : fps < 30 ? 0.85 : 1));
}

const CODEC_STR: Record<string, string> = { avc: 'avc1.640033', hevc: 'hvc1.1.6.L150.B0', vp9: 'vp09.00.51.08', av1: 'av01.0.12M.08' };
/** which codecs this computer encodes at this size and rate, and which by the graphics card */
export async function encoderSupport(W: number, H: number, fps: number): Promise<Record<CodecPref, { ok: boolean; hardware: boolean }>> {
  const mbps = videoBitrate(W, H, fps, 'high'), out = {} as Record<CodecPref, { ok: boolean; hardware: boolean }>;
  for (const c of ['avc', 'hevc', 'av1'] as const) {
    const hardware = typeof VideoEncoder !== 'undefined' && await canEncode(c, W, H, fps, mbps, 'prefer-hardware');
    let ok = hardware;
    if (!ok && typeof VideoEncoder !== 'undefined') try { ok = !!(await VideoEncoder.isConfigSupported({ codec: CODEC_STR[c], width: W, height: H, framerate: fps, bitrate: mbps * 1e6 })).supported; } catch { ok = false; }
    out[c] = { ok, hardware };
  }
  return out;
}
async function canEncode(codec: string, W: number, H: number, fps: number, mbps: number, hardwareAcceleration: 'prefer-hardware') {
  try { return !!(await VideoEncoder.isConfigSupported({ codec: CODEC_STR[codec] ?? codec, width: W, height: H, framerate: fps, bitrate: mbps * 1e6, hardwareAcceleration })).supported; } catch { return false; }
}

/** the settings that make an export the same one as before */
export const partOpts = (o: Pick<ExportOpts, 'quality' | 'fps' | 'scale' | 'codec' | 'burnSubtitles'>): PartOpts => ({ quality: o.quality, fps: o.fps, scale: o.scale ?? 1, codec: o.codec ?? 'avc', burn: o.burnSubtitles !== false });

const open = (b: Blob) => new Input({ source: new BlobSource(b), formats: ALL_FORMATS });
const shut = (i: Input | null) => (i as unknown as { dispose?: () => void } | null)?.dispose?.();
/** what a decoder must know to read a part: two parts that differ here can't be joined */
async function headOf(b: Blob): Promise<{ config: VideoDecoderConfig; id: string } | null> {
  const i = open(b);
  try {
    const config = await (await i.getPrimaryVideoTrack())?.getDecoderConfig();
    if (!config) return null;
    const d = config.description, u = d ? (ArrayBuffer.isView(d) ? new Uint8Array(d.buffer, d.byteOffset, d.byteLength) : new Uint8Array(d as ArrayBuffer)) : new Uint8Array();
    return { config, id: `${config.codec}|${config.codedWidth}x${config.codedHeight}|${[...u].join()}` };
  } catch { return null; } finally { shut(i); }
}

/** pixel size of an export: the format at 1080p, or doubled for 4K */
export function exportSize(format: Project['format'], scale: NonNullable<ExportOpts['scale']> = 1) {
  const { w, h } = FORMATS[format];
  return { W: 2 * Math.round((w * scale) / 2), H: 2 * Math.round((h * scale) / 2) };
}

/** the project as it is drawn: checked and repaired, with its subtitles or not */
export function exported(p: Project, burn: boolean): Project {
  const v = validateProject(p).project;
  return burn ? v : { ...v, subtitleStyle: { ...v.subtitleStyle, on: false } };
}

export async function exportMp4(input0: Project, o: ExportOpts): Promise<Blob> {
  let project = exported(input0, o.burnSubtitles !== false), key = '';
  const watch = stopwatch();
  let drawn = 0;
  if (o.resume) try {
    key = await exportKey(project, partOpts(o));
    const found = await savedFound(key);
    if (found) project = withFound(project, found);
  } catch { key = ''; }
  if (project.aroll && project.look?.cutout !== false && project.fx?.some((f) => f.kind !== 'callout' && f.kind !== 'cine')) {
    o.onProgress(0, 'Chargement du détourage…');
    await loadSegmenter();
  }
  if (typeof VideoEncoder === 'undefined') {
    throw new Error("Ton navigateur ne supporte pas l'encodage vidéo (WebCodecs). Utilise Chrome, Edge ou Firefox récent.");
  }
  const { W, H } = exportSize(project.format, o.scale ?? 1);
  const duration = videoDuration(project);
  if (duration <= 0) throw new Error('Le projet est vide : ajoute des cases ou un rush avant d’exporter.');

  o.onProgress(0, 'Préparation des médias…');
  await loadFonts();
  await loadRare(project);
  await Promise.all([
    ...project.pages.map((p) => ensureMedia(p.mediaId, 'image')),
    ...project.pages.flatMap((p) => (p.fine ? [ensureMedia(p.fine, 'image').catch(() => null)] : [])),
    ...project.audio.map((a) => ensureMedia(a.mediaId, 'audio')),
    ...(project.aroll ? [ensureVideo(project.aroll.mediaId)] : []),
    ...(project.overlays ?? []).flatMap((ov) => (ov.source.kind === 'image' ? [ensureMedia(ov.source.mediaId, 'image')] : [])),
  ]);

  // the figure of a strong moment is always cut out; the parallax of the others only when it is on
  const [{ ensureLayers }, { FIGURE }] = await Promise.all([import('./layers'), import('./moments')]), lifts = project.look?.parallax !== false;
  const lifted = (s: Project['shots'][number]) => { const m = s.stage?.moment?.kind; return !!s.pageId && !s.zone && s.layout === 'full' && (lifts || !!s.stage?.cover || (!!m && (m === 'relief' || m === 'vit' || m === 'grand' || FIGURE.has(m)))); };
  {
    const all = project.shots.filter(lifted);
    // more than the memory holds: each part prepares its own, just before it is drawn
    if (all.length <= 80) for (let i = 0; i < all.length; i++) {
      o.onProgress(0, `Relief 2.5D ${i + 1}/${all.length}…`);
      await ensureLayers(project, all[i]);
    }
  }
  const line = layoutShots(project), fineOf = new Map(project.pages.map((g) => [g.id, g]));
  /** the pages and the lifted panels of a passage, decoded and ready: nothing is ever drawn half-way */
  const ready = async (a: number, b: number) => {
    const near = line.filter((x) => x.end > a - 1.5 && x.start < b + 1.5), back = new Set(near.map((x) => x.shot.stage?.moment?.memory).filter(Boolean));
    // the panel that comes back in a memory, and the opening one when the end goes back to it
    const here = [...near, ...line.filter((x, i) => !near.includes(x) && (back.has(x.shot.id) || (i < 3 && x.start < 1 && near.some((y) => y.shot.back !== undefined))))];
    await wakeImages(here.flatMap(({ shot }) => { const g = shot.pageId ? fineOf.get(shot.pageId) : null; return g ? [g.mediaId, ...(g.fine ? [g.fine] : [])] : []; }));
    for (const { shot } of here) if (lifted(shot)) await ensureLayers(project, shot);
  };
  {
    const { ensure3D, needs3D } = await import('./scene3d');
    if (needs3D(project)) { o.onProgress(0, 'Chargement des scènes 3D…'); await ensure3D(); }
  }
  if (project.shots.some((s) => s.diagram?.visual)) {
    const { ensureViz } = await import('./viz');
    await ensureViz(project.shots);
  }
  // explicit bitrates (TikTok / YouTube re-encode anyway: give them a clean master)
  const mbps = videoBitrate(W, H, o.fps, o.quality);
  const quality = new Quality({ bitrate: mbps * 1e6 });
  const aquality = new Quality({ bitrate: 256_000 });
  // the codec asked for first, H.264 then the others when this computer can't encode it
  const order = [...new Set([o.codec ?? 'avc', 'avc', 'hevc', 'vp9', 'av1'])] as ('avc' | 'hevc' | 'vp9' | 'av1')[];
  const vcodec = await getFirstEncodableVideoCodec(order, { width: W, height: H, quality, frameRate: o.fps });
  if (!vcodec) throw new Error(o.scale === 2 ? 'Ton navigateur ne peut pas encoder en 4K sur cet ordinateur : exporte en 1080p.' : 'Aucun encodeur vidéo disponible dans ce navigateur.');
  const hasAudio = project.audio.length > 0 || !!project.aroll || sfxEvents(project).length > 0;
  const acodec = hasAudio ? await getFirstEncodableAudioCodec(['aac', 'opus'], { numberOfChannels: 2, sampleRate: 48000, quality: aquality }) : null;

  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d', { alpha: false })!;
  const renderer = createRenderer(W, H);
  const sub = document.createElement('canvas');
  sub.width = W;
  sub.height = H;
  const subCtx = sub.getContext('2d', { alpha: false })!;

  // a long or a heavy film goes to the disk as it is made (engine/filmFile); room is kept at its head for its index, so it plays at once wherever it is sent
  const onDisk: FilmFile | null = duration > LONG || (mbps * 1e6 * duration) / 8 > 6e8 ? await filmFile() : null, frames = Math.round(duration * o.fps);
  const output = new Output({ format: new Mp4OutputFormat({ fastStart: onDisk ? 'reserve' : 'in-memory' }), target: onDisk ? new StreamTarget(onDisk.to as unknown as WritableStream, { chunked: true }) : new BufferTarget() });
  // the graphics card's encoder when it has one (much faster), the software one otherwise
  const hw = await canEncode(vcodec, W, H, o.fps, mbps, 'prefer-hardware');
  const newEncoder = () => new CanvasSource(canvas, { codec: vcodec, quality, keyFrameInterval: 1, latencyMode: 'quality', ...(hw ? { hardwareAcceleration: 'prefer-hardware' as const } : {}) });
  // the parts are joined as they are, never encoded twice
  const video = new EncodedVideoPacketSource(vcodec);
  o.onEncoder?.({ codec: vcodec, mbps, hardware: hw, audio: acodec });
  output.addVideoTrack(video, { frameRate: o.fps, maximumPacketCount: frames + 8 });
  let audio: AudioBufferSource | null = null;
  if (acodec) {
    audio = new AudioBufferSource({ codec: acodec, quality: aquality });
    output.addAudioTrack(audio, { maximumPacketCount: Math.ceil((duration * 48000) / 900) + 64 });
  }
  await output.start();

  /** the sound of a long film, added as the picture goes */
  let sound: AsyncGenerator<AudioBuffer> | null = null, dropSound = async () => {}, heard = 0;
  const hear = async (until: number) => { while (sound && heard < until) { const r = await sound.next(); if (r.done) { audio!.close(); sound = null; } else { heard += r.value.duration; await audio!.add(r.value); } } };
  let store: PartStore | null = null, mine = false;
  // small copies of what is drawn: compared with the finished file, and searched for flashes
  const sw = Math.round(W / (o.scale === 2 ? 12 : 6)), sh = Math.round(H / (o.scale === 2 ? 12 : 6)), seen: { t: number; px: Uint8ClampedArray }[] = [], light: ({ t: number } & Glance)[] = [];
  const small = (w: number, h: number) => { const c = document.createElement('canvas'); c.width = w; c.height = h; const x = c.getContext('2d', { willReadFrequently: true })!; return (from: CanvasImageSource) => { x.drawImage(from, 0, 0, w, h); return x.getImageData(0, 0, w, h).data; }; };
  const witness = small(sw, sh), glimpse = small(32, 56), dot = small(1, 1);
  try {
    if (audio) {
      watch.to('sound');
      o.onProgress(0.01, 'Mixage et volume…');
      if (duration > LONG) {
        // the voice first: long to prepare the first time, kept afterwards
        const { prepareVoices } = await import('./audio'), { voiceWork } = await import('./media');
        const say = setInterval(() => { const k = [...voiceWork.values()]; if (k.length) o.onProgress(0.01, `Voix : nettoyage et timbre ${Math.round(Math.min(...k) * 100)} %…`); }, 1000);
        try { await prepareVoices(project); } finally { clearInterval(say); }
        const m = await longMix(project, duration, 48000, (k) => o.onProgress(0.01 + 0.02 * k, `Mixage et volume ${Math.round(k * 100)} %…`), () => o.signal.aborted);
        o.onMix?.(m.info); sound = m.play(); dropSound = m.drop;
      } else {
        const { buffer, info } = await masterMix(project, duration);
        o.onMix?.(info);
        await audio.add(buffer);
        audio.close();
      }
    }
    watch.to('prepare');
    const dt = 1 / o.fps;
    let parts = partsOf(frames, o.fps);
    if (key) { store = await openParts(key, parts.length, `${vcodec} ${hw} ${W}x${H} ${mbps}`, foundOn(project), partOpts(o)); mine = !!store; }
    const blobs: (Blob | null)[] = parts.map(() => null);
    const idsOf = async () => { const ids: (string | null)[] = []; for (const b of blobs) ids.push(b && ((await headOf(b))?.id ?? null)); return ids; };
    // the parts of a stopped export: read back and checked before being trusted
    if (store?.count) {
      for (let i = 0; i < parts.length; i++) blobs[i] = (await store.get(i)) ?? null;
      for (const i of oddParts(await idsOf())) blobs[i] = null;
    }

    // the finished file is compared with what was drawn once a part, two hundred times at most
    const every = Math.ceil(parts.length / 200);
    const jumpy = o.onPicture ? restless(lightEvents(project), duration) : () => false;
    let redone = 0;
    const draw = async (only: number[]) => {
      const todo = only.flatMap((i) => Array.from({ length: parts[i][1] - parts[i][0] }, (_, k) => parts[i][0] + k)), skipped = frames - todo.length;
      // face cam frames, decoded in order with WebCodecs (frame-exact)
      let faceIter: AsyncGenerator<WrappedCanvas | null, void, unknown> | null = null;
      let input: Input | null = null;
      const segs = segmentsOf(project.aroll);
      if (project.aroll && segs.length) {
        const blob = await mediaBlob(project.aroll.mediaId);
        if (blob) {
          input = new Input({ source: new BlobSource(blob), formats: ALL_FORMATS });
          const track = await input.getPrimaryVideoTrack();
          if (track) {
            const maxSide = Math.max(W, H);
            const k = Math.min(1, maxSide / Math.max(project.aroll.width, project.aroll.height));
            const sink = new CanvasSink(track, { width: Math.round(project.aroll.width * k), height: Math.round(project.aroll.height * k), fit: 'fill', poolSize: 2 });
            const times = (function* () { for (const f of todo) yield toSource(segs, f * dt).src; })();
            faceIter = sink.canvasesAtTimestamps(times);
          }
        }
      }

      // video overlays: each decoded frame-exact, only over the frames where it is on screen
      const ovIters: { mediaId: string; on: (t: number) => boolean; it: AsyncGenerator<WrappedCanvas | null, void, unknown>; input: Input }[] = [];
      for (const ov of project.overlays ?? []) {
        if (ov.source.kind !== 'video') continue;
        const src = ov.source;
        const blob = await mediaBlob(src.mediaId);
        if (!blob) continue;
        const inp = new Input({ source: new BlobSource(blob), formats: ALL_FORMATS });
        const tr = await inp.getPrimaryVideoTrack();
        if (!tr) continue;
        const k = Math.min(1, Math.max(W, H) / Math.max(src.width, src.height));
        const sink = new CanvasSink(tr, { width: Math.round(src.width * k), height: Math.round(src.height * k), fit: 'fill', poolSize: 2 });
        const on = (t: number) => t >= ov.start && t < ov.start + ov.duration;
        const times = (function* () { for (const f of todo) { const t = f * dt; if (on(t)) yield overlaySourceTime(ov, t); } })();
        ovIters.push({ mediaId: src.mediaId, on, it: sink.canvasesAtTimestamps(times), input: inp });
      }
      const ovFrames = new Map<string, CanvasImageSource>();
      const ovSource = (id: string) => ovFrames.get(id) ?? null;

      let n0 = 0;
      for (const i of only) {
        const part = new Output({ format: new Mp4OutputFormat({ fastStart: 'in-memory' }), target: new BufferTarget() }), enc = newEncoder(), first = parts[i][0];
        part.addVideoTrack(enc, { frameRate: o.fps });
        watch.to('prepare');
        await ready(first * dt, parts[i][1] * dt);
        await part.start();
        try {
          for (let f = first; f < parts[i][1]; f++, n0++) {
            if (o.signal.aborted) throw new DOMException('Export annulé', 'AbortError');
            const t = f * dt;
            // one picture in twelve says how long the drawing itself takes (never the first of a part: the encoder starts)
            const told = f % 12 === 6 && f !== first;
            watch.to('draw'); watch.witness(told);
            ovFrames.clear();
            for (const v of ovIters) if (v.on(t)) { const r = await v.it.next(); if (r.value?.canvas) ovFrames.set(v.mediaId, r.value.canvas as CanvasImageSource); }
            let faceFrame: CanvasImageSource | null = null;
            if (faceIter) {
              const r = await faceIter.next();
              faceFrame = (r.value?.canvas as CanvasImageSource) ?? null;
            }
            if (project.look?.motionBlur !== false && renderer.fast(project, t)) {
              // motion blur: average 4 sub-frames across the shutter (180°) on fast moves only
              const n = 4;
              for (let k = 0; k < n; k++) {
                if (k) { watch.to(null); await o.step?.(); watch.to('draw'); }
                renderer.draw(subCtx, project, t + ((k + 0.5) / n - 0.5) * dt * 0.5, () => faceFrame, ovSource);
                ctx.globalAlpha = 1 / (k + 1);
                ctx.drawImage(sub, 0, 0);
              }
              ctx.globalAlpha = 1;
            } else renderer.draw(ctx, project, t, () => faceFrame, ovSource);
            if (o.onPicture && i % every === 0 && f === (first + parts[i][1]) >> 1) seen.push({ t, px: witness(canvas) });
            if (jumpy(t)) light.push({ t, ...glance(glimpse(canvas)) });
            if (told) dot(canvas);
            watch.to('encode');
            await enc.add((f - first) * dt, dt);
            drawn++;
            watch.to(null); watch.witness(false);
            await o.step?.();
            if (f % 6 === 0) o.onProgress(0.03 + 0.95 * ((skipped + n0) / frames), `Rendu image ${skipped + n0 + 1} / ${frames}${redone ? ' · morceau refait' : skipped ? ' · reprise' : ''}`);
          }
          watch.to('encode');
          enc.close();
          await part.finalize();
        } catch (e) { await part.cancel().catch(() => {}); throw e; }
        const b = new Blob([(part.target as BufferTarget).buffer!], { type: 'video/mp4' });
        blobs[i] = b;
        // kept on disk when it can be: the memory then holds the file's address, not its bytes
        if (await store?.put(i, b)) blobs[i] = (await store!.get(i)) ?? b;
      }
      await faceIter?.return(undefined);
      for (const v of ovIters) { await v.it.return(undefined); (v.input as unknown as { dispose?: () => void }).dispose?.(); }
      shut(input);
    };
    await draw(blobs.flatMap((b, i) => (b ? [] : [i])));
    // a part that can't be joined to the others is drawn again, alone: an hour of film is never started over for one of them.
    // Still different: the encoder itself changed (new driver since the stop), so every part follows what it says now;
    // and in one piece if it never says the same twice
    const again = async (which: number[]) => {
      const gone = (t: number) => which.some((i) => t >= parts[i][0] * dt - 1e-6 && t < parts[i][1] * dt - 1e-6);
      for (const l of [seen, light] as { t: number }[][]) l.splice(0, l.length, ...l.filter((x) => !gone(x.t)));
      for (const i of which) blobs[i] = null;
      redone += which.length; o.onRedrawn?.(which.length, parts.length);
      await draw(which);
    };
    let odd = oddParts(await idsOf());
    if (odd.length) {
      const one = odd[0]; await again(odd);
      if ((odd = oddParts(await idsOf())).length) {
        const now = (await headOf(blobs[one]!))?.id; await again(oddParts(await idsOf(), now));
        if (oddParts(await idsOf()).length) { await store?.clear(); store = null; parts = [[0, frames]]; blobs.length = 0; blobs.push(null); await again([0]); }
      }
    }
    watch.to('encode');
    const film0 = await headOf(blobs[0]!);
    if (!film0) throw new Error('La vidéo encodée est illisible : relance l’export, ou choisis un autre codec.');
    o.onProgress(0.99, 'Finalisation du MP4…');
    let meta: EncodedVideoChunkMetadata | undefined = { decoderConfig: film0.config };
    for (const [i, b] of blobs.entries()) {
      await hear(parts[i][0] * dt + 30);
      const inp = open(b!);
      try {
        for await (const pk of new EncodedPacketSink((await inp.getPrimaryVideoTrack())!).packets()) {
          await video.add(pk.clone({ timestamp: pk.timestamp + parts[i][0] * dt, sequenceNumber: -1 }), meta);
          meta = undefined;
        }
      } finally { shut(inp); }
    }
    await hear(Infinity);
    video.close();
    await output.finalize();
  } catch (e) {
    await output.cancel().catch(() => {});
    await onDisk?.drop(); await dropSound();
    if (mine) await closeParts(key, false);
    throw e;
  }
  const film = onDisk ? await onDisk.film() : new Blob([(output.target as BufferTarget).buffer!], { type: 'video/mp4' });
  watch.to('check');
  if (o.onCheck) { o.onProgress(0.995, 'Vérification son / image…'); try { o.onCheck(await checkSync(film, duration)); } catch { /* unreadable: reported as no check */ } }
  if (o.onPicture && seen.length) {
    o.onProgress(0.997, 'Vérification de l’image…');
    try {
      const inp = open(film), sink = new CanvasSink((await inp.getPrimaryVideoTrack())!, { width: sw * 2, height: sh * 2, fit: 'fill', poolSize: 2 }), got: number[] = [];
      seen.sort((a, b) => a.t - b.t); light.sort((a, b) => a.t - b.t);
      let i = 0;
      for await (const w of sink.canvasesAtTimestamps(seen.map((x) => x.t + 0.25 / o.fps))) { if (w) got.push(ssim(seen[i].px, witness(w.canvas as CanvasImageSource), sw, sh)); i++; }
      shut(inp);
      const worst = Math.min(...got);
      o.onPicture({ like: got.reduce((s, v) => s + v, 0) / got.length, worst, worstAt: seen[got.indexOf(worst)].t, looked: got.length, flashes: flashes(light).at });
    } catch { /* unreadable: reported as no check */ }
  }
  if (mine) await closeParts(key, true);
  o.onTimes?.({ at: new Date().toISOString(), film: duration, frames: drawn, W, H, fps: o.fps, codec: vcodec, hardware: hw, s: watch.read() });
  o.onProgress(1, 'Terminé');
  return film;
}

/** what is said, with its times, set as printed French when the voice is French */
function captionLines(project: Project): { s: number; e: number; text: string }[] {
  const all = project.subtitles.length ? project.subtitles.map((x) => ({ s: x.s, e: x.e, text: x.text }))
    : layoutShots(project).filter((t) => t.shot.caption.text.trim()).map((t) => ({ s: t.start, e: t.end, text: t.shot.caption.text.trim() }));
  const fr = project.lang ? project.lang === 'fr' : detectLang(all.map((x) => x.text).join(' ')) === 'fr';
  return fr ? all.map((x) => ({ ...x, text: setFrench(x.text) })) : all;
}
const clockOf = (t: number, sep: string) => {
  const ms = Math.round(t * 1000), z = (v: number, n = 2) => String(Math.floor(v)).padStart(n, '0');
  return `${z(ms / 3600000)}:${z((ms % 3600000) / 60000)}:${z((ms % 60000) / 1000)}${sep}${z(ms % 1000, 3)}`;
};
/** Captions as an .srt file (for YouTube subtitles / accessibility). */
export const exportSrt = (project: Project) => captionLines(project).map((x, i) => `${i + 1}\n${clockOf(x.s, ',')} --> ${clockOf(x.e, ',')}\n${x.text}\n`).join('\n');
/** the same as WebVTT, the format of web players: placed where they are in the video, never over its lower third (syntax: mozilla/vtt.js) */
export function exportVtt(project: Project) {
  const line = Math.round(Math.min(0.78, project.subtitleStyle.y) * 100), safe = (t: string) => t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/-->/g, '→');
  return `WEBVTT\n\n${captionLines(project).map((x, i) => `${i + 1}\n${clockOf(x.s, '.')} --> ${clockOf(x.e, '.')} line:${line}% align:center\n${safe(x.text)}\n`).join('\n')}`;
}

/** kept here for the modules that import it from the export engine */
export { download } from '../lib/util';

/** YouTube chapters (description timestamps) from covers, schemas and title cards */
export function youtubeChapters(project: Project): string {
  const fmt = (t: number) => { const m = Math.floor(t / 60), s = Math.floor(t % 60); return `${m}:${String(s).padStart(2, '0')}`; };
  const marks: { t: number; title: string }[] = [];
  for (const ts of layoutShots(project)) {
    const s = ts.shot;
    const title = s.diagram?.title || (s.pageId == null ? s.caption.text : '') || s.nameTag || '';
    if (title.trim()) marks.push({ t: ts.start, title: title.trim().replace(/\s+/g, ' ').slice(0, 60) });
  }
  // YouTube rules: first at 0:00, at least 3 chapters, each ≥ 10 s
  const out: { t: number; title: string }[] = [];
  for (const m of marks) if (!out.length || m.t - out[out.length - 1].t >= 10) out.push(m);
  if (!out.length || out[0].t > 0) out.unshift({ t: 0, title: 'Introduction' });
  else out[0].t = 0;
  return out.length >= 3 ? out.map((m) => `${fmt(m.t)} ${m.title}`).join('\n') : '';
}

/**
 * Subtitles as Advanced SubStation (.ass): word-by-word karaoke timing (\\k),
 * keywords in the accent colour, the Forge style and position. Opens in
 * DaVinci Resolve, Premiere (via plug-in), VLC, mpv, and burns in with FFmpeg.
 */
export function exportAss(project: Project, keys?: Set<string>, tok?: (w: string) => string): string {
  const { w: W, h: H } = FORMATS[project.format];
  const st = project.subtitleStyle;
  const assColor = (hex: string) => { const h = hex.replace('#', '').padEnd(6, '0'); return `&H00${h.slice(4, 6)}${h.slice(2, 4)}${h.slice(0, 2)}`.toUpperCase(); };
  const ts = (x: number) => { const cs = Math.max(0, Math.round(x * 100)); const h = Math.floor(cs / 360000), m = Math.floor((cs % 360000) / 6000), s2 = Math.floor((cs % 6000) / 100); return `${h}:${String(m).padStart(2, '0')}:${String(s2).padStart(2, '0')}.${String(cs % 100).padStart(2, '0')}`; };
  const size = Math.round(Math.min(W, H) * 0.075 * (st.size || 1) * 0.85);
  const y = project.format === '9:16' ? Math.min(0.78, Math.max(0.12, st.y)) : st.y;
  const marginV = Math.round((1 - y) * H - size / 2);
  const upper = ['tiktok', 'impact', 'neon', 'comic'].includes(st.preset);
  const head = [
    '[Script Info]', '; Forge', 'ScriptType: v4.00+', `PlayResX: ${W}`, `PlayResY: ${H}`, 'WrapStyle: 0', 'ScaledBorderAndShadow: yes', '',
    '[V4+ Styles]',
    'Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding',
    `Style: Forge,Anton,${size},&H00FFFFFF,${assColor(project.accent)},&H00000000,&H64000000,0,0,0,0,100,100,1,0,1,${Math.max(2, Math.round(size * 0.09))},2,2,60,60,${marginV},1`,
    '', '[Events]', 'Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text',
  ];
  const lines = project.subtitles.map((sb) => {
    const words = sb.words.length ? sb.words : sb.text.split(/\s+/).map((w, i, a) => ({ w, s: sb.s + ((sb.e - sb.s) * i) / a.length, e: sb.s + ((sb.e - sb.s) * (i + 1)) / a.length }));
    const txt = words.map((w, i) => {
      const next = words[i + 1]?.s ?? sb.e;
      const k = Math.max(1, Math.round((next - w.s) * 100));
      const word = upper ? w.w.toUpperCase() : w.w;
      const hot = keys && tok && keys.has(tok(w.w));
      return `{\\k${k}}${hot ? `{\\c${assColor(project.accent)}&}${word}{\\c&H00FFFFFF&}` : word}`;
    }).join(' ');
    return `Dialogue: 0,${ts(sb.s)},${ts(sb.e)},Forge,,0,0,0,,${txt}`;
  });
  return [...head, ...lines].join('\n') + '\n';
}
