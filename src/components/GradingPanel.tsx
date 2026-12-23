import { useRef, useState } from 'react';
import { FolderOpen, RotateCcw, Trash2 } from 'lucide-react';
import { isNeutral, packCube, parseCube, type Grading } from '../engine/grading';
import { update, useStore } from '../store';
import { Slider } from './Slider';

const signed = (v: number) => (v ? `${v > 0 ? '+' : '−'}${Math.round(Math.abs(v) * 100)} %` : '0');

/** colour of the whole picture: four settings and a LUT (.cube) */
export function GradingPanel() {
  const g = useStore((s) => s.project.look.color) ?? {};
  const file = useRef<HTMLInputElement>(null);
  const [err, setErr] = useState('');
  const set = (p: Partial<Grading>, key?: string) => update((x) => ({ ...x, look: { ...x.look, color: { ...x.look.color, ...p } } }), key);
  const load = async (f?: File) => {
    if (!f) return;
    try { setErr(''); if (f.size > 40e6) throw new Error('Ce fichier est trop gros pour une LUT .cube.'); const lut = packCube(parseCube(await f.text(), f.name.replace(/\.cube$/i, ''))); set({ lut, amount: 1 }); }
    catch (e) { setErr((e as Error).message); }
  };
  return (
    <div className="fx-cat">
      <span className="fx-cat-title">Couleur</span>
      <Slider label="Exposition" value={g.exposure ?? 0} min={-1.5} max={1.5} step={0.05} fmt={(v) => (v ? `${v > 0 ? '+' : '−'}${Math.abs(v).toFixed(2).replace('.', ',')} IL` : '0')} onChange={(v) => set({ exposure: v }, 'grade-ev')} />
      <Slider label="Température" value={g.temp ?? 0} min={-1} max={1} step={0.05} fmt={(v) => (v ? `${v > 0 ? 'chaud' : 'froid'} ${Math.round(Math.abs(v) * 100)} %` : 'neutre')} onChange={(v) => set({ temp: v }, 'grade-temp')} />
      <Slider label="Contraste" value={g.contrast ?? 0} min={-1} max={1} step={0.05} fmt={signed} onChange={(v) => set({ contrast: v }, 'grade-con')} />
      <Slider label="Saturation" value={g.saturation ?? 0} min={-1} max={1} step={0.05} fmt={signed} onChange={(v) => set({ saturation: v }, 'grade-sat')} />
      {g.lut && <Slider label={`LUT « ${g.lut.name} »`} value={g.amount ?? 1} min={0} max={1} step={0.05} fmt={(v) => (v ? `${Math.round(v * 100)} %` : 'off')} onChange={(v) => set({ amount: v }, 'grade-lut')} />}
      <div className="grade-actions">
        <button className="btn sm" onClick={() => file.current?.click()} title="Un rendu de couleurs tout fait, au format .cube"><FolderOpen size={13} /> {g.lut ? 'Changer de LUT' : 'Ouvrir une LUT'}</button>
        {g.lut && <button className="btn sm" onClick={() => set({ lut: undefined, amount: undefined })}><Trash2 size={13} /> Retirer</button>}
        {!isNeutral(g) && <button className="btn sm" onClick={() => update((x) => ({ ...x, look: { ...x.look, color: undefined } }))}><RotateCcw size={13} /> Remettre à zéro</button>}
      </div>
      <input ref={file} type="file" accept=".cube" hidden aria-label="Fichier LUT" onChange={(e) => { void load(e.target.files?.[0]); e.target.value = ''; }} />
      {err && <p className="hint" role="alert">{err}</p>}
    </div>
  );
}
