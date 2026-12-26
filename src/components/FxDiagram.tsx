import { WALL } from '../engine/viz/wall';
import { useEffect, useMemo, useRef, useState } from 'react';
import { mapPoints } from '../engine/render';
import { CATEGORIES, LOOK_EFFECTS, type Category } from '../engine/effects';
import { ArrowDown, ArrowUp, Plus, Trash2, Type, Image as ImageIcon, Zap, Droplets, Grid3x3, Sparkles, X } from 'lucide-react';
import { DIAGRAM_VIZ } from '../types';
import { visualFor } from '../engine/viz';
import type { Diagram, DiagramKind, FxItem, FxKind, Grade, Look, Rect, Shot , Certainty, LinkKind } from '../types';
import { getState, patchShot, update, useStore } from '../store';
import { addCine, addFx, deleteSelection, patchFx } from '../actions';
import { CINE, CINE_BY } from '../engine/cine';
import { findPlace } from '../engine/viz';
import { VisualPanel } from './VisualPanel';
import { GradingPanel } from './GradingPanel';
import { getImage } from '../engine/media';
import { useMediaVersion } from '../lib/hooks';
import { uid } from '../lib/util';
import { Section } from './Section';
import { Slider } from './Slider';

/* ------------------------------------------------------------ helpers */

function Crop({ pageId, rect, h = 54 }: { pageId: string; rect: Rect; h?: number }) {
  const page = useStore((s) => s.project.pages.find((p) => p.id === pageId));
  const a = page && getImage(page.mediaId);
  if (!page || !a) return <div className="crop empty" style={{ height: h, width: h }} />;
  const k = h / rect.h;
  return (
    <div className="crop" style={{
      width: Math.min(rect.w * k, h * 1.8), height: h, backgroundImage: `url(${a.url})`,
      backgroundSize: `${page.width * k}px ${page.height * k}px`, backgroundPosition: `${-rect.x * k}px ${-rect.y * k}px`,
    }} />
  );
}

/** grid of every panel of the project, to pick one */
export function PanelPicker({ onPick, onClose }: { onPick: (pageId: string, rect: Rect) => void; onClose: () => void }) {
  useMediaVersion();
  const all = useStore((s) => s.project.shots);
  const shots = useMemo(() => all.filter((x) => x.pageId), [all]); // a new array per read would loop React
  return (
    <div className="picker">
      <div className="picker-head"><span>Choisis une case</span><button className="icon-btn sm ghost" onClick={onClose} aria-label="Fermer"><X size={14} /></button></div>
      <div className="picker-grid">
        {shots.map((s) => (
          <button key={s.id} onClick={() => { onPick(s.pageId!, s.rect); onClose(); }} title="Utiliser cette case">
            <Crop pageId={s.pageId!} rect={s.rect} h={58} />
          </button>
        ))}
        {!shots.length && <p className="muted">Importe d’abord des planches.</p>}
      </div>
    </div>
  );
}


/* ------------------------------------------------------------- effects */

export const FX_LABEL: Record<FxKind, string> = {
  textBehind: 'Texte derrière moi', panelBehind: 'Case derrière moi', callout: 'Mot choc', bgBlur: 'Fond flou', bgHalftone: 'Fond trame', chapter: 'Chapitre', hook: 'Titre d’accroche', punch: 'Coup sur un mot', cine: 'Effet cinéma', duo: 'Rouge et noir', spot: 'Bulle citée',
};

export function FxAdd() {
  const items: [FxKind, React.ReactNode][] = [
    ['textBehind', <Type size={16} />], ['panelBehind', <ImageIcon size={16} />], ['callout', <Zap size={16} />],
    ['bgBlur', <Droplets size={16} />], ['bgHalftone', <Grid3x3 size={16} />],
  ];
  return (
    <div className="fx-add">
      {items.map(([k, i]) => (
        <button key={k} className="tile sm" onClick={() => addFx(k)} title={`Ajouter « ${FX_LABEL[k]} » à la tête de lecture`}>{i}<span>{FX_LABEL[k]}</span></button>
      ))}
      {CINE.map((c) => <button key={c.id} className="tile sm" onClick={() => addCine(c.id)} title={c.desc}><Sparkles size={16} /><span>{c.label}</span></button>)}
    </div>
  );
}

export function FxPanel({ fx }: { fx: FxItem }) {
  const [pick, setPick] = useState(false);
  const k = (f: string) => `${fx.id}-${f}`;
  const hasText = fx.kind === 'textBehind' || fx.kind === 'callout';
  return (
    <>
      <div className="insp-title">
        <div><span className="eyebrow">{fx.kind === 'cine' ? 'Effet cinéma' : 'Effet face caméra'}</span><h2>{fx.kind === 'cine' ? CINE_BY[fx.effect ?? 'shock'].label : FX_LABEL[fx.kind]}</h2></div>
        <button className="icon-btn ghost danger" title="Supprimer (Suppr)" onClick={deleteSelection}><Trash2 size={16} /></button>
      </div>
      {fx.kind === 'cine' && (
        <section className="insp-section">
          <p className="help">{CINE_BY[fx.effect ?? 'shock'].desc}</p>
          <div className="seg full wrap">{CINE.map((c) => <button key={c.id} title={c.desc} className={(fx.effect ?? 'shock') === c.id ? 'on' : ''} onClick={() => patchFx(fx.id, { effect: c.id, color: undefined })}>{c.label}</button>)}</div>
          <Slider label="Force" value={fx.size ?? 1} min={0.2} max={2} step={0.05} fmt={(v) => Math.round(v * 100) + ' %'} onChange={(v) => patchFx(fx.id, { size: v }, k('s'))} />
          <Slider label="Départ, de gauche à droite" value={fx.x ?? 0.5} min={0} max={1} step={0.01} fmt={(v) => Math.round(v * 100) + ' %'} onChange={(v) => patchFx(fx.id, { x: v }, k('x'))} />
          <Slider label="Départ, de haut en bas" value={fx.y ?? 0.45} min={0} max={1} step={0.01} fmt={(v) => Math.round(v * 100) + ' %'} onChange={(v) => patchFx(fx.id, { y: v }, k('y'))} />
          <label className="color-row"><input type="color" value={fx.color ?? CINE_BY[fx.effect ?? 'shock'].color} onChange={(e) => patchFx(fx.id, { color: e.target.value }, k('c'))} /><span>Couleur</span></label>
        </section>
      )}
      {fx.kind !== 'callout' && fx.kind !== 'cine' && <p className="help">Ton visage est détouré automatiquement (Google MediaPipe, sur ton ordinateur) et posé devant l’effet. Visible quand ton visage est plein écran.</p>}
      {hasText && (
        <section className="insp-section">
          <div className="insp-head"><h3>Texte</h3></div>
          <input className="input" value={fx.text ?? ''} onChange={(e) => patchFx(fx.id, { text: e.target.value }, k('t'))} />
          <label className="color-row"><input type="color" value={fx.color ?? (fx.kind === 'callout' ? '#FF5A1F' : '#FFFFFF')} onChange={(e) => patchFx(fx.id, { color: e.target.value }, k('c'))} /><span>Couleur</span></label>
          <Slider label="Taille" value={fx.size ?? 1} min={0.4} max={2} step={0.05} fmt={(v) => Math.round(v * 100) + ' %'} onChange={(v) => patchFx(fx.id, { size: v }, k('s'))} />
          <Slider label="Hauteur" value={fx.y ?? (fx.kind === 'callout' ? 0.45 : 0.33)} min={0.1} max={0.9} step={0.01} fmt={(v) => Math.round(v * 100) + ' %'} onChange={(v) => patchFx(fx.id, { y: v }, k('y'))} />
        </section>
      )}
      {fx.kind === 'panelBehind' && (
        <section className="insp-section">
          <div className="insp-head"><h3>Case</h3><button className="link-btn" onClick={() => setPick(!pick)}>Changer</button></div>
          {fx.pageId && fx.rect && <Crop pageId={fx.pageId} rect={fx.rect} h={90} />}
          {pick && <PanelPicker onClose={() => setPick(false)} onPick={(pageId, rect) => patchFx(fx.id, { pageId, rect })} />}
        </section>
      )}
      <section className="insp-section">
        <div className="insp-head"><h3>Timing</h3></div>
        <Slider label="Début" value={fx.start} min={0} max={Math.max(fx.start + 5, 30)} step={0.05} fmt={(v) => v.toFixed(2) + ' s'} onChange={(v) => patchFx(fx.id, { start: v }, k('st'))} />
        <Slider label="Durée" value={fx.duration} min={0.3} max={15} step={0.05} fmt={(v) => v.toFixed(2) + ' s'} onChange={(v) => patchFx(fx.id, { duration: v }, k('d'))} />
      </section>
    </>
  );
}

/* ---------------------------------------------------------------- look */

const GRADES: [Grade, string][] = [['natural', 'Naturel'], ['cinema', 'Cinéma'], ['warm', 'Chaud'], ['punch', 'Punchy'], ['noir', 'Noir']];

export function LookSection() {
  const look = useStore((s) => s.project.look);
  const hasFace = useStore((s) => !!s.project.aroll);
  const set = (p: Partial<Look>, key?: string) => update((x) => ({ ...x, look: { ...x.look, ...p } }), key);
  const PRESETS: { l: string; look: Partial<Look>; accent?: string }[] = [
    { l: 'Naturel', look: { grade: 'natural', vignette: 0.2, grain: 0, paper: 0, handheld: 0.2, chroma: true } },
    { l: 'Cinéma', look: { grade: 'cinema', vignette: 0.45, grain: 0.35, paper: 0, handheld: 0.35, chroma: false } },
    { l: 'Pop TikTok', look: { grade: 'punch', vignette: 0.1, grain: 0, paper: 0, handheld: 0.15, chroma: true, speedLines: true }, accent: '#FF3D7F' },
    { l: 'Noir comics', look: { grade: 'noir', vignette: 0.6, grain: 0.5, paper: 0.3, handheld: 0.25, chroma: false }, accent: '#E0E0E0' },
    { l: 'Papier rétro', look: { grade: 'warm', vignette: 0.35, grain: 0.25, paper: 0.7, handheld: 0.2, chroma: false }, accent: '#D7261E' },
  ];
  return (
    <Section fold title="Image">
      <div className="look-presets">
        {PRESETS.map((pr) => (
          <button key={pr.l} className="chip" onClick={() => update((x) => ({ ...x, look: { ...x.look, ...pr.look }, accent: pr.accent ?? x.accent }))}>{pr.l}</button>
        ))}
      </div>
      {hasFace && (
        <div className="seg full">
          {GRADES.map(([g, l]) => <button key={g} className={look.grade === g ? 'on' : ''} onClick={() => set({ grade: g })}>{l}</button>)}
        </div>
      )}
      <GradingPanel />
      {(Object.keys(CATEGORIES) as Category[]).map((c) => {
        const items = LOOK_EFFECTS.filter((e) => e.category === c);
        if (!items.length) return null;
        return (
          <div key={c} className="fx-cat">
            <span className="fx-cat-title">{CATEGORIES[c]}</span>
            {items.map((e) => e.kind === 'amount' ? (
              <Slider key={e.key} label={e.label} value={Number(look[e.key] ?? e.def ?? 0)} min={0} max={1} step={0.05}
                fmt={(v) => (v ? Math.round(v * 100) + ' %' : 'off')} onChange={(v) => set({ [e.key]: v } as Partial<Look>, 'look-' + e.key)} />
            ) : (
              <label key={e.key} className="toggle">
                <input type="checkbox" checked={e.key === 'balloonPop' ? !!look[e.key] : look[e.key] !== false} onChange={(ev) => set({ [e.key]: ev.target.checked } as Partial<Look>)} />
                <span className="switch" /><span>{e.label}<small>{e.desc}</small></span>
              </label>
            )).flatMap((el, i) => items[i].key === 'balloonPop' && look.balloonPop ? [el, (
              <label key="balloonMode" className="toggle sub">
                <input type="checkbox" checked={look.balloonMode === 'reveal'} onChange={(ev) => set({ balloonMode: ev.target.checked ? 'reveal' : 'accent' })} />
                <span className="switch" /><span>Cacher les bulles avant leur tour<small>Ancien style : un flou couvre la bulle jusqu’à ce que la voix l’atteigne.</small></span>
              </label>
            )] : items[i].key === 'parallax' && look.parallax !== false ? [el, (
              <label key="parallaxFill" className="field">
                <span>Décor derrière le personnage</span>
                <select className="input" value={look.parallaxFill ?? 'auto'} onChange={(ev) => set({ parallaxFill: ev.target.value as Look['parallaxFill'] })}>
                  <option value="auto">Redessiné si ta carte graphique le permet</option>
                  <option value="lama">Toujours redessiné (lent sans carte graphique)</option>
                  <option value="blur">Flou simple, relief léger</option>
                </select>
              </label>
            )] : [el])}
          </div>
        );
      })}
      {hasFace && (
        <label className="toggle">
          <input type="checkbox" checked={look.cutout} onChange={(e) => set({ cutout: e.target.checked })} />
          <span className="switch" />
          <span>Détourage du visage<small>Pour les effets derrière toi (MediaPipe, local)</small></span>
        </label>
      )}
    </Section>
  );
}

/* ------------------------------------------------------------- diagrams */

const KINDS: [DiagramKind, string][] = [['timeline', 'Frise'], ['network', 'Réseau'], ['versus', 'Duel'], ['ranking', 'Classement'], ['scale', 'Échelle'], ['quote', 'Citation'], ['map', 'Carte'], ['world', 'Monde'], ['tree', 'Arbre'], ['process', 'Étapes'], ['chart', 'Courbe'], ['stars', 'Astres']];
const KINDS_3D: [DiagramKind, string][] = [['orbit', 'Orbite 3D'], ['cosmos', 'Cosmos 3D'], ['tiers', 'Paliers 3D']];
const HELP_KIND: Partial<Record<DiagramKind, string>> = {
  scale: 'Barres qui montent et chiffres qui défilent. Mets une valeur dans « Détail » (ex. 100, 1 000 000) ; sinon l’ordre de la liste fait le classement.',
  orbit: 'Tes cases en cercle dans l’espace : la caméra tourne puis passe de l’une à l’autre.',
  cosmos: 'Tes cases flottent à différentes profondeurs, la caméra avance à travers les étoiles.',
  map: 'Carte animée : choisis l’image de la carte (importe-la comme une planche), puis clique un lieu de la liste et clique sur la carte pour placer son épingle. La caméra ira de lieu en lieu, dans l’ordre de la liste.',
  quote: 'La première ligne est la citation, « Détail » sa source (numéro, page). Les mots apparaissent au rythme de la lecture. Ajoute la case du personnage qui parle.',
  world: 'Vraies frontières (Natural Earth), sur ton ordinateur. Écris une ville ou un pays connu, ou ses coordonnées dans « Détail » (48.85, 2.35).',
  tree: 'Le premier est l’ancêtre. Chaque lien va du parent vers l’enfant.',
  process: 'Une étape par ligne, dans l’ordre. « Cycle » relie la dernière à la première.',
  chart: 'Un point par ligne : le nom (une année, un numéro) et sa valeur dans « Détail ».',
  stars: 'Chaque monde est dessiné à partir de son nom : le même nom donne toujours la même planète.',
  tiers: 'Échelle de puissance : des piliers montent du plus faible au plus fort, la caméra grimpe. Mets une valeur dans « Détail ».',
};

export function DiagramPanel({ shot }: { shot: Shot }) {
  useMediaVersion();
  const d = shot.diagram!;
  const [pick, setPick] = useState(false);
  const set = (patch: Partial<Diagram>, key?: string) => patchShot(shot.id, { diagram: { ...d, ...patch } }, key);
  const setItem = (i: number, patch: Partial<Diagram['items'][number]>, key?: string) =>
    set({ items: d.items.map((it, j) => (j === i ? { ...it, ...patch } : it)) }, key);
  const move = (i: number, dir: number) => {
    const j = i + dir;
    if (j < 0 || j >= d.items.length) return;
    const items = [...d.items];
    [items[i], items[j]] = [items[j], items[i]];
    set({ items });
  };
  return (
    <section className="insp-section">
      <div className="insp-head"><h3>Schéma</h3></div>
      <div className="seg full wrap">{KINDS.map(([k, l]) => <button key={k} className={d.kind === k ? 'on' : ''} onClick={() => set({ kind: k, comp: undefined, ...(DIAGRAM_VIZ.includes(k) && !d.visual ? { visual: visualFor(getState().project) } : {}) })}>{l}</button>)}</div>
      <div className="seg full">{KINDS_3D.map(([k, l]) => <button key={k} className={d.kind === k ? 'on' : ''} onClick={() => set({ kind: k })}>{l}</button>)}</div>
      {d.kind === 'network' && d.comp === WALL && <p className="help">Tableau d’enquête : la caméra va de case en case, dans l’ordre de la liste, puis recule. Les liens sont les fils ; un tampon claque sur la case. « Sur la voix » cale chaque case et chaque tampon sur le mot que tu dis.</p>}
      {HELP_KIND[d.kind] && <p className="help">{HELP_KIND[d.kind]}</p>}
      <input className="input" placeholder="Titre du schéma" value={d.title} onChange={(e) => set({ title: e.target.value }, shot.id + 'dt')} />
      <VisualPanel shot={shot} />
      {d.kind === 'map' && <MapEditor shot={shot} />}
      <div className="dia-items">
        {d.items.map((it, i) => (
          <div key={it.id} className="dia-item">
            {it.pageId && it.rect ? <Crop pageId={it.pageId} rect={it.rect} h={44} /> : <div className="crop empty" style={{ width: 44, height: 44 }} />}
            <div className="dia-fields">
              <input className="input sm" placeholder={d.kind === 'timeline' ? 'Événement' : 'Nom'} value={it.label} onChange={(e) => setItem(i, { label: e.target.value, ...(d.kind === 'world' ? findPlace(e.target.value) ?? {} : {}) }, it.id + 'l')} />
              <input className="input sm" placeholder={d.kind === 'timeline' ? 'Date, numéro…' : d.kind === 'scale' || d.kind === 'tiers' ? 'Valeur (ex. 100)' : 'Détail'} value={it.sub ?? ''} onChange={(e) => setItem(i, { sub: e.target.value, ...(d.kind === 'world' && /^\s*-?\d/.test(e.target.value) ? findPlace(e.target.value) ?? {} : {}) }, it.id + 's')} />
              {d.kind === 'network' && d.comp === WALL && <input className="input sm" placeholder="Tampon (ex. MORT)" maxLength={16} value={it.stamp ?? ''} onChange={(e) => setItem(i, { stamp: e.target.value || undefined, stampAt: undefined }, it.id + 't')} />}
            </div>
            <div className="dia-btns">
              <button className="icon-btn sm ghost" onClick={() => move(i, -1)} disabled={!i} aria-label="Monter"><ArrowUp size={13} /></button>
              <button className="icon-btn sm ghost" onClick={() => move(i, 1)} disabled={i === d.items.length - 1} aria-label="Descendre"><ArrowDown size={13} /></button>
              <button className="icon-btn sm ghost danger" onClick={() => set({ items: d.items.filter((_, j) => j !== i), links: d.links.filter((l) => l.a !== i && l.b !== i).map((l) => ({ ...l, a: l.a > i ? l.a - 1 : l.a, b: l.b > i ? l.b - 1 : l.b })) })} aria-label="Retirer"><Trash2 size={13} /></button>
            </div>
          </div>
        ))}
      </div>
      {pick ? (
        <PanelPicker onClose={() => setPick(false)} onPick={(pageId, rect) => set({ items: [...d.items, { id: uid('di_'), label: '', sub: '', pageId, rect }] })} />
      ) : (
        <button className="btn sm ghost block" onClick={() => setPick(true)} disabled={d.items.length >= 12}><Plus size={14} /> Ajouter une case</button>
      )}
      {!pick && d.visual && <button className="link-btn" disabled={d.items.length >= 12} onClick={() => set({ items: [...d.items, { id: uid('di_'), label: '', sub: '' }] })}>+ Ajouter une ligne sans image</button>}
      {(d.kind === 'network' || d.kind === 'tree' || d.kind === 'stars') && d.items.length > 1 && (
        <div className="dia-links">
          <span className="muted">Liens {d.links.length ? '' : '(sans lien : tout relié au premier)'}</span>
          {d.links.map((l, li) => (
            <div key={li} className="dia-link">
              <select className="input sm" value={l.a} onChange={(e) => set({ links: d.links.map((x, j) => (j === li ? { ...x, a: +e.target.value } : x)) })}>
                {d.items.map((it, i) => <option key={it.id} value={i}>{it.label || `Case ${i + 1}`}</option>)}
              </select>
              <select className="input sm" value={l.b} onChange={(e) => set({ links: d.links.map((x, j) => (j === li ? { ...x, b: +e.target.value } : x)) })}>
                {d.items.map((it, i) => <option key={it.id} value={i}>{it.label || `Case ${i + 1}`}</option>)}
              </select>
              <input className="input sm" placeholder="Relation" value={l.label ?? ''} onChange={(e) => set({ links: d.links.map((x, j) => (j === li ? { ...x, label: e.target.value } : x)) }, shot.id + 'll' + li)} />
              <select className="input sm" value={l.kind ?? 'autre'} title="Nature de la relation" onChange={(e) => set({ links: d.links.map((x, j) => (j === li ? { ...x, kind: e.target.value as LinkKind } : x)) })}>
                <option value="allie">Allié</option><option value="ennemi">Ennemi</option><option value="famille">Famille</option><option value="autre">Autre</option>
              </select>
              <select className="input sm" value={l.status ?? ''} title="Certitude : les spectateurs doivent distinguer les faits des opinions" onChange={(e) => set({ links: d.links.map((x, j) => (j === li ? { ...x, status: (e.target.value || undefined) as Certainty | undefined } : x)) })}>
                <option value="">—</option><option value="source">Fait sourcé</option><option value="interpretation">Interprétation</option><option value="hypothese">Hypothèse</option>
              </select>
              <button className="icon-btn sm ghost" onClick={() => set({ links: d.links.filter((_, j) => j !== li) })} aria-label="Retirer le lien"><X size={13} /></button>
            </div>
          ))}
          <button className="link-btn" onClick={() => set({ links: [...d.links, { a: 0, b: Math.min(1, d.items.length - 1), label: '' }] })}>+ Ajouter un lien</button>
        </div>
      )}
    </section>
  );
}

/** map diagrams: pick the map image, then place each place with a click */
function MapEditor({ shot }: { shot: Shot }) {
  useMediaVersion();
  const d = shot.diagram!;
  const pages = useStore((st) => st.project.pages);
  const [pick, setPick] = useState(false);
  const [sel, setSel] = useState(0);
  const set = (patch: Partial<Diagram>) => patchShot(shot.id, { diagram: { ...d, ...patch } });
  const page = d.map && pages.find((p) => p.id === d.map!.pageId);
  const a = page && getImage(page.mediaId);
  const r = d.map?.rect;
  const W = 300, H = r ? Math.round((W * r.h) / r.w) : 200;
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const c = ref.current;
    if (!c || !a || !r) return;
    const x = c.getContext('2d')!;
    x.clearRect(0, 0, W, H);
    x.drawImage(a.img, r.x, r.y, r.w, r.h, 0, 0, W, H);
    mapPoints(d).forEach((p, i) => {
      x.fillStyle = i === sel ? '#FFE500' : p.placed ? '#FF5A1F' : 'rgba(255,255,255,0.5)';
      x.beginPath(); x.arc(p.x * W, p.y * H, 7, 0, Math.PI * 2); x.fill();
      x.fillStyle = '#000'; x.font = 'bold 10px sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(String(i + 1), p.x * W, p.y * H);
    });
  });
  return (
    <div className="map-editor">
      {pick ? (
        <div className="picker">
          <div className="picker-head"><span>Image de la carte : une page entière</span><button className="icon-btn sm ghost" onClick={() => setPick(false)} aria-label="Fermer"><X size={14} /></button></div>
          <div className="picker-grid">
            {pages.map((pg) => (
              <button key={pg.id} onClick={() => { set({ map: { pageId: pg.id, rect: { x: 0, y: 0, w: pg.width, h: pg.height } } }); setPick(false); }} title={pg.name}>
                <Crop pageId={pg.id} rect={{ x: 0, y: 0, w: pg.width, h: pg.height }} h={58} />
              </button>
            ))}
          </div>
        </div>
      ) : <button className="btn sm ghost block" onClick={() => setPick(true)}>{d.map ? 'Changer l’image de la carte' : 'Choisir l’image de la carte'}</button>}
      {a && r && (
        <>
          <div className="seg full wrap">{d.items.map((it, i) => <button key={it.id} className={i === sel ? 'on' : ''} onClick={() => setSel(i)}>{i + 1}. {it.label || 'Lieu'}</button>)}</div>
          <canvas ref={ref} width={W} height={H} className="map-canvas" title="Clique pour placer le lieu sélectionné"
            onClick={(e) => {
              const b = e.currentTarget.getBoundingClientRect();
              const x = (e.clientX - b.left) / b.width, y = (e.clientY - b.top) / b.height;
              set({ items: d.items.map((it, i) => (i === sel ? { ...it, x: +x.toFixed(4), y: +y.toFixed(4) } : it)) });
              setSel(Math.min(d.items.length - 1, sel + 1));
            }} />
          <p className="help">Lieu sélectionné en couleur ; les lieux non placés sont en gris (posés en diagonale tant que tu ne les places pas).</p>
        </>
      )}
    </div>
  );
}
