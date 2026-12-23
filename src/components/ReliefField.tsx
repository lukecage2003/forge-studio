import { useState } from 'react';
import { HandCutout } from './HandCutout';
import { getImage } from '../engine/media';
import { panelOf } from '../engine/relief';
import { update, useStore } from '../store';
import { FORMATS, type Shot } from '../types';

/** the figure standing out of its panel while the camera travels in the page: on, off, how much, and shown by hand */
export function ReliefField({ shot }: { shot: Shot }) {
  const project = useStore((s) => s.project);
  const [src, setSrc] = useState<HTMLCanvasElement | null>(null);
  const pg = project.pages.find((x) => x.id === shot.pageId), f = FORMATS[project.format];
  if (!pg || !shot.path?.length) return null;
  const rect = shot.relief?.rect ?? panelOf(shot, pg, f.w / f.h);
  if (!rect) return null;
  const set = (relief: Shot['relief']) => update((p) => ({ ...p, shots: p.shots.map((s) => (s.id === shot.id ? { ...s, relief } : s)) }), 'relief' + shot.id);
  const open = () => {
    const a = getImage(pg.mediaId); if (!a) return;
    const k = Math.min(1, 1024 / Math.max(rect.w, rect.h)), c = document.createElement('canvas');
    c.width = Math.max(8, Math.round(rect.w * k)); c.height = Math.max(8, Math.round(rect.h * k));
    c.getContext('2d')!.drawImage(a.img, rect.x, rect.y, rect.w, rect.h, 0, 0, c.width, c.height); setSrc(c);
  };
  const r = shot.relief;
  return (
    <div className="field">
      <label className="check"><input type="checkbox" checked={!!r} onChange={(e) => set(e.target.checked ? { rect, k: 1 } : null)} /> <span>Personnage en relief</span></label>
      {r && <>
        <label className="field"><span>Relief</span><input type="range" min={0.4} max={2} step={0.1} value={r.k} onChange={(e) => set({ ...r, k: +e.target.value })} /></label>
        <label className="field"><span>Fond doux</span><input type="range" min={0} max={1} step={0.1} value={r.blur ?? 0} onChange={(e) => set({ ...r, blur: +e.target.value || undefined })} /></label>
        <div className="row-btns gap"><button className="btn sm ghost" onClick={open}>Montrer le personnage</button>{r.by && <button className="btn sm ghost" onClick={() => set({ ...r, by: undefined })}>Le laisser trouver</button>}</div>
      </>}
      {src && <HandCutout src={src} onClose={() => setSrc(null)} onUse={(_cut, by) => { setSrc(null); if (r) set({ ...r, by }); }} />}
    </div>
  );
}
