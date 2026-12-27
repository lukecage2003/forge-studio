import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Pause, Play, SkipBack, SkipForward, MoreHorizontal } from 'lucide-react';
import { FORMATS } from '../types';
import { createRenderer, loadFonts, loadRare } from '../engine/render';
import { ensureViz } from '../engine/viz';
import { useMediaVersion } from '../lib/hooks';
import { ensure3D, has3D, needs3D as wants3D } from '../engine/scene3d';
import { advise, detectHardware } from '../engine/hardware';
import { setUI, useStore } from '../store';
import { pause, seek, toggle } from '../engine/transport';
import { layoutShots, segmentsOf, videoDuration } from '../engine/timeline';
import { arollPlayer, overlayVideos } from '../engine/video';
import { OverlayHandle } from './OverlayHandle';
import { HandPen } from './HandPen';
import { toSource } from '../engine/speech';
import { download, fmtTime } from '../lib/util';
import { buttonMenu, contextMenu, tidy } from '../lib/menu';
import { shotMenu } from '../lib/menus';
import { loadSegmenter, segmenterReady } from '../engine/segment';
import { notifyMedia, wakeImages } from '../engine/media';
import { ensureLayers } from '../engine/layers';
import { shotAt } from '../engine/timeline';

/** preview resolution: set from this computer's profile, lowered on the fly while playing if frames come too slowly */
let baseScale = 0.5;
/** off-screen canvas for warming up the next shot */
let warmCanvas: HTMLCanvasElement | undefined;
void detectHardware().then((h) => { baseScale = advise(h).previewScale; });

/**
 * The preview definition for the frames just played: one step down when they come slower than 24 per second
 * (middle value of 12, so one late frame changes nothing), never below 35 %. The export is not concerned.
 */
export function lowerScale(gaps: number[], scale: number): number {
  if (gaps.length > 12) gaps.splice(0, gaps.length - 12);
  if (gaps.length < 12 || scale <= 0.35) return scale;
  return [...gaps].sort((x, y) => x - y)[6] > 42 ? Math.max(0.35, +(scale * 0.8).toFixed(2)) : scale;
}

export function Preview() {
  const mv = useMediaVersion();
  const project = useStore((s) => s.project);
  const t = useStore((s) => s.ui.playhead);
  const playing = useStore((s) => s.ui.playing);
  const safe = useStore((s) => s.ui.safeZones);
  const loop = useStore((s) => s.ui.loop);
  const screenRef = useRef<HTMLDivElement>(null);
  const { w, h } = FORMATS[project.format];
  const [liveScale, setLiveScale] = useState(baseScale);
  /** definition this computer can play, found during the last playback: the next one starts there */
  const playScale = useRef(1);
  const lastFrame = useRef(0);
  const scale = playing ? liveScale : Math.max(liveScale, baseScale);
  const W = Math.round(w * scale), H = Math.round(h * scale);
  const drawMs = useRef<number[]>([]);
  const renderer = useMemo(() => createRenderer(W, H), [W, H]);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const boxRef = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ w: 0, h: 0 });
  const [fontsReady, setFontsReady] = useState(false);
  const dur = videoDuration(project);

  useEffect(() => { void loadFonts().then(() => setFontsReady(true)); }, []);
  // rare letters: their part of the fonts, as soon as the words are known
  useEffect(() => { void loadRare(project); }, [project.subtitles]); // eslint-disable-line react-hooks/exhaustive-deps
  // the coastlines and the lettering of the drawn scenes, before the playhead reaches them
  useEffect(() => { void ensureViz(project.shots).then((ok) => { if (ok) notifyMedia(); }); }, [project.shots]);
  // the cleaned voice is prepared in the background so the preview sounds like the export
  const denoise = project.mix?.denoise ?? 'auto';
  const voiceIds = [project.aroll?.mediaId, ...project.audio.filter((a) => a.kind === 'voice').map((a) => a.mediaId)].filter(Boolean).join(',');
  const voiceMode = `${denoise}:${project.mix?.voice ?? ''}:${project.mix?.voiceClean}:${project.mix?.disguise ?? ''}`;
  const castMode = project.castVoices?.on ? JSON.stringify(project.castVoices.by) + project.shots.map((s) => s.match?.heard?.voice ?? '').join() + project.audio.map((a) => (a.kind === 'voice' ? `${a.start}:${a.offset}` : '')).join() : '';
  useEffect(() => { if (voiceIds) void import('../engine/audio').then((m) => m.prepareVoices(project)); }, [voiceIds, voiceMode, castMode]); // eslint-disable-line react-hooks/exhaustive-deps
  // so are the passages where the drums stop: known only once the moments and the music are
  const dry = useMemo(() => project.shots.map((s) => s.stage?.moment?.drums ?? '').join('|') + project.audio.filter((a) => a.kind === 'music').map((a) => `${a.mediaId}${a.start}${a.offset}`).join(), [project.shots, project.audio]);
  useEffect(() => { void import('../engine/audio').then((m) => m.prepareBreaks(project)); }, [dry]); // eslint-disable-line react-hooks/exhaustive-deps
  // three.js is loaded only when the project has a 3D scene
  const needs3D = useMemo(() => wants3D(project), [project.shots]); // eslint-disable-line react-hooks/exhaustive-deps
  const [ready3D, setReady3D] = useState(has3D());
  useEffect(() => { if (needs3D && !ready3D) void ensure3D().then((m) => setReady3D(!!m)); }, [needs3D, ready3D]);
  const needsCutout = !!project.aroll && project.look?.cutout !== false && project.fx?.some((f) => f.kind !== 'callout' && f.kind !== 'cine');
  useEffect(() => {
    if (needsCutout && !segmenterReady()) void loadSegmenter().then(() => notifyMedia());
  }, [needsCutout]);

  useLayoutEffect(() => {
    const el = boxRef.current;
    if (!el) return;
    const ro = new ResizeObserver(() => {
      const k = Math.min((el.clientWidth - 24) / w, (el.clientHeight - 24) / h);
      setSize({ w: w * k, h: h * k });
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, [w, h]);

  useEffect(() => {
    const ctx = canvasRef.current?.getContext('2d', { alpha: false });
    const ar = project.aroll;
    if (ar && !playing) {
      const segs = segmentsOf(ar);
      if (segs.length) arollPlayer.seek(ar.mediaId, toSource(segs, t).src);
    }
    const face = ar ? () => arollPlayer.frame(ar.mediaId) : undefined;
    if (!ctx) return;
    // video overlays: only those on screen play
    const ovIds = new Set((project.overlays ?? []).filter((o) => o.source.kind === 'video' && t >= o.start && t < o.start + o.duration).map((o) => (o.source as { mediaId: string }).mediaId));
    overlayVideos.pauseExcept(ovIds);
    renderer.live = playing;
    renderer.draw(ctx, project, t, face, ovIds.size ? (id, src) => overlayVideos.frame(id, src, playing) : undefined);
    if (playing) {
      // keep playback fluid: the time BETWEEN frames (the browser draws after this code returns, so timing the
      // calls says nothing: 0.1 ms measured for 10 ms real)
      const now = performance.now(), a = drawMs.current;
      if (lastFrame.current) a.push(now - lastFrame.current);
      lastFrame.current = now;
      const next = lowerScale(a, liveScale);
      if (next < liveScale) { drawMs.current = []; lastFrame.current = 0; playScale.current = next; setLiveScale(next); }
    }
  }, [renderer, project, t, mv, fontsReady, playing, ready3D]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { drawMs.current = []; lastFrame.current = 0; setLiveScale(playing ? Math.min(baseScale, playScale.current) : baseScale); }, [playing]);

  // a long film keeps only part of its pages decoded: those of the shots to come are woken before their turn
  useEffect(() => {
    const tl = layoutShots(project), cur = shotAt(tl, t, !!project.aroll), i = cur ? tl.indexOf(cur) : -1, of = new Map(project.pages.map((g) => [g.id, g]));
    void wakeImages(tl.slice(Math.max(0, i), i + 4).flatMap(({ shot }) => { const g = shot.pageId ? of.get(shot.pageId) : null; return g ? [g.mediaId, ...(g.fine ? [g.fine] : [])] : []; }));
  }, [project, Math.floor(t)]); // eslint-disable-line react-hooks/exhaustive-deps

  // 2.5D layers of the shot on screen (and the next one) are prepared on the fly
  useEffect(() => {
    if (project.look?.parallax === false) return;
    const tl = layoutShots(project);
    const cur = shotAt(tl, t, !!project.aroll);
    const i = cur ? tl.indexOf(cur) : -1;
    for (const ts of [cur, tl[i + 1]]) if (ts?.shot.pageId && !ts.shot.zone && ts.shot.layout === 'full') void ensureLayers(project, ts.shot);
  }, [project, Math.floor(t)]); // eslint-disable-line react-hooks/exhaustive-deps

  // while playing, the start of the next shot is drawn once off screen a second before the cut:
  // its page is uploaded and the renderer's caches are filled, so the cut itself does not stutter
  const warmed = useRef('');
  useEffect(() => {
    if (!playing) { warmed.current = ''; return; }
    const tl = layoutShots(project);
    const nx = tl.find((x) => x.start > t && x.start - t < 1.2);
    if (!nx || warmed.current === nx.shot.id) return;
    warmed.current = nx.shot.id;
    const run = () => {
      const c = (warmCanvas ??= document.createElement('canvas'));
      if (c.width !== W || c.height !== H) { c.width = W; c.height = H; }
      const x = c.getContext('2d', { alpha: false });
      if (!x) return;
      renderer.live = true;
      try { renderer.draw(x, project, nx.start + 0.02); } catch { /* a warm-up never breaks playback */ }
    };
    const ric = (globalThis as { requestIdleCallback?: (f: () => void, o?: { timeout: number }) => number }).requestIdleCallback;
    if (ric) ric(run, { timeout: 400 }); else setTimeout(run, 0);
  }, [playing, project, Math.floor(t * 4), renderer]); // eslint-disable-line react-hooks/exhaustive-deps

  const timed = layoutShots(project);
  const idx = timed.findIndex((x) => t >= x.start && t < x.end);
  const jump = (d: number) => {
    const i = idx < 0 ? timed.length - 1 : idx;
    const tgt = timed[Math.max(0, Math.min(timed.length - 1, i + d))];
    if (tgt) seek(d < 0 && t - timed[i].start > 0.3 ? timed[i].start : tgt.start);
  };

  /** the frame on screen, at the size of the export */
  const saveFrame = () => {
    const c = Object.assign(document.createElement('canvas'), { width: w, height: h });
    const x = c.getContext('2d', { alpha: false });
    if (!x) return;
    const ar = project.aroll;
    createRenderer(w, h).draw(x, project, t, ar ? () => arollPlayer.frame(ar.mediaId) : undefined, (id, src) => overlayVideos.frame(id, src, false));
    c.toBlob((b) => { if (b) download(b, `${project.name || 'image'}-${t.toFixed(1)}s.png`); }, 'image/png');
  };
  const previewMenu = (withShot = true) => tidy([
    { label: 'Enregistrer cette image', title: 'PNG à la taille de l’export', run: saveFrame },
    ...(project.shots.length || project.aroll ? [{ label: 'Voir sur mon téléphone', title: 'Un code à scanner, la vidéo joue comme dans TikTok', run: () => setUI({ phoneOpen: true }) }] : []),
    { label: 'Affichage', items: [
      { label: 'Plein écran', run: () => void screenRef.current?.requestFullscreen?.().catch(() => {}) },
      { label: 'Lecture en boucle', checked: loop, run: () => setUI({ loop: !loop }) },
      ...(project.format === '9:16' ? [{ label: 'Zones cachées par TikTok', checked: safe, run: () => setUI({ safeZones: !safe }) }] : []),
    ] },
    '-',
    ...(idx < 0 || !withShot ? [] : shotMenu(timed[idx].shot.id)),
  ]);

  return (
    <div className="stage preview">
      <div className="preview-box" ref={boxRef}>
        <div className="screen" ref={screenRef} style={{ width: size.w, height: size.h }}>
          <canvas ref={canvasRef} width={W} height={H} onClick={() => toggle()} onContextMenu={(e) => { pause(); contextMenu(e, previewMenu(), idx < 0 ? 'Aperçu' : `Plan ${idx + 1}`); }} />
          <OverlayHandle W={FORMATS[project.format].w} H={FORMATS[project.format].h} scale={size.w / FORMATS[project.format].w} />
          <HandPen />
          {safe && project.format === '9:16' && (
            <div className="safe-zones" aria-hidden="true">
              <div className="sz top" /><div className="sz bottom" /><div className="sz right" />
            </div>
          )}
          {!project.shots.length && !project.aroll && (
            <div className="screen-empty">Importe tes planches ou ton rush face caméra, puis lance le <b>montage auto</b>.</div>
          )}
        </div>
      </div>
      <div className="transport">
        <span className="tc">{fmtTime(t, project.fps)}</span>
        <div className="transport-btns">
          <button className="icon-btn" onClick={() => jump(-1)} title="Case précédente"><SkipBack size={17} /></button>
          <button className="play-btn" onClick={() => toggle()} title="Lecture / pause (Espace)">
            {playing ? <Pause size={20} fill="currentColor" /> : <Play size={20} fill="currentColor" />}
          </button>
          <button className="icon-btn" onClick={() => jump(1)} title="Case suivante"><SkipForward size={17} /></button>
        </div>
        <span className="tc dim">{fmtTime(dur, project.fps)}</span>
        <button className={`icon-btn ${loop || safe ? 'active' : ''}`} title="Plein écran, boucle, zones cachées par TikTok, enregistrer l’image (ou clic droit sur l’image)" aria-label="Options de l’aperçu" aria-haspopup="menu"
          onClick={(e) => { pause(); buttonMenu(e, previewMenu(false)); }}><MoreHorizontal size={17} /></button>
      </div>
    </div>
  );
}
