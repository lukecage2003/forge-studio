import { WALL } from '../engine/viz/wall';
import { CINE } from '../engine/cine';
import { HAND } from '../engine/sfxPack';
import { amend, getState, setUI, update } from '../store';
import {
  addCine, addDiagram, addFx, addSound, addTitleCard, analyzeComics, aiRecut, classifyWithGoogle, clearPage, confirmMatch, deleteSelection, describePanels, duplicateShot, importAudioFiles,
  mergeWithNext, movePanel, moveShot, overlaySelectedPanel, patchFx, patchOverlay, redetect, redetectClassic, removePage, researchComics, setCameraMode, setOverlaySound,
  setPageKind, splitAtPlayhead, splitPanel, swapAlternative, togglePageLock, enlargePages, flattenPage, originalPage, photoPage, togglePageSkip, trimToPlayhead, wholePage,
  toggleSpoiler, endSpoilerAt,
} from '../actions';
import { TRANSITION } from '../engine/effects';
import { MIX_FR, type MixKind } from '../engine/mix';
import { GRAND_FR, type GrandAct } from '../engine/grand';
import { AIR_FR, EDGE_FR, FIGURE, isBreaking, MOMENT_FR, PLACE_FR, type Air, type Breaking, type Edge, type MomentKind, type Place } from '../engine/moments';
import { comicNames } from '../engine/lexicon';
import { hasGoogle } from '../engine/google';
import { layoutShots } from '../engine/timeline';
import { play, seek } from '../engine/transport';
import { PAGE_KINDS, type AudioKind, type Motion, type OverlayPlace, type PageKind, type Pointed, type Project, type Shot, type Transition } from '../types';
import { pick } from './commands';
import { voiceSpeedOf } from '../engine/voiceSpeed';
import { setVoiceSpeed } from './voiceSpeed';
import { DISGUISES } from '../engine/disguise';
import { setDisguise } from './disguise';
import { withoutMarks } from './handPen';
import { withMark } from '../engine/marks';
import { uid } from './util';
import { toast } from '../components/Toast';
import { inPcApp } from './pcApp';
import { tidy, type MenuEntry, type MenuItem } from './menu';
import { CAST_VOICE_IDS, CAST_VOICES, castLines, speakerOf, withCastVoice, type CastVoice } from '../engine/castVoice';

/**
 * WHAT A RIGHT CLICK OFFERS, element by element. Every entry runs an action that already exists elsewhere in
 * the interface; an entry that cannot apply is left out (or greyed when its absence would surprise).
 */
const patchShot = (id: string, patch: Partial<Shot>) => update((p) => ({ ...p, shots: p.shots.map((s) => (s.id === id ? { ...s, ...patch } : s)) }));
const within = (t: number, a: number, d: number) => t > a + 0.1 && t < a + d - 0.1;
const playFrom = (t: number) => { setUI({ mode: 'preview' }); seek(t + 0.001); if (!getState().ui.playing) play(); };
const remove = (): MenuEntry => ({ label: 'Supprimer', keys: 'Suppr', danger: true, run: deleteSelection });
const atPlayhead = (start: number, duration: number): MenuItem[] => (within(getState().ui.playhead, start, duration)
  ? [{ label: 'Couper au curseur', keys: 'S', run: () => void splitAtPlayhead() }, { label: 'Commencer au curseur', keys: '[', run: () => void trimToPlayhead('start') }, { label: 'Finir au curseur', keys: ']', run: () => void trimToPlayhead('end') }, '-'] : []);

const CAMERA: [Motion, string][] = [['auto', 'Automatique'], ['static', 'Fixe'], ['zoom-in', 'Zoom avant'], ['zoom-out', 'Zoom arrière'], ['pan-left', 'Vers la gauche'], ['pan-right', 'Vers la droite'], ['pan-up', 'Vers le haut'], ['pan-down', 'Vers le bas'], ['read', 'Suivre les bulles']];
const TRANS: Transition[] = ['cut', 'glide', 'fade', 'slide', 'zoom', 'flash', 'dip'];

/** how this one shot is framed, when the edit alternates panel alone and page moves (engine/pageMoves) */
function framing(s: Shot): MenuItem[] {
  if (getState().project.alone !== true || !s.pageId || s.layout !== 'full' || s.inPage === 'reveal') return [];
  return s.inPage
    ? [{ label: 'Montrer la case seule', run: () => patchShot(s.id, { inPage: undefined, shared: undefined, transition: s.transition === 'glide' ? 'cut' : s.transition }) }]
    : [{ label: 'Faire voyager la caméra dans la page', title: 'La caméra glisse depuis la case précédente si elle est sur la même page', run: () => {
      const tl = layoutShots(getState().project), i = tl.findIndex((t) => t.shot.id === s.id), pv = tl[i - 1]?.shot;
      patchShot(s.id, { inPage: 'travel', shared: true, path: undefined, ...(pv?.pageId === s.pageId && i > 0 ? { transition: 'glide' as const, transitionDur: Math.min(1, Math.max(0.6, s.duration * 0.4)) } : {}) });
    } }];
}

/** « Case par case »: the panel alone, or one of the other styles (engine/mix); the menu says so when the panel does not lend itself to it */
function styles(s: Shot): MenuItem[] {
  if (!s.stage?.plain) return [];
  const put = (kind: MixKind | null) => void import('../engine/staging').then((m) => { const p = m.withStyle(getState().project, s.id, kind); if (p) { update(() => p); quiet(); } else toast(`« ${MIX_FR[kind!]} » ne convient pas à cette case : ${WHY[kind!]}.`); });
  return [{ label: 'Style de la case', items: [{ label: 'Case seule', checked: !s.stage.mix, run: () => put(null) }, ...(Object.keys(MIX_FR) as MixKind[]).map((k) => ({ label: MIX_FR[k], checked: s.stage?.mix?.kind === k, run: () => put(k) }))] }];
}
const WHY: Record<MixKind, string> = { duo: 'il faut une autre case juste après', pile: 'il faut trois cases différentes à la suite', regard: 'il faut un visage assez grand', detail: 'il faut une case large avec un visage, et deux secondes', plein: 'trop de dessin serait coupé', mur: 'il faut six cases déjà montrées, et deux secondes', rafale: 'il faut quatre cases déjà montrées, et presque deux secondes', suite: 'il faut au moins trois cases différentes à la suite', dominos: 'il faut quatre cases déjà montrées, et deux secondes et demie', couloir: 'il faut cinq cases déjà montrées, et deux secondes et demie', diagonale: 'il faut une autre case juste avant, et deux secondes', vote: 'il faut une autre case avant celle-ci', mosaique: 'il faut huit cases déjà montrées, deux secondes, et la couverture du comics' };
const NOT: Partial<Record<MomentKind | Breaking, string>> = { vit: 'il y faut un personnage', bruit: 'aucun bruit dessiné n’y est écrit', torche: 'il faut un visage à éclairer', saga: 'il faut au moins trois numéros dans la vidéo, et trois secondes', popup: 'elle est trop large pour tenir debout', oeil: 'il faut un visage assez grand dans la case d’avant, montrée seule', visage: 'il faut un visage net dans les deux cases, montrées seules', loupe: 'la voix ne s’arrête pas dans ce plan', maree: 'elle passe trop vite pour que l’encre ait le temps de monter', grand: 'elle passe trop vite, ou elle serait floue en plein écran' };

/** « Case par case »: the one strong moment of the panel, and the light touches around it (engine/moments) */
function moments(s: Shot): MenuItem[] {
  if (!s.stage?.plain || !s.pageId) return [];
  const m = s.stage.moment, now: string | undefined = m?.kind ?? (isBreaking(s.transition) ? s.transition : undefined);
  const put = (kind: MomentKind | Breaking | null) => {
    // the glass needs to know where to look: the detail is framed on the picture
    if (kind === 'loupe' && !s.point?.length) { seekShot(s.id); setUI({ mode: 'preview', pen: 'loupe' }); return; }
    void import('../engine/staging').then((S) => {
      const x = S.withMomentAt(getState().project, s.id, kind);
      if (x) { update(() => x); seekShot(s.id); quiet(); if (kind === 'vit' || kind === 'grand') void import('./handPen').then((h) => h.giveLife(s.id)); if (kind && FIGURE.has(kind)) void import('../engine/momentsSettle').then((m) => m.cutOut(getState().project, s.id)).then((ok) => { if (!ok) toast('Forge n’arrive pas à détacher un personnage dans cette case : elle reste comme elle est.'); }); } else toast(`« ${MOMENT_FR[kind!]} » ne convient pas à cette case : ${getState().project.shots[0]?.id === s.id && isBreaking(kind!) ? 'c’est la première' : NOT[kind!] ?? 'aucun mot fort n’est dit à cet endroit'}.`);
    });
  };
  const fight = (on: boolean) => void import('../engine/staging').then((S) => { const x = S.withFight(getState().project, s.id, on); if (x) update(() => x); else toast('Je n’entends pas ici un combat entre deux personnages nommés.'); });
  const heroes = [...new Set([...(s.chars ?? []), ...(s.stage.bars?.names ?? []), ...comicNames(getState().project).filter((n) => n.strong).map((n) => n.name)])].slice(0, 7);
  const touch = (t: Parameters<typeof import('../engine/moments').withTouch>[2]) => () => void import('../engine/moments').then((M) => update((p) => M.withTouch(p, s.id, t)));
  const one = <T extends string>(names: Record<T, string>, on: T | undefined, key: 'edge' | 'air'): MenuItem[] => (Object.keys(names) as T[]).map((k) => ({ label: names[k], checked: on === k, run: touch({ [key]: on === k ? null : k }) }));
  return [
    { label: 'Moment fort', title: 'Un seul par case : garde-les pour les grands instants', items: [{ label: 'Aucun', checked: !now, run: () => put(null) }, '-', ...(['grand', ...Object.keys(MOMENT_FR).filter((k) => k !== 'grand')] as (MomentKind | Breaking)[]).map((k) => ({ label: MOMENT_FR[k], checked: now === k, run: () => put(k) }))] },
    ...(m?.kind === 'grand' ? [great(s)] : []),
    ...(m?.kind === 'vit' ? [alive(s)] : [{ label: 'Donner vie à cette case', title: 'Cheveux, cape, lumière et profondeur : le dessin bouge, rien n’est redessiné', run: () => put('vit') }]),
    { label: 'Ambiance de la case', items: [...one<Edge>(EDGE_FR, m?.edge, 'edge'), '-', ...one<Air>(AIR_FR, m?.air, 'air'), '-',
      { label: 'Musique étouffée', checked: !!m?.hush, run: touch({ hush: !m?.hush }) }, { label: 'Le dernier mot résonne', checked: !!m?.echo, run: touch({ echo: !m?.echo }) }, { label: 'La batterie s’arrête juste avant', checked: !!m?.drums, run: touch({ drums: !m?.drums }) },
      '-', { label: 'Sol mouillé qui reflète la case', checked: !!m?.wet, run: touch({ wet: !m?.wet }) },
      ...(Object.keys(PLACE_FR) as Place[]).map((k) => ({ label: PLACE_FR[k], checked: m?.place === k, run: touch({ place: m?.place === k ? null : k }) })),
      ...(heroes.length ? [{ label: 'Thème du héros', title: 'Quelques notes à lui, les mêmes à chaque fois', items: [{ label: 'Aucun', checked: !m?.theme, run: touch({ theme: null }) }, ...heroes.map((n) => ({ label: n, checked: m?.theme === n, run: touch({ theme: n }) }))] }] : []),
      { label: 'Barres de vie du combat', checked: !!s.stage.bars, run: () => fight(!s.stage?.bars) },
      ...(inPcApp() ? ['-' as const, { label: 'Créer le bruitage de cette case…', title: 'Un son fait exprès, sur ta carte graphique', run: () => void import('./noises').then((n) => n.noiseOfShot(s.id)) }] : [])] },
  ];
}
/** the great moment: what happens, on which instant, where its light is (engine/grand) */
function great(s: Shot): MenuItem {
  const m = s.stage!.moment!, t = layoutShots(getState().project).find((x) => x.shot.id === s.id), here = t ? getState().ui.playhead - t.start : -1, inside = here > 0.02 && here < s.duration - 0.05;
  const set = (o: Parameters<typeof import('../engine/staging').withGrandAt>[2]) => () => void import('../engine/staging').then((S) => { const x = S.withGrandAt(getState().project, s.id, o); if (x) { update(() => x); void import('./handPen').then((h) => h.giveLife(s.id)); } else toast(`Ce grand moment ne convient pas à cette case : ${NOT.grand}.`); });
  return { label: 'Grand moment', title: 'La case s’ouvre en plein écran, une seule chose arrive', items: [
    ...(Object.keys(GRAND_FR) as GrandAct[]).map((k) => ({ label: GRAND_FR[k], checked: (m.act ?? 'arrive') === k, run: set({ act: k }) })), '-',
    { label: 'Il tombe à l’instant du curseur', disabled: !inside || s.stage?.mix?.screen === 'first', title: inside ? undefined : 'Place d’abord le curseur dans ce plan', run: set({ at: Math.round(here * 1000) / 1000 }) },
    { label: 'Toucher d’où vient la lumière…', title: 'Sinon Forge prend l’endroit le plus clair du dessin', run: () => { if (!inside) seekShot(s.id); setUI({ mode: 'preview', pen: 'lumiere' }); } },
    ...(m.lightAt ? [{ label: 'Laisser Forge placer la lumière', run: set({ lightAt: null }) }] : []), '-',
    { label: 'La case redevient simple', run: () => void import('../engine/staging').then((S) => { const x = S.withMomentAt(getState().project, s.id, null); if (x) update(() => x); }) },
  ] };
}
/** the panel that comes alive: what happens in it, at the instant under the cursor */
function alive(s: Shot): MenuItem {
  const a = s.stage!.moment!.alive ?? {}, t = layoutShots(getState().project).find((x) => x.shot.id === s.id), here = t ? getState().ui.playhead - t.start : 0, at = (least: number, most: number, usual: number) => Math.round((here > 0.05 && here < s.duration - 0.05 ? Math.min(most, Math.max(least, here)) : usual) * 100) / 100;
  const set = (x: Parameters<typeof import('../engine/moments').withAlive>[2]) => () => void import('../engine/moments').then((M) => { update((p) => M.withAlive(p, s.id, x)); void import('./handPen').then((h) => h.giveLife(s.id)); });
  const touch = (pen: 'flotte' | 'coup' | 'passe') => () => { if (here < 0 || here >= s.duration) seekShot(s.id); setUI({ mode: 'preview', pen }); };
  return { label: 'Case vivante', items: [
    { label: 'Toucher ce qui bouge', title: 'Forge le trouve souvent seul ; sinon, touche-le sur l’image', items: [
      { label: 'Ce qui flotte…', title: 'Une cape, une écharpe, une mèche', run: touch('flotte') }, { label: 'Ce qui part vers l’écran…', title: 'Un poing, une arme, au moment du curseur', run: touch('coup') }, { label: 'Ce qui traverse la case…', title: 'Un vaisseau, un tir, un oiseau', run: touch('passe') },
      ...(a.taps?.length || a.punchAt || a.flyAt ? ['-' as const, { label: 'Oublier ce que j’ai touché', run: set({ taps: null, flyAt: null, ...(a.punchAt ? { punchAt: null, punch: null } : {}) }) }] : [])] }, '-',
    { label: 'Les yeux s’allument', title: 'À l’instant du curseur', checked: a.eyes !== undefined, run: set({ eyes: a.eyes === undefined ? at(0.1, Math.max(0.1, s.duration - 1), s.duration * 0.4) : null }) },
    { label: 'Le coup part vers l’écran', title: 'Le poing ou l’arme de la case, à l’instant du curseur', checked: a.punch !== undefined, run: set({ punch: a.punch === undefined ? at(0.2, Math.max(0.2, s.duration - 0.9), s.duration * 0.4) : null, punchAt: null }) },
    { label: 'Une lumière monte, avec l’ombre de quelqu’un', title: 'Celle du personnage de la case d’après, si elle est vivante aussi', checked: a.light !== undefined, run: set({ light: a.light === undefined ? at(0.1, Math.max(0.1, s.duration - 1.5), Math.max(0.2, s.duration - 3.2)) : null }) }, '-',
    { label: 'Une alarme rouge tourne', checked: a.lamp === 'alerte', run: set({ lamp: a.lamp === 'alerte' ? null : 'alerte' }) },
    { label: 'Un néon vacille', checked: a.lamp === 'neon', run: set({ lamp: a.lamp === 'neon' ? null : 'neon' }) }, '-',
    { label: 'Elle sort du noir', checked: a.from === 'dark', run: set({ from: a.from === 'dark' ? null : 'dark' }) },
    { label: 'Elle sort de la lumière', checked: a.from === 'light', run: set({ from: a.from === 'light' ? null : 'light' }) },
    { label: 'Elle finit dans la lumière', checked: !!a.out, run: set({ out: a.out ? null : true }) }, '-',
    { label: 'La case redevient fixe', run: () => void import('../engine/staging').then((S) => { const x = S.withMomentAt(getState().project, s.id, null); if (x) update(() => x); }) },
  ] };
}
/** a silence just opened goes exactly where the voice is silent, once it has been listened to */
const quiet = () => void import('../engine/momentsSettle').then(async (m) => { const p = getState().project, x = await m.settlePauses(p); if (x !== p) amend((q) => (q.shots === p.shots ? x : q)); });
const seekShot = (id: string) => { const t = layoutShots(getState().project).find((x) => x.shot.id === id); if (t) seek(t.start + 0.001); };

/** a hand draws on the detail at the word being said (engine/pointing); a board of several panels has no single place for it */
function drawing(s: Shot): MenuItem[] {
  if (s.layout !== 'full' || s.diagram || s.stage?.mix) return [];
  const take = (pen: Pointed['form']) => () => setUI({ mode: 'preview', pen });
  return [{ label: 'Dessiner sur l’image', title: 'Un trait fait main, au mot que tu dis à cet instant', items: [{ label: 'Entourer', run: take('cercle') }, { label: 'Montrer d’une flèche', run: take('fleche') }, { label: 'Souligner', run: take('trait') }, ...(s.point?.length ? [{ label: 'Effacer les traits de ce plan', run: () => update((p) => withoutMarks(p, s)) }] : [])] }];
}

function castItems(p: Project, s: Shot): MenuItem[] {
  const now = p.castVoices?.on ? castLines(p).find((l) => l.shot === s.id)?.voice ?? null : null, set = (v: CastVoice | null) => () => update((x) => withCastVoice(x, s.id, v));
  return [{ label: 'La tienne', checked: !now, run: set(null) }, '-', ...CAST_VOICE_IDS.map((v) => ({ label: CAST_VOICES[v].label, title: CAST_VOICES[v].desc, checked: now === v, run: set(v) }))];
}
export function shotMenu(id: string): MenuItem[] {
  const { project: p, ui } = getState();
  const i = p.shots.findIndex((s) => s.id === id), s = p.shots[i], at = layoutShots(p).find((t) => t.shot.id === id);
  if (!s || !at) return [];
  setUI({ selection: { kind: 'shot', id }, activePageId: s.pageId ?? ui.activePageId });
  return tidy([
    { label: 'Lire à partir d’ici', run: () => playFrom(at.start) },
    !!s.pageId && ui.mode !== 'cut' && { label: 'Voir la case dans sa planche', run: () => setUI({ mode: 'cut', activePageId: s.pageId }) },
    '-',
    !!s.match?.altPanels?.length && { label: 'Essayer une autre case', title: 'La prochaine case proposée pour cette phrase', run: swapAlternative },
    !!s.match?.heard && { label: `Voix du personnage${speakerOf(s) ? ` (${speakerOf(s)})` : ''}`, title: 'Quand ta voix lit cette bulle', items: castItems(p, s) },
    { label: 'Spoiler', items: [{ label: 'Le spoiler commence ici', checked: p.spoiler?.from === id, run: () => void toggleSpoiler(id) }, !!p.spoiler && { label: 'On peut reprendre ici', checked: p.spoiler.to === id, run: () => endSpoilerAt(id) }, !!p.spoiler && { label: 'Enlever l’avertissement', run: () => void toggleSpoiler() }].filter((q) => !!q) as MenuItem[] },
    !!p.staging && !p.aroll && { label: 'Deux montages de ce passage…', title: 'Le tien et un autre, côte à côte, sur la même voix : tu gardes le meilleur', run: () => setUI({ twoCuts: at.start + 0.05 }) },
    !!s.match && s.match.conf < 0.5 && { label: 'C’est la bonne case', run: () => confirmMatch(id) },
    ...(s.pageId ? [
      { label: 'Caméra', items: [...CAMERA.map(([v, label]) => ({ label, checked: s.motion === v, run: () => void setCameraMode(id, v) })), ...(s.shared && s.path?.length ? ['-' as const, { label: 'Chaque case s’éveille quand elle arrive', checked: !!s.wake, run: () => update((p) => ({ ...p, shots: p.shots.map((q) => (q.id === id ? { ...q, wake: q.wake ? undefined : true as const } : q)) })) }] : [])] },
      ...framing(s),
      ...styles(s),
      ...moments(s),
      ...drawing(s),
    ] : []),
    (i > 0 || !!p.aroll) && { label: 'Transition d’entrée', items: TRANS.map((v) => ({ label: TRANSITION[v].label, checked: s.transition === v, run: () => patchShot(id, { transition: v, tp: undefined, transitionDur: Math.min(s.duration * 0.45, Math.max(s.transitionDur, 0.35)) }) })) },
    '-',
    within(ui.playhead, at.start, s.duration) && { label: 'Couper au curseur', keys: 'S', run: () => void splitAtPlayhead() },
    { label: 'Dupliquer', run: () => duplicateShot(id) },
    !!s.pageId && { label: 'Superposer cette case au curseur', run: () => void overlaySelectedPanel() },
    !p.aroll && i > 0 && { label: 'Déplacer avant', run: () => moveShot(i, i - 1) },
    !p.aroll && i < p.shots.length - 1 && { label: 'Déplacer après', run: () => moveShot(i, i + 2) },
    '-',
    remove(),
  ]);
}

export function audioMenu(id: string): MenuItem[] {
  const c = getState().project.audio.find((x) => x.id === id);
  if (!c) return [];
  setUI({ selection: { kind: 'audio', id } });
  const set = (patch: Partial<typeof c>) => update((p) => ({ ...p, audio: p.audio.map((x) => (x.id === id ? { ...x, ...patch } : x)) }));
  return tidy([
    { label: 'Lire à partir d’ici', run: () => playFrom(c.start) }, '-',
    ...atPlayhead(c.start, c.duration),
    { label: 'Volume', items: [[0, 'Muet'], [0.25, '25 %'], [0.5, '50 %'], [0.75, '75 %'], [1, '100 %']].map(([v, label]) => ({ label: label as string, checked: Math.abs(c.volume - (v as number)) < 0.01, run: () => set({ volume: v as number }) })) },
    ...(c.kind === 'voice' && !getState().project.aroll ? [{ label: 'Vitesse de la voix', title: 'Même timbre ; les images et les sous-titres suivent', items: [[0.9, '10 % plus lente'], [1, 'Normale'], [1.05, '5 % plus rapide'], [1.1, '10 % plus rapide'], [1.15, '15 % plus rapide'], [1.2, '20 % plus rapide'], [1.3, '30 % plus rapide']].map(([v, label]) => ({ label: label as string, checked: Math.abs(voiceSpeedOf(getState().project) - (v as number)) < 0.004, run: () => void setVoiceSpeed(v as number) })) }] : []),
    ...(c.kind === 'voice' ? [{ label: 'Masquer ma voix', title: 'Anonymat : une autre voix à l’écoute et à l’export, ta prise reste intacte', items: [{ label: 'Non, ma vraie voix', checked: !getState().project.mix?.disguise, run: () => setDisguise(undefined) }, ...(['naturelle', 'masquee', 'grave'] as const).map((k) => ({ label: DISGUISES[k].label, title: DISGUISES[k].desc, checked: getState().project.mix?.disguise === k, run: () => setDisguise(k) }))] }] : []),
    { label: c.fadeIn > 0.2 ? 'Retirer l’entrée en fondu' : 'Entrée en fondu', run: () => set({ fadeIn: c.fadeIn > 0.2 ? 0.02 : Math.min(1, c.duration / 3) }) },
    { label: c.fadeOut > 0.2 ? 'Retirer la sortie en fondu' : 'Sortie en fondu', run: () => set({ fadeOut: c.fadeOut > 0.2 ? 0.02 : Math.min(1.5, c.duration / 3) }) },
    '-', remove(),
  ]);
}

const PLACES: [OverlayPlace, string][] = [['full', 'Plein écran'], ['top', 'Moitié haute'], ['bottom', 'Moitié basse'], ['pip', 'Vignette dans un coin']];
export function overlayMenu(id: string): MenuItem[] {
  const o = getState().project.overlays?.find((x) => x.id === id);
  if (!o) return [];
  setUI({ selection: { kind: 'overlay', id } });
  return tidy([
    { label: 'Lire à partir d’ici', run: () => playFrom(o.start) }, '-',
    ...atPlayhead(o.start, o.duration),
    { label: 'Place à l’écran', items: PLACES.map(([v, label]) => ({ label, checked: o.place === v, run: () => patchOverlay(id, { place: v }) })) },
    o.source.kind === 'video' && { label: o.soundClip ? 'Retirer le son de la vidéo' : 'Garder le son de la vidéo', run: () => setOverlaySound(id, !o.soundClip) },
    '-', remove(),
  ]);
}

export function fxMenu(id: string): MenuItem[] {
  const { project: p, ui } = getState(), f = p.fx.find((x) => x.id === id);
  if (!f) return [];
  setUI({ selection: { kind: 'fx', id } });
  return tidy([
    { label: 'Lire à partir d’ici', run: () => playFrom(f.start) }, '-',
    ...atPlayhead(f.start, f.duration),
    { label: 'Déplacer au curseur', run: () => patchFx(id, { start: ui.playhead }) },
    '-', remove(),
  ]);
}

export function pageMenu(id: string): MenuItem[] {
  const { project: p, ui } = getState(), pg = p.pages.find((x) => x.id === id);
  if (!pg) return [];
  const n = p.shots.filter((s) => s.pageId === id).length;
  return tidy([
    (ui.mode !== 'cut' || ui.activePageId !== id) && { label: 'Ouvrir la planche', run: () => setUI({ activePageId: id, mode: 'cut', selection: { kind: 'page', id } }) },
    { label: pg.skip ? 'Remettre dans le montage' : 'Écarter du montage', run: () => togglePageSkip(id) },
    { label: 'Type de page', items: (Object.keys(PAGE_KINDS) as PageKind[]).map((k) => ({ label: PAGE_KINDS[k].label, checked: pg.kind === k, run: () => setPageKind(id, k) })) },
    '-',
    { label: 'Cases', disabled: pg.locked, items: pageCutMenu(id) },
    pg.fine ? { label: 'Revenir au scan d’origine', title: 'La copie agrandie n’est plus utilisée', run: () => originalPage(id) }
      : { label: 'Agrandir ×2, traits nets', title: 'Pour un scan trop petit (waifu2x, sur ton ordinateur). L’original est gardé.', run: () => void enlargePages([id]) },
    pg.photo ? { label: 'Revenir à la photo d’origine', title: 'La page redressée n’est plus utilisée', run: () => void photoPage(id) }
      : { label: 'Redresser la photo', disabled: pg.locked, title: 'Pour une page prise en photo, courbée ou de travers. La photo est gardée.', run: () => void flattenPage(id) },
    { label: pg.locked ? 'Déverrouiller les cases' : 'Verrouiller les cases', title: 'Verrouillée : ni la détection ni le montage automatique ne changent ses cases', run: () => togglePageLock(id) },
    '-',
    { label: 'Retirer la planche', danger: true, run: () => { if (!n || confirm('Retirer cette planche et ses cases ?')) removePage(id); } },
  ]);
}
/** how the panels of a page are cut out */
export const pageCutMenu = (id: string): MenuItem[] => [
  { label: 'Détecter à nouveau', title: 'IA locale, gratuite et hors ligne', run: () => void redetect(id) },
  { label: 'Détecter par les gouttières', title: 'Utile si l’IA se trompe', run: () => redetectClassic(id) },
  { label: 'Détecter avec Google', disabled: !hasGoogle(), title: hasGoogle() ? 'Google Gemini' : 'Ajoute ta clé Google dans les réglages', run: () => void aiRecut([id]) },
  '-',
  { label: 'Une seule case : la planche entière', run: () => wholePage(id) },
  { label: 'Effacer toutes les cases', danger: true, run: () => clearPage(id) },
  '-',
  { label: 'Sens de lecture', items: ([['ltr', 'BD, de gauche à droite'], ['rtl', 'Manga, de droite à gauche']] as const).map(([v, label]) => ({ label, checked: (getState().project.readingOrder ?? 'ltr') === v, run: () => update((p) => ({ ...p, readingOrder: v })) })) },
];
/** corrections of one panel, on its page */
export const panelFixes = (id: string): MenuItem[] => [
  { label: 'Fusionner avec la suivante', title: 'Mouvement gardé, durées additionnées', run: () => mergeWithNext(id) },
  { label: 'Couper en deux', title: 'Le long de la gouttière trouvée dans le dessin', run: () => splitPanel(id) },
  { label: 'Couper en haut / bas', run: () => splitPanel(id, 'h') },
  { label: 'Couper en gauche / droite', run: () => splitPanel(id, 'v') },
];
export const panelMenu = (id: string): MenuItem[] => {
  const base = shotMenu(id);
  return base.length ? tidy([{ label: 'Lire plus tôt', run: () => movePanel(id, -1) }, { label: 'Lire plus tard', run: () => movePanel(id, 1) }, { label: 'Corriger la case', items: panelFixes(id) }, '-', ...base]) : [];
};

const importAudio = (k: AudioKind) => pick('audio/*,video/mp4', true, (f) => void importAudioFiles(k, f));
/** a sound of the pack laid by hand: its strongest moment falls on the cursor */
const sfxMenu = (): MenuItem[] => [{ label: 'Mon fichier…', run: () => importAudio('sfx') }, '-', ...HAND.map((h) => ({ label: h.label, run: () => void addSound(h.label, h.sound) }))];
const addMenu = (): MenuItem[] => [
  { label: 'Carton titre', run: () => addTitleCard() },
  { label: 'Mot choc', run: () => addFx('callout') },
  { label: 'Image ou vidéo par-dessus', run: () => pick('image/*,video/*', true, (f) => void import('../actions').then((m) => m.importOverlayFiles(f))) },
  '-',
  { label: 'Schéma', items: [
    { label: 'Frise chronologique', run: () => addDiagram('timeline') }, { label: 'Réseau de personnages', run: () => addDiagram('network') }, { label: 'Tableau d’enquête', title: 'Tes cases épinglées, reliées par un fil rouge : pour expliquer qui est lié à qui', run: () => addDiagram('network', WALL) }, { label: 'Duel (VS)', run: () => addDiagram('versus') },
    { label: 'Classement', run: () => addDiagram('ranking') }, { label: 'Échelle de puissance', run: () => addDiagram('scale') }, { label: 'Carte animée', run: () => addDiagram('map') } ,
    { label: 'Globe et planisphère', run: () => addDiagram('world') }, { label: 'Arbre familial', run: () => addDiagram('tree') }, { label: 'Étapes ou cycle', run: () => addDiagram('process') }, { label: 'Courbe', run: () => addDiagram('chart') },
    { label: 'Système de mondes', run: () => addDiagram('stars') }, { label: 'Citation', run: () => addDiagram('quote') }] },
  { label: 'Effet cinéma', items: CINE.map((c) => ({ label: c.label, title: c.desc, run: () => addCine(c.id) })) },
  { label: 'Scène 3D', items: [{ label: 'Orbite de cases', run: () => addDiagram('orbit') }, { label: 'Cosmos', run: () => addDiagram('cosmos') }, { label: 'Paliers de puissance', run: () => addDiagram('tiers') }] },
  '-',
  { label: 'Visuels proposés par le script', title: 'Rôles des passages, personnages, dates, lieux et visuels à préparer', run: () => setUI({ scriptOpen: true }) },
];
export const readMenu = (): MenuItem[] => {
  const g = hasGoogle(), title = g ? undefined : 'Ajoute ta clé Google dans les réglages';
  return [
    { label: 'Lire les bulles (sur ton ordinateur)', run: () => void analyzeComics('local') },
    { label: 'Agrandir les petites pages, traits nets', title: 'Celles que la caméra montre de trop près. L’original est gardé.', run: () => void enlargePages() },
    { label: 'Décrire les cases (sur ton ordinateur)', title: 'Un modèle local regarde chaque case : le montage auto choisit mieux ses images', run: () => void describePanels() },
    '-',
    { label: 'Décrire les cases avec Google', disabled: !g, title, run: () => void analyzeComics('google') },
    { label: 'Identifier le numéro sur le web', disabled: !g, title, run: () => void researchComics() },
    { label: 'Classer les pages avec Google', disabled: !g, title, run: () => void classifyWithGoogle() },
  ];
};

/** an empty place of the timeline, at the time under the pointer */
export function timelineMenu(t: number, fit: () => void): MenuItem[] {
  return [
    { label: 'Lire à partir d’ici', run: () => playFrom(t) },
    { label: 'Placer le curseur ici', run: () => seek(t) },
    { label: 'À revoir ici', title: 'Un repère bleu reste à cet endroit. Clic droit dessus pour l’enlever.', run: () => update((p) => withMark(p, t, 'forge', uid('r_'))) },
    '-',
    { label: 'Ajouter', items: addMenu() },
    { label: 'Importer un son', items: [{ label: 'Voix off', run: () => importAudio('voice') }, { label: 'Musique', run: () => importAudio('music') }, { label: 'Bruitage', items: sfxMenu() }] },
    '-',
    { label: 'Voir toute la vidéo', run: fit },
  ];
}
/** the menu of whatever is selected (« Actions » button of the timeline) */
export function selectionMenu(): MenuItem[] {
  const s = getState().ui.selection;
  return s?.kind === 'shot' ? shotMenu(s.id) : s?.kind === 'audio' ? audioMenu(s.id) : s?.kind === 'overlay' ? overlayMenu(s.id) : s?.kind === 'fx' ? fxMenu(s.id) : s?.kind === 'page' ? pageMenu(s.id) : [];
}

/** the one « Ajouter » of the left column: pages, sound, face camera, then what is laid over the video */
export const addAnyMenu = (quickRecord: () => void): MenuItem[] => [
  { label: 'Planches', title: 'PDF, CBZ, CBR ou images', run: () => document.getElementById('import-pages')?.click() },
  { label: 'Depuis l’Encyclopédie Comics', title: 'Le dernier script envoyé depuis son Studio vidéo, avec ses pages', run: () => void import('./encyclopedie').then((m) => m.importFromEncyclopedie()) },
  '-',
  { label: 'Voix', items: [{ label: 'Voix off (fichier)', run: () => importAudio('voice') }, { label: 'M’enregistrer au prompteur', title: 'Coupe les blancs et les reprises', run: () => setUI({ recordOpen: true }) },
    { label: 'Enregistrement rapide', title: 'Sans prompteur, au curseur', run: quickRecord }] },
  { label: 'Musique', title: 'Tes morceaux, mixés au bon niveau', run: () => setUI({ libraryOpen: true }) },
  { label: 'Bruitage', title: 'Ton fichier, ou un son de Forge posé au curseur', items: sfxMenu() },
  { label: 'Rush face caméra', run: () => pick('video/*', false, (f) => f[0] && void import('../rush').then((m) => m.importRush(f[0]))) },
  '-',
  ...addMenu(),
];
