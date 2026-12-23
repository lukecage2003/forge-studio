import { useEffect, useRef, useState } from 'react';
import { Check, Loader2, RotateCcw, Undo2, X } from 'lucide-react';
import { maskedPicture, samMask, samReady, type Gestures } from '../engine/samCut';

let count = 0;
type Drag = { x: number; y: number; x2: number; y2: number } | null;
const rectOf = (d: NonNullable<Drag>) => ({ x: Math.min(d.x, d.x2), y: Math.min(d.y, d.y2), w: Math.abs(d.x2 - d.x), h: Math.abs(d.y2 - d.y) });

/** the user shows the character: a frame around it, then clicks to add or remove (right click, Alt, or « Retirer ») */
export function HandCutout({ src, onUse, onClose }: { src: HTMLCanvasElement; onUse: (cut: HTMLCanvasElement, by: Gestures) => void; onClose: () => void }) {
  const view = useRef<HTMLCanvasElement>(null);
  const [key] = useState(() => `main-${++count}`);
  const [steps, setSteps] = useState<Gestures[]>([{ box: null, points: [] }]);
  const [cut, setCut] = useState<HTMLCanvasElement | null>(null);
  const [drag, setDrag] = useState<Drag>(null);
  const [remove, setRemove] = useState(false);
  const [state, setState] = useState<string | null>('Préparation de l’image…');
  const [error, setError] = useState('');
  const g = steps[steps.length - 1];

  useEffect(() => {
    let live = true;
    samReady(key, src, (p) => { if (live) setState(`Téléchargement du modèle : ${Math.round(p * 100)} % (62 Mo, une seule fois)`); })
      .then(() => { if (live) setState(null); }, (e) => { if (live) { setState(null); setError('Détourage à la main indisponible ici : ' + (e as Error).message); } });
    return () => { live = false; };
  }, [key, src]);

  useEffect(() => {
    let live = true;
    if (!g.box && !g.points.length) return;
    // only the last gesture counts: an older answer is dropped
    samMask(key, src, g).then((m) => { if (live) { setCut(m && maskedPicture(src, m)); setError(m ? '' : 'Rien trouvé là : encadre tout le personnage.'); } }, (e) => { if (live) setError((e as Error).message); });
    return () => { live = false; };
  }, [g, key, src]);

  useEffect(() => {
    const c = view.current; if (!c) return;
    const x = c.getContext('2d')!;
    x.globalAlpha = 1; x.drawImage(src, 0, 0);
    if (cut) { x.fillStyle = 'rgba(8,8,12,.72)'; x.fillRect(0, 0, c.width, c.height); x.drawImage(cut, 0, 0); }
    const u = Math.max(c.width, c.height) / 400;
    const b = drag ? rectOf(drag) : g.box;
    if (b) { x.strokeStyle = '#ffd400'; x.lineWidth = 2 * u; x.setLineDash([6 * u, 4 * u]); x.strokeRect(b.x * c.width, b.y * c.height, b.w * c.width, b.h * c.height); x.setLineDash([]); }
    for (const p of g.points) { x.beginPath(); x.arc(p.x * c.width, p.y * c.height, 5 * u, 0, 7); x.fillStyle = p.keep ? '#37d67a' : '#ff4d4f'; x.fill(); x.lineWidth = 1.5 * u; x.strokeStyle = '#fff'; x.stroke(); }
  });

  const at = (e: { clientX: number; clientY: number }) => { const r = view.current!.getBoundingClientRect(); const k = (v: number) => Math.max(0, Math.min(1, v)); return { x: k((e.clientX - r.left) / r.width), y: k((e.clientY - r.top) / r.height) }; };
  const push = (n: Gestures) => { setSteps((s) => [...s, n]); if (!n.box && !n.points.length) setCut(null); };
  const up = (e: React.PointerEvent) => {
    if (!drag) return;
    const r = rectOf(drag); setDrag(null);
    if (r.w > 0.03 && r.h > 0.03) { push({ box: r, points: [] }); return; }
    push({ ...g, points: [...g.points, { ...at(e), keep: !(remove || e.button === 2 || e.altKey) }] });
  };
  const back = () => { const n = steps.length > 1 ? steps.slice(0, -1) : steps; setSteps(n); const l = n[n.length - 1]; if (!l.box && !l.points.length) setCut(null); };

  return (
    <div className="hand-cut" role="group" aria-label="Détourer à la main">
      <div className="picker-head"><span>Encadre le personnage, puis clique pour ajouter ou retirer un morceau</span><button className="icon-btn sm ghost" onClick={onClose} aria-label="Fermer le détourage"><X size={14} /></button></div>
      <div className="hand-view">
        <canvas ref={view} width={src.width} height={src.height} aria-label="Image à détourer" className={state ? 'wait' : ''}
          onContextMenu={(e) => { e.preventDefault(); e.stopPropagation(); }}
          onPointerDown={(e) => { if (state) return; e.currentTarget.setPointerCapture(e.pointerId); const p = at(e); setDrag({ ...p, x2: p.x, y2: p.y }); }}
          onPointerMove={(e) => { if (drag) { const p = at(e); setDrag({ ...drag, x2: p.x, y2: p.y }); } }}
          onPointerUp={up} onPointerCancel={() => setDrag(null)} />
        {state && <div className="ts-busy"><Loader2 size={18} className="spin" /> {state}</div>}
      </div>
      {error && <p className="help" role="alert">{error}</p>}
      <div className="row-btns gap">
        <div className="seg sm" role="radiogroup" aria-label="Effet du clic">
          <button role="radio" aria-checked={!remove} className={remove ? '' : 'on'} onClick={() => setRemove(false)}>Ajouter</button>
          <button role="radio" aria-checked={remove} className={remove ? 'on' : ''} onClick={() => setRemove(true)} title="Ou clic droit sur l’image">Retirer</button>
        </div>
        <button className="btn sm ghost" disabled={steps.length < 2} onClick={back}><Undo2 size={14} /> Annuler</button>
        <button className="btn sm ghost" disabled={steps.length < 2} onClick={() => { setSteps([{ box: null, points: [] }]); setCut(null); }}><RotateCcw size={14} /> Recommencer</button>
        <button className="btn sm primary" disabled={!cut} onClick={() => cut && onUse(cut, g)}><Check size={14} /> Utiliser</button>
      </div>
    </div>
  );
}
