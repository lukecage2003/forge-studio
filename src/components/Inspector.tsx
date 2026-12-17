import type { ReactNode } from 'react';
import {
  Copy, Trash2, ZoomIn, ZoomOut, ArrowLeft, ArrowRight, ArrowUp, ArrowDown, Sparkles, Pause as Still, Scissors, Plus, Minus, FileVideo,
  MessageCircle,
} from 'lucide-react';
import { FORMATS } from '../types';
import type { AudioClip, CaptionAnim, CaptionPreset, Layout, Motion, Shot, Transition, Background, ARoll } from '../types';
import { getState, patchCaption, patchShot, setUI, update, useStore } from '../store';
import { LAYOUT_FR } from '../engine/brain';
import { patchAroll, rebuildSubtitles, removeRush } from '../rush';
import { Slider } from './Slider';
import { toast } from './Toast';
import { CATEGORIES, TRANSITION, TRANSITIONS, tp, type Category } from '../engine/effects';
import { DiagramPanel, FxAdd, FxPanel, LookSection } from './FxDiagram';
import { ArtPanel } from './ArtPanel';
import { OverlayPanel } from './OverlayPanel';
import { FavoritesPanel } from './FavoritesPanel';
import { CameraPathEditor } from './CameraPathEditor';
import { applyDefaultCaptionToAll, confirmMatch, deleteSelection, duplicateShot, fitMusicToVideo, setCameraMode, swapPanel } from '../actions';
import { PanelPicker } from './FxDiagram';
import { transcribeClip } from '../rush';
import { seek } from '../engine/transport';
import { layoutShots } from '../engine/timeline';
import { useState } from 'react';
import { getImage } from '../engine/media';
import { useMediaVersion } from '../lib/hooks';
import { videoDuration } from '../engine/timeline';
import { DEFAULT_CHAR_COLORS, saysName } from '../engine/charColors';
import { ReactionPanel } from './ReactionPanel';

export function Inspector() {
  const sel = useStore((s) => s.ui.selection);
  const shot = useStore((s) => (sel?.kind === 'shot' ? s.project.shots.find((x) => x.id === sel.id) : undefined));
  const clip = useStore((s) => (sel?.kind === 'audio' ? s.project.audio.find((x) => x.id === sel.id) : undefined));
  const ar = useStore((s) => (sel?.kind === 'aroll' ? s.project.aroll : null));
  const fx = useStore((s) => (sel?.kind === 'fx' ? s.project.fx.find((f) => f.id === sel.id) : undefined));
  const ov = useStore((s) => (sel?.kind === 'overlay' ? s.project.overlays?.find((o) => o.id === sel.id) : undefined));
  return (
    <aside className="inspector">
      {shot ? <ShotPanel shot={shot} /> : ov ? <OverlayPanel o={ov} /> : clip ? <AudioPanel clip={clip} /> : fx ? <FxPanel fx={fx} /> : ar ? <ARollPanel ar={ar} /> : <ProjectPanel />}
    </aside>
  );
}

/* --------------------------------------------------------- primitives */

function Section({ title, children, aside }: { title: string; children: ReactNode; aside?: ReactNode }) {
  return (
    <section className="insp-section">
      <div className="insp-head"><h3>{title}</h3>{aside}</div>
      {children}
    </section>
  );
}


function Seg<T extends string>({ value, options, onChange }: { value: T; options: [T, string][]; onChange: (v: T) => void }) {
  return (
    <div className="seg full">
      {options.map(([v, l]) => <button key={v} className={value === v ? 'on' : ''} onClick={() => onChange(v)}>{l}</button>)}
    </div>
  );
}

/* --------------------------------------------------------------- shot */

const MOTIONS: { v: Motion; l: string; i: ReactNode }[] = [
  { v: 'auto', l: 'Auto', i: <Sparkles size={16} /> },
  { v: 'zoom-in', l: 'Zoom +', i: <ZoomIn size={16} /> },
  { v: 'zoom-out', l: 'Zoom −', i: <ZoomOut size={16} /> },
  { v: 'static', l: 'Fixe', i: <Still size={16} /> },
  { v: 'pan-left', l: 'Gauche', i: <ArrowLeft size={16} /> },
  { v: 'pan-right', l: 'Droite', i: <ArrowRight size={16} /> },
  { v: 'pan-up', l: 'Haut', i: <ArrowUp size={16} /> },
  { v: 'pan-down', l: 'Bas', i: <ArrowDown size={16} /> },
  { v: 'read', l: 'Bulles', i: <MessageCircle size={16} /> },
  { v: 'tour', l: 'Explorer', i: <Sparkles size={16} /> },
  { v: 'page-glide', l: 'Travelling page', i: <ArrowRight size={16} /> },
  { v: 'panel-nav', l: 'Case à case', i: <Copy size={16} /> },
  { v: 'reveal', l: 'Révélation', i: <ZoomOut size={16} /> },
];

const TR_GROUPS = (Object.keys(CATEGORIES) as Category[]).map((c) => ({ c, label: CATEGORIES[c], items: TRANSITIONS.filter((t) => t.category === c) }));

const PRESETS: { v: CaptionPreset; l: string }[] = [
  { v: 'tiktok', l: 'TikTok' }, { v: 'comic', l: 'Récitatif' }, { v: 'impact', l: 'Impact' },
  { v: 'clean', l: 'Propre' }, { v: 'cinema', l: 'Cinéma' }, { v: 'neon', l: 'Néon' }, { v: 'editorial', l: 'Éditorial' },
];

const LAYOUTS: Layout[] = ['full', 'split', 'pip', 'grid', 'page'];
function LayoutIcon({ l }: { l: Layout }) {
  return (
    <svg viewBox="0 0 24 32" width="18" height="24" aria-hidden="true" className="lay-ico">
      <rect x="1" y="1" width="22" height="30" rx="2.5" className="lay-frame" />
      {l === 'full' && <rect x="3" y="3" width="18" height="26" rx="1" className="lay-panel" />}
      {l === 'split' && (<><rect x="3" y="3" width="18" height="14" rx="1" className="lay-panel" /><circle cx="12" cy="23.5" r="4" className="lay-face" /></>)}
      {l === 'pip' && (<><rect x="3" y="3" width="18" height="26" rx="1" className="lay-panel" /><circle cx="8" cy="22" r="3.6" className="lay-face" /></>)}
      {l === 'grid' && (<><rect x="3" y="3" width="18" height="8" rx="1" className="lay-panel" /><rect x="3" y="12" width="18" height="8" rx="1" className="lay-panel" /><rect x="3" y="21" width="18" height="8" rx="1" className="lay-panel" /></>)}
      {l === 'page' && (<><rect x="4" y="4" width="16" height="24" rx="1" className="lay-page" /><rect x="5.5" y="12" width="13" height="7" rx="0.5" className="lay-panel" /></>)}
    </svg>
  );
}
const ANIMS: [CaptionAnim, string][] = [['none', 'Aucune'], ['pop', 'Pop'], ['slide', 'Glissé'], ['type', 'Machine'], ['words', 'Mot à mot'], ['snap', 'Claque']];

function ShotThumb({ shot }: { shot: Shot }) {
  useMediaVersion();
  const page = useStore((s) => s.project.pages.find((p) => p.id === shot.pageId));
  const a = page && getImage(page.mediaId);
  if (!page || !a) return <div className="shot-thumb title">Carton titre</div>;
  const r = shot.rect;
  const k = Math.min(240 / r.w, 130 / r.h);
  return (
    <div className="shot-thumb">
      <div style={{
        width: r.w * k, height: r.h * k,
        backgroundImage: `url(${a.url})`, backgroundSize: `${page.width * k}px ${page.height * k}px`,
        backgroundPosition: `${-r.x * k}px ${-r.y * k}px`,
      }} />
    </div>
  );
}

function ShotPanel({ shot }: { shot: Shot }) {
  const index = useStore((s) => s.project.shots.findIndex((x) => x.id === shot.id));
  const hasFace = useStore((s) => !!s.project.aroll);
  const overlay = hasFace;
  const vlen = useStore((s) => videoDuration(s.project));
  const k = (f: string) => `${shot.id}-${f}`;
  const isTitle = shot.pageId == null;
  const lettreur = useStore((s) => s.project.subtitleStyle.on && s.project.subtitleStyle.mode === 'lettreur' && s.project.subtitles.length > 0);
  return (
    <>
      <div className="insp-title">
        <div>
          <span className="eyebrow">{isTitle ? 'Carton' : 'Case'} {String(index + 1).padStart(2, '0')}</span>
          <h2>{shot.diagram ? 'Schéma' : isTitle ? 'Carton titre' : 'Plan'}</h2>
        </div>
        <div className="row-btns">
          <button className="icon-btn ghost" title="Dupliquer" onClick={() => duplicateShot(shot.id)}><Copy size={16} /></button>
          <button className="icon-btn ghost danger" title="Supprimer (Suppr)" onClick={deleteSelection}><Trash2 size={16} /></button>
        </div>
      </div>
      {!shot.diagram && <ShotThumb shot={shot} />}
      {shot.match && <MatchSection shot={shot} />}
      {shot.diagram && <DiagramPanel shot={shot} />}
      {!isTitle && (
        <button className="btn sm ghost block" onClick={() => setUI({ mode: 'cut', activePageId: shot.pageId })}>
          <Scissors size={14} /> Ajuster le cadrage sur la planche
        </button>
      )}

      {!isTitle && (
        <Section title="Mise en page">
          <div className="layout-grid">
            {LAYOUTS.map((l) => (
              <button key={l} className={shot.layout === l ? 'on' : ''} disabled={(l === 'split' || l === 'pip') && !hasFace}
                title={(l === 'split' || l === 'pip') && !hasFace ? 'Nécessite un rush face caméra' : LAYOUT_FR[l]}
                onClick={() => patchShot(shot.id, { layout: l, group: l === 'grid' && !shot.group?.length ? nextPanels(shot, 1) : shot.group })}>
                <LayoutIcon l={l} /><span>{LAYOUT_FR[l]}</span>
              </button>
            ))}
          </div>
          {shot.layout === 'grid' && (
            <div className="row-btns gap">
              <span className="muted">{1 + (shot.group?.length ?? 0)} cases ensemble</span>
              <button className="icon-btn sm" title="Retirer une case" disabled={!shot.group?.length} onClick={() => patchShot(shot.id, { group: shot.group?.slice(0, -1) })}><Minus size={14} /></button>
              <button className="icon-btn sm" title="Ajouter la case suivante" disabled={(shot.group?.length ?? 0) >= 3} onClick={() => patchShot(shot.id, { group: nextPanels(shot, (shot.group?.length ?? 0) + 1) })}><Plus size={14} /></button>
            </div>
          )}
          <input className="input" placeholder="Nom à l’écran (ex. : Bruce Wayne)" value={shot.nameTag ?? ''} onChange={(e) => patchShot(shot.id, { nameTag: e.target.value }, k('tag'))} />
        </Section>
      )}
      {!isTitle && lettreur && <LetterSpotPicker shot={shot} />}

      <Section title="Durée">
        {overlay && (
          <Slider label="Début" value={shot.start ?? 0} min={0} max={Math.max(1, vlen)} step={0.05}
            fmt={(v) => v.toFixed(2) + ' s'} onChange={(v) => patchShot(shot.id, { start: v }, k('start'))} />
        )}
        <Slider label="Durée du plan" value={shot.duration} min={0.4} max={12} step={1 / 30}
          fmt={(v) => v.toFixed(1) + ' s'} onChange={(v) => patchShot(shot.id, { duration: v }, k('dur'))} />
      </Section>

      {!isTitle && (
        <Section title="Caméra" aside={<button className="link-btn" title="Même mouvement et intensité pour toutes les cases" onClick={() => update((p) => ({ ...p, shots: p.shots.map((x) => (x.pageId ? { ...x, motion: shot.motion, intensity: shot.intensity, framing: shot.framing } : x)) }))}>Appliquer à tous</button>}>
          <Seg value={shot.framing} options={[['fit', 'Case entière'], ['fill', 'Plein cadre']]}
            onChange={(v) => patchShot(shot.id, { framing: v })} />
          <div className="motion-grid">
            {MOTIONS.map((m) => (
              <button key={m.v} className={shot.motion === m.v ? 'on' : ''} onClick={() => void setCameraMode(shot.id, m.v)} title={m.l}>
                {m.i}<span>{m.l}</span>
              </button>
            ))}
          </div>
          <Slider label="Intensité" value={shot.intensity} min={0} max={1} step={0.05}
            fmt={(v) => Math.round(v * 100) + ' %'} onChange={(v) => patchShot(shot.id, { intensity: v }, k('int'))} />
          <Slider label="Secousse d’impact" value={shot.shake} min={0} max={1} step={0.05}
            fmt={(v) => (v ? Math.round(v * 100) + ' %' : 'off')} onChange={(v) => patchShot(shot.id, { shake: v }, k('shake'))} />
        </Section>
      )}
      {isTitle && !shot.diagram && (
        <Section title="Fond">
          <label className="color-row">
            <input type="color" value={shot.titleBg ?? '#0E0E11'} onChange={(e) => patchShot(shot.id, { titleBg: e.target.value }, k('bg'))} />
            <span>{shot.titleBg ?? '#0E0E11'}</span>
          </label>
        </Section>
      )}

      {shot.pageId && <Section title="Trajectoire de caméra"><CameraPathEditor shot={shot} /></Section>}
      <Section title="Mes favoris"><FavoritesPanel kinds={['transition', 'animation', 'camera']} shotId={shot.id} /></Section>

      {(index > 0 || overlay) && (
        <Section title="Transition d’entrée" aside={<button className="link-btn" title="Même transition pour tous les plans" onClick={() => update((p) => ({ ...p, shots: p.shots.map((x, i) => (i === 0 && !p.aroll ? x : { ...x, transition: shot.transition, tp: shot.tp, transitionDur: Math.min(shot.transitionDur, x.duration * 0.45) })) }))}>Appliquer à tous</button>}>
          <select className="input" value={shot.transition} onChange={(e) => {
            const tr = e.target.value as Transition;
            const min = TRANSITION[tr]?.minDur ?? 0, made = TRANSITION[tr]?.dur;
            patchShot(shot.id, { transition: tr, tp: undefined, transitionDur: Math.min(shot.duration * 0.45, made ?? Math.max(shot.transitionDur, min)) });
          }}>
            {TR_GROUPS.map((g) => (
              <optgroup key={g.c} label={g.label}>
                {g.items.map((t) => <option key={t.id} value={t.id}>{t.label}</option>)}
              </optgroup>
            ))}
          </select>
          {TRANSITION[shot.transition] && <p className="help">{TRANSITION[shot.transition].desc}</p>}
          {shot.transition !== 'cut' && (
            <Slider label="Durée" value={shot.transitionDur} min={0.1} max={1.5} step={0.05}
              fmt={(v) => v.toFixed(2) + ' s'} onChange={(v) => patchShot(shot.id, { transitionDur: v }, k('td'))} />
          )}
          {TRANSITION[shot.transition]?.params.map((pa) => (
            <Slider key={pa.key} label={pa.label} value={tp(shot, pa.key)} min={pa.min} max={pa.max} step={pa.step}
              fmt={pa.fmt ?? ((v) => String(+v.toFixed(3)))}
              onChange={(v) => patchShot(shot.id, { tp: { ...(shot.tp ?? {}), [pa.key]: v } }, k('tp' + pa.key))} />
          ))}
        </Section>
      )}

      {!shot.diagram && <Section title={isTitle ? 'Texte' : 'Sous-titre'}>
        <textarea className="input" rows={3} placeholder={isTitle ? 'Titre…' : 'Ce que dit le narrateur sur cette case…'}
          value={shot.caption.text} onChange={(e) => patchCaption(shot.id, { text: e.target.value }, k('txt'))} />
        <div className="preset-grid">
          {PRESETS.map((p) => (
            <button key={p.v} className={`preset p-${p.v} ${shot.caption.preset === p.v ? 'on' : ''}`} onClick={() => patchCaption(shot.id, { preset: p.v })}>
              <span className="preset-sample">Aa</span><span>{p.l}</span>
            </button>
          ))}
        </div>
        <Seg value={shot.caption.anim} options={ANIMS} onChange={(v) => patchCaption(shot.id, { anim: v })} />
        {!isTitle && (
          <Slider label="Position verticale" value={shot.caption.y} min={0.06} max={0.94} step={0.01}
            fmt={(v) => (v < 0.34 ? 'Haut' : v > 0.66 ? 'Bas' : 'Centre')} onChange={(v) => patchCaption(shot.id, { y: v }, k('y'))} />
        )}
        <Slider label="Taille" value={shot.caption.size} min={0.5} max={2} step={0.05}
          fmt={(v) => Math.round(v * 100) + ' %'} onChange={(v) => patchCaption(shot.id, { size: v }, k('size'))} />
      </Section>}
    </>
  );
}

/* -------------------------------------------------------------- audio */

const KIND_LABEL = { music: 'Musique', voice: 'Voix off', sfx: 'Bruitage' };

function AudioPanel({ clip }: { clip: AudioClip }) {
  const vlen = useStore((s) => videoDuration(s.project));
  const patch = (p: Partial<AudioClip>, key?: string) =>
    update((pr) => ({ ...pr, audio: pr.audio.map((c) => (c.id === clip.id ? { ...c, ...p } : c)) }), key);
  const k = (f: string) => `${clip.id}-${f}`;
  return (
    <>
      <div className="insp-title">
        <div>
          <span className="eyebrow">{KIND_LABEL[clip.kind]}</span>
          <h2 className="ellipsis" title={clip.name}>{clip.name}</h2>
        </div>
        <button className="icon-btn ghost danger" title="Supprimer (Suppr)" onClick={deleteSelection}><Trash2 size={16} /></button>
      </div>
      <Section title="Piste">
        <Seg value={clip.kind} options={[['music', 'Musique'], ['voice', 'Voix'], ['sfx', 'Bruitage']]} onChange={(v) => patch({ kind: v })} />
      </Section>
      <Section title="Niveau">
        <Slider label="Volume" value={clip.volume} min={0} max={1.5} step={0.01}
          fmt={(v) => Math.round(v * 100) + ' %'} onChange={(v) => patch({ volume: v }, k('vol'))} />
        <Slider label="Fondu d’entrée" value={clip.fadeIn} min={0} max={5} step={0.1}
          fmt={(v) => v.toFixed(1) + ' s'} onChange={(v) => patch({ fadeIn: v }, k('fi'))} />
        <Slider label="Fondu de sortie" value={clip.fadeOut} min={0} max={5} step={0.1}
          fmt={(v) => v.toFixed(1) + ' s'} onChange={(v) => patch({ fadeOut: v }, k('fo'))} />
      </Section>
      {clip.kind === 'voice' && (
        <Section title="Transcription">
          <p className="help">{clip.words?.length ? `${clip.words.length} mots transcrits : le montage auto peut suivre cette voix et la sous-titrer.` : 'Transcris cette voix off pour que le montage suive ce que tu dis.'}</p>
          <div className="row-btns gap">
            <button className="btn sm" onClick={() => void transcribeClip(clip.id, 'whisper')}>Transcrire (local)</button>
            <button className="btn sm google" onClick={() => void transcribeClip(clip.id, 'gemini')}>Google</button>
          </div>
        </Section>
      )}
      <Section title="Placement">
        <Slider label="Début" value={clip.start} min={0} max={Math.max(vlen, clip.start + 1)} step={0.05}
          fmt={(v) => v.toFixed(2) + ' s'} onChange={(v) => patch({ start: v }, k('st'))} />
        {clip.kind === 'music' && (
          <button className="btn sm ghost block" onClick={() => fitMusicToVideo(clip.id, vlen)}>Caler sur la durée de la vidéo</button>
        )}
      </Section>
    </>
  );
}

/* ------------------------------------------------------------ project */

function ProjectPanel() {
  const p = useStore((s) => s.project);
  const set = (patch: Partial<typeof p>, key?: string) => update((x) => ({ ...x, ...patch }), key);
  const dc = p.defaultCaption;
  return (
    <>
      <div className="insp-title">
        <div><span className="eyebrow">Projet</span><h2>Réglages</h2></div>
      </div>
      <ReviewList />
      <Section title="Arrière-plan">
        <Seg<Background> value={p.background} options={[['blur', 'Flou'], ['halftone', 'Trame'], ['page', 'Planche'], ['color', 'Uni'], ['paper', 'Papier']]} onChange={(v) => set({ background: v })} />
        {p.background === 'color' && (
          <label className="color-row">
            <input type="color" value={p.bgColor} onChange={(e) => set({ bgColor: e.target.value }, 'bgc')} />
            <span>{p.bgColor}</span>
          </label>
        )}
      </Section>
      <Section title="Audio">
        <label className="toggle">
          <input type="checkbox" checked={p.autoSfx?.on ?? true} onChange={(e) => set({ autoSfx: { volume: p.autoSfx?.volume ?? 0.6, on: e.target.checked } })} />
          <span className="switch" />
          <span>Bruitages automatiques<small>Souffle sur les transitions, impact sur les pleines pages</small></span>
        </label>
        {(p.autoSfx?.on ?? true) && (
          <Slider label="Volume des bruitages" value={p.autoSfx?.volume ?? 0.6} min={0} max={1.5} step={0.05}
            fmt={(v) => Math.round(v * 100) + ' %'} onChange={(v) => set({ autoSfx: { on: true, volume: v } }, 'sfxv')} />
        )}
        <label className="toggle">
          <input type="checkbox" checked={p.ducking} onChange={(e) => set({ ducking: e.target.checked })} />
          <span className="switch" />
          <span>Baisser la musique sous la voix<small>Ducking automatique</small></span>
        </label>
        {p.ducking && (
          <Slider label="Musique sous la voix" value={p.duckLevel} min={0} max={1} step={0.05}
            fmt={(v) => Math.round(v * 100) + ' %'} onChange={(v) => set({ duckLevel: v }, 'duck')} />
        )}
      </Section>
      <LookSection />
      <Section title="Habillage">
        <ArtPanel />
        <FavoritesPanel kinds={['art', 'subtitles']} />
        <label className="color-row">
          <input type="color" value={p.accent} onChange={(e) => set({ accent: e.target.value }, 'accent')} />
          <span>Couleur d’accent · {p.accent}</span>
        </label>
        <label className="field">
          <span>Style des schémas et cartes</span>
          <select value={p.diagramStyle ?? 'encre'} onChange={(e) => set({ diagramStyle: e.target.value as 'encre' | 'neon' }, 'diagramStyle')}>
            <option value="encre">Encre — BD imprimée (papier, trame, encarts)</option>
            <option value="neon">Néon — cartes sombres (ancien style)</option>
          </select>
        </label>
        <label className="toggle">
          <input type="checkbox" checked={p.progressBar} onChange={(e) => set({ progressBar: e.target.checked })} />
          <span className="switch" />
          <span>Barre de progression<small>Aide la rétention sur TikTok et Shorts</small></span>
        </label>
      </Section>
      {(p.aroll || p.subtitles.length > 0) && (
        <Section title="Sous-titres auto" aside={p.aroll ? <button className="link-btn" onClick={rebuildSubtitles}>Régénérer</button> : undefined}>
          <label className="toggle">
            <input type="checkbox" checked={p.subtitleStyle.on} onChange={(e) => set({ subtitleStyle: { ...p.subtitleStyle, on: e.target.checked } })} />
            <span className="switch" />
            <span>Afficher les sous-titres<small>{p.subtitles.length ? `${p.subtitles.length} lignes, issues de la transcription` : 'Transcris le rush pour les générer'}</small></span>
          </label>
          <div className="seg" role="radiogroup" aria-label="Style des sous-titres">
            <button className={p.subtitleStyle.mode === 'simple' ? 'on' : ''} title="Quelques mots à la fois, en blanc cerné de noir, le mot prononcé en couleur, toujours à la même hauteur"
              onClick={() => set({ subtitleStyle: { ...p.subtitleStyle, mode: 'simple' } })}>Simple</button>
            <button className={p.subtitleStyle.mode === 'lettreur' ? 'on' : ''} title="Ta voix lettrée comme le récitatif d’un comic : phrase entière dans un encadré jaune, mots forts en gras italique, placée loin des bulles et des visages"
              onClick={() => set({ subtitleStyle: { ...p.subtitleStyle, mode: 'lettreur' }, ...(p.background === 'blur' ? { background: 'paper' as Background } : {}) })}>Lettreur</button>
            <button className={p.subtitleStyle.mode === 'claque' ? 'on' : ''} title="Un seul mot à l’écran, gros, qui claque quand il est dit : il arrive à 115 % et se pose en 0,05 s, sans fondu (le style des comics sur TikTok)"
              onClick={() => set({ subtitleStyle: { ...p.subtitleStyle, mode: 'claque' } })}>1 mot</button>
            <button className={!p.subtitleStyle.mode || p.subtitleStyle.mode === 'classic' ? 'on' : ''} title="Sous-titres mot à mot (l’ancien style)" onClick={() => set({ subtitleStyle: { ...p.subtitleStyle, mode: 'classic' } })}>Mot à mot</button>
          </div>
          {p.subtitleStyle.mode === 'simple' ? (
            <>
              <Slider label="Position verticale" value={p.subtitleStyle.y} min={0.12} max={0.78} step={0.01}
                fmt={(v) => (v < 0.34 ? 'Haut' : v > 0.6 ? 'Bas' : 'Centre')} onChange={(v) => set({ subtitleStyle: { ...p.subtitleStyle, y: v } }, 'suby')} />
              <Slider label="Taille" value={p.subtitleStyle.size} min={0.7} max={1.4} step={0.05}
                fmt={(v) => Math.round(v * 100) + ' %'} onChange={(v) => set({ subtitleStyle: { ...p.subtitleStyle, size: v } }, 'subs')} />
              <label className="toggle">
                <input type="checkbox" checked={p.subtitleStyle.keywords !== false} onChange={(e) => set({ subtitleStyle: { ...p.subtitleStyle, keywords: e.target.checked } })} />
                <span className="switch" /><span>Mot prononcé en couleur<small>Le mot que tu dis passe dans la couleur d’accent</small></span>
              </label>
              {p.subtitles.length > 0 && !p.aroll && <BreathsPanel />}
            </>
          ) : p.subtitleStyle.mode === 'lettreur' ? (
            <>
              <Slider label="Taille" value={p.subtitleStyle.size} min={0.7} max={1.4} step={0.05}
                fmt={(v) => Math.round(v * 100) + ' %'} onChange={(v) => set({ subtitleStyle: { ...p.subtitleStyle, size: v } }, 'subs')} />
              {p.background === 'blur' && <p className="hint">Conseil : le fond « Papier » va avec l’encadré (Fond ci-dessus) ; le flou fait « montage automatique ».</p>}
              {p.subtitles.length > 0 && <button className="btn sm block" onClick={() => setUI({ reviewOpen: true })} title="Chaque phrase avec son image finale : Entrée pour valider, 1–5 autre case, P déplacer l’encadré, clic sur un mot pour l’appuyer">Relire phrase par phrase</button>}
              {p.subtitles.length > 0 && <StressEditor />}
              {p.subtitles.length > 0 && <LetterAI />}
              {p.subtitles.length > 0 && !p.aroll && <BreathsPanel />}
            </>
          ) : <>
          <div className="preset-grid">
            {PRESETS.map((x) => (
              <button key={x.v} className={`preset p-${x.v} ${p.subtitleStyle.preset === x.v ? 'on' : ''}`} onClick={() => set({ subtitleStyle: { ...p.subtitleStyle, preset: x.v } })}>
                <span className="preset-sample">Aa</span><span>{x.l}</span>
              </button>
            ))}
          </div>
          {p.subtitleStyle.mode !== 'claque' && <Slider label="Mots par ligne" value={p.subtitleStyle.maxWords} min={1} max={10} step={1} fmt={(v) => String(v)}
            onChange={(v) => { set({ subtitleStyle: { ...p.subtitleStyle, maxWords: v } }, 'subw'); rebuildSubtitles(); }} />}
          <Slider label="Position verticale" value={p.subtitleStyle.y} min={0.1} max={0.92} step={0.01}
            fmt={(v) => (v < 0.34 ? 'Haut' : v > 0.66 ? 'Bas' : 'Centre')} onChange={(v) => set({ subtitleStyle: { ...p.subtitleStyle, y: v } }, 'suby')} />
          <Slider label="Taille" value={p.subtitleStyle.size} min={0.5} max={1.8} step={0.05}
            fmt={(v) => Math.round(v * 100) + ' %'} onChange={(v) => set({ subtitleStyle: { ...p.subtitleStyle, size: v } }, 'subs')} />
          <label className="toggle">
            <input type="checkbox" checked={p.subtitleStyle.keywords !== false} onChange={(e) => set({ subtitleStyle: { ...p.subtitleStyle, keywords: e.target.checked } })} />
            <span className="switch" /><span>Mots importants en couleur<small>Noms, lieux, concepts et chiffres, dans la couleur d’accent</small></span>
          </label>
          </>}
          {p.subtitleStyle.mode !== 'lettreur' && <CharColorsPanel />}
          {p.subtitles.length > 0 && <SubtitleEditor />}
        </Section>
      )}
      <Section title="Personnage qui réagit">
        <ReactionPanel />
      </Section>
      <Section title="Textes des cases" aside={<button className="link-btn" onClick={applyDefaultCaptionToAll}>Appliquer partout</button>}>
        <div className="preset-grid">
          {PRESETS.map((x) => (
            <button key={x.v} className={`preset p-${x.v} ${dc.preset === x.v ? 'on' : ''}`} onClick={() => set({ defaultCaption: { ...dc, preset: x.v } })}>
              <span className="preset-sample">Aa</span><span>{x.l}</span>
            </button>
          ))}
        </div>
        <Seg value={dc.anim} options={ANIMS} onChange={(v) => set({ defaultCaption: { ...dc, anim: v } })} />
      </Section>
      <Section title="Signature">
        <input className="input" placeholder="@toncompte" value={p.watermark} onChange={(e) => set({ watermark: e.target.value }, 'wm')} />
        <p className="help">Affichée discrètement en haut à droite de la vidéo.</p>
      </Section>
      <Section title="Raccourcis">
        <ul className="shortcuts">
          <li><kbd>Espace</kbd> Lecture / pause</li>
          <li><kbd>←</kbd><kbd>→</kbd> Image par image</li>
          <li><kbd>J</kbd><kbd>K</kbd><kbd>L</kbd> Relire 2 s · pause · lecture (Maj : image par image)</li>
          <li><kbd>S</kbd> Couper au curseur · <kbd>[</kbd><kbd>]</kbd> raccourcir</li>
          <li><kbd>Alt</kbd> en tirant un plan : la suite reste calée sur la voix</li>
          <li><kbd>Suppr</kbd> Supprimer la sélection</li>
          <li><kbd>Ctrl</kbd><kbd>Z</kbd> Annuler</li>
          <li><kbd>A</kbd> Montage auto</li>
          <li><kbd>1</kbd><kbd>2</kbd><kbd>3</kbd> Rush · Découpe · Aperçu</li>
        </ul>
      </Section>
    </>
  );
}

/** the next panels in reading order after this one, for multi-panel shots */
function nextPanels(shot: Shot, n: number) {
  const all = getState().project.shots.filter((s) => s.pageId);
  const i = all.findIndex((s) => s.id === shot.id);
  return all.slice(i + 1, i + 1 + n).filter((s) => s.id !== shot.id).map((s) => ({ pageId: s.pageId!, rect: s.rect }));
}

/* ------------------------------------------------------------- face cam */

function ARollPanel({ ar }: { ar: ARoll }) {
  return (
    <>
      <div className="insp-title">
        <div><span className="eyebrow">Rush face caméra</span><h2 className="ellipsis" title={ar.name}>{ar.name}</h2></div>
        <button className="icon-btn ghost danger" title="Retirer le rush du projet" onClick={removeRush}><Trash2 size={16} /></button>
      </div>
      <button className="btn sm ghost block" onClick={() => setUI({ mode: 'rush' })}><FileVideo size={14} /> Ouvrir le dérushage</button>
      <Section title="Zooms">
        <Slider label="Zoom à chaque coupe" value={ar.punchIn} min={0} max={1} step={0.05}
          fmt={(v) => (v ? '+' + Math.round(v * 16) + ' %' : 'off')} onChange={(v) => patchAroll({ punchIn: v }, 'punch')} />
        <p className="help">Alterne les cadrages à chaque coupe pour masquer les sauts d’image, centré sur ton visage.</p>
        <Slider label="Poussée lente" value={ar.drift} min={0} max={1} step={0.05}
          fmt={(v) => (v ? Math.round(v * 100) + ' %' : 'off')} onChange={(v) => patchAroll({ drift: v }, 'drift')} />
      </Section>
      <Section title="Effets à la tête de lecture">
        <FxAdd />
      </Section>
      <LookSection />
      <Section title="Son">
        <Slider label="Volume de la voix" value={ar.volume} min={0} max={2} step={0.05}
          fmt={(v) => Math.round(v * 100) + ' %'} onChange={(v) => patchAroll({ volume: v }, 'avol')} />
      </Section>
      <Section title="Cadrage">
        <p className="help">Point de focus : {Math.round(ar.focus.x * 100)} % · {Math.round(ar.focus.y * 100)} %. Change-le dans l’onglet Rush avec « Centrer sur le visage ».</p>
      </Section>
    </>
  );
}

/* ---------------------------------------------------------- narration */

function MatchSection({ shot }: { shot: Shot }) {
  const [pick, setPick] = useState(false);
  const all = useStore((s) => s.project.shots);
  const m = shot.match!;
  const alts = (m.altPanels?.length ? m.altPanels.map((a, i) => ({ id: `alt${i}`, pageId: a.pageId, rect: a.rect } as Shot)) : m.alts.map((id) => all.find((x) => x.id === id))).filter((x): x is Shot => !!x && !!x.pageId);
  const level = m.conf >= 0.7 ? 'sûr' : m.conf >= 0.5 ? 'probable' : 'à vérifier';
  return (
    <Section title="Narration" aside={<span className={`conf c-${m.conf >= 0.7 ? 'hi' : m.conf >= 0.5 ? 'mid' : 'lo'}`}>{level} · {Math.round(m.conf * 100)} %</span>}>
      <blockquote className="said">« {m.sentence} »</blockquote>
      <p className="help">Case choisie par {m.source === 'google' ? 'Google (sens de la phrase)' : 'Forge (noms, mots et ordre de lecture)'}.</p>
      {alts.length > 0 && (
        <>
          <span className="muted">Autres cases possibles :</span>
          <div className="alts">
            {alts.map((a) => (
              <button key={a.id} title="Utiliser cette case" onClick={() => swapPanel(shot.id, a.pageId!, a.rect)}><AltThumb s={a} /></button>
            ))}
          </div>
        </>
      )}
      <div className="row-btns gap">
        {m.conf < 1 && <button className="btn sm" onClick={() => confirmMatch(shot.id)}>C’est la bonne</button>}
        <button className="btn sm ghost" onClick={() => setPick(!pick)}>Choisir une autre case…</button>
      </div>
      {pick && <PanelPicker onClose={() => setPick(false)} onPick={(pageId, rect) => swapPanel(shot.id, pageId, rect)} />}
    </Section>
  );
}

function AltThumb({ s }: { s: Shot }) {
  const page = useStore((st) => st.project.pages.find((p) => p.id === s.pageId));
  const a = page && getImage(page.mediaId);
  if (!page || !a) return null;
  const k = 54 / s.rect.h;
  return <div className="crop" style={{ width: Math.min(s.rect.w * k, 96), height: 54, backgroundImage: `url(${a.url})`, backgroundSize: `${page.width * k}px ${page.height * k}px`, backgroundPosition: `${-s.rect.x * k}px ${-s.rect.y * k}px` }} />;
}

/** placements the matcher wasn't sure about, to check one by one */
function ReviewList() {
  const project = useStore((s) => s.project);
  const timed = layoutShots(project).filter((t) => t.shot.match && t.shot.match.conf < 0.5);
  if (!timed.length) return null;
  return (
    <Section title={`À vérifier · ${timed.length}`}>
      <button className="btn sm block" onClick={() => setUI({ reviewOpen: true })} title="Une phrase à la fois, la case choisie et les autres candidates côte à côte, au clavier">Correction express ({timed.length})</button>
      <p className="help">Cases placées avec peu de certitude. Clique pour aller au plan, puis confirme ou choisis une autre case.</p>
      <div className="review-list">
        {timed.slice(0, 30).map((t) => (
          <button key={t.shot.id} className="review-item" onClick={() => { setUI({ selection: { kind: 'shot', id: t.shot.id }, mode: 'preview' }); seek(t.start + 0.01); }}>
            <span className="tc">{Math.floor(t.start / 60)}:{String(Math.floor(t.start % 60)).padStart(2, '0')}</span>
            <span className="ellipsis">{t.shot.match!.sentence}</span>
          </button>
        ))}
      </div>
    </Section>
  );
}

/** correct the subtitles line by line; the timing of each word is kept when the word count is unchanged */
/** « Lettreur »: each phrase as the viewer reads it; a click on a word stresses it (bold italic) or not */
const SPOT_FR: Record<NonNullable<Shot['letterSpot']>, string> = { tl: 'Haut gauche', tr: 'Haut droite', ml: 'Milieu gauche', mr: 'Milieu droite', bl: 'Bas gauche', br: 'Bas droite' };

/** where the caption box sits on this shot: automatic (away from balloons and faces) or a chosen corner */
function LetterSpotPicker({ shot }: { shot: Shot }) {
  const spots = ['tl', 'tr', 'ml', 'mr', 'bl', 'br'] as const;
  return (
    <Section title="Place de l’encadré">
      <div className="spot-grid" role="radiogroup" aria-label="Place de l’encadré">
        {spots.map((s) => (
          <button key={s} className={shot.letterSpot === s ? 'on' : ''} title={SPOT_FR[s]} aria-label={SPOT_FR[s]} onClick={() => patchShot(shot.id, { letterSpot: s })}>
            <span className={`spot-mark s-${s}`} />
          </button>
        ))}
      </div>
      {shot.letterSpot && <button className="btn sm ghost block" onClick={() => patchShot(shot.id, { letterSpot: undefined })}>Revenir à l’automatique</button>}
      <p className="help">{shot.letterSpot ? 'Si cette place cache une bulle ou un visage, Forge pose l’encadré ailleurs.' : 'Automatique : loin des bulles et des visages. Clique une place pour la choisir.'}</p>
    </Section>
  );
}

/** breaths after the punch lines: listed first, inserted on the user's click (undoable) */
function BreathsPanel() {
  const project = useStore((s) => s.project);
  const [mod, setMod] = useState<typeof import('../engine/breaths') | null>(null);
  const [open, setOpen] = useState(false);
  if (!open) return <button className="btn sm ghost block" onClick={() => { setOpen(true); void import('../engine/breaths').then(setMod); }}>Respirations après les phrases fortes</button>;
  if (!mod) return null;
  const pts = mod.breathPoints(project);
  return (
    <div className="breaths">
      {pts.length ? (
        <>
          <p className="hint">{pts.length} silence{pts.length > 1 ? 's' : ''} de 0,45 s proposé{pts.length > 1 ? 's' : ''} : l’image reste, la voix reprend ensuite. Ton enregistrement n’est pas coupé.</p>
          {pts.map((b) => (
            <div key={b.t} className="stress-row">
              <button className="link-btn" onClick={() => seek(b.t)} title="Aller à ce moment">{b.t.toFixed(1)} s</button>
              <span className="muted" title={b.why}>« {b.text} »</span>
            </div>
          ))}
          <button className="btn sm block" onClick={() => { update((p) => mod.withBreaths(p, mod.breathPoints(p)), 'breaths'); toast(`${pts.length} respiration${pts.length > 1 ? 's' : ''} ajoutée${pts.length > 1 ? 's' : ''} · Ctrl+Z pour annuler`); setOpen(false); }}>Ajouter ces respirations</button>
        </>
      ) : <p className="hint">Aucune phrase forte sans pause après elle : rien à ajouter.</p>}
    </div>
  );
}

/** the optional AI passes of the lettering: stressed words (text) and box places (frames of the video) */
function LetterAI() {
  const [busy, setBusy] = useState<string | null>(null);
  const stress = async () => {
    setBusy('Mots forts…');
    try {
      const { aiStress } = await import('../ai/tasks');
      const r = await aiStress(getState().project);
      if (r.via.provider === 'local') toast('Aucune IA texte autorisée : Forge garde ses propres choix (centre de contrôle IA).');
      else if (!r.filled) toast(`L’IA n’a rien changé${r.refused ? ` (${r.refused} réponse(s) refusée(s) : mots absents de la phrase)` : ''}.`);
      else {
        update((p) => ({ ...p, subtitleStyle: { ...p.subtitleStyle, stress: { ...r.stress, ...(p.subtitleStyle.stress ?? {}) } } }), 'aistress');
        toast(`Mots forts choisis par ${r.via.provider} sur ${r.filled} phrase(s)${r.refused ? `, ${r.refused} refusée(s)` : ''} · tes choix sont gardés · Ctrl+Z pour annuler`);
      }
    } catch (e) { toast((e as Error).message, 'error'); }
    setBusy(null);
  };
  const place = async () => {
    setBusy('Placement…');
    try {
      const [{ aiPlace }, { createRenderer }] = await Promise.all([import('../ai/tasks'), import('../engine/render')]);
      const p0 = getState().project;
      const { w, h } = FORMATS[p0.format];
      const k = 384 / Math.max(w, h);
      const c = document.createElement('canvas'); c.width = Math.round(w * k); c.height = Math.round(h * k);
      const rd = createRenderer(c.width, c.height);
      const bare = { ...p0, subtitleStyle: { ...p0.subtitleStyle, on: false } };
      const r = await aiPlace(p0, async (t) => { rd.draw(c.getContext('2d')!, bare, t); return c.toDataURL('image/jpeg', 0.7); }, (d, n) => setBusy(`Placement ${d}/${n}…`));
      const n = Object.keys(r.spots).length;
      if (!r.asked) toast('Toutes les cases ont déjà une place choisie.');
      else if (!r.via || r.via.provider === 'local') toast('Aucune IA qui lit les images n’est autorisée : le placement automatique de Forge reste en place.');
      else if (!n) toast('L’IA n’a proposé aucune place exploitable.');
      else {
        update((p) => ({ ...p, shots: p.shots.map((s) => (r.spots[s.id] && !s.letterSpot ? { ...s, letterSpot: r.spots[s.id] } : s)) }), 'aiplace');
        toast(`Place de l’encadré choisie par ${r.via.provider} sur ${n} case(s) · les bulles et visages restent protégés · Ctrl+Z pour annuler`);
      }
    } catch (e) { toast((e as Error).message, 'error'); }
    setBusy(null);
  };
  return (
    <div className="letter-ai">
      <div className="row-btns gap">
        <button className="btn sm" disabled={!!busy} onClick={() => void stress()} title="Envoie le texte des phrases (pas d’image). Seules les phrases que tu n’as pas retouchées changent.">Mots forts par l’IA</button>
        <button className="btn sm" disabled={!!busy} onClick={() => void place()} title="Envoie une petite image par case (sans sous-titres) à une IA qui lit les images. Seules les cases sans place choisie changent.">Placement par l’IA</button>
      </div>
      <p className="help">{busy ?? 'Optionnel. Suit le mode et le budget du centre de contrôle IA (Zéro coût : rien n’est envoyé sans ton accord).'}</p>
    </div>
  );
}

function StressEditor() {
  const subs = useStore((s) => s.project.subtitles);
  const style = useStore((s) => s.project.subtitleStyle);
  const chars = useStore((s) => s.project.shots);
  const [open, setOpen] = useState(false);
  const [mods, setMods] = useState<typeof import('../engine/lettering') | null>(null);
  const [keysOf, setKeysOf] = useState<((t: string[], e: string[]) => Set<string>) | null>(null);
  if (!open) return <button className="btn sm ghost block" onClick={() => { setOpen(true); void import('../engine/lettering').then(setMods); void import('../engine/scriptIntel').then((m) => setKeysOf(() => m.keywordsOf)); }}>Mots forts, phrase par phrase</button>;
  if (!mods || !keysOf) return null;
  const keys = keysOf(subs.map((x) => x.text), chars.flatMap((x) => x.chars ?? []));
  const phrases = mods.phrasesOf(subs);
  const toggle = (k: string, words: { w: string; em: boolean }[], i: number) => {
    const next = words.map((w, j) => (j === i ? !w.em : w.em));
    const list = words.filter((_, j) => next[j]).map((w) => w.w.replace(/[^\p{L}\p{N}'’-]/gu, ''));
    update((p) => ({ ...p, subtitleStyle: { ...p.subtitleStyle, stress: { ...(p.subtitleStyle.stress ?? {}), [k]: list } } }), 'stress' + k);
  };
  return (
    <div className="stress-editor">
      <p className="hint">Clique un mot pour le mettre en gras italique, ou l’enlever. Forge choisit seul tant que tu n’y touches pas.</p>
      {phrases.map((ph) => {
        const k = String(Math.round(ph.s * 1000));
        const words = mods.stressWords(ph.text, keys, style.stress?.[k]);
        return (
          <div key={k} className="stress-row">
            <button className="link-btn" onClick={() => seek(ph.s)} title="Aller à cette phrase">{ph.s.toFixed(1)} s</button>
            <span className="stress-words">{words.map((w, i) => <button key={i} className={w.em ? 'em' : ''} onClick={() => toggle(k, words, i)}>{w.w.toUpperCase()}</button>)}</span>
          </div>
        );
      })}
    </div>
  );
}

/**
 * each character's name in its own colour in the subtitles (Hulk in green): Forge's defaults
 * that the video says, and the user's own; a default can be switched off, a name added
 */
function CharColorsPanel() {
  const p = useStore((s) => s.project);
  const [name, setName] = useState('');
  const [color, setColor] = useState('#3CC23C');
  const own = p.charColors ?? {};
  const said = (n: string) => saysName(p.subtitles.map((sb) => sb.text), n);
  // the rows: the user's names, then the defaults the video says (and not already listed)
  const rows: { name: string; color: string; byDefault: boolean }[] = Object.entries(own).map(([n, c]) => ({ name: n, color: c, byDefault: Object.keys(DEFAULT_CHAR_COLORS).some((d) => d.toLowerCase() === n.toLowerCase()) }));
  for (const [n, c] of Object.entries(DEFAULT_CHAR_COLORS)) if (!rows.some((r) => r.name.toLowerCase() === n.toLowerCase()) && said(n)) rows.push({ name: n, color: c, byDefault: true });
  const setColorOf = (n: string, c: string, key?: string) => update((x) => ({ ...x, charColors: { ...(x.charColors ?? {}), [n]: c } }), key);
  const remove = (n: string, byDefault: boolean) => update((x) => {
    const next = { ...(x.charColors ?? {}) };
    delete next[n];
    // a default name is switched off, not removed (else it comes back on its own)
    if (byDefault) next[n] = '';
    return { ...x, charColors: next };
  });
  const suggestions = [...new Set([...(p.cast ?? []).map((c) => c.name), ...p.shots.flatMap((s) => s.chars ?? [])])].filter((n) => !rows.some((r) => r.name.toLowerCase() === n.toLowerCase()));
  const add = () => {
    const n = name.trim();
    if (!n) return;
    setColorOf(n, color);
    setName('');
  };
  return (
    <div className="char-colors">
      <p className="hint"><b>Couleur des personnages</b> : le nom dans sa couleur, dans les sous-titres et les textes des cases (Hulk en vert). Aussi dans l’assistant : « Thanos en violet ».</p>
      {rows.map((r) => (
        <div key={r.name} className="color-row">
          {r.color
            ? <input type="color" value={r.color} aria-label={`Couleur de ${r.name}`} onChange={(e) => setColorOf(r.name, e.target.value, 'cc' + r.name)} />
            : <button className="btn sm ghost" onClick={() => setColorOf(r.name, DEFAULT_CHAR_COLORS[Object.keys(DEFAULT_CHAR_COLORS).find((d) => d.toLowerCase() === r.name.toLowerCase()) ?? ''] ?? '#3CC23C')}>Remettre</button>}
          <span>{r.name}{r.color ? '' : ' · sans couleur'}{r.byDefault && r.color && !own[r.name] ? ' · par défaut' : ''}</span>
          {r.color && <button className="link-btn" title={r.byDefault ? 'Laisser ce nom dans la couleur normale' : 'Retirer'} onClick={() => remove(r.name, r.byDefault)}>{r.byDefault ? 'Sans couleur' : 'Retirer'}</button>}
        </div>
      ))}
      <div className="color-row">
        <input type="color" value={color} aria-label="Couleur du nouveau personnage" onChange={(e) => setColor(e.target.value)} />
        <input className="input sm" list="char-color-names" placeholder="Nom du personnage" value={name} onChange={(e) => setName(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') add(); }} />
        <datalist id="char-color-names">{suggestions.map((n) => <option key={n} value={n} />)}</datalist>
        <button className="btn sm" onClick={add} disabled={!name.trim()}>Ajouter</button>
      </div>
    </div>
  );
}

function SubtitleEditor() {
  const subs = useStore((s) => s.project.subtitles);
  const [open, setOpen] = useState(false);
  const fix = (i: number, text: string) => update((p) => ({
    ...p,
    subtitles: p.subtitles.map((sb, j) => {
      if (j !== i) return sb;
      const ws = text.trim().split(/\s+/).filter(Boolean);
      const words = ws.length === sb.words.length ? sb.words.map((w, k) => ({ ...w, w: ws[k] }))
        : ws.map((w, k) => ({ w, s: sb.s + ((sb.e - sb.s) * k) / ws.length, e: sb.s + ((sb.e - sb.s) * (k + 1)) / ws.length }));
      return { ...sb, text, words };
    }),
  }), 'subfix' + i);
  const [busy, setBusy] = useState(false);
  const punctuate = async () => {
    setBusy(true);
    try {
      const { aiPunctuate } = await import('../ai/tasks');
      const r = await aiPunctuate(subs.map((x) => x.text));
      if (!r.changed) toast(r.via.provider === 'local' ? 'Aucune IA disponible pour la ponctuation (centre de contrôle IA).' : 'Ponctuation déjà correcte.');
      else {
        update((p) => ({ ...p, subtitles: p.subtitles.map((sb, i) => (r.lines[i] === sb.text ? sb : { ...sb, text: r.lines[i], words: sb.words.map((w, k) => ({ ...w, w: r.lines[i].split(/\s+/)[k] ?? w.w })) })) }), 'punct');
        toast(`${r.changed} ligne(s) corrigée(s)${r.refused ? `, ${r.refused} refusée(s) (mots modifiés)` : ''} · Ctrl+Z pour annuler`);
      }
    } catch (e) { toast((e as Error).message, 'error'); }
    setBusy(false);
  };
  if (!open) return <button className="btn sm ghost block" onClick={() => setOpen(true)}>Corriger les sous-titres ({subs.length} lignes)</button>;
  return (
    <div className="sub-editor">
      <button className="btn sm" disabled={busy} onClick={() => void punctuate()} title="Ponctuation et majuscules par l’IA ; une ligne dont les mots changeraient est refusée">{busy ? 'Correction…' : 'Corriger la ponctuation (IA)'}</button>
      {subs.map((sb, i) => (
        <div key={i} className="sub-row">
          <button className="link-btn" onClick={() => seek(sb.s)} title="Aller à cette ligne">{sb.s.toFixed(1)} s</button>
          <input className="input sm" value={sb.text} onChange={(e) => fix(i, e.target.value)} />
        </div>
      ))}
      <p className="help">« Régénérer » ou « Mots par ligne » refont les lignes depuis la transcription et effacent ces corrections.</p>
    </div>
  );
}
