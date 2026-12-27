import type { CutoutPlan, Layout, Look, Motion, Project, Shot, Transition } from '../types';

/** a plan sent by the Encyclopédie: a known kind and rows of [x, y, w, h] fractions inside the page */
function isPlan(p: unknown): p is CutoutPlan {
  const q = p as CutoutPlan;
  return !!q && (q.kind === 'seule' || q.kind === 'pile' || q.kind === 'page') && Array.isArray(q.rows) && q.rows.length > 0
    && q.rows.every((r) => Array.isArray(r) && r.length > 0 && r.every((c) => Array.isArray(c) && c.length === 4
      && c.every((v) => typeof v === 'number' && v >= -0.01 && v <= 1.01) && c[2] > 0.01 && c[3] > 0.01)) && (q.focus === undefined || (Number.isInteger(q.focus) && q.focus >= 0 && q.focus < q.rows.length))
    && (q.box === undefined || (Array.isArray(q.box) && q.box.length === 4 && q.box.every((v) => typeof v === 'number' && v >= -0.01 && v <= 1.01) && q.box[2] > 0.01 && q.box[3] > 0.01))
    && (q.upto === undefined || (Number.isInteger(q.upto) && q.upto >= 0 && q.upto < q.rows.length))
    && (q.capY === undefined || (typeof q.capY === 'number' && q.capY >= 0.05 && q.capY <= 0.9))
    && (q.beats === undefined || (Array.isArray(q.beats) && q.beats.length <= 12 && q.beats.every((v) => typeof v === 'number' && v >= 0 && v <= 1)))
    && (q.slam === undefined || typeof q.slam === 'boolean') && (q.from === undefined || (Number.isInteger(q.from) && q.from >= -1 && q.from < q.rows.length)) && (q.page === undefined || typeof q.page === 'string');
}
import type { StoryPlan } from './story';
import { TRANSITION } from './effects';

/**
 * SOURCE HINTS — a script from the Encyclopédie Comics says, for each passage, which page of which issue proves
 * it. The matcher guesses from words; here the page is known. For every sentence that belongs to a cued passage,
 * the picture is taken from that page (the panel the matcher preferred if it is on it, else the panels of the
 * page in reading order, one after the other). Pure module, applied after `planStory`.
 */
/**
 * screen: 2 to 5 words shown on the picture while the passage starts (optional).
 * cut / camera / sound / shake: the edit the Encyclopédie decided for the passage (transition into its first
 * shot, camera move, sound at the change, impact shake 0..1) and `why`, its reason in French. All optional.
 * inner / flow: the transition(s) and the camera moves of the passage's next shots (the panels after the first),
 * so the whole passage moves, not only its start; a list of transitions is used in turn (never twice in a row). layout: 'page' opens the passage on the whole page.
 */
export interface ScriptCue {
  text: string; page: string; screen?: string;
  cut?: Transition; camera?: Motion; sound?: 'impact' | 'whoosh' | 'none'; shake?: number; why?: string;
  inner?: Transition | Transition[]; flow?: Motion[]; layout?: Layout;
  /** strength of the camera move 0..1 for every shot of the passage (0.3: the slow steady drift of comics channels) */
  intensity?: number;
  /** steady drift (constant speed) for every shot of the passage */
  linear?: boolean;
  /** 'fit': every panel of the passage shown whole (cut out on the background), never travelled along */
  framing?: 'fit' | 'fill';
  /** the cut-out panels shown by the passage's shots, in order (one plan per shot, never shown twice) */
  plans?: CutoutPlan[];
}

/** this passage comes with its edit decided, not only with the page that proves it */
export const decidesEdit = (c: ScriptCue) => !!(c.cut || c.camera || c.sound || c.shake || c.inner || c.flow?.length || c.layout || typeof c.intensity === 'number' || c.linear || c.framing || c.plans?.length);

/** the look of a whole series sent by the Encyclopédie (grade, grain, speed lines…): only known keys are kept */
const LOOK_KEYS = ['grade', 'vignette', 'grain', 'handheld', 'speedLines', 'motionBlur', 'chroma', 'paper', 'parallax', 'balloonPop', 'balloonMode', 'sharpen'] as const;
export function cueLook(look: unknown): Partial<Look> {
  if (!look || typeof look !== 'object') return {};
  const out: Record<string, unknown> = {};
  for (const k of LOOK_KEYS) if (k in (look as object)) out[k] = (look as Record<string, unknown>)[k];
  return out as Partial<Look>;
}

const MOTIONS: Motion[] = ['static', 'zoom-in', 'zoom-out', 'pan-left', 'pan-right', 'pan-up', 'pan-down', 'read', 'tour', 'page-glide', 'panel-nav', 'reveal'];

/**
 * The edit decided in the Encyclopédie, applied after the auto edit (the director and the creative profile
 * chose first): the first shot of each cued passage takes its transition, sound and shake, and its camera move.
 * Unknown names are ignored, so a newer Encyclopédie never breaks an older Forge. Shots the user edited
 * by hand (motion different from the auto stamp) keep their camera.
 */
export function applyCueMontage(shots: Shot[], cues: ScriptCue[], pages: { id: string; name: string }[] = []): Shot[] {
  const pageByName = new Map(pages.map((pg) => [pg.name.replace(/\.jpe?g$/i, ''), pg.id]));
  if (!cues.some(decidesEdit)) return shots;
  const seen = new Map<ScriptCue, number>();          // shots of each passage already met
  const out = shots.map((s) => {
    if (!s.match?.sentence) return s;
    const c = cueOf(s.match.sentence, cues);
    if (!c) return s;
    const k = seen.get(c) ?? 0;
    seen.set(c, k + 1);
    const handCam = !!s.auto && s.auto.motion !== s.motion;   // the user moved the camera: it stays
    let x: Shot = s;
    const why: string[] = [];
    const setTr = (t: Transition) => {
      const dur = t === 'cut' ? 0 : Math.min(s.duration * 0.45, Math.max(0.42, TRANSITION[t].minDur ?? 0.45));   // jamais trop rapide : l'œil suit
      x = { ...x, transition: t, transitionDur: +dur.toFixed(3) };
      why.push(`transition « ${TRANSITION[t].label} »`);
    };
    const setCam = (m: Motion) => {
      if (!MOTIONS.includes(m) || handCam) return;
      x = { ...x, motion: m, ...(x.auto ? { auto: { ...x.auto, motion: m } } : {}) };
      why.push(`caméra ${m}`);
    };
    const plan = c.plans?.length ? c.plans[Math.min(k, c.plans.length - 1)] : undefined;   // more shots than plans: the last one is held
    if (plan && isPlan(plan)) {
      // the scene goes on on the next page of the issue (the voice has stayed long on its page)
      const other = plan.page ? pageByName.get(plan.page.replace(/\.jpe?g$/i, '')) : undefined;
      if (other) { x = { ...x, pageId: other }; why.push('suite de la scène page voisine'); }
      x = { ...x, cutout: plan }; why.push(plan.kind === 'pile' ? 'cases découpées empilées' : plan.kind === 'seule' ? 'case seule plein écran' : 'page entière');
    }
    if (c.framing === 'fit' || c.framing === 'fill') { x = { ...x, framing: c.framing, keepFrame: c.framing === 'fit' }; why.push(c.framing === 'fit' ? 'case entière' : 'case plein cadre'); }
    if (c.linear) { x = { ...x, linear: true }; if (!why.length) why.push('dérive régulière'); }
    if (typeof c.intensity === 'number') { x = { ...x, intensity: Math.max(0, Math.min(1, c.intensity)) }; if (!why.length) why.push(`mouvement ${c.intensity}`); }
    if (k === 0) {
      if (c.cut && TRANSITION[c.cut]) setTr(c.cut);
      if (c.camera) setCam(c.camera);
      if (c.layout === 'page' && s.pageId && s.layout === 'full' && (!s.auto || s.auto.layout === s.layout)) { x = { ...x, layout: 'page' }; why.push('planche entière'); }
      if (c.sound === 'impact' || c.sound === 'whoosh' || c.sound === 'none') x = { ...x, sfx: c.sound };
      if (typeof c.shake === 'number' && c.shake > 0) x = { ...x, shake: Math.min(1, c.shake) };
    } else {
      // the next panels of the passage: the decided inner transition (the camera glide stays between panels of
      // one page when the passage asks for it) and the next camera move of the flow
      const inner = (Array.isArray(c.inner) ? c.inner : c.inner ? [c.inner] : []).filter((t) => TRANSITION[t]);
      if (inner.length) setTr(inner[(k - 1) % inner.length]);
      const m = c.flow?.length ? c.flow[(k - 1) % c.flow.length] : undefined;
      if (m) setCam(m);
    }
    if (x === s) return s;
    return { ...x, why: `montage décidé dans l’Encyclopédie${c.why ? ` (${c.why})` : ''} : ${why.join(', ') || 'son'}` };
  });
  // the same stack of panels on two shots in a row: the camera goes on from one panel to the next, no transition
  return out.map((s, i) => {
    const p = out[i - 1];
    if (!i || !s.cutout || !p?.cutout || p.pageId !== s.pageId || JSON.stringify(p.cutout.rows) !== JSON.stringify(s.cutout.rows)) return s;
    return { ...s, transition: 'cut', transitionDur: 0, sfx: 'none', shake: 0 };
  });
}

const norm = (s: string) => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, ' ').trim();
const words = (s: string) => new Set(norm(s).split(' ').filter((w) => w.length > 2));

/** the cue a sentence comes from: contained in it, or sharing most of its words */
export function cueOf(sentence: string, cues: ScriptCue[]): ScriptCue | null {
  const n = norm(sentence);
  if (!n) return null;
  let best: ScriptCue | null = null, bestScore = 0;
  for (const c of cues) {
    const cn = norm(c.text);
    if (cn.includes(n) || (n.length > 20 && n.includes(cn))) return c;
    const a = words(sentence), b = words(c.text);
    if (!a.size) continue;
    const shared = [...a].filter((w) => b.has(w)).length / a.size;
    if (shared > bestScore) { bestScore = shared; best = c; }
  }
  return bestScore >= 0.7 ? best : null;
}

export function applySourceHints(plan: StoryPlan, p: Project, panels: Shot[], sentences: { text: string }[]): StoryPlan {
  const cues = p.scriptCues ?? [];
  if (!cues.length) return plan;
  const pageByName = new Map(p.pages.map((pg) => [pg.name.replace(/\.jpe?g$/i, ''), pg.id]));
  const onPage = (pageId: string) => panels.filter((s) => s.pageId === pageId);
  const used = new Map<string, number>(); // next panel to use on each page, so a passage moves through its page
  const assign = plan.assign.map((a) => ({ ...a }));
  for (let i = 0; i < sentences.length; i++) {
    const cue = cueOf(sentences[i].text, cues);
    const pageId = cue ? pageByName.get(cue.page.replace(/\.jpe?g$/i, '')) : undefined;
    if (!pageId) continue;
    const list = onPage(pageId);
    if (!list.length) continue;
    let a = assign.find((x) => x.sentence === i);
    if (!a) { a = { sentence: i, shotId: null, conf: 0, alts: [], more: [] }; assign.push(a); }
    const current = list.find((s) => s.id === a!.shotId) ?? list.find((s) => a!.alts.includes(s.id));
    const k = used.get(pageId) ?? 0;
    const pick = current ?? list[k % list.length];
    if (!current) used.set(pageId, k + 1);
    if (a.shotId && a.shotId !== pick.id && !a.alts.includes(a.shotId)) a.alts = [a.shotId, ...a.alts];
    a.shotId = pick.id;
    a.conf = Math.max(a.conf, 0.9); // the page is the proof the script cites: certain
    a.alts = a.alts.filter((x) => x !== pick.id);
  }
  return { ...plan, assign: assign.sort((x, y) => x.sentence - y.sentence) };
}
