import { useEffect, useMemo, useRef, useState } from 'react';
import { Check, Mic, TriangleAlert, X } from 'lucide-react';
import { FORMATS, type Diagram, type Reveal, type Shot, type VisualId } from '../types';
import { getState, patchShot, update, useStore } from '../store';
import { checkScene, chooseComposition, COMPOSITIONS, drawsVisual, ensureViz, VISUAL_IDS, VISUALS, type SceneCheck } from '../engine/viz';
import { drawVisual } from '../engine/viz';
import { pictureFor } from '../engine/render';
import { layoutShots } from '../engine/timeline';
import { useMediaVersion } from '../lib/hooks';
import { Section } from './Section';
import { Slider } from './Slider';
import { toast } from './Toast';

/** small real drawing of the scene (the same code as the export) */
function Thumb({ d, dur, label }: { d: Diagram; dur: number; label: string }) {
  const p = useStore((s) => s.project), v = useMediaVersion(), ref = useRef<HTMLCanvasElement>(null), f = FORMATS[p.format], w = 150, h = Math.round((w * f.h) / f.w);
  useEffect(() => {
    let live = true;
    void ensureViz([{ diagram: d } as Shot]).then(() => { const c = ref.current?.getContext('2d'); if (live && c) drawVisual(c, w, h, d, dur * 0.92, dur, pictureFor(getState().project)); });
    return () => { live = false; };
  }, [d, dur, v, h]);
  return <canvas ref={ref} width={w} height={h} role="img" aria-label={label} />;
}

const REVEALS: [Reveal, string][] = [['cascade', 'Un par un'], ['ensemble', 'Ensemble'], ['voix', 'Sur la voix']];

/** look, composition, arrival, states and check of a scene drawn by the visual systems */
export function VisualPanel({ shot }: { shot: Shot }) {
  useMediaVersion();
  const d = shot.diagram!, project = useStore((s) => s.project), comps = COMPOSITIONS[d.kind], vertical = FORMATS[project.format].h > FORMATS[project.format].w;
  const [res, setRes] = useState<SceneCheck | null>(null);
  const set = (patch: Partial<Diagram>, key?: string) => patchShot(shot.id, { diagram: { ...d, ...patch } }, key);
  const auto = useMemo(() => chooseComposition(d, vertical), [d, vertical]);
  // the scene as each system would draw it; the same objects as long as the scene does not change
  const styled = useMemo(() => Object.fromEntries(VISUAL_IDS.map((id) => [id, { ...d, visual: id, style: id === d.visual ? d.style : undefined }])) as Record<VisualId, Diagram>, [d]);
  const on = drawsVisual(d);
  // checked again a moment after each change
  useEffect(() => {
    if (!on) { setRes(null); return; }
    const t = setTimeout(() => { void ensureViz([shot]).then(() => { const p = getState().project, s = p.shots.find((x) => x.id === shot.id); if (s?.diagram && drawsVisual(s.diagram)) setRes(checkScene(p, s.diagram, s.duration, drawVisual, pictureFor(p))); }); }, 350);
    return () => clearTimeout(t);
  }, [shot, on]);
  if (!comps) return null;

  const pick = (visual: VisualId) => {
    const others = getState().project.shots.filter((s) => s.id !== shot.id && s.diagram && drawsVisual(s.diagram) && s.diagram.visual !== visual).length;
    set({ visual, reveal: d.reveal ?? 'cascade' });
    if (others) toast(`${others} autre${others > 1 ? 's' : ''} schéma${others > 1 ? 's' : ''} garde${others > 1 ? 'nt' : ''} un autre style. « Tout le montage » les accorde.`);
  };
  const everywhere = () => update((p) => ({ ...p, shots: p.shots.map((s) => (s.diagram && COMPOSITIONS[s.diagram.kind] ? { ...s, diagram: { ...s.diagram, visual: d.visual, style: d.style } } : s)) }));
  const onVoice = async () => {
    const { stampsFromVoice, timesFromVoice } = await import('../engine/viz/voice'), p = getState().project, at0 = layoutShots(p).find((x) => x.shot.id === shot.id)?.start ?? 0;
    const words = p.subtitles.flatMap((s) => s.words);
    if (!words.length) { toast('Il faut d’abord les mots de ta voix : lance l’écoute de la voix ou ajoute les sous-titres.', 'error'); return; }
    const r = timesFromVoice(d, words, at0, shot.duration), marks = stampsFromVoice(d, r.at, words, at0, shot.duration);
    set({ reveal: 'voix', items: d.items.map((it, i) => ({ ...it, at: +r.at[i].toFixed(2), ...(it.stamp || it.stampAt != null ? { stampAt: marks[i] } : {}) })) });
    toast(r.heard ? `${r.heard} élément${r.heard > 1 ? 's' : ''} sur ${d.items.length} calé${r.heard > 1 ? 's' : ''} sur ta voix.` : 'La voix ne nomme aucun de ces éléments pendant ce plan : ils arrivent l’un après l’autre.');
  };
  const states = d.states ?? [], bad = res?.issues.filter((i) => i.level === 'bad').length ?? 0;
  const numeric = d.kind === 'scale' || d.kind === 'ranking' || d.kind === 'chart';
  return (
    <>
      <Section title="Style du schéma">
        <div className="viz-grid" role="group" aria-label="Style">
          {VISUAL_IDS.map((id) => (
            <button key={id} className={`viz-pick${d.visual === id ? ' on' : ''}`} aria-pressed={d.visual === id} title={VISUALS[id].desc} onClick={() => pick(id)}>
              <Thumb d={styled[id]} dur={shot.duration} label={VISUALS[id].label} /><span>{VISUALS[id].label}</span>
            </button>
          ))}
        </div>
        {on && <div className="row-btns"><button className="btn sm ghost" onClick={everywhere}>Tout le montage</button>
          {(d.kind !== 'world' && d.kind !== 'tree' && d.kind !== 'process' && d.kind !== 'chart' && d.kind !== 'stars') && <button className="link-btn" onClick={() => set({ visual: undefined })}>Dessin d’avant (encre ou néon)</button>}</div>}
      </Section>
      {on && (
        <Section title="Composition">
          <div className="seg full wrap">
            <button className={!d.comp ? 'on' : ''} onClick={() => set({ comp: undefined })} title={auto.why}>Auto</button>
            {comps.map((c) => <button key={c.id} className={d.comp === c.id ? 'on' : ''} title={c.desc} onClick={() => set({ comp: c.id })}>{c.label}</button>)}
          </div>
          <p className="help">{d.comp ? comps.find((c) => c.id === d.comp)?.desc : `Auto : « ${comps.find((c) => c.id === auto.id)?.label} », ${auto.why}.`}</p>
          <div className="seg full wrap">{REVEALS.map(([k, l]) => <button key={k} className={(d.reveal ?? 'cascade') === k ? 'on' : ''} onClick={() => (k === 'voix' ? void onVoice() : set({ reveal: k }))}>{k === 'voix' && <Mic size={12} />} {l}</button>)}</div>
        </Section>
      )}
      {on && res && (
        <div className={`viz-check ${bad ? 'bad' : res.issues.length ? 'warn' : 'ok'}`} role="status">
          <strong>{bad ? <TriangleAlert size={14} /> : <Check size={14} />} {bad ? `${bad} point${bad > 1 ? 's' : ''} à corriger` : res.issues.length ? 'Correct, avec des réserves' : 'Lisible et complet'}</strong>
          {res.issues.length > 0 && <ul>{res.issues.slice(0, 6).map((i) => <li key={i.text} className={i.level}>{i.text}</li>)}</ul>}
        </div>
      )}
      {on && (
        <Section fold title="Moments" now={states.length ? `${states.length}` : 'aucun'}>
          <p className="help">À partir d’un instant, un élément prend la lumière{numeric ? ' ou les valeurs changent : barres et rangs glissent vers leur nouvelle place' : ''}.</p>
          {states.map((st, k) => {
            const put = (patch: Partial<typeof st>, key?: string) => set({ states: states.map((x, j) => (j === k ? { ...x, ...patch } : x)) }, key);
            return (
              <div key={k} className="viz-state">
                <Slider label="Instant" value={st.at} min={0} max={Math.max(1, shot.duration)} step={0.05} fmt={(v) => v.toFixed(2) + ' s'} onChange={(v) => put({ at: v }, `${shot.id}st${k}`)} />
                <select className="input sm" aria-label="Élément mis en lumière" value={st.focus ?? -1} onChange={(e) => put({ focus: +e.target.value < 0 ? undefined : +e.target.value })}>
                  <option value={-1}>Tous</option>{d.items.map((it, i) => <option key={it.id} value={i}>{it.label || `Élément ${i + 1}`}</option>)}
                </select>
                {numeric && <input className="input sm" placeholder="Nouvelles valeurs : 10 ; 25 ; 40" defaultValue={st.values?.map((x) => (Number.isFinite(x) ? String(x).replace('.', ',') : '')).join(' ; ') ?? ''}
                  onBlur={(e) => { const v = e.target.value.split(';').map((x) => (x.trim() ? Number(x.replace(',', '.').replace(/\s/g, '')) : NaN)); put({ values: v.some(Number.isFinite) ? v : undefined }); }} />}
                <button className="icon-btn sm ghost" aria-label="Retirer ce moment" onClick={() => set({ states: states.filter((_, j) => j !== k) })}><X size={13} /></button>
              </div>
            );
          })}
          <button className="link-btn" onClick={() => set({ states: [...states, { at: +(shot.duration * 0.6).toFixed(2), focus: 0 }] })}>+ Ajouter un moment</button>
        </Section>
      )}
      {on && (
        <Section fold title="Détails du style" now={d.style?.accent || d.style?.bg || d.style?.size ? 'modifié' : 'd’origine'}>
          <label className="color-row"><input type="color" value={d.style?.accent ?? VISUALS[d.visual!].color.accent} onChange={(e) => set({ style: { ...d.style, accent: e.target.value } }, shot.id + 'va')} /><span>Accent</span></label>
          <label className="color-row"><input type="color" value={d.style?.bg ?? VISUALS[d.visual!].color.bg} onChange={(e) => set({ style: { ...d.style, bg: e.target.value } }, shot.id + 'vb')} /><span>Fond</span></label>
          <Slider label="Taille des textes" value={d.style?.size ?? 1} min={0.8} max={1.4} step={0.05} fmt={(v) => Math.round(v * 100) + ' %'} onChange={(v) => set({ style: { ...d.style, size: v } }, shot.id + 'vs')} />
          <label className="toggle"><input type="checkbox" checked={d.style?.texture !== false} onChange={(e) => set({ style: { ...d.style, texture: e.target.checked } })} /><span className="switch" /><span>Texture du fond</span></label>
          <input className="input sm" placeholder="Source de l’information (affichée en bas)" value={d.source ?? ''} onChange={(e) => set({ source: e.target.value || undefined }, shot.id + 'so')} />
          {numeric && <input className="input sm" placeholder="Unité (%, tonnes, ans…)" value={d.unit ?? ''} onChange={(e) => set({ unit: e.target.value || undefined }, shot.id + 'un')} />}
          {d.style && <button className="link-btn" onClick={() => set({ style: undefined })}>Revenir au style d’origine</button>}
        </Section>
      )}
    </>
  );
}
