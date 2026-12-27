import { useEffect, useRef, useState } from 'react';
import { drawnByHand } from '../lib/handPen';
import { setUI, useStore } from '../store';

/** the pen of the preview: a frame dragged around the detail, and a hand draws on it at the word being said */
export function HandPen() {
  const pen = useStore((s) => s.ui.pen);
  const box = useRef<HTMLDivElement>(null);
  const [drag, setDrag] = useState<{ x0: number; y0: number; x1: number; y1: number } | null>(null);
  useEffect(() => {
    if (!pen) return;
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.stopPropagation(); setUI({ pen: undefined }); } };
    window.addEventListener('keydown', key, true);
    return () => window.removeEventListener('keydown', key, true);
  }, [pen]);
  if (!pen) return null;
  const at = (e: React.PointerEvent) => { const r = box.current!.getBoundingClientRect(); return { x: Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)), y: Math.min(1, Math.max(0, (e.clientY - r.top) / r.height)) }; };
  const area = drag && { x: Math.min(drag.x0, drag.x1), y: Math.min(drag.y0, drag.y1), w: Math.abs(drag.x1 - drag.x0), h: Math.abs(drag.y1 - drag.y0) };
  return (
    <div className="hand-pen" ref={box} role="application" aria-label="Dessiner sur l’image"
      onPointerDown={(e) => { if (e.button) return; e.currentTarget.setPointerCapture(e.pointerId); const q = at(e); setDrag({ x0: q.x, y0: q.y, x1: q.x, y1: q.y }); }}
      onPointerMove={(e) => { if (drag) { const q = at(e); setDrag({ ...drag, x1: q.x, y1: q.y }); } }}
      onPointerUp={() => { setDrag(null); if (area && drawnByHand(pen, area)) setUI({ pen: undefined }); }}
      onContextMenu={(e) => { e.preventDefault(); setUI({ pen: undefined }); }}>
      {area && <span className={`hand-box ${pen === 'loupe' || pen === 'flotte' || pen === 'coup' || pen === 'passe' || pen === 'lumiere' ? 'cercle' : pen}`} style={{ left: `${area.x * 100}%`, top: `${area.y * 100}%`, width: `${area.w * 100}%`, height: `${area.h * 100}%` }} />}
      {!drag && <span className="hand-hint">{pen === 'trait' ? 'Encadre les mots à souligner' : pen === 'loupe' ? 'Encadre le détail caché' : pen === 'flotte' ? 'Touche ce qui doit flotter : cape, écharpe, mèche' : pen === 'coup' ? 'Touche le poing ou l’arme' : pen === 'passe' ? 'Touche ce qui traverse la case : vaisseau, tir, oiseau' : pen === 'lumiere' ? 'Touche l’endroit d’où vient la lumière' : 'Encadre le détail à montrer'} · Échap pour arrêter</span>}
    </div>
  );
}
