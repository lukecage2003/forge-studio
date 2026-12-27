import { useRef, useSyncExternalStore } from 'react';
import { ENGINE_VERSION } from './engine/rng';
import { newerMessage, schemaNotice, SCHEMA_VERSION, upgrade } from './lib/schema';
import type { Caption, Project, Selection, Shot } from './types';
import { observeShotEdit, setBrainScope } from './engine/brain';
import { uid } from './lib/util';
import { idb } from './lib/db';

type Mode = 'rush' | 'cut' | 'preview';

export interface UIState {
  selection: Selection;
  activePageId: string | null;
  playhead: number;
  playing: boolean;
  mode: Mode;
  pxPerSec: number;
  safeZones: boolean;
  exportOpen: boolean;
  autoOpen: boolean;
  settingsOpen: boolean;
  paletteOpen: boolean;
  /** drawing on the preview: what the next frame dragged there becomes */
  pen?: import('./types').Pointed['form'] | 'loupe' | 'flotte' | 'coup' | 'passe' | 'lumiere';
  /** the card of the keyboard shortcuts */
  keysOpen?: boolean;
  channelOpen: boolean;
  /** the calendar of the posts */
  calendarOpen: boolean;
  /** the translation of the subtitles, to read again */
  langsOpen: boolean;
  scriptOpen?: boolean;
  aiOpen?: boolean;
  assistantOpen?: boolean;
  claudeOpen?: boolean;
  /** the code that shows the film on the phone (lib/phone) */
  phoneOpen?: boolean;
  libraryOpen?: boolean;
  /** analysis of a video the user likes (engine/watch) */
  watchOpen?: boolean;
  sceneOpen?: boolean;
  takesOpen?: boolean;
  /** « Deux montages de ce passage »: the instant of the video it is about */
  twoCuts?: number;
  liveOpen?: boolean;
  /** express review of doubtful sentence → panel placements */
  reviewOpen?: boolean;
  /** the decision journal docked on the preview */
  liveLog?: boolean;
  /** notes of the last auto edit, for the live view */
  lastNotes?: string[];
  loop: boolean;
  busy: string | null;
  saved: 'saved' | 'saving' | 'dirty';
  /** projects window (studio) */
  projectsOpen?: boolean;
  /** task queue panel (production orchestrator) */
  tasksOpen?: boolean;
  /** storyboard window */
  storyboardOpen?: boolean;
  /** voice-over studio with the prompter */
  recordOpen?: boolean;
  /** a script on its way from the Encyclopédie, why it did not come, or one just sent (components/EncycloPanel) */
  encyclo?: { step: 'attente' } | { step: 'echec'; why: import('./lib/encyclopedie').EncycloFail } | { step: 'propose'; title: string; no: () => void };
  /** several projects produced one after the other */
  batchOpen?: boolean;
  /** ready to publish: checks, TikTok + Reels export, hooks, two parts, other language */
  publishOpen?: boolean;
  /** media library window */
  mediaOpen?: boolean;
  /** where projects are kept: a folder on disk, the browser, a folder waiting for access again, nothing yet */
  where?: 'folder' | 'browser' | 'reconnect' | 'none';
  /** name of the chosen folder */
  whereName?: string;
  /** current studio (workspace) and whether its panel is open */
  studio?: import('./lib/commands').StudioId;
  studioPanel?: boolean;
  /** dragging a free overlay in the preview sets its end position (its movement) */
  overlayEditEnd?: boolean;
  /** a request the assistant runs as it opens (from a command) */
  assistantAsk?: string;
}

export const defaultCaption = (): Omit<Caption, 'text'> => ({ preset: 'tiktok', anim: 'pop', y: 0.78, size: 1 });

export function newProject(): Project {
  return {
    id: uid('p_'),
    engine: ENGINE_VERSION,
    schemaVersion: SCHEMA_VERSION,
    name: 'Sans titre',
    format: '9:16',
    fps: 30,
    background: 'paper',
    bgColor: '#0B0B0D',
    readingOrder: 'ltr',
    ducking: true,
    duckLevel: 0.25,
    pages: [],
    shots: [],
    audio: [],
    defaultCaption: defaultCaption(),
    watermark: '',
    aroll: null,
    subtitles: [],
    // new projects: simple, readable subtitles (the comic caption box and the word-by-word style stay one click away)
    subtitleStyle: { ...defaultCaption(), anim: 'words', y: 0.7, on: true, maxWords: 3, mode: 'vivant' },
    progressBar: false,
    accent: '#FF5A1F',
    fx: [],
    overlays: [],
    look: { grade: 'natural', vignette: 0.25, grain: 0, cutout: true, handheld: 0.3, speedLines: true, motionBlur: true, parallax: true, balloonPop: true },
    autoSfx: { on: true, volume: 0.6 },
    mix: { voiceClean: true, target: -14 },
  };
}

/** bring projects saved by older versions up to date */
export function migrate(p: Project): Project {
  const base = newProject();
  return {
    ...base,
    ...p,
    // a project saved before the « lettreur » style keeps its word-by-word subtitles
    subtitleStyle: { ...base.subtitleStyle, mode: 'classic', ...(p.subtitleStyle ?? {}) },
    shots: (p.shots ?? []).map((s) => ({ ...s, layout: s.layout ?? 'full' })),
    aroll: p.aroll ?? null,
    subtitles: p.subtitles ?? [],
    fx: p.fx ?? [],
    look: { ...base.look, ...(p.look ?? {}) },
    autoSfx: p.autoSfx ?? base.autoSfx,
    engine: p.engine ?? 2,
    mix: { ...base.mix!, ...(p.mix ?? {}) },
  };
}

export function newShot(p: Project, partial: Partial<Shot>): Shot {
  return {
    id: uid('s_'),
    pageId: null,
    rect: { x: 0, y: 0, w: 100, h: 100 },
    duration: 2.5,
    framing: 'fit',
    motion: 'auto',
    intensity: 0.6,
    transition: p.shots.length ? 'glide' : 'cut',
    transitionDur: 0.5,
    shake: 0,
    layout: 'full',
    caption: { text: '', ...p.defaultCaption },
    ...partial,
  };
}

/* ----------------------------------------------------------- the store */

interface State { project: Project; ui: UIState; past: Project[]; future: Project[] }

let state: State = {
  project: newProject(),
  ui: {
    selection: null, activePageId: null, playhead: 0, playing: false, mode: 'cut',
    pxPerSec: 60, safeZones: true, exportOpen: false, autoOpen: false, settingsOpen: false, paletteOpen: false, channelOpen: false, langsOpen: false, calendarOpen: false, loop: false, busy: null, saved: 'saved',
  },
  past: [],
  future: [],
};
const subs = new Set<() => void>();
// the learned preferences follow the open project and its format (engine/brain scopes)
const emit = () => { setBrainScope(state.project.id, state.project.format); subs.forEach((f) => f()); };
const subscribe = (f: () => void) => (subs.add(f), () => subs.delete(f));

let lastKey = '';
let lastAt = 0;
let saveTimer: number | undefined;

const savedHooks = new Set<(p: Project, savedAt: string) => void>();
/** the studio listens here: every journaled state is then written to the project workspace */
export const onSaved = (fn: (p: Project, savedAt: string) => void) => { savedHooks.add(fn); return () => { savedHooks.delete(fn); }; };

/** another tab goes on with the work: this one writes nothing any more (lib/oneTab) */
let mute = false;
export const stopSaving = (on: boolean) => { mute = on; if (on) window.clearTimeout(saveTimer); };
export const savingStopped = () => mute;
/** when the user last changed something here (0: never) */
let editedAt = 0;
export const lastEditAt = () => editedAt;

function scheduleSave() {
  if (mute) return;
  window.clearTimeout(saveTimer);
  saveTimer = window.setTimeout(() => void journal(), 600);
}
/** crash-safe copy in IndexedDB (the journal), then the workspace hooks */
async function journal() {
  if (mute) return;
  window.clearTimeout(saveTimer);
  const p = state.project, savedAt = new Date().toISOString();
  setUI({ saved: 'saving' });
  await idb.put('projects', 'current', p);
  await idb.put('projects', '__journal', { id: p.id, savedAt });
  if (state.ui.saved === 'saving') setUI({ saved: 'saved' });
  savedHooks.forEach((f) => f(p, savedAt));
}
/** write now (before switching project, before a version) */
export const flushSave = () => journal();

/* ------------------------------------------------- undo history kept across sessions
   The last HIST states before and after are written per project, every 20 s when
   they changed and when Forge goes to the background (not on every edit: cheap). */
const HIST = 30;
let histDirty = false;
export const historyOf = () => ({ past: state.past.slice(-HIST), future: state.future.slice(0, HIST) });
export async function saveHistory() {
  if (!histDirty || mute) return;
  histDirty = false;
  const { past, future } = historyOf();
  await idb.put('projects', '__history:' + state.project.id, { id: state.project.id, past, future }).catch(() => { histDirty = true; });
}
/** put back the undo history of this project (from the browser, or from a .forge file) */
export function setHistory(past: Project[], future: Project[] = []) {
  const fix = (x: Project) => migrate(upgrade(x).project);
  state = { ...state, past: past.slice(-HIST).map(fix), future: future.slice(0, HIST).map(fix) };
  emit();
}
export async function restoreHistory(id = state.project.id): Promise<number> {
  const h = await idb.get<{ id: string; past: Project[]; future: Project[] }>('projects', '__history:' + id).catch(() => undefined);
  if (!h || h.id !== state.project.id || state.past.length) return 0;
  setHistory(h.past ?? [], h.future ?? []);
  return state.past.length;
}
if (typeof window !== 'undefined' && typeof document !== 'undefined') {
  window.setInterval(() => void saveHistory(), 20000);
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') void saveHistory(); });
  window.addEventListener('pagehide', () => void saveHistory());
}

/** Mutate the project. `key` coalesces rapid edits (sliders, drags) into a single undo step. */
export function update(fn: (p: Project) => Project, key?: string) {
  histDirty = true;
  const now = performance.now();
  const coalesce = key && key === lastKey && now - lastAt < 800;
  lastKey = key ?? '';
  lastAt = now;
  const next = fn(state.project);
  if (next === state.project) return;
  editedAt = Date.now();
  state = {
    ...state,
    project: next,
    past: coalesce ? state.past : [...state.past.slice(-80), state.project],
    future: [],
    ui: { ...state.ui, saved: 'dirty' },
  };
  emit();
  scheduleSave();
}

/**
 * a better picture of the same thing (a page drawn sharper in the background): given to the project and to every step
 * of its history, so that it is no step of its own and undoing something else does not lose it
 */
export function updateSilently(fn: (p: Project) => Project) {
  histDirty = true;
  state = { ...state, project: fn(state.project), past: state.past.map(fn), future: state.future.map(fn), ui: { ...state.ui, saved: 'dirty' } };
  emit();
  scheduleSave();
}

/** several changes the user asked for in one go: one undo step for all of them */
export function updateTogether(run: () => void) {
  const { past, project } = state;
  run();
  if (state.project !== project) state = { ...state, past: [...past.slice(-80), project] };
  lastKey = '';
}

/**
 * Derived analysis data (balloon boxes found on the shots, measures): applied to the current state without an
 * undo step of its own, so Ctrl+Z after an edit undoes the edit, not a background detection.
 */
export function amend(fn: (p: Project) => Project) {
  const next = fn(state.project);
  if (next === state.project) return;
  histDirty = true;
  state = { ...state, project: next, ui: { ...state.ui, saved: 'dirty' } };
  emit();
  scheduleSave();
}

export function setUI(patch: Partial<UIState>) {
  state = { ...state, ui: { ...state.ui, ...patch } };
  emit();
}

export function undo() {
  histDirty = true;
  const prev = state.past[state.past.length - 1];
  if (!prev) return;
  state = { ...state, project: prev, past: state.past.slice(0, -1), future: [state.project, ...state.future] };
  lastKey = '';
  emit();
  scheduleSave();
}
export function redo() {
  histDirty = true;
  const nxt = state.future[0];
  if (!nxt) return;
  state = { ...state, project: nxt, future: state.future.slice(1), past: [...state.past, state.project] };
  lastKey = '';
  emit();
  scheduleSave();
}

export function loadProject(p: Project) {
  const up = upgrade(p);
  if (up.newer) schemaNotice(newerMessage(up.from));
  if (!up.newer && up.project.accent !== p.accent) schemaNotice('Ce projet passe du jaune au bleu, la nouvelle couleur de ta chaîne. Tu peux en choisir une autre dans les réglages du projet.', 'info');
  p = migrate(up.project);
  state = { ...state, project: p, past: [], future: [], ui: { ...state.ui, selection: null, playhead: 0, activePageId: p.pages[0]?.id ?? null } };
  emit();
  scheduleSave();
}

export const getState = () => state;
/** same values in a new array/object (filter, map…) are treated as unchanged: a selector can never loop React */
function shallowEqual(a: unknown, b: unknown) {
  if (Object.is(a, b)) return true;
  if (!a || !b || typeof a !== 'object' || typeof b !== 'object') return false;
  if (Array.isArray(a)) return Array.isArray(b) && a.length === b.length && a.every((v, i) => Object.is(v, b[i]));
  const ka = Object.keys(a as object), kb = Object.keys(b as object);
  return ka.length === kb.length && ka.every((k) => Object.is((a as Record<string, unknown>)[k], (b as Record<string, unknown>)[k]));
}
export function useStore<T>(sel: (s: State) => T): T {
  const last = useRef<{ v: T } | null>(null);
  const get = () => {
    const v = sel(state);
    if (last.current && shallowEqual(last.current.v, v)) return last.current.v;
    last.current = { v };
    return v;
  };
  return useSyncExternalStore(subscribe, get);
}
export const useProject = () => useStore((s) => s.project);
export const useHistory = () => ({
  canUndo: useStore((s) => s.past.length > 0),
  canRedo: useStore((s) => s.future.length > 0),
});

/* ------------------------------------------------------------- helpers */

// learn from corrections once per gesture: a drag or a slider sends many edits,
// Forge Brain sees the original value and the final one.
let pendingObs: { id: string; key: string; orig: Shot; patch: Partial<Shot>; timer: number } | null = null;
function flushObs() {
  if (!pendingObs) return;
  window.clearTimeout(pendingObs.timer);
  observeShotEdit(pendingObs.orig, pendingObs.patch);
  pendingObs = null;
}

export const patchShot = (id: string, patch: Partial<Shot>, key?: string) => {
  const cur = state.project.shots.find((s) => s.id === id);
  if (cur?.auto) {
    const k = key ?? '';
    if (pendingObs && (pendingObs.id !== id || pendingObs.key !== k || !k)) flushObs();
    if (!pendingObs) pendingObs = { id, key: k, orig: cur, patch: {}, timer: 0 };
    pendingObs.patch = { ...pendingObs.patch, ...patch };
    window.clearTimeout(pendingObs.timer);
    pendingObs.timer = window.setTimeout(flushObs, k ? 900 : 0);
  }
  update((p) => ({ ...p, shots: p.shots.map((s) => (s.id === id ? { ...s, ...patch } : s)) }), key);
};

export const patchCaption = (id: string, patch: Partial<Caption>, key?: string) =>
  update((p) => ({ ...p, shots: p.shots.map((s) => (s.id === id ? { ...s, caption: { ...s.caption, ...patch } } : s)) }), key);
