import { useEffect, useMemo, useRef, useState } from 'react';
import { Clapperboard, Pause, Play, X } from 'lucide-react';
import { getState, setUI, update } from '../store';
import { adviseTakes, handSet, makeTake, mixTakes, partsOf, TAKE_IDS, TAKES, type TakeId } from '../engine/cuts';
import { startPreviewAudio, stopPreviewAudio } from '../engine/audio';
import { createRenderer } from '../engine/render';
import { ensureLayers } from '../engine/layers';
import { layoutShots } from '../engine/timeline';
import { noteTakes, takesTaste } from '../lib/takes';
import { audioCtx, onMediaChange } from '../engine/media';
import { FORMATS } from '../types';
import { fmtTime } from '../lib/util';
import { toast } from './Toast';

/** the same story edited three ways, side by side: each part comes from the one that tells it best */
export function TakesModal() {
  // made once from the edit as it was when the window opened: nothing changes underneath while comparing
  const [src] = useState(() => getState().project);
  const parts = useMemo(() => partsOf(src), [src]);
  const takes = useMemo(() => Object.fromEntries(TAKE_IDS.map((id) => [id, makeTake(src, id)])) as Record<TakeId, ReturnType<typeof makeTake>>, [src]);
  const advised = useMemo(() => adviseTakes(src, takesTaste(src.id)), [src]);
  const [pick, setPick] = useState<TakeId[]>(() => (src.takes?.pick.length === parts.length ? src.takes.pick : advised));
  const [cur, setCur] = useState(0);
  const [playing, setPlaying] = useState(false);
  const canvases = useRef<Partial<Record<TakeId, HTMLCanvasElement | null>>>({});
  const f = FORMATS[src.format], W = 270, H = Math.round((W * f.h) / f.w), part = parts[cur];
  const close = () => setUI({ takesOpen: false });

  useEffect(() => {
    if (!part) return;
    const draw = TAKE_IDS.map((id) => ({ id, r: createRenderer(W, H) }));
    const paint = (t: number, only?: TakeId) => { for (const d of draw) if (!only || d.id === only) { const x = canvases.current[d.id]?.getContext('2d'); if (x) d.r.draw(x, takes[d.id], t); } };
    for (const d of draw) for (const t of layoutShots(takes[d.id])) if (t.end > part.s && t.start < part.e && t.shot.relief) void ensureLayers(takes[d.id], t.shot);
    const still = part.s + Math.min(1.2, (part.e - part.s) / 2);
    if (!playing) {
      paint(still);
      // drawings and outlines that arrive a moment later
      const off = onMediaChange(() => paint(still));
      return () => { off(); };
    }
    const at = startPreviewAudio(takes[pick[cur]], part.s), ctx = audioCtx();
    let raf = 0, turn = 0, slow = false, last = performance.now();
    const loop = () => {
      const t = part.s + Math.max(0, ctx.currentTime - at);
      if (t >= part.e) { setPlaying(false); return; }
      // on a slow computer the three pictures take turns: the voice never waits for them
      if (slow) paint(t, TAKE_IDS[turn++ % 3]); else paint(t);
      const now = performance.now(); if (now - last > 70) slow = true; last = now;
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => { cancelAnimationFrame(raf); stopPreviewAudio(); };
  }, [cur, playing, takes, part, W, H]); // eslint-disable-line react-hooks/exhaustive-deps

  const choose = (i: number, id: TakeId) => setPick((l) => l.map((x, k) => (k === i ? id : x)));
  const apply = () => {
    const x = mixTakes(takes, parts, pick);
    noteTakes(src.id, pick, advised);
    // an analysis that ended while the window was open keeps its result
    update((p) => ({ ...x, pages: p.pages }));
    const n = new Set(pick).size;
    toast(n > 1 ? `Montage assemblé avec ${n} versions (Ctrl+Z pour revenir).` : `Version « ${TAKES[pick[0]].label} » appliquée (Ctrl+Z pour revenir).`);
    close();
  };
  if (!part) return null;
  return (
    <div className="modal-back" onClick={close}>
      <div className="modal takes-modal" role="dialog" aria-label="Trois versions" onClick={(e) => e.stopPropagation()}>
        <div className="modal-head">
          <div className="modal-title"><span className="modal-ico"><Clapperboard size={18} /></span><div><h2>Trois versions</h2><p>Même voix, mêmes cases. Clique sur l’image que tu préfères pour chaque passage : Forge retient tes goûts pour la suite.</p></div></div>
          <button className="icon-btn ghost" onClick={close} aria-label="Fermer"><X size={16} /></button>
        </div>
        <div className="takes-row" role="radiogroup" aria-label={`Passage ${cur + 1}`}>
          {TAKE_IDS.map((id) => (
            <button key={id} role="radio" aria-checked={pick[cur] === id} className={`take${pick[cur] === id ? ' on' : ''}`} title={TAKES[id].hint} onClick={() => choose(cur, id)}>
              <canvas ref={(c) => { canvases.current[id] = c; }} width={W} height={H} />
              <b>{TAKES[id].label}</b>{advised[cur] === id && <small>conseillée ici</small>}
            </button>
          ))}
        </div>
        <div className="takes-say">
          <button className="icon-btn" onClick={() => setPlaying((v) => !v)} aria-label={playing ? 'Pause' : 'Lire le passage'}>{playing ? <Pause size={16} /> : <Play size={16} />}</button>
          <p>« {part.text} »{handSet(src, part) && <small> Tu as réglé ce passage à la main : il reste le même dans les trois versions.</small>}</p>
        </div>
        <div className="takes-parts" role="tablist" aria-label="Passages">
          {parts.map((q, i) => (
            <button key={q.s} role="tab" aria-selected={i === cur} className={`tk-${pick[i]}${i === cur ? ' on' : ''}`} style={{ flexGrow: q.e - q.s }} title={`${fmtTime(q.s)} · ${TAKES[pick[i]].label}`} onClick={() => { setPlaying(false); setCur(i); }}>{TAKES[pick[i]].label}</button>
          ))}
        </div>
        <div className="modal-foot">
          <button className="btn ghost sm" disabled={pick.every((t) => t === pick[cur])} onClick={() => setPick(parts.map(() => pick[cur]))}>« {TAKES[pick[cur]].label} » partout</button>
          <button className="btn primary" onClick={apply}>Garder ce montage</button>
        </div>
      </div>
    </div>
  );
}
