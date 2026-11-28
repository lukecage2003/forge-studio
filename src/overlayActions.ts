// Overlay tracks (B-roll over the main track), audio imports and caption defaults.
import type { AudioClip, AudioKind, Overlay, OverlaySource, Project } from './types';
import { FORMATS } from './types';
import { getState, setUI, update } from './store';
import { getAudio, getImage, importAudio, importImage, importVideo } from './engine/media';
import { bestPlace, chooseCorner, detailOf } from './engine/overlays';
import { cameraAt, createRenderer } from './engine/render';
import { cachedLines } from './engine/paddleOcr';
import { uid } from './lib/util';
import { layoutShots } from './engine/timeline';
import { toast } from './lib/toast';

/* ---------------------------------------------------------------- overlay tracks (B-roll) */

export const OVERLAY_TRACKS = 3;
/** pure: the lowest track free over [start, start + duration), else the top one */
export function freeTrack(p: Project, start: number, duration: number): number {
  for (let k = 1; k <= OVERLAY_TRACKS; k++) {
    if (!(p.overlays ?? []).some((o) => o.track === k && o.start < start + duration && start < o.start + o.duration)) return k;
  }
  return OVERLAY_TRACKS;
}
/** the place that cuts the least of this picture in the project's format (a video fills the screen) */
function defaultPlace(src: OverlaySource): Overlay['place'] {
  const { w, h } = FORMATS[getState().project.format];
  if (src.kind === 'panel') return bestPlace(src.rect.w, src.rect.h, w, h);
  if (src.kind === 'image') { const a = getImage(src.mediaId); return a ? bestPlace(a.width, a.height, w, h) : 'full'; }
  return 'full';
}
/** width / height of an overlay's picture */
function sourceAspect(src: OverlaySource): number {
  if (src.kind === 'panel') return src.rect.w / Math.max(1, src.rect.h);
  if (src.kind === 'video') return src.width / Math.max(1, src.height);
  const a = getImage(src.mediaId); return a ? a.width / a.height : 0.8;
}
/** the corner where a picture-in-picture hides the least of the frame at t (drawn small, without overlays) */
export function quietCorner(p: Project, t0: number, aspect = 0.8, dur = 1): Overlay['corner'] {
  if (typeof document === 'undefined') return 'tr';
  try {
    const { w, h } = FORMATS[p.format];
    const k = 360 / w, W = Math.round(w * k), H = Math.round(h * k);
    const c = document.createElement('canvas'); c.width = W; c.height = H;
    const ctx = c.getContext('2d', { willReadFrequently: true })!;
    const rd = createRenderer(W, H);
    const bare: Project = { ...p, overlays: [], subtitleStyle: { ...p.subtitleStyle, on: false } };
    // the main track can change shot, and its camera move, while the overlay is on screen:
    // measured every 0.4 s over its whole life (at most 12 frames)
    const n = Math.max(1, Math.min(12, Math.round(dur / 0.4)));
    const times = Array.from({ length: n }, (_, i) => t0 + ((i + 0.5) / n) * dur);
    const frames = times.map((t) => {
      rd.draw(ctx, bare, t);
      const data = ctx.getImageData(0, 0, W, H).data;
      // the balloons and lettering of the main panel, where the camera shows them at t: covering text always costs
      // more than covering drawing (a caption is a flat box: its drawing score alone would look « calm »)
      const texts: { x: number; y: number; w: number; h: number }[] = [];
      const ts = layoutShots(p).find((x) => t >= x.start && t < x.end);
      if (ts?.shot.pageId && (ts.shot.layout ?? 'full') === 'full') {
        const pg = p.pages.find((x) => x.id === ts.shot.pageId);
        // balloons (local detector) and every text line read on the page (PaddleOCR, when already read)
        const rects = [...(ts.shot.balloons ?? []), ...((pg && cachedLines(pg.mediaId)) ?? [])];
        if (rects.length) {
          const v = cameraAt(ts.shot, (t - ts.start) / Math.max(0.01, ts.shot.duration), W / H, p.readingOrder === 'rtl');
          const sc = W / v.vw;
          for (const b of rects) texts.push({ x: (b.x - v.cx) * sc + W / 2, y: (b.y - v.cy) * sc + H / 2, w: b.w * sc, h: b.h * sc });
        }
      }
      return { data, texts };
    });
    const overlap = (b: { x: number; y: number; w: number; h: number }, texts: { x: number; y: number; w: number; h: number }[]) => texts.reduce((a, r) => a + Math.max(0, Math.min(b.x + b.w, r.x + r.w) - Math.max(b.x, r.x)) * Math.max(0, Math.min(b.y + b.h, r.y + r.h) - Math.max(b.y, r.y)), 0) / Math.max(1, b.w * b.h);
    return chooseCorner(W, H, (b) => frames.reduce((a, f) => a + detailOf(f.data, W, b) + 80 * overlap(b, f.texts), 0), !!p.subtitleStyle.on && p.subtitles.length > 0, aspect);
  } catch (e) { console.warn('Coin de l’incrustation : mesure impossible, haut droite par défaut', e); return 'tr'; }
}
/** place a picture on an overlay track at the playhead; undoable, selected for editing */
export function addOverlay(source: OverlaySource, opts: Partial<Overlay> = {}) {
  const start = opts.start ?? getState().ui.playhead;
  const duration = opts.duration ?? (source.kind === 'video' ? Math.min(5, Math.max(0.5, source.sourceDuration - source.offset)) : 3);
  const place = opts.place ?? defaultPlace(source);
  const o: Overlay = {
    corner: place === 'pip' && !opts.corner ? quietCorner(getState().project, start, sourceAspect(source), duration) : opts.corner,
    id: uid('ov_'), start, duration, source,
    track: opts.track ?? freeTrack(getState().project, start, duration),
    place,
    zoom: opts.zoom ?? (source.kind === 'video' ? 0 : 1),
    fade: opts.fade ?? 0.25,
  };
  update((p) => ({ ...p, overlays: [...(p.overlays ?? []), o] }));
  setUI({ selection: { kind: 'overlay', id: o.id } });
  return o;
}
export function patchOverlay(id: string, patch: Partial<Overlay>, key?: string) {
  update((p) => {
    const overlays = (p.overlays ?? []).map((o) => (o.id === id ? { ...o, auto: false, ...patch } : o));
    const o = overlays.find((x) => x.id === id);
    // the video's own sound follows its picture (same start, length and place in the file)
    const audio = o?.soundClip && o.source.kind === 'video'
      ? p.audio.map((c) => (c.id === o.soundClip ? { ...c, start: o.start, duration: o.duration, offset: (o.source as { offset: number }).offset } : c))
      : p.audio;
    return { ...p, overlays, audio };
  }, key);
}
/** keep or drop the sound of a video overlay: it becomes a sound-effects clip on the timeline, kept in step */
export function setOverlaySound(id: string, on: boolean) {
  const o = getState().project.overlays?.find((x) => x.id === id);
  if (!o || o.source.kind !== 'video') return;
  if (!on) { update((p) => ({ ...p, audio: p.audio.filter((c) => c.id !== o.soundClip), overlays: (p.overlays ?? []).map((x) => (x.id === id ? { ...x, soundClip: undefined } : x)) })); return; }
  if (!getAudio(o.source.mediaId)) { toast('Cette vidéo n’a pas de son lisible.', 'error'); return; }
  const clip: AudioClip = { id: uid('a_'), kind: 'sfx', name: `Son : ${o.source.name ?? 'vidéo en calque'}`, mediaId: o.source.mediaId, start: o.start, offset: o.source.offset, duration: o.duration, sourceDuration: o.source.sourceDuration, volume: 1, fadeIn: 0.1, fadeOut: 0.2 };
  update((p) => ({ ...p, audio: [...p.audio, clip], overlays: (p.overlays ?? []).map((x) => (x.id === id ? { ...x, soundClip: clip.id } : x)) }));
}
/** the selected panel, on an overlay track (its page stays where it is) */
export function overlaySelectedPanel(): boolean {
  const { ui, project } = getState();
  const sh = ui.selection?.kind === 'shot' ? project.shots.find((x) => x.id === (ui.selection as { id: string }).id) : null;
  if (!sh?.pageId) { toast('Sélectionne d’abord une case dans la timeline.', 'error'); return false; }
  addOverlay({ kind: 'panel', pageId: sh.pageId, rect: sh.rect });
  return true;
}
/** pictures and videos from files, each on an overlay track at the playhead (one after the other) */
export async function importOverlayFiles(files: File[]) {
  let at = getState().ui.playhead;
  for (const f of files) {
    try {
      if (f.type.startsWith('video/')) {
        const { id, asset } = await importVideo(f);
        const o = addOverlay({ kind: 'video', mediaId: id, name: f.name, offset: 0, sourceDuration: asset.duration, width: asset.width, height: asset.height }, { start: at });
        at += o.duration;
        // a large video gets a light copy for a fluid preview, like the rush
        const { needsProxy } = await import('./engine/proxy');
        if (needsProxy(asset.width, asset.height)) void import('./production/kinds').then((K) => K.proxyMedia(id, asset.width, asset.height));
      } else if (f.type.startsWith('image/')) {
        const { id } = await importImage(f);
        const o = addOverlay({ kind: 'image', mediaId: id, name: f.name }, { start: at });
        at += o.duration;
      } else toast(`${f.name} : seulement des images ou des vidéos en superposition.`, 'error');
    } catch (e) { toast(`${f.name} : ${(e as Error).message}`, 'error'); }
  }
}

export async function importAudioFiles(kind: AudioKind, files: File[] | Blob[], names?: string[]) {
  let at = getState().ui.playhead;
  if (kind === 'music') at = 0;
  for (let i = 0; i < files.length; i++) {
    const f = files[i];
    const { id, buffer } = await importAudio(f);
    const name = names?.[i] ?? ((f as File).name?.replace(/\.[^.]+$/, '') || (kind === 'voice' ? 'Voix off' : 'Audio'));
    const clip = {
      id: uid('a_'), kind, name, mediaId: id, start: at, offset: 0,
      duration: buffer.duration, sourceDuration: buffer.duration,
      volume: kind === 'music' ? 0.7 : 1, fadeIn: kind === 'music' ? 0.5 : 0, fadeOut: kind === 'music' ? 1.5 : 0,
    };
    update((p) => ({ ...p, audio: [...p.audio, clip] }));
    setUI({ selection: { kind: 'audio', id: clip.id } });
    at += buffer.duration;
  }
}

/** Fit the music to the video length: trims to the video and adds a fade. */
export function fitMusicToVideo(id: string, videoLen: number) {
  update((p) => ({
    ...p,
    audio: p.audio.map((c) => (c.id === id ? { ...c, start: 0, duration: Math.min(c.sourceDuration - c.offset, videoLen), fadeOut: 1.5 } : c)),
  }));
}

export function applyDefaultCaptionToAll() {
  update((p) => ({ ...p, shots: p.shots.map((s) => (s.pageId == null ? s : { ...s, caption: { ...s.caption, ...p.defaultCaption } })) }));
  toast('Style appliqué à tous les sous-titres');
}
