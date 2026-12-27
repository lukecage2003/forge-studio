import { gripValues, setTimelineHeight } from '../lib/panes';
import { useEffect, useRef, useState } from 'react';
import { useChannel } from '../lib/channel';
import { Film, Type, Music2, AudioLines, Volume2, ChevronDown, Maximize2, ScanFace, Sparkles, Layers } from 'lucide-react';
import { EnergyLine } from './EnergyLine';
import { FX_LABEL } from './FxDiagram';
import { patchFx, patchOverlay, OVERLAY_TRACKS } from '../actions';
import type { AudioClip, AudioKind, Project, Rect, Shot } from '../types';
import { getState, setUI, update, useStore } from '../store';
import { layoutShots, rollCut, segmentsOf, videoDuration, voiceWordTimes } from '../engine/timeline';
import { getImage } from '../engine/media';
import { peaks } from '../engine/audio';
import { marksOf, withoutMark } from '../engine/marks';
import { seek } from '../engine/transport';
import { useMediaVersion } from '../lib/hooks';
import { moveShot, replacePanel } from '../actions';
import { buttonMenu, contextMenu } from '../lib/menu';
import { audioMenu, fxMenu, overlayMenu, selectionMenu, shotMenu, timelineMenu } from '../lib/menus';
import { PANEL_MIME } from '../engine/panelEdit';
import { clamp, fmtShort, fmtTime } from '../lib/util';
import { MANY, useVisible } from '../lib/visible';

const LANES: { kind: 'face' | 'video' | 'overlay' | 'text' | 'fx' | AudioKind; label: string; icon: React.ReactNode }[] = [
  { kind: 'face', label: 'Visage', icon: <ScanFace size={14} /> },
  { kind: 'video', label: 'Cases', icon: <Film size={14} /> },
  { kind: 'overlay', label: 'Calques', icon: <Layers size={14} /> },
  { kind: 'text', label: 'Texte', icon: <Type size={14} /> },
  { kind: 'fx', label: 'Effets', icon: <Sparkles size={14} /> },
  { kind: 'voice', label: 'Voix', icon: <AudioLines size={14} /> },
  { kind: 'music', label: 'Musique', icon: <Music2 size={14} /> },
  { kind: 'sfx', label: 'Bruitages', icon: <Volume2 size={14} /> },
];

export function Timeline() {
  useMediaVersion();
  const project = useStore((s) => s.project);
  const showFace = !useChannel().faceless || !!project.aroll;
  const pps = useStore((s) => s.ui.pxPerSec);
  const sel = useStore((s) => s.ui.selection);
  const scrollRef = useRef<HTMLDivElement>(null);
  const [drop, setDrop] = useState<number | null>(null);
  const [hover, setHover] = useState<number | null>(null);

  const timed = layoutShots(project);
  const overlay = !!project.aroll;
  const segs = segmentsOf(project.aroll);
  const vdur = videoDuration(project);
  const adur = project.audio.reduce((m, c) => Math.max(m, c.start + c.duration), 0);
  const total = Math.max(vdur, adur, 10) + 4;
  const width = total * pps;
  // a long video: only what is near the screen is drawn, and the zoom goes far enough to see it whole
  const [va, vb] = useVisible(scrollRef, timed.length > MANY || project.subtitles.length > MANY * 2, pps), near = (s: number, e: number) => e >= va && s <= vb;
  const low = Math.min(8, 1000 / total);

  const xToT = (clientX: number) => {
    const el = scrollRef.current!;
    const r = el.getBoundingClientRect();
    return (clientX - r.left + el.scrollLeft) / pps;
  };

  const scrub = (e: React.PointerEvent) => {
    if (e.button !== 0) return;
    (e.currentTarget as Element).setPointerCapture(e.pointerId);
    seek(xToT(e.clientX));
    const mv = (ev: PointerEvent) => seek(xToT(ev.clientX));
    const up = () => { window.removeEventListener('pointermove', mv); window.removeEventListener('pointerup', up); };
    window.addEventListener('pointermove', mv);
    window.addEventListener('pointerup', up);
  };

  const fitAll = () => {
    const el = scrollRef.current;
    if (el) setUI({ pxPerSec: clamp((el.clientWidth - 40) / Math.max(vdur, adur, 5), low, 400) });
  };

  /* -------- shot drag: reorder / resize */
  const startShotDrag = (e: React.PointerEvent, s: Shot, index: number, mode: 'move' | 'resize') => {
    e.stopPropagation();
    if (e.button !== 0) return;
    setUI({ selection: { kind: 'shot', id: s.id }, activePageId: s.pageId ?? getState().ui.activePageId });
    const x0 = e.clientX, d0 = s.duration, s0 = s.start ?? 0;
    // the next shot's length when the drag started (a roll changes it, a plain resize puts it back)
    const nextShot = getState().project.shots[getState().project.shots.findIndex((x) => x.id === s.id) + 1];
    const nextId = nextShot?.id, nextD0 = nextShot?.duration;
    let moved = false;
    let target = index;
    const mv = (ev: PointerEvent) => {
      const dx = ev.clientX - x0;
      if (mode === 'resize') {
        // the cut snaps to the start of a spoken word, a shot cut or the playhead (Maj: free)
        const st0 = timed.find((x) => x.shot.id === s.id)?.start ?? 0;
        let end = st0 + clamp(d0 + dx / pps, 0.4, 30);
        if (!ev.shiftKey) {
          const pr = getState().project;
          const pts = [...voiceWordTimes(pr).map((w) => w - 0.04), getState().ui.playhead, ...segs.map((g) => g.t)];
          let best = 8 / pps;
          for (const q of pts) if (Math.abs(q - end) < best && q - st0 >= 0.4) { best = Math.abs(q - end); end = q; }
        }
        const dur = Math.round((end - st0) * project.fps) / project.fps;
        if (ev.altKey && !overlay) {
          // roll: the next shot gives or takes the time, every later cut stays on the voice
          update((p) => { const i = p.shots.findIndex((x) => x.id === s.id); const base = p.shots.map((x) => (x.id === s.id ? { ...x, duration: d0 } : x)); const nx = p.shots[i + 1]; const restored = nx ? base.map((x, k) => (k === i + 1 ? { ...x, duration: nextD0 ?? x.duration } : x)) : base; return { ...p, shots: rollCut(restored, i, dur - d0) }; }, 'tl-dur-' + s.id);
        } else {
          update((p) => ({ ...p, shots: p.shots.map((x) => (x.id === s.id ? { ...x, duration: dur } : nextD0 != null && x.id === nextId ? { ...x, duration: nextD0 } : x)) }), 'tl-dur-' + s.id);
        }
        return;
      }
      if (!moved && Math.abs(dx) < 5) return;
      moved = true;
      if (overlay) {
        let st = Math.max(0, s0 + dx / pps);
        const pts = [0, getState().ui.playhead, ...segs.map((g) => g.t), ...layoutShots(getState().project).filter((x) => x.shot.id !== s.id).flatMap((x) => [x.start, x.end])];
        for (const p of pts) {
          if (Math.abs(p - st) * pps < 7) { st = p; break; }
          if (Math.abs(p - (st + s.duration)) * pps < 7) { st = p - s.duration; break; }
        }
        update((p) => ({ ...p, shots: p.shots.map((x) => (x.id === s.id ? { ...x, start: Math.round(st * project.fps) / project.fps } : x)) }), 'tl-start-' + s.id);
        return;
      }
      const t = xToT(ev.clientX);
      const tl = layoutShots(getState().project);
      target = tl.findIndex((ts) => t < ts.start + ts.shot.duration / 2);
      if (target < 0) target = tl.length;
      setDrop(target);
    };
    const up = () => {
      window.removeEventListener('pointermove', mv);
      window.removeEventListener('pointerup', up);
      setDrop(null);
      if (mode === 'move') {
        if (!overlay && moved && target !== index && target !== index + 1) moveShot(index, target);
        else if (!moved) seek((timed.find((x) => x.shot.id === s.id)?.start ?? 0) + 0.001);
      }
    };
    window.addEventListener('pointermove', mv);
    window.addEventListener('pointerup', up);
  };

  /* -------- audio drag: move / trim */
  // shot cuts, the playhead, the rush cuts, and the edges of overlays, effects and sounds
  const snapPoints = () => { const pr = getState().project; return [0, getState().ui.playhead, ...segs.map((g) => g.t), ...layoutShots(pr).flatMap((t) => [t.start, t.end]), ...(pr.overlays ?? []).flatMap((o) => [o.start, o.start + o.duration]), ...pr.fx.flatMap((f) => [f.start, f.start + f.duration]), ...pr.audio.flatMap((c) => [c.start, c.start + c.duration])]; };
  const snap = (t: number) => {
    for (const p of snapPoints()) if (Math.abs(p - t) * pps < 7) return p;
    return t;
  };
  const startClipDrag = (e: React.PointerEvent, c: AudioClip, mode: 'move' | 'l' | 'r') => {
    e.stopPropagation();
    if (e.button !== 0) return;
    setUI({ selection: { kind: 'audio', id: c.id } });
    const x0 = e.clientX;
    const mv = (ev: PointerEvent) => {
      const dt = (ev.clientX - x0) / pps;
      let patch: Partial<AudioClip>;
      if (mode === 'move') {
        patch = { start: Math.max(0, snap(c.start + dt)) };
        const endSnap = snap(c.start + dt + c.duration);
        if (endSnap !== c.start + dt + c.duration) patch.start = Math.max(0, endSnap - c.duration);
      } else if (mode === 'r') {
        const end = snap(c.start + c.duration + dt);
        patch = { duration: clamp(end - c.start, 0.1, c.sourceDuration - c.offset) };
      } else {
        const ns = clamp(snap(c.start + dt), c.start - c.offset, c.start + c.duration - 0.1);
        const d = ns - c.start;
        patch = { start: Math.max(0, ns), offset: c.offset + d, duration: c.duration - d };
      }
      update((p) => ({ ...p, audio: p.audio.map((x) => (x.id === c.id ? { ...x, ...patch } : x)) }), `tl-a-${mode}-${c.id}`);
    };
    const up = () => { window.removeEventListener('pointermove', mv); window.removeEventListener('pointerup', up); };
    window.addEventListener('pointermove', mv);
    window.addEventListener('pointerup', up);
  };

  // ruler ticks
  // nothing to lay out yet: only its bar, the room goes to the welcome screen
  const nothing = !project.pages.length && !project.shots.length && !project.audio.length && !project.aroll;
  const grip = (e: React.PointerEvent) => {
    if (e.button !== 0) return;
    e.preventDefault();
    const el = e.currentTarget as HTMLElement, y0 = e.clientY, h0 = el.parentElement!.offsetHeight;
    el.setPointerCapture(e.pointerId);
    let h = 0;
    const mv = (ev: PointerEvent) => { h = h0 + y0 - ev.clientY; setTimelineHeight(h, false); };
    const up = () => { el.removeEventListener('pointermove', mv); el.removeEventListener('pointerup', up); el.removeEventListener('pointercancel', up); if (h) setTimelineHeight(h); };
    el.addEventListener('pointermove', mv); el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up);
  };
  // a lane with nothing on it is not shown: « Ajouter » and the right click bring it back with its first element
  const bare = (k: string) => (k === 'overlay' ? !project.overlays?.length : k === 'text' ? !project.subtitles.length && !project.shots.some((x) => x.caption.text.trim())
    : k === 'fx' ? !project.fx?.length : k === 'voice' || k === 'music' || k === 'sfx' ? !project.audio.some((c) => c.kind === k) : false) ? ' bare' : '';
  const step = pps > 120 ? 0.5 : pps > 50 ? 1 : pps > 20 ? 5 : pps > 4 ? 10 : pps > 1 ? 60 : 300;
  const ticks: number[] = [], notes = marksOf(project);
  for (let t = Math.max(0, Math.ceil(va / step) * step); t <= Math.min(total, vb); t += step) ticks.push(t);

  return (
    <section className={`timeline ${nothing ? 'nothing' : ''}`} aria-label="Timeline">
      {!nothing && <div className="tl-grip" role="separator" aria-orientation="horizontal" aria-label="Hauteur de la timeline" {...gripValues()} tabIndex={0} title="Tire pour changer la hauteur de la timeline · double clic : taille d’origine"
        onPointerDown={grip} onDoubleClick={() => setTimelineHeight(null)}
        onKeyDown={(e) => { const d = e.key === 'ArrowUp' ? 24 : e.key === 'ArrowDown' ? -24 : 0; if (d) { e.preventDefault(); e.stopPropagation(); setTimelineHeight(e.currentTarget.parentElement!.offsetHeight + d); } }} />}
      <div className="tl-toolbar">
        <span className="tl-title">Timeline</span>
        <span className="tl-meta">{project.shots.length} plans · {fmtShort(vdur)}</span>
        <div className="toolbar-spacer" />
        {sel && sel.kind !== 'aroll' && <button className="btn ghost sm menu-btn" aria-haspopup="menu" title="Ce que tu peux faire de l’élément choisi (ou clic droit dessus)" onClick={(e) => buttonMenu(e, selectionMenu())}>Actions <ChevronDown size={13} /></button>}
        <input className="zoom-range" type="range" min={low} max={400} step={low < 8 ? 'any' : 1} value={pps}
          style={{ ['--p' as string]: ((pps - low) / (400 - low)) * 100 + '%' }}
          onChange={(e) => setUI({ pxPerSec: +e.target.value })} aria-label="Zoom timeline" />
        <button className="icon-btn sm" onClick={fitAll} title="Tout afficher"><Maximize2 size={15} /></button>
      </div>
      <div className="tl-body">
        <div className="tl-labels">
          <div className="tl-ruler-spacer" />
          {LANES.filter((l) => l.kind !== 'face' || showFace).map((l) => (
            <div key={l.kind} className={`tl-label lane-${l.kind}${bare(l.kind)}`}>{l.icon}<span>{l.label}</span></div>
          ))}
        </div>
        <div className="tl-scroll" ref={scrollRef}>
          <div className="tl-inner" style={{ width }} onContextMenu={(e) => { const t = Math.max(0, xToT(e.clientX)); contextMenu(e, timelineMenu(t, fitAll), fmtTime(t, project.fps)); }}>
            <div className="tl-ruler" onPointerDown={scrub} onPointerMove={(e) => setHover(xToT(e.clientX))} onPointerLeave={() => setHover(null)}>
              {hover != null && <div className="tl-hover" style={{ left: hover * pps }}><span>{fmtTime(hover, project.fps)}</span></div>}
              {project.staging && <EnergyLine project={project} pps={pps} width={width} scroller={scrollRef} onGo={(t) => seek(t + 0.001)} />}
              {notes.map(({ mark, t }) => (
                <button key={mark.id} className="tl-mark" style={{ left: t * pps }} title={`À revoir (${fmtShort(t)}) : clique pour y aller, clic droit pour l’enlever`} aria-label={`À revoir à ${fmtShort(t)}`}
                  onPointerDown={(e) => e.stopPropagation()} onClick={() => seek(t)} onContextMenu={(e) => { e.preventDefault(); e.stopPropagation(); update((p) => withoutMark(p, mark.id)); }} />
              ))}
              {ticks.map((t) => (
                <div key={t} className={`tick ${t % (step * 2) === 0 ? 'major' : ''}`} style={{ left: t * pps }}>
                  {t % (step * 2) === 0 && <span>{t < 60 ? `${t}s` : `${Math.floor(t / 60)}:${String(Math.round(t % 60)).padStart(2, '0')}`}</span>}
                </div>
              ))}
            </div>

            {/* face-cam lane (hidden on a faceless channel while the project has no face-cam rush) */}
            {showFace && <div className="tl-lane lane-face" onPointerDown={() => setUI({ selection: project.aroll ? { kind: 'aroll' } : null })}>
              {segs.map((g, i) => near(g.t, g.t + g.e - g.s) && (
                <div key={i} className={`face-seg ${sel?.kind === 'aroll' ? 'on' : ''} ${i % 2 ? 'odd' : ''}`} style={{ left: g.t * pps, width: Math.max(1, (g.e - g.s) * pps) }} />
              ))}
              {!project.aroll && <div className="lane-empty">Ton rush face caméra (onglet Rush)</div>}
            </div>}

            {/* video lane */}
            <div className="tl-lane lane-video" onPointerDown={() => setUI({ selection: null })}>
              {timed.map(({ shot, start, end, index }, ti) => near(start, end) && (
                <ShotBlock key={shot.id} shot={shot} project={project} left={start * pps} width={shot.duration * pps}
                  on={sel?.kind === 'shot' && sel.id === shot.id} index={overlay ? ti : index}
                  onMove={(e) => startShotDrag(e, shot, index, 'move')} onResize={(e) => startShotDrag(e, shot, index, 'resize')} />
              ))}
              {drop != null && <div className="drop-line" style={{ left: (timed[drop]?.start ?? vdur) * pps }} />}
              {!timed.length && <div className="lane-empty">Les cases apparaîtront ici</div>}
            </div>

            {/* overlay tracks: three stacked rows, higher track on top of the picture */}
            <div className={`tl-lane lane-overlay${bare('overlay')}`}>
              {(project.overlays ?? []).map((o) => near(o.start, o.start + o.duration) && (
                <div key={o.id} className={`ov-chip k-${o.source.kind} ${sel?.kind === 'overlay' && sel.id === o.id ? 'on' : ''}`}
                  style={{ left: o.start * pps, width: Math.max(6, o.duration * pps), top: `${((OVERLAY_TRACKS - o.track) / OVERLAY_TRACKS) * 100}%`, height: `${100 / OVERLAY_TRACKS}%` }}
                  title={`Piste ${o.track} · ${o.source.kind === 'panel' ? 'case' : o.source.kind === 'image' ? 'image' : 'vidéo'} · ${o.duration.toFixed(1)} s`}
                  onContextMenu={(e) => contextMenu(e, overlayMenu(o.id), 'Calque')}
                  onPointerDown={(e) => {
                    e.stopPropagation();
                    if (e.button !== 0) return;
                    setUI({ selection: { kind: 'overlay', id: o.id } });
                    const x0 = e.clientX, s0 = o.start, d0 = o.duration;
                    const edge = (e.target as HTMLElement).classList.contains('trim');
                    // a video overlay can't last longer than what is left of its file
                    const maxD = o.source.kind === 'video' ? o.source.sourceDuration - o.source.offset : 600;
                    const mv = (ev: PointerEvent) => {
                      const dt = (ev.clientX - x0) / pps;
                      if (edge) patchOverlay(o.id, { duration: clamp(d0 + dt, 0.3, maxD) }, 'ovd' + o.id);
                      else patchOverlay(o.id, { start: Math.max(0, snap(s0 + dt)) }, 'ovs' + o.id);
                    };
                    const up = () => { window.removeEventListener('pointermove', mv); window.removeEventListener('pointerup', up); };
                    window.addEventListener('pointermove', mv);
                    window.addEventListener('pointerup', up);
                  }}>
                  <OverlayThumb o={o} />
                  <span>{o.source.kind === 'panel' ? 'Case' : o.source.name ?? (o.source.kind === 'image' ? 'Image' : 'Vidéo')}</span>
                  <div className="trim r" />
                </div>
              ))}
            </div>

            {/* text lane */}
            <div className={`tl-lane lane-text${bare('text')}`}>
              {project.subtitles.map((sb, i) => near(sb.s, sb.e) && (
                <div key={'sub' + i} className="cap-chip sub" style={{ left: sb.s * pps + 1, width: Math.max(4, (sb.e - sb.s) * pps - 2) }} title={sb.text}>{sb.text}</div>
              ))}
              {timed.filter((t) => near(t.start, t.end) && t.shot.caption.text.trim()).map(({ shot, start }) => (
                <div key={shot.id} className={`cap-chip ${sel?.kind === 'shot' && sel.id === shot.id ? 'on' : ''}`}
                  style={{ left: start * pps + 1, width: shot.duration * pps - 2 }}
                  onContextMenu={(e) => contextMenu(e, shotMenu(shot.id), 'Plan')}
                  onPointerDown={(e) => { e.stopPropagation(); setUI({ selection: { kind: 'shot', id: shot.id } }); }}>
                  {shot.caption.text}
                </div>
              ))}
            </div>

            {/* effects lane */}
            <div className={`tl-lane lane-fx${bare('fx')}`}>
              {(project.fx ?? []).map((f) => near(f.start, f.start + f.duration) && (
                <div key={f.id} className={`fx-chip ${sel?.kind === 'fx' && sel.id === f.id ? 'on' : ''}`}
                  style={{ left: f.start * pps, width: Math.max(6, f.duration * pps) }}
                  onContextMenu={(e) => contextMenu(e, fxMenu(f.id), f.text || FX_LABEL[f.kind])}
                  onPointerDown={(e) => {
                    e.stopPropagation();
                    if (e.button !== 0) return;
                    setUI({ selection: { kind: 'fx', id: f.id } });
                    const x0 = e.clientX, s0 = f.start, d0 = f.duration;
                    const edge = (e.target as HTMLElement).classList.contains('trim');
                    const mv = (ev: PointerEvent) => {
                      const dt = (ev.clientX - x0) / pps;
                      if (edge) patchFx(f.id, { duration: Math.max(0.3, d0 + dt) }, 'fxd' + f.id);
                      else patchFx(f.id, { start: Math.max(0, snap(s0 + dt)) }, 'fxs' + f.id);
                    };
                    const up = () => { window.removeEventListener('pointermove', mv); window.removeEventListener('pointerup', up); };
                    window.addEventListener('pointermove', mv);
                    window.addEventListener('pointerup', up);
                  }}>
                  <span>{f.text || FX_LABEL[f.kind]}</span>
                  <div className="trim r" />
                </div>
              ))}
            </div>

            {(['voice', 'music', 'sfx'] as AudioKind[]).map((k) => (
              <div key={k} className={`tl-lane lane-${k}${bare(k)}`}>
                {project.audio.filter((c) => c.kind === k && near(c.start, c.start + c.duration)).map((c) => (
                  <ClipBlock key={c.id} clip={c} pps={pps} seen={[va, vb]} on={sel?.kind === 'audio' && sel.id === c.id}
                    onDown={(e, m) => startClipDrag(e, c, m)} />
                ))}
              </div>
            ))}

            <Playhead pps={pps} scroll={scrollRef} />
          </div>
        </div>
      </div>
    </section>
  );
}

/** the playhead alone follows every frame: the shots, subtitles and sounds are not drawn again while it plays */
function Playhead({ pps, scroll }: { pps: number; scroll: React.RefObject<HTMLDivElement | null> }) {
  const playhead = useStore((s) => s.ui.playhead);
  const playing = useStore((s) => s.ui.playing);
  useEffect(() => {
    const el = scroll.current;
    if (!el || !playing) return;
    const x = playhead * pps;
    if (x > el.scrollLeft + el.clientWidth - 80 || x < el.scrollLeft) el.scrollLeft = x - 120;
  }, [playhead, playing, pps, scroll]);
  return <div className="tl-playhead" style={{ transform: `translateX(${playhead * pps}px)` }}><span /></div>;
}

function ShotBlock({ shot, project, left, width, on, index, onMove, onResize }: {
  shot: Shot; project: Project; left: number; width: number; on: boolean; index: number;
  onMove: (e: React.PointerEvent) => void; onResize: (e: React.PointerEvent) => void;
}) {
  const [over, setOver] = useState(false);
  const page = project.pages.find((p) => p.id === shot.pageId);
  // the whole hour on the screen: a shot is a few pixels wide, its colour is enough
  const a = width > 5 ? page && getImage(page.mediaId) : undefined;
  const H = 52;
  let tiles: React.ReactNode = null;
  if (page && a) {
    const k = H / shot.rect.h;
    const tw = Math.max(8, shot.rect.w * k);
    const style: React.CSSProperties = {
      width: tw, height: H,
      backgroundImage: `url(${a.thumb ?? a.url})`,
      backgroundSize: `${page.width * k}px ${page.height * k}px`,
      backgroundPosition: `${-shot.rect.x * k}px ${-shot.rect.y * k}px`,
      backgroundRepeat: 'no-repeat',
    };
    const n = Math.min(40, Math.ceil(width / tw));
    tiles = Array.from({ length: n }, (_, i) => <div key={i} className="film-tile" style={style} />);
  }
  return (
    <div className={`shot-block ${on ? 'on' : ''} ${page ? '' : 'title'} ${over ? 'drop-over' : ''}`} style={{ left, width }} onPointerDown={onMove}
      onContextMenu={(e) => contextMenu(e, shotMenu(shot.id), `Plan ${index + 1}`)}
      onDragOver={(e) => { if (e.dataTransfer.types.includes(PANEL_MIME)) { e.preventDefault(); e.dataTransfer.dropEffect = 'copy'; setOver(true); } }}
      onDragLeave={() => setOver(false)}
      onDrop={(e) => { setOver(false); const d = e.dataTransfer.getData(PANEL_MIME); if (!d) return; e.preventDefault(); try { const v = JSON.parse(d) as { pageId: string; rect: Rect }; replacePanel(shot.id, v.pageId, v.rect); } catch { /* not a panel */ } }}>
      <div className="shot-film">{tiles}{!page && <span className="title-label">{shot.diagram ? `Schéma · ${shot.diagram.title}` : shot.caption.text || 'Titre'}</span>}</div>
      <span className="shot-idx">{index + 1}</span>
      {width > 54 && <span className="shot-dur">{shot.duration.toFixed(1)}s</span>}
      {index > 0 && shot.transition !== 'cut' && <span className="tr-mark" title={`Transition : ${shot.transition}`} />}
      {shot.match && shot.match.conf < 0.5 && <span className="review-dot" title={`À vérifier : « ${shot.match.sentence} »`} />}
      <div className="resize-h" onPointerDown={onResize} title="Glisser pour changer la durée (s’aimante au début des mots de la voix ; Maj : libre ; Alt : déplace seulement la coupe, la suite reste calée sur la voix)" />
    </div>
  );
}

function ClipBlock({ clip, pps, seen, on, onDown }: {
  clip: AudioClip; pps: number; seen: [number, number]; on: boolean; onDown: (e: React.PointerEvent, m: 'move' | 'l' | 'r') => void;
}) {
  const ref = useRef<HTMLCanvasElement>(null);
  const w = Math.max(4, clip.duration * pps);
  // a take of an hour: its waveform is drawn near the screen only, as sharp as the one of a short take
  const from = w > 4000 && Number.isFinite(seen[0]) ? clamp((seen[0] - clip.start) * pps, 0, w) : 0, wide = w > 4000 && Number.isFinite(seen[1]) ? clamp((seen[1] - clip.start) * pps, from + 1, w) - from : w;
  useEffect(() => {
    const c = ref.current;
    if (!c) return;
    const pk = peaks(clip.mediaId);
    const cw = Math.min(4000, Math.round(wide));
    c.width = cw;
    c.height = 36;
    const x = c.getContext('2d')!;
    x.clearRect(0, 0, cw, 36);
    if (!pk) return;
    x.fillStyle = 'currentColor';
    const style = getComputedStyle(c);
    x.fillStyle = style.color;
    for (let i = 0; i < cw; i += 2) {
      const tt = clip.offset + ((from + (i / cw) * wide) / w) * clip.duration;
      const v = pk[Math.min(pk.length - 1, Math.floor((tt / clip.sourceDuration) * pk.length))] ?? 0;
      const hh = Math.max(1, v * 34);
      x.fillRect(i, 18 - hh / 2, 1.4, hh);
    }
  }, [clip.mediaId, clip.offset, clip.duration, clip.sourceDuration, w, from, wide]);
  return (
    <div className={`clip-block k-${clip.kind} ${on ? 'on' : ''}`} style={{ left: clip.start * pps, width: w }} onPointerDown={(e) => onDown(e, 'move')}
      onContextMenu={(e) => contextMenu(e, audioMenu(clip.id), clip.name)}>
      <canvas ref={ref} className="wave" style={wide < w ? { left: from, right: 'auto', width: wide } : undefined} />
      <span className="clip-name">{clip.name}</span>
      <div className="trim l" onPointerDown={(e) => onDown(e, 'l')} />
      <div className="trim r" onPointerDown={(e) => onDown(e, 'r')} />
    </div>
  );
}

/** the picture of an overlay, small, in its timeline block (a video shows its name only) */
function OverlayThumb({ o }: { o: import('../types').Overlay }) {
  const pages = useStore((s) => s.project.pages);
  if (o.source.kind === 'video') return null;
  if (o.source.kind === 'image') { const a = getImage(o.source.mediaId); return a ? <i className="ov-thumb" style={{ backgroundImage: `url(${a.url})`, backgroundSize: 'cover' }} /> : null; }
  const src = o.source;
  const pg = pages.find((p) => p.id === src.pageId); const a = pg && getImage(pg.mediaId);
  if (!a) return null;
  const k = 12 / Math.max(1, src.rect.h);
  return <i className="ov-thumb" style={{ backgroundImage: `url(${a.url})`, backgroundSize: `${a.width * k}px ${a.height * k}px`, backgroundPosition: `${-src.rect.x * k}px ${-src.rect.y * k}px`, width: Math.max(8, Math.min(28, src.rect.w * k)) }} />;
}
