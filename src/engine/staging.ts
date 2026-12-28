/**
 * STAGING — how each idea of the voice is put on screen (« Mise en scène »).
 *
 * The matching (engine/auto) says WHICH panel goes with a sentence. This module decides HOW it is shown, as an
 * editor would: the sentence is cut into its ideas, and each idea gets the treatment its meaning and the shape of
 * the drawing ask for: a travel through the page, a slow push on a face, a tight view that opens on the whole
 * page, a page shown then entered, rows of panels falling in step with the words, two panels facing each other,
 * a tall drawing swept from top to bottom, a panel held whole. Never the same treatment twice in a row, never
 * enlarged past what the scan can give, a cut always just before the word it illustrates.
 *
 * Four variants share the same reading of the story and differ in pace and taste; « Case par case » goes its own way
 * (engine/cases): one phrase, one panel cut out, no effect. Pure and deterministic, made
 * from the voice and the matched panels only, so a variant can be swapped at any time (`aim` keeps the panel each
 * shot is about). Shots the user changed by hand, title cards and diagrams are never touched. Every choice says why.
 */
import { FORMATS } from '../types';
import type { Format, FxItem, Motion, Overlay, Page, Pointed, Project, Rect, Shot, Subtitle, Transition, Word } from '../types';
import { alone, isTogether, mixStyles, styled, together, type MixBy, type MixKind } from './mix';
import { planFights, withoutBars } from './fight';
import { followed, grand, grandAsked, grandByForge, isGrand, livesByForge, planGrands, unfollowed, withoutGrands, type GrandAct } from './grand';
import { heroesSaid } from './heroes';
import { calm, matchLooks, planLives, planMoments, withMoment, type Breaking, type MomentBy, type MomentKind } from './moments';
import { closePauses, openPause, pauseOf } from './pauses';
import { withBreaths as openSilences, type Breath } from './breaths';
import { caseCamera, caseMove, caseMusic, caseWidth, coverCamera, CASE_FR, HITS, PUSH_EVERY, shapeOf, wayTo, type CaseHit, type CaseMove, type CaseSay } from './cases';
import { faceAfter, REACT, turnAt } from './reaction';
import { CLAUDE, styledShots } from './directed';
import { decidesEdit } from './sourceHints';
import { openingsFor, saidFirst, SUB_ANIMS, withBreaths, withOpening, withoutOpening, type OpeningId } from './identity';
import { leaning, type Theme } from './angle';
import { glideTime, keepInside, withArcs, type CamKey } from './camerapath';
import { narration } from './narration';
import { heroFocus, lookedAt, roomBefore } from './pageFaces';
import { cachedLines } from './paddleOcr';
import { heardAt, heardBox } from './readAlong';
import { calledAt, shownWith } from './pointing';
import { darkMoments, musicCurve, spotlights, untouched, withSpotCamera } from './pro';
import { withRelief } from './relief';
import { epicMoments } from './epic';
import { subjectOf, suited } from './subject';
import { gazeOf, alternate, calmer, clearPart, goesOn, handled, pageCamera, ruled, screenCamera, simplyTold, thrownAt, unruled } from './alternate';
import { captionPlaces, cutoutBoxes, FINE_CLOSER, STAGE_UPSCALE } from './render';
import { drawnSound } from './sfxPack';
import { chunksOf, leaves } from './simpleSubs';
import { withTaste } from './taste';
import { withLoopBack, withoutLoopBack } from './loop';
import { layoutShots, videoDuration, type TimedShot } from './timeline';
import { sameness } from './filmed';

export type StagingId = 'cases' | 'cinema' | 'percutant' | 'pose';
export type Treat = 'travel' | 'push' | 'open' | 'page' | 'tilt' | 'card' | 'split' | 'stack';
export interface StageInfo { treat: Treat; aim: Rect }

interface Variant {
  label: string; hint: string;
  /** seconds an idea stays on screen */
  min: number; max: number;
  /** taste: added to the score of each treatment */
  likes: Partial<Record<Treat, number>>;
  /** entrances of a new part of the story, in turn, and the seconds between two of them */
  enter: Transition[]; enterEvery: number;
  /** entrances of the strong moments, in turn, and the seconds between two of them */
  hit: Transition[]; hitEvery: number;
  /** how far the camera goes in a push (share of the view) */
  push: number;
  shake: number;
  dark: boolean;
  /** grand effects allowed in the whole video (engine/epic) */
  epic: number;
}
export const STAGINGS: Record<StagingId, Variant> = {
  cases: { label: 'Case par case', hint: 'Une phrase, une case découpée sur fond sombre : la caméra avance, parcourt, recule ou se tient, sans effet', min: 1, max: 4.4, likes: {},
    enter: ['slide'], enterEvery: 16, hit: ['cut'], hitEvery: HITS.apart, push: 0.2, shake: 0, dark: false, epic: 0 },
  cinema: { label: 'Cinéma', hint: 'La caméra voyage dans les pages, quelques chocs bien placés', min: 1.5, max: 3.6, likes: { travel: 0.5, open: 0.3 },
    enter: ['fade', 'crosszoom', 'slide', 'defocus', 'iris', 'dip', 'zoom'], enterEvery: 5, hit: ['flash', 'impact', 'flash'], hitEvery: 13, push: 0.2, shake: 0.55, dark: true, epic: 3 },
  percutant: { label: 'Percutant', hint: 'Plans courts, écrans partagés, rythme TikTok', min: 1, max: 2.3, likes: { stack: 0.8, split: 0.8, push: 0.2 },
    enter: ['whip', 'slide', 'crosszoom', 'smear', 'zoom', 'wipe'], enterEvery: 3.5, hit: ['impact', 'flash'], hitEvery: 7, push: 0.3, shake: 0.8, dark: true, epic: 0 },
  pose: { label: 'Posé', hint: 'Plans longs, mouvements lents, pour laisser parler le dessin', min: 2.6, max: 6, likes: { push: 0.4, card: 0.5, page: 0.4, split: -0.6 },
    enter: ['fade', 'dip', 'defocus'], enterEvery: 8, hit: ['flash', 'dip'], hitEvery: 28, push: 0.13, shake: 0.25, dark: false, epic: 0 },
};
export const STAGING_IDS = Object.keys(STAGINGS) as StagingId[];
export const isStagingId = (v: unknown): v is StagingId => typeof v === 'string' && v in STAGINGS;

/** the cut comes this long before the word: seen at the moment it is heard */
const LEAD = 0.05;

const plain = (t: string) => ` ${t.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/œ/g, 'oe').replace(/[’']/g, ' ').replace(/[^a-z0-9? ]+/g, ' ').replace(/\s+/g, ' ')} `;
/* what an idea is about: French first, English for the copies in the other language */
const SAYS = {
  shock: / (meur[ts]?|meurent|mort[es]?|tu(e|er|ee?s?)|detrui\w*|explos\w*|abat\w*|assassin\w*|massacr\w*|ecras\w*|percut\w*|disparait|disparaissent|sacrifi\w*|die[sd]?|dead|kill\w*|destroy\w*|explode\w*|crash\w*|murder\w*) /,
  reveal: / (appara\w*|surgi\w*|revel\w*|decouvr\w*|secret\w*|en realite|en fait|soudain|tout a coup|change|geant\w*|immense|gigantesque|enorme|ciel|appears?|reveal\w*|discover\w*|suddenly|giant|huge|sky|actually) /,
  oppose: / (contre|face a|deux|entre|ou bien|un autre|une autre|l autre|tandis que|alors que|mais|sauf que|versus|vs|against|two|between|while|whereas|another|but) /,
  move: / (puis|ensuite|alors|avanc\w*|descend\w*|cour[ts]?|courent|fui\w*|poursui\w*|attaqu\w*|frapp\w*|lanc\w*|traverse\w*|emmen\w*|amen\w*|arriv\w*|rejoin\w*|then|next|runs?|chas\w*|attack\w*|walks?|arrives?|goes) /,
  place: / (il y a|annees?|pays|monde|ville|planete|terre|univers|royaume|palais|jungle|cache|pendant ce temps|ailleurs|le lendemain|years? ago|country|world|city|planet|earth|universe|kingdom|meanwhile|elsewhere|the next day) /,
  look: / (regarde\w*|yeux|visage|retiens|retenez|garde[sz]?|imagine[zs]?|dit|repond|murmur\w*|supplie|priere|look\w*|eyes|face|remember|imagine|says?|whisper\w*|prays?) /,
};
type Say = keyof typeof SAYS;
/** the share of the sentences that speak of each theme (0 to 1), to choose the angle of the video */
export function themesOf(p: Project): Record<Theme, number> {
  const { sentences } = narration(p), n = Math.max(1, sentences.length);
  return Object.fromEntries((Object.keys(SAYS) as Say[]).map((s) => [s, sentences.filter((q) => SAYS[s].test(plain(q.words.map((w) => w.w).join(' ')))).length / n])) as Record<Theme, number>;
}
/** what a phrase speaks of */
export const saysOf = (text: string): Set<Say> => { const t = plain(text); return new Set((Object.keys(SAYS) as Say[]).filter((s) => SAYS[s].test(t))); };
const LIST = /,[^,]+(,| et | and )/;

/* ------------------------------------------------------------------ ideas */

const LINK = /^(et|mais|puis|donc|car|ou|qui|que|qu|pour|quand|alors|sauf|parce|avant|apres|sous|dans|and|but|then|so|or|who|that|when|because|before|after|with|avec)$/;
const bare = (w: string) => w.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/œ/g, 'oe').replace(/[’'].*$/, '').replace(/[^a-z0-9]/g, '');

export interface Idea { words: Word[]; text: string }
const spanOf = (a: Word[]) => a[a.length - 1].e - a[0].s;
/** the best place to cut these words in two, each part at least `min` seconds long (-1: none) */
function joint(ws: Word[], min: number): { best: number; top: number } {
  let best = -1, top = -Infinity;
  for (let k = 1; k < ws.length; k++) {
    const a = ws[k].s - ws[0].s, b = ws[ws.length - 1].e - ws[k].s;
    if (a < min || b < min) continue;
    const gap = Math.max(0, ws[k].s - ws[k - 1].e);
    const q = (/[,;:—–]["”’)]?$/.test(ws[k - 1].w) ? 2.2 : 0) + Math.min(2, gap * 5) + (LINK.test(bare(ws[k].w)) ? 1 : 0)
      - (LINK.test(bare(ws[k - 1].w)) || bare(ws[k - 1].w).length < 3 ? 1.2 : 0) - Math.abs(a - b) / (a + b) * 0.8;
    if (q > top) { top = q; best = k; }
  }
  return { best, top };
}
/** at least `n` ideas, when the words last long enough for it: the longest one is cut again (several panels chosen for one sentence) */
export function atLeast(list: Idea[], n: number, min = 0.7): Idea[] {
  const out = [...list], idea = (ws: Word[]): Idea => ({ words: ws, text: ws.map((w) => w.w).join(' ') });
  while (out.length < n) {
    const cut = out.map((q, i) => ({ i, ...(q.words.length > 1 ? joint(q.words, min) : { best: -1 }), d: q.words.length ? spanOf(q.words) : 0 })).filter((x) => x.best > 0).sort((a, b) => b.d - a.d)[0];
    if (!cut) break;
    const ws = out[cut.i].words;
    out.splice(cut.i, 1, idea(ws.slice(0, cut.best)), idea(ws.slice(cut.best)));
  }
  return out;
}
/** the sentence cut into its ideas: at the commas and the breaths first, then before a link word; each long enough to be seen */
export function ideas(words: Word[], min: number, max: number): Idea[] {
  if (!words.length) return [];
  const split = (ws: Word[]): Word[][] => {
    // from the start of one idea to the start of the next is what the eye gets
    if (ws.length < 4 || spanOf(ws) < 2 * min) return [ws];
    const { best, top } = joint(ws, min);
    if (best < 0) return [ws];
    // a clear articulation is a cut; without one, only an idea held too long is divided
    if (top < 1 && spanOf(ws) <= max) return [ws];
    return [...split(ws.slice(0, best)), ...split(ws.slice(best))];
  };
  return split(words).map((ws) => ({ words: ws, text: ws.map((w) => w.w).join(' ') }));
}

/* --------------------------------------------------------------- geometry */

interface View { cx: number; cy: number; vw: number }
interface Geo { W: number; H: number; A: number }
const mid = (r: Rect) => ({ x: r.x + r.w / 2, y: r.y + r.h / 2 });
const near = (a: Rect, b: Rect) => Math.abs(a.x - b.x) + Math.abs(a.y - b.y) + Math.abs(a.w - b.w) + Math.abs(a.h - b.h) < 24;
const covers = (a: Rect, b: Rect) => Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x)) * Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y)) / Math.max(1, Math.min(a.w * a.h, b.w * b.h));

/** the narrowest view still pleasant on this page */
const tightest = (g: Geo, pg: Page) => Math.min(g.W / STAGE_UPSCALE, pg.width, pg.height * g.A);
/** the widest view with no empty band */
const widest = (g: Geo, pg: Page) => Math.min(pg.width, pg.height * g.A);
const inside = (g: Geo, pg: Page, v: View): View => {
  const vw = Math.min(widest(g, pg), Math.max(tightest(g, pg), v.vw));
  const k = keepInside([{ t: 0, cx: v.cx, cy: v.cy, vw }], { x: 0, y: 0, w: pg.width, h: pg.height }, g.A)[0];
  return { cx: k.cx, cy: k.cy, vw: k.vw };
};
/** where the eye goes in a panel: a face, else what the matching found, else a little above the middle */
function aimAt(pg: Page, r: Rect, focus?: { x: number; y: number }): { x: number; y: number } {
  const f = heroFocus(r, pg) ?? focus;
  return f ? { x: r.x + f.x * r.w, y: r.y + f.y * r.h } : { x: r.x + r.w / 2, y: r.y + r.h * 0.45 };
}
/**
 * another view of the same drawing, when the camera has just shown this one: its other faces first (the largest),
 * then its other parts (never the top alone: it is often empty sky), then all of it. The picture stays the one the voice is about; null when all was shown.
 */
function elsewhere(g: Geo, pg: Page, r: Rect, vw0: number, shown: View[], wideFirst: boolean): View | null {
  const box = (v: View): Rect => ({ x: v.cx - v.vw / 2, y: v.cy - v.vw / g.A / 2, w: v.vw, h: v.vw / g.A }), base = Math.max(1, Math.min(r.w, r.h * g.A));
  const at = (x: number, y: number, vw: number) => onPanel(g, pg, r, { x, y }, vw / base);
  const faces = (pg.faces ?? []).filter((f) => covers(f, r) > 0.8).sort((a, b) => b.w * b.h - a.w * a.h).map((f) => at(f.x + f.w / 2, f.y + f.h * 0.7, Math.min(vw0, f.w * 3.4)));
  // a panel with characters is looked at through them: a corner picked blindly would frame a belt or a balloon
  const parts = faces.length ? [] : [[0.5, 0.8], [0.2, 0.5], [0.8, 0.5], [0.5, 0.5]].map(([x, y]) => at(r.x + r.w * x, r.y + r.h * y, vw0 * 0.55));
  const whole = inside(g, pg, { cx: mid(r).x, cy: mid(r).y, vw: Math.max(r.w, r.h * g.A) });
  return (wideFirst ? [whole, ...faces, ...parts] : [...faces, ...parts, whole]).find((v) => shown.every((s) => sameness(box(s), box(v)) < 0.45)) ?? null;
}
/** the frame filled by the panel, around a point of it */
function onPanel(g: Geo, pg: Page, r: Rect, at: { x: number; y: number }, k = 1): View {
  const vw = Math.max(tightest(g, pg), Math.min(r.w, r.h * g.A) * k), vh = vw / g.A;
  const hold = (c: number, a: number, size: number, v: number) => (size <= v ? a + size / 2 : Math.min(a + size - v / 2, Math.max(a + v / 2, c)));
  return inside(g, pg, { cx: hold(at.x, r.x, r.w, vw), cy: hold(at.y, r.y, r.h, vh), vw });
}
/**
 * the panel as it is, cut out on the one who speaks and what is said: a strip wider than high is cropped on its balloons and
 * the face nearest to them, over its whole height; without both, or when they fill it, the whole panel
 */
export function speakerIn(g: Geo, pg: Page, r: Rect, balloon?: Rect | null): Rect {
  const own = (q: Rect) => { const m = mid(q); return m.x > r.x && m.x < r.x + r.w && m.y > r.y && m.y < r.y + r.h; };
  const said = balloon && own(balloon) ? [balloon] : (pg.letters ?? []).filter(own), faces = (pg.faces ?? []).filter(own);
  if (!said.length || !faces.length || r.w <= r.h * 1.2) return r;
  const far = (f: Rect) => Math.min(...said.map((q) => Math.hypot(mid(q).x - mid(f).x, mid(q).y - mid(f).y))), who = faces.reduce((a, f) => (far(f) < far(a) ? f : a));
  const all = [...said, who], pad = r.h * 0.22, x0 = Math.min(...all.map((q) => q.x)) - pad, x1 = Math.max(...all.map((q) => q.x + q.w)) + pad;
  const w = Math.min(r.w, Math.max(x1 - x0, r.h, tightest(g, pg)));
  return w > r.w * 0.85 ? r : { ...r, x: Math.round(Math.min(r.x + r.w - w, Math.max(r.x, (x0 + x1 - w) / 2))), w: Math.round(w) };
}
/** panels of a page in rows, top to bottom, each row left to right (or right to left) */
export function rowsOf(panels: Rect[], rtl = false): Rect[][] {
  const rows: Rect[][] = [];
  for (const r of [...panels].sort((a, b) => a.y - b.y || a.x - b.x)) {
    const row = rows.find((q) => { const y0 = Math.min(...q.map((x) => x.y)), y1 = Math.max(...q.map((x) => x.y + x.h)); return Math.min(y1, r.y + r.h) - Math.max(y0, r.y) > 0.5 * Math.min(y1 - y0, r.h); });
    if (row) row.push(r); else rows.push([r]);
  }
  rows.forEach((q) => q.sort((a, b) => (rtl ? b.x - a.x : a.x - b.x)));
  return rows;
}
/** the rows of a page as a stack that fills the frame; null when they would leave it half empty or too enlarged */
function stackOf(g: Geo, pg: Page, rtl: boolean): number[][][] | null {
  const ps = pg.panels ?? [];
  if (ps.length < 3 || ps.some((a, i) => ps.some((b, j) => j > i && covers(a, b) > 0.12))) return null;
  const rows = rowsOf(ps, rtl);
  if (rows.length < 3 || rows.length > 5) return null;
  const gap = Math.round(g.W * 0.014);
  const h = rows.map((q) => (g.W - gap * (q.length - 1)) / q.reduce((n, r) => n + r.w / r.h, 0));
  const total = h.reduce((n, v) => n + v, 0) + gap * (rows.length - 1);
  if (total < g.H * 0.74 || total > g.H * 1.27) return null;
  if (rows.some((q, i) => q.some((r) => h[i] / r.h > STAGE_UPSCALE))) return null;
  return rows.map((q) => q.map((r) => [r.x / pg.width, r.y / pg.height, r.w / pg.width, r.h / pg.height]));
}
/** a free height for the subtitle over a stack: where the fewest balloons are */
function freeHeight(g: Geo, pg: Page, rows: number[][][]): number {
  const lines = cachedLines(pg.mediaId) ?? [];
  if (!lines.length) return 0.72;
  const boxes = cutoutBoxes({ kind: 'pile', rows, whole: true }, pg.width, pg.height, g.W, g.H);
  const cost = (y: number) => {
    const top = (y - 0.045) * g.H, bot = (y + 0.045) * g.H;
    let c = Math.abs(y - 0.72) * 0.3;
    for (const l of lines) {
      const b = boxes.find((q) => l.x + l.w / 2 >= q.src.x && l.x + l.w / 2 <= q.src.x + q.src.w && l.y + l.h / 2 >= q.src.y && l.y + l.h / 2 <= q.src.y + q.src.h);
      if (!b) continue;
      const k = b.dst.h / b.src.h, y0 = b.dst.y + (l.y - b.src.y) * k, y1 = y0 + l.h * k;
      c += Math.max(0, Math.min(bot, y1) - Math.max(top, y0)) / g.H * (l.w * k / g.W) * 40;
    }
    return c;
  };
  return [0.72, 0.62, 0.77, 0.52, 0.42, 0.3].reduce((a, b) => (cost(b) < cost(a) - 1e-9 ? b : a));
}
/** the crop of a panel that fills half of the frame, around where the eye goes; null when the panel is too small for it */
function halfOf(g: Geo, pg: Page, r: Rect, tall: boolean, focus?: { x: number; y: number }): Rect | null {
  const a = tall ? g.W / 2 / g.H : g.W / (g.H / 2), out = tall ? g.W / 2 : g.W;
  const w = Math.min(r.w, r.h * a), h = w / a;
  if (w < out / STAGE_UPSCALE) return null;
  const at = aimAt(pg, r, focus), x = Math.min(r.x + r.w - w, Math.max(r.x, at.x - w / 2)), y = Math.min(r.y + r.h - h, Math.max(r.y, at.y - h / 2));
  return { x, y, w, h };
}

/* ---------------------------------------------------------------- staging */

/**
 * comics only: the face camera, the edit decided in the Encyclopédie and the copy in another language keep their own
 * direction. « Case par case » suits every shape of video, each panel framed for it; the other stagings are vertical ones.
 */
export const canStage = (p: Project, id?: StagingId) => !p.aroll && (id === 'cases' || FORMATS[p.format].h > FORMATS[p.format].w) && !p.scriptCues?.some(decidesEdit) && !p.twin?.picks.length;

const FR: Record<Treat, string> = {
  travel: 'la caméra voyage dans la page', push: 'lente avancée vers le regard', open: 'du détail vers l’ensemble', page: 'la page, puis la plongée dans la case',
  tilt: 'le dessin parcouru de haut en bas', card: 'la case entière, tenue', split: 'deux cases face à face', stack: 'les cases tombent au rythme des mots',
};
const SAY_FR: Record<Say, string> = { shock: 'mot choc', reveal: 'révélation', oppose: 'opposition', move: 'action', place: 'lieu', look: 'regard' };

const root = (id: string) => id.replace(/_s\d+$/, '');
const r3 = (v: number) => +v.toFixed(3);
/** what a shot is about: the panel the matching chose (kept through every staging) */
/** the panel asked for: a style that went on to the next one of the page did not change it */
const aimOf = (s: Shot): Rect => s.stage?.asked ?? s.stage?.aim ?? s.rect;
const ours = (s: Shot) => !!s.pageId && !s.diagram && !s.titleBg && !!s.auto && untouched({ ...s, auto: { ...s.auto, layout: s.layout } }) && (s.layout === 'full' || s.layout === 'page' || s.layout === 'grid') && !(s.cutout && !s.stage);

/** how much of this stretch the staging may film again, 0..1: a shot set by hand is never touched, nor a diagram or a title */
export function freeShare(p: Project, from = 0, to = Infinity): number {
  let free = 0, all = 0;
  for (const t of layoutShots(p)) { const d = Math.min(t.end, to) - Math.max(t.start, from); if (d <= 0) continue; all += d; if (ours(t.shot)) free += d; }
  return all ? free / all : 0;
}

interface Beat { /** a face for the end of the sentence before (engine/reaction) */ react?: true; at: number; end: number; text: string; words: Word[]; base: Shot; pg: Page; aim: Rect; says: Set<Say>; hit: boolean; opens: boolean; first: boolean; last: boolean }

/** the edit put on stage; unchanged when there is no voice to follow or nothing of it to stage */
export function withStaging(p: Project, id: StagingId): Project {
  const V = suited(leaning(STAGINGS[id], p.angle), subjectOf(p)), { sentences } = narration(p);
  if (!canStage(p, id) || !sentences.length) return p;
  const f = FORMATS[p.format], g: Geo = { W: f.w, H: f.h, A: f.w / f.h }, rtl = p.readingOrder === 'rtl';
  const timed = layoutShots(p), pages = new Map(p.pages.map((x) => [x.id, x]));
  if (!timed.length || !timed.some((t) => ours(t.shot))) return p;

  /* 1. the timeline cut into stretches: one sentence and the shots that carry it, or something to leave alone */
  const senAt = (t: number) => { let k = -1; sentences.forEach((s, i) => { if (s.s <= t + 0.05) k = i; }); return Math.max(0, k); };
  interface Run { start: number; end: number; shots: TimedShot[]; sen: number }
  const runs: Run[] = [];
  for (const t of timed) {
    const sen = ours(t.shot) && pages.get(t.shot.pageId!)?.width ? senAt((t.start + t.end) / 2) : -1, last = runs[runs.length - 1];
    if (last && sen >= 0 && last.sen === sen) { last.shots.push(t); last.end = t.end; } else runs.push({ start: t.start, end: t.end, shots: [t], sen });
  }
  // the cut between two sentences sits just before the first word of the second one
  for (let i = 1; i < runs.length; i++) {
    const a = runs[i - 1], b = runs[i];
    if (a.sen < 0 || b.sen < 0) continue;
    const at = r3(sentences[b.sen].s - LEAD);
    if (Math.abs(at - b.start) < 1 && at > a.start + 0.4 && at < b.end - 0.4) { a.end = at; b.start = at; }
  }

  /* 2. each sentence cut into its ideas, each idea given its panel */
  const beats: (Beat | TimedShot)[] = [];
  runs.forEach((run, ri) => {
    if (run.sen < 0) { beats.push(...run.shots); return; }
    const words = sentences.filter((_, k) => k === run.sen || (k > run.sen && sentences[k].s < run.end - 0.2 && !(runs[ri + 1]?.sen === k))).flatMap((s) => s.words).filter((w) => w.s > run.start - 0.3 && w.s < run.end);
    // several panels chosen by the user's own Claude for this sentence: each one is shown, whatever the number of ideas
    const several = run.shots.length > 1 && run.shots.every((t) => t.shot.match?.by === CLAUDE) ? run.shots.filter((t, i, l) => !i || t.shot.pageId !== l[i - 1].shot.pageId || !near(aimOf(t.shot), aimOf(l[i - 1].shot))) : [];
    // (cut where the edit put them, on a word)
    const parts = several.map((t, i) => words.filter((w) => (!i || w.s >= t.start - 0.05) && (i === several.length - 1 || w.s < several[i + 1].start - 0.05))), each = several.length > 1 && parts.every((q) => q.length);
    const list: (Idea & { shot?: Shot })[] = each ? parts.flatMap((q, i) => ideas(q, V.min, V.max).map((x) => ({ ...x, shot: several[i].shot }))) : words.length ? ideas(words, V.min, V.max) : [{ words: [], text: run.shots[0].shot.match?.sentence ?? '' }];
    const nextAim = runs[ri + 1]?.sen >= 0 ? runs[ri + 1].shots[0].shot : null;
    let prev: { page: string; aim: Rect } | null = null;
    list.forEach((q, k) => {
      const at = k === 0 ? run.start : r3(q.words[0].s - LEAD), end = k === list.length - 1 ? run.end : r3(list[k + 1].words[0].s - LEAD);
      const base = q.shot ?? (run.shots.find((t) => (at + end) / 2 < t.end) ?? run.shots[run.shots.length - 1]).shot, pg = pages.get(base.pageId!)!;
      let aim = aimOf(base);
      // the same panel for several ideas: the eye goes on reading the page, unless the next sentence is about that panel
      // (« Case par case »: the camera moves inside the panel instead, the next one was never checked against what is said)
      if (id !== 'cases' && prev && prev.page === pg.id && near(prev.aim, aim)) {
        const order = rowsOf(pg.panels ?? [], rtl).flat(), i = order.findIndex((r) => near(r, aim) || covers(r, aim) > 0.8);
        const nx = i >= 0 ? order[i + 1] : undefined;
        if (nx && k % 2 === 1 && !(nextAim?.pageId === pg.id && near(aimOf(nextAim), nx)) && nx.w * nx.h > pg.width * pg.height * 0.03) aim = nx;
      }
      const says = saysOf(q.text);
      beats.push({ at, end, text: q.text, words: q.words, base, pg, aim, says, hit: false, opens: k === 0, first: false, last: false });
      prev = { page: pg.id, aim };
    });
  });
  const live = beats.filter((b): b is Beat => 'says' in b);
  if (!live.length) return p;
  live[0].first = live[0].at < 0.1; live[live.length - 1].last = true;
  // the first words are what a character says: his panel, cut out, and nothing else over it
  const spoken = (b: Beat) => b.first && !!b.base.match?.quote;

  /* 3. the strong moments: the best ones, with room between them so each one counts */
  const strength = (b: Beat) => (b.says.has('shock') ? 3 : 0) + (b.says.has('reveal') ? 2 : 0) + (b.first ? 4 : 0) + (b.last ? 1.5 : 0) + (b.opens ? 0.6 : 0) + (b.pg.kind === 'splash' ? 0.8 : 0);
  const kept: number[] = [];
  for (const b of live.filter((x) => !spoken(x)).sort((a, c) => strength(c) - strength(a) || a.at - c.at)) {
    if (strength(b) < 2 || kept.some((t) => Math.abs(t - b.at) < V.hitEvery) || (id === 'cases' && (b.at < HITS.from || kept.length >= HITS.max))) continue;
    b.hit = true; kept.push(b.at);
    // on the word itself, sound and picture together
    if (!b.first && b.words.length) { const i = beats.indexOf(b), at = r3(b.words[0].s), pv = beats[i - 1]; if (pv && 'says' in pv && at < b.end - 0.4 && Math.abs(pv.end - b.at) < 1e-6) { pv.end = at; b.at = at; } }
  }

  if (id === 'cases') withFaces(beats, rtl);
  if (id === 'cases') return withStyles({ ...p, shots: filmCases(beats, { ...g, order: (q) => p.pages.findIndex((x) => x.id === q.id) }, V.enterEvery, { avance: (V.likes.push ?? 0) * 0.4, recule: (V.likes.open ?? 0) * 0.4, glisse: (V.likes.travel ?? 0) * 0.4, tenu: (V.likes.card ?? 0) * 0.4 }), overlays: (p.overlays ?? []).filter((o) => !o.auto), staging: id });

  /* 4. a treatment for each idea */
  const out: Shot[] = [], overlays: Overlay[] = [];
  const used: Treat[] = [], seen = new Set<string>(), count = new Map<string, number>();
  let view: { page: string; v: View } | null = null, lastEnter = -99, enters = 0, hits = 0, skipTo = -1;
  // the views of each page and when they were shown: the camera does not come back to one it has just left
  const views = new Map<string, { v: View; at: number }[]>();
  const recent = (t: Treat) => used.slice(-8).filter((x) => x === t).length;
  beats.forEach((b, bi) => {
    if (!('says' in b)) { out.push(b.shot); view = null; used.push('card'); return; }
    if (bi <= skipTo) return;
    const { pg, aim: r } = b, page: Rect = { x: 0, y: 0, w: pg.width, h: pg.height }, fresh = !seen.has(pg.id);
    const hand = markOf(b, r), at = hand ? mid(hand.m.rect) : aimAt(pg, r, near(r, aimOf(b.base)) ? b.base.focus : undefined), d = b.end - b.at, ratio = r.w / r.h;
    const samePage: View | null = view && (view as { page: string; v: View }).page === pg.id ? (view as { page: string; v: View }).v : null;
    const following: Beat[] = [];
    for (let j = bi + 1; j < beats.length; j++) { const n = beats[j]; if (!('says' in n) || n.pg.id !== pg.id || n.hit) break; following.push(n); }
    const order = rowsOf(pg.panels ?? [], rtl).flat(), here = order.findIndex((q) => covers(q, r) > 0.8);
    const other = [order[here + 1], order[here - 1]].find((q) => q && covers(q, r) < 0.3);
    const flat = (() => { const a = halfOf(g, pg, r, false), c = other && halfOf(g, pg, other, false); return a && c ? { a, c, tall: false } : null; })();
    const tallPair = (() => { if (flat || !other || ratio > 0.55 || other.w / other.h > 0.55) return null; const a = halfOf(g, pg, r, true), c = halfOf(g, pg, other, true); return a && c ? { a, c, tall: true } : null; })();
    const pair = flat ?? tallPair;
    const rows = d >= 1.2 || following.length ? stackOf(g, pg, rtl) : null;
    const wideV = widest(g, pg), closeV = onPanel(g, pg, r, at);
    const list = LIST.test(b.text), S = (s: Say) => b.says.has(s);

    const can: Record<Treat, boolean> = {
      travel: !!samePage || ratio > g.A * 1.5, push: true, open: closeV.vw < wideV * 0.8, page: fresh && closeV.vw < wideV * 0.75 && d >= 1.6,
      tilt: r.h / (closeV.vw / g.A) > 1.25, card: ratio > 0.5 && ratio < 0.86 && r.h > pg.height * 0.3 && r.w > pg.width * 0.3 && r.w < pg.width * 0.97,
      split: !!pair && d >= 1.1 && (S('oppose') || list),
      // panels lit one after the other on a dark page: only to open the video or to count things, never to fill time
      stack: !!rows && !count.has('stack:' + pg.id) && (list || b.first),
    };
    const score = (t: Treat) => {
      let s = V.likes[t] ?? 0;
      if (t === 'travel') s += 1.3 + (S('move') ? 1.4 : 0) + (S('place') ? 0.8 : 0) + (samePage ? 1.6 : 0);
      if (t === 'push') s += 1.1 + (S('look') ? 1.6 : 0) + (b.text.includes('?') ? 1 : 0) + (S('shock') ? 0.8 : 0);
      if (t === 'open') s += 0.7 + (S('reveal') ? 2.2 : 0) + (b.last ? 2 : 0) + (pg.kind === 'splash' ? 1 : 0);
      if (t === 'page') s += 0.7 + (S('place') ? 1.6 : 0) + (b.opens ? 0.5 : 0);
      if (t === 'tilt') s += 1.2 + (S('reveal') ? 0.9 : 0) + (S('move') ? 0.4 : 0);
      if (t === 'card') s += 0.9 + (S('look') ? 0.6 : 0);
      if (t === 'split') s += 0.4 + (S('oppose') ? 2.6 : 0) + (list ? 1 : 0);
      if (t === 'stack') s += 0.7 + (list ? 1.6 : 0) + (b.first ? 1.6 : 0) + Math.min(2, following.length) * 0.5;
      // variety: never twice in a row unless nothing else fits, and nothing worn out
      // (a glide that goes on in the same page is one movement, not a repeat)
      // the move asked for by the AI that looked at the panel (engine/eye), on the idea it was asked for
      if (b.opens && b.base.match?.move === t) s += 2.2;
      if (t === 'travel' && samePage) return s - recent(t) * 0.2;
      return s - (used[used.length - 1] === t ? 3 : used[used.length - 2] === t ? 1.1 : 0) - recent(t) * 0.45;
    };
    const treat = spoken(b) ? 'card' : (Object.keys(can) as Treat[]).filter((t) => can[t]).reduce((a, t) => (score(t) > score(a) + 1e-9 ? t : a), 'push');

    /* the way in: a strong moment, a new part of the story, else a plain cut */
    const newPage = !samePage && !!out.length;
    let transition: Transition = 'cut', transitionDur = 0;
    if (b.hit && out.length) { transition = V.hit[hits % V.hit.length]; transitionDur = Math.min(0.3, d * 0.25); hits++; lastEnter = b.at; }
    else if (newPage && b.opens && b.at - lastEnter >= V.enterEvery) { transition = V.enter[enters % V.enter.length]; transitionDur = Math.min(id === 'pose' ? 0.6 : 0.4, d * 0.25); enters++; lastEnter = b.at; }

    const say = (['shock', 'reveal', 'oppose', 'place', 'move', 'look'] as Say[]).find(S);
    const key = root(b.base.id), emit = (s: Partial<Shot>, start: number, end: number, k = 0, motion: Motion = 'zoom-in') => {
      const n = count.get(key) ?? 0; count.set(key, n + 1);
      const duration = r3(end - start);
      out.push({
        ...b.base, id: n ? `${key}_s${n}` : key, pageId: pg.id, layout: 'full', framing: 'fill', group: undefined, zone: undefined, shape: undefined, focus: undefined, balloons: undefined, path: undefined, relief: undefined, cutout: undefined, sound: undefined,
        inPage: undefined, shared: true, linear: undefined, keepFrame: undefined, tp: undefined, rect: page, motion, intensity: 0.4, duration,
        transition: k ? 'cut' : transition, transitionDur: k ? 0 : r3(transitionDur), shake: !k && b.hit && !b.first ? V.shake : 0, sfx: !k && b.hit ? 'impact' : 'none',
        ...(n ? { caption: { ...b.base.caption, text: '' }, nameTag: undefined } : {}),
        stage: { treat, aim: { ...r }, ...(near(r, aimOf(b.base)) ? {} : { asked: { ...aimOf(b.base) } }) }, why: `Mise en scène : ${FR[treat]}${say ? ` (${SAY_FR[say]})` : ''}${b.hit ? ' · temps fort' : ''}${b.opens && !k && b.base.match?.why ? ` · ${b.base.match.by ?? 'IA'} : ${b.base.match.why}` : ''}`,
        auto: { duration, layout: 'full', motion, style: b.base.auto?.style ?? 'dynamic' }, ...s,
      });
    };
    // a long glide takes the time its length asks for, then goes on closing in slowly: what is said is on screen,
    // not the way to it, and the picture is never dead still. Too far for the time there is: a cut on the picture.
    const path = (a: View, z: View, ease: CamKey['ease'] = 'smooth'): CamKey[] => {
      const far = Math.hypot(a.cx - z.cx, a.cy - z.cy) > Math.min(a.vw, z.vw) * 0.45, time = glideTime(a, z);
      const wide = inside(g, pg, { ...z, vw: z.vw * 1.07 }), near = inside(g, pg, { ...z, vw: z.vw * 0.94 }), room = near.vw < z.vw * 0.97;
      const on = room ? z : wide, end = room ? near : z;
      if (far && time.least > d * 0.8) return [{ t: 0, ...on, ease: 'linear' }, { t: 1, ...end, ease: 'linear' }];
      const land = Math.max(0.3, Math.max(0.9, time.good) / d);
      if (!far || !samePage || land > 0.75) return withArcs([{ t: 0, ...a, ease }, { t: 1, ...z, ease }], page, g.A);
      return withArcs([{ t: 0, ...a, ease }, { t: r3(land), ...on, ease }, { t: 1, ...end, ease: 'linear' }], page, g.A);
    };
    const shown = (views.get(pg.id) ?? []).filter((x) => b.at - x.at < 14).map((x) => x.v), stale = (v: View) => shown.some((s) => sameness({ x: s.cx - s.vw / 2, y: s.cy - s.vw / g.A / 2, w: s.vw, h: s.vw / g.A }, { x: v.cx - v.vw / 2, y: v.cy - v.vw / g.A / 2, w: v.vw, h: v.vw / g.A }) > 0.55);
    const go = (a: View, z0: View, motion: Motion, ease?: CamKey['ease']) => {
      const z = (treat === 'travel' || treat === 'push') && stale(z0) ? elsewhere(g, pg, r, closeV.vw, shown, b.last) ?? z0 : z0;
      if (z !== z0) { if (samePage) a = samePage; motion = z.vw > a.vw * 1.2 ? 'zoom-out' : z.cx >= a.cx ? 'pan-right' : 'pan-left'; }
      emit({ path: path(a, z, ease), balloons: b.base.balloons }, b.at, b.end, 0, motion); view = { page: pg.id, v: z };
    };

    if (treat === 'card' && spoken(b)) {
      const say = speakerIn(g, pg, r);
      emit({ rect: say, shared: undefined, framing: 'fit', motion: 'zoom-in', intensity: 0.12, transition: 'cut', transitionDur: 0, shake: 0, sfx: 'none', stage: { treat, aim: { ...r }, plain: true }, why: 'Mise en scène : la case où c’est dit, montrée telle quelle' }, b.at, b.end);
      view = null;
    } else if (treat === 'travel') {
      const vw = Math.min(wideV, Math.max(closeV.vw, Math.min(wideV * 0.8, r.w * 0.62)));
      const wide = ratio > g.A * 1.5 && r.w > vw * 1.25, z = inside(g, pg, { cx: wide && !samePage ? (at.x >= mid(r).x ? r.x + r.w : r.x) : at.x, cy: mid(r).y, vw });
      const a = samePage ?? inside(g, pg, { cx: at.x >= mid(r).x ? r.x : r.x + r.w, cy: mid(r).y, vw });
      // already there: the camera goes in instead of standing still
      go(a, Math.hypot(a.cx - z.cx, a.cy - z.cy) < vw * 0.12 && Math.abs(a.vw - z.vw) < vw * 0.1 ? onPanel(g, pg, r, at, 0.8) : z, z.cx >= a.cx ? 'pan-right' : 'pan-left');
    } else if (treat === 'push') {
      const a = inside(g, pg, { ...closeV, vw: Math.min(wideV, Math.max(closeV.vw * 1.06, tightest(g, pg) * (1 + V.push))) });
      // already in this page: the camera goes there from where it is, no jump
      if (samePage && Math.hypot(samePage.cx - closeV.cx, samePage.cy - closeV.cy) > closeV.vw * 0.12) go(samePage, closeV, 'zoom-in');
      else go(a, onPanel(g, pg, r, at, (a.vw * (1 - V.push)) / Math.max(1, Math.min(r.w, r.h * g.A))), 'zoom-in');
    } else if (treat === 'open') {
      const z = inside(g, pg, { cx: pg.kind === 'splash' ? pg.width / 2 : mid(r).x, cy: pg.kind === 'splash' ? pg.height / 2 : mid(r).y, vw: Math.min(wideV, Math.max(closeV.vw * 1.6, wideV * 0.85)) });
      go(samePage && samePage.vw < z.vw * 0.8 ? samePage : onPanel(g, pg, r, at, 0.85), z, 'zoom-out');
    } else if (treat === 'page') {
      const a = inside(g, pg, { cx: at.x, cy: at.y, vw: wideV }), hold = Math.min(0.35, 0.7 / d), tight = onPanel(g, pg, r, at, 0.95);
      const dive = tight.vw < closeV.vw * 0.98 ? closeV : inside(g, pg, { ...closeV, vw: closeV.vw * 1.07 });
      emit({ path: withArcs([{ t: 0, ...a, hold, ease: 'smooth' }, { t: Math.min(0.92, Math.max(hold + 0.2, 1.7 / d)), ...dive, ease: 'smooth' }, { t: 1, ...(dive === closeV ? tight : closeV), ease: 'linear' }], page, g.A), balloons: b.base.balloons }, b.at, b.end);
      view = { page: pg.id, v: closeV };
    } else if (treat === 'tilt') {
      const vh = closeV.vw / g.A, top = inside(g, pg, { cx: at.x, cy: r.y + vh / 2, vw: closeV.vw }), bot = inside(g, pg, { cx: at.x, cy: r.y + r.h - vh / 2, vw: closeV.vw });
      // towards where the eye goes: up to a face, down to what is discovered
      const up = at.y < mid(r).y; go(up ? bot : top, up ? top : bot, up ? 'pan-up' : 'pan-down');
    } else if (treat === 'card') {
      emit({ rect: r, shared: undefined, framing: 'fit', focus: near(r, aimOf(b.base)) ? b.base.focus : undefined, motion: 'zoom-in', intensity: 0.25 }, b.at, b.end);
      view = null;
    } else if (treat === 'split' && pair) {
      // the picture under the halves is the first panel: nothing empty while the second one comes in
      const start = b.at, turn = b.words.findIndex((w, i) => i > 0 && /^(contre|mais|et|ou|face|entre|sauf|autre|une|un|deux|against|but|and|or|another|two)$/.test(bare(w.w)) && w.s - start > 0.25 && w.s < b.end - 0.7);
      const second = Math.max(start + 0.25, Math.min(b.end - 0.6, turn > 0 ? b.words[turn].s - LEAD : start + Math.min(0.5, d * 0.25)));
      emit({ path: path(onPanel(g, pg, r, at, 1), onPanel(g, pg, r, at, 1 - V.push / 2)) }, b.at, b.end);
      const id0 = out[out.length - 1].id, half = (rect: Rect, s: number, place: Overlay['place'], n: number): Overlay => ({
        id: `stg_${id0}_${n}`, track: n + 1, start: r3(s), duration: r3(b.end - s), source: { kind: 'panel', pageId: pg.id, rect }, place, zoom: 1, fade: 0.22, enter: 'slide', split: false, auto: true, why: 'Mise en scène : deux cases face à face' });
      overlays.push(half(pair.a, start, pair.tall ? 'left' : 'top', 0), half(pair.c, second, pair.tall ? 'right' : 'bottom', 1));
      view = null;
    } else if (treat === 'stack' && rows) {
      // one row per idea while the voice stays on this page; alone, every row falls on a word
      count.set('stack:' + pg.id, 1);
      const capY = freeHeight(g, pg, rows), group = following.slice(0, rows.length - 1), n = rows.length;
      if (list && (group.length >= n - 1 || group.length >= 2)) {
        const all = [b, ...group];
        all.forEach((q, k) => { const upto = k === all.length - 1 ? n - 1 : k; emit({ shared: undefined, cutout: { kind: 'pile', rows, upto, focus: upto, capY, whole: true, ...(b.first && !k ? { slam: true } : {}) }, stage: { treat, aim: { ...q.aim } } }, q.at, q.end, k); });
        skipTo = bi + group.length;
      } else {
        const falls = Array.from({ length: n }, (_, k) => { if (!k) return 0; const t = b.at + Math.min(d * 0.6, 0.42 * n) * k / (n - 1); const w = b.words.map((x) => x.s).filter((x) => Math.abs(x - t) < 0.12)[0] ?? t; return r3(Math.min(0.85, (w - b.at) / d)); });
        emit({ shared: undefined, cutout: { kind: 'pile', rows, beats: falls, capY, whole: true, ...(b.first || b.hit ? { slam: true } : {}) } }, b.at, b.end);
      }
      view = null;
    }
    const now = view as { page: string; v: View } | null; if (now?.page === pg.id) views.set(pg.id, [...(views.get(pg.id) ?? []), { v: now.v, at: b.at }]);
    seen.add(pg.id); used.push(treat);
  });

  return withRelief({ ...p, shots: out, overlays: [...(p.overlays ?? []).filter((o) => !o.auto), ...overlays], staging: id });
}

/** the camera an AI that looked at the panel asked for (engine/eye), as a move inside that panel */
const ASKED: Partial<Record<Treat, CaseMove>> = { travel: 'glisse', tilt: 'glisse', push: 'avance', open: 'recule', page: 'recule', card: 'tenu' };
/** the treatment each move stands for: the report and the « is it like the last one » count them */
const AS: Record<CaseMove, Treat> = { avance: 'push', recule: 'open', glisse: 'travel', tenu: 'card' };
/** a new part of the story, said as such: « Pendant ce temps », « Le lendemain », « Trois ans plus tard » */
const ELSEWHERE = /^ ?(pendant ce temps|au meme moment|le lendemain|plus tard|ailleurs|ce soir la|des annees|\w+ (ans|jours|mois|heures|annees) (plus tard|apres|avant)|meanwhile|elsewhere|the next day|later) /;

/** « Case par case »: every idea on its panel cut out of the page, the camera inside it (engine/cases) */
/** from which point of a panel to which other one the camera goes */
function wayAcross(move: CaseMove, eye: { x: number; y: number }, wide: boolean, other?: { x: number; y: number }, look?: { x: number; y: number } | null) {
  // someone looks at something: from the face to what it sees, never the other way round (engine/gaze)
  if (move === 'glisse' && look) return { from: eye, to: look };
  if (move === 'glisse') return { from: other ?? (wide ? { x: eye.x > 0.5 ? 0.12 : 0.88, y: eye.y } : { x: eye.x, y: eye.y > 0.5 ? 0.12 : 0.88 }), to: eye };
  if (move === 'recule') return { from: eye, to: { x: 0.5, y: 0.5 } };
  return { from: move === 'avance' ? { x: (eye.x + 0.5) / 2, y: (eye.y + 0.5) / 2 } : eye, to: eye };
}
const tightOf = (W: number) => (pg: Page) => Math.min(W / (STAGE_UPSCALE * (pg.fine ? pg.closer ?? FINE_CLOSER : 1)), pg.width);
/** the shape of the frame and how close the camera may go: what engine/gaze needs to know which panels to look at */
export const frameOf = (p: Project) => ({ aspect: FORMATS[p.format].w / FORMATS[p.format].h, tight: tightOf(FORMATS[p.format].w) });
/** « Case par case » with other styles here and there, chosen by the story (engine/mix); an edit already made keeps its cuts and its times */
export function withStyles(p0: Project): Project {
  const p = closePauses(p0, (s) => !(s.stage?.moment?.pause ? s.stage.moment.own : s.stage?.mix?.own));
  const timed = layoutShots(p), by = alternationOf(p);
  // the moments sit on the shots as they are: taken off first, chosen again afterwards (`withMoments`)
  const base = { ...p, shots: p.shots.map((s0) => { const s = s0.stage?.came ? unruled(s0) : s0; return s.stage?.moment && !s.stage.moment.own && (!isGrand(s) || grandByForge(s)) ? calm(s) : s; }) };
  // a story: a panel in its frame, the next on the whole screen, and nothing else
  if (simplyTold(p)) { const x = { ...p, shots: alternate(base, timed, by) }; return p.shots.some((s) => s.relief) ? withRelief(x) : x; }
  return { ...p, shots: mixStyles(base, timed, by) };
}
/** what the choice of a way of showing is made from */
function alternationOf(p: Project): MixBy {
  const { w: W, h: H } = FORMATS[p.format], words = narration(p).sentences.flatMap((s) => s.words);
  return { aspect: W / H, tight: tightOf(W), says: saysOf, heroes: rivals(p), said: (t) => words.filter((w) => w.s >= t.start - 0.06 && w.s < t.end - 0.06).map((w) => w.w).join(' ') };
}
/**
 * On the whole screen the words are read over the drawing itself. Where they would hide a balloon or a face, the camera
 * of that panel holds still so that they find their place beside it; where there is none, the panel stays in its frame.
 */
export function clearOfWords(p0: Project): Project {
  const x = withGrands(clearedOfWords(withoutGrands(p0)));
  return x.shots.length === p0.shots.length && x.shots.every((s, i) => s === p0.shots[i] || JSON.stringify(s) === JSON.stringify(p0.shots[i])) ? p0 : x;
}
function clearedOfWords(p0: Project): Project {
  if (!p0.shots.some((s) => s.stage?.mix?.screen)) return p0;
  const by = alternationOf(p0), still = new Set<string>(), kept = new Set<string>();
  let p = p0;
  for (let round = 0; round < 5; round++) {
    const timed = layoutShots(p), spots = captionPlaces(p).spots;
    const hides = timed.filter((t) => ruled(t.shot) && spots.some((q) => q.s >= t.start - 0.1 && q.s < t.end - 0.1 && Math.max(q.text, q.face * 0.5) > 0.14)).map((t) => t.shot.id);
    if (!hides.length) break;
    // first it holds still; still in the way, it goes back to its frame and the others alternate around it
    let again = false;
    for (const id of hides) if (still.has(id) || !calmer(p, id, by)) { kept.add(id); still.delete(id); again = true; } else still.add(id);
    let shots = again ? alternate(p0, layoutShots(p0), by, kept) : p.shots;
    for (const id of still) { const s = calmer({ ...p, shots }, id, by); if (s) shots = shots.map((q) => (q.id === id ? s : q)); }
    shots = shots.map((s, i, l) => (s.stage?.mix?.screen === 'stays' && still.has(l[i - 1]?.id) ? goesOn(s, l[i - 1]) : s));
    p = { ...p, shots };
  }
  return p === p0 ? p0 : p0.shots.some((s) => s.relief) ? withRelief(p) : p;
}
/** the strong moments and the light touches of the story (engine/moments), then the eye led from one face to the next; `flat`: shots whose figure could not be cut out */
export function withMoments(p0: Project, flat?: ReadonlySet<string>): Project {
  if (p0.staging !== 'cases') return p0;
  // the pauses these moments had asked for are closed first, and opened again for those chosen now
  const p = closePauses(withoutGrands(p0), (s) => !!s.stage?.moment?.pause && !s.stage.moment.own);
  const { w: W, h: H } = FORMATS[p.format], level = simplyTold(p) ? 0 : p.moments ?? 1, aspect = W / H;
  const plan = (x: Project) => { const by: MomentBy = { words: narration(x).sentences.flatMap((s) => s.words), aspect, says: saysOf, level, flat }; const timed = layoutShots(x), shots = planMoments(x, timed, by); return { ...x, shots: planFights(x, timed, level ? by.words : [], shots) ?? shots }; };
  let x = plan(p);
  // the instant everything stops before a blow needs a silence: one is opened between two words, where the voice already leaves a little room
  const holds = level ? silencesBefore(x) : [];
  if (holds.length) x = plan(openSilences(p, holds));
  return withGrands(withPauses(level || !simplyTold(p) ? { ...x, shots: matchLooks(x, aspect) } : x));
}
/** the great moments of the video (engine/grand), laid last over the panels as they follow each other; in a simple edit, some panels come alive between them (engine/moments planLives) */
export function withGrands(p: Project): Project {
  // an edit made before they existed keeps what it has until it is made again, or until they are asked for
  if (p.staging !== 'cases' || !p.grands || (p.moments === 0 && p.effects !== 'simple')) return withoutGrands(p);
  const bare = withoutGrands(p), off = new Set<string>(), by = { ...frameOf(p), words: narration(p).sentences.flatMap((s) => s.words), says: saysOf, off };
  const lively = (x: Project): Project => (simplyTold(x) ? { ...x, shots: planLives(x, layoutShots(x), by.words, by.aspect) } : x);
  for (let round = 0; ; round++) {
    const x = { ...bare, shots: planGrands(bare, layoutShots(bare), by) }, laid = layoutShots(x).filter((t) => grandByForge(t.shot) && t.shot.stage!.mix?.screen !== 'first');
    if (!laid.length || !x.subtitles.length || round > 7) return lively(x);
    // where the words would be read over a face or a balloon, another panel has it
    const spots = captionPlaces(x).spots, hides = laid.filter((t) => spots.some((q) => q.s >= t.start - 0.1 && q.s < t.end - 0.1 && Math.max(q.text, q.face * 0.5) > 0.24));
    if (!hides.length) return lively(x);
    hides.forEach((t) => off.add(t.shot.id));
  }
}
/** a great moment laid by hand, or changed: what happens, when (seconds into the shot), where its light is; null when the panel does not lend itself to it */
export function withGrandAt(p0: Project, id: string, o: { act?: GrandAct; at?: number; lightAt?: { x: number; y: number } | null } = {}): Project | null {
  const p1 = closePauses(p0, (s) => s.id === id), now = p1.shots.find((s) => s.id === id), old = now?.stage?.mix;
  if (!now?.stage?.plain) return null;
  const p = !isGrand(now) && old && !old.screen ? withStyle(p1, id, null) ?? p1 : p1, n = p.shots.findIndex((s) => s.id === id), t = layoutShots(p).find((q) => q.shot.id === id)!, had = isGrand(now) ? now.stage.moment! : null;
  const asked = had ? { act: had.act ?? 'arrive', at: had.at ?? 0 } : grandAsked(p, t.start, p.shots[n], narration(p).sentences.flatMap((q) => q.words)), light = o.lightAt === null ? undefined : o.lightAt ?? had?.lightAt;
  const bare = p.shots.map((s) => (s.id === id ? calm(s) : s)), s = grand(p, bare, n, o.act ?? asked.act, o.at ?? asked.at, frameOf(p), true); if (!s) return null;
  const { never: _n, lightAt: _l, ...m } = s.stage!.moment!, shots = bare.map((q, i) => (i === n ? { ...s, stage: { ...s.stage!, moment: { ...m, ...(light ? { lightAt: light } : {}) } }, ...(had ? {} : { why: `${s.why ? s.why + ' · ' : ''}grand moment choisi à la main` }) } : q));
  return { ...p, shots: followed(unfollowed(shots)) };
}
/** the characters named around a shot, the most named first */
const rivals = (p: Project) => {
  let all: ReturnType<typeof heroesSaid> | null = null, at: Map<string, [number, number]> | null = null;
  return (s: Shot): string[] => {
    all ??= heroesSaid(p, narration(p).sentences.flatMap((q) => q.words)); at ??= new Map(layoutShots(p).map((t) => [t.shot.id, [t.start, t.end]]));
    const [a, b] = at.get(s.id) ?? [0, 0], n = new Map<string, number>();
    for (const h of all) if (h.s >= a - 8 && h.s < b + 0.5) n.set(h.name, (n.get(h.name) ?? 0) + (h.s >= a ? 3 : 1));
    return [...n].sort((x, y) => y[1] - x[1]).map((q) => q[0]);
  };
};
/** seconds of silence after a question put to the ones who watch, and before a hidden detail */
const ANSWER = 3, LOOKED = 2;
/**
 * The silences that a shot asks for, opened where the voice already stops: « Tu l'as vu ? » leaves two seconds to look
 * before the glass comes, « Qui gagne ? » three to answer. Never in the middle of a word; when the voice leaves no room
 * for one, the automatic choice is taken back.
 */
export function withPauses(p: Project): Project {
  let x = p;
  for (const s of p.shots) {
    const look = s.stage?.moment?.kind === 'loupe', vote = s.stage?.mix?.kind === 'vote';
    if ((!look && !vote) || pauseOf(s)) continue;
    const ts = layoutShots(x).find((t) => t.shot.id === s.id)!, words = narration(x).sentences.flatMap((q) => q.words), last = (t: number) => words.findLastIndex((w) => w.e <= t + 0.02);
    // where the voice stops: at the end of a sentence of this shot, else at its last word; the times of the words are
    // rounded, so a comma counts, and the sound itself decides afterwards (engine/momentsSettle)
    const ends: { t: number; room: number; full: boolean }[] = [];
    for (let i = Math.max(0, last(ts.start)); i < words.length && words[i].e <= ts.end + 0.02; i++) {
      const w = words[i], room = (words[i + 1]?.s ?? Infinity) - w.e; if (w.e < ts.start + 0.3 || (room < 0.09 && !/[.!?…,;:]["”’)]?$/.test(w.w))) continue;
      ends.push({ t: Math.min(ts.end - 0.001, w.e + Math.min(room * 0.55, 0.16)), room, full: /[.!?…]["”’)]?$/.test(w.w) });
    }
    const best = ends.filter((q) => q.full).pop() ?? ends.pop(), at = !words.length ? ts.end - 0.001 : vote ? (best && ts.end - best.t < 0.45 ? best.t : undefined) : best?.t;
    if (x.aroll || at === undefined) { if (!(s.stage!.moment?.own || s.stage!.mix?.own)) x = { ...x, shots: x.shots.map((q) => (q.id === s.id ? (look ? calm(q) : alone(q)) : q)) }; continue; }
    const rest = ts.end - at;
    x = openPause(x, s.id, at - ts.start, vote ? Math.max(0.1, ANSWER - rest) : rest >= 1.3 ? LOOKED : LOOKED + 1.5 - rest);
    if (look) x = { ...x, shots: x.shots.map((q) => (q.id === s.id ? { ...q, stage: { ...q.stage!, moment: { ...q.stage!.moment!, at: r3(at - ts.start) } } } : q)) };
  }
  return x;
}
/** one shot given a strong moment by hand, or back to its panel (`null`), with the silence it asks for; null when the panel does not lend itself to it */
export function withMomentAt(p0: Project, id: string, kind: MomentKind | Breaking | null): Project | null {
  if (kind === 'grand') return withGrandAt(p0, id);
  const was = p0.shots.find((s) => s.id === id);
  // taken away by hand: Forge does not lay it there again
  if (was && (isGrand(was) || livesByForge(was))) { const x = { ...p0, shots: p0.shots.map((s) => { const q = s.id === id ? calm(s) : s; return s.id === id && !kind ? { ...q, stage: { ...q.stage!, moment: { never: true as const, own: true as const } } } : q; }) }; x.shots = unfollowed(x.shots); return kind ? withMomentAt(x, id, kind) : x; }
  const p = closePauses(p0, (s) => s.id === id), base = kind && p.shots.find((s) => s.id === id)?.stage?.mix ? withStyle(p, id, null) ?? p : p, x = withMoment(base, id, kind, narration(base).sentences.flatMap((q) => q.words));
  const y = x && withPauses(x), s = y?.shots.find((q) => q.id === id);
  // the glass comes after a silence, or not at all
  return s?.stage?.moment?.kind === 'loupe' && !s.stage.moment.pause ? null : y;
}
/** the life bars of the fight told around a shot, laid by hand or taken away; null when no fight between two characters is told there */
export function withFight(p: Project, id: string, on: boolean): Project | null {
  if (!on) return withoutBars(p, id);
  const shots = planFights(p, layoutShots(p), narration(p).sentences.flatMap((s) => s.words), p.shots, id);
  return shots && { ...p, shots };
}
/** seconds everything stops before a blow */
const HOLD = 0.34;
function silencesBefore(p: Project): Breath[] {
  const timed = layoutShots(p), words = narration(p).sentences.flatMap((s) => s.words), out: Breath[] = [];
  timed.forEach((t, i) => {
    const s = t.shot, a = timed[i - 1]?.shot, kind = s.transition;
    if (!s.stage?.moment || s.stage.moment.own || !a?.stage?.plain || a.stage.mix || a.stage.moment?.kind || (s.sfx !== 'impact' && kind !== 'eclats' && kind !== 'tombe')) return;
    const next = words.find((w) => w.s >= t.start - 0.06), last = [...words].reverse().find((w) => w.e <= t.start + 0.06);
    if (!next || !last) return;
    const quiet = next.s - last.e;
    // only at a real break of the sentence, and never twice
    if (quiet < 0.05 || quiet >= HOLD - 0.05 || !/[.!?…,;:]["”’)]?$/.test(last.w)) return;
    out.push({ t: r3(Math.min(t.start - 0.005, last.e + quiet * 0.5)), d: r3(HOLD - quiet), text: last.w, why: 'tout s’arrête juste avant le choc' });
  });
  return out;
}
/** one shot put in a style by hand, or back to its panel alone (`null`); null when the panel does not lend itself to it */
export function withStyle(p00: Project, id: string, kind: MixKind | null): Project | null {
  // a great moment holds the whole screen: it goes first, and does not come back by itself on a panel wanted alone
  const p0 = p00.shots.some((s) => s.id === id && isGrand(s)) ? { ...p00, shots: unfollowed(p00.shots.map((s) => { if (s.id !== id) return s; const q = calm(s); return kind ? q : { ...q, stage: { ...q.stage!, moment: { never: true as const, own: true as const } } }; })) } : p00;
  const n = p0.shots.findIndex((s) => s.id === id), { w: W, h: H } = FORMATS[p0.format], near0 = new Set(p0.shots.slice(Math.max(0, n - 4), n + 6).map((s) => s.id)), p = closePauses(p0, (s) => near0.has(s.id));
  if (n < 0 || !p.shots[n].stage?.plain) return null;
  const old = p.shots[n].stage?.mix, shots = [...p.shots];
  // a style and a moment on the same panel would fight
  if (kind) for (let k = n; k < Math.min(shots.length, n + 5); k++) if (k === n || isTogether(kind)) shots[k] = calm(shots[k]);
  // a board held over several shots goes as a whole
  let a = n, b = n;
  if (old && isTogether(old.kind)) { a = n - (old.i ?? 0); b = a + (old.with?.length ?? 0); }
  for (let k = Math.max(0, a); k <= Math.min(b, shots.length - 1); k++) if (shots[k].stage?.mix?.kind === old?.kind) shots[k] = alone(shots[k]);
  if (!kind) return withPauses({ ...p, shots });
  const own = (s: Shot): Shot => ({ ...s, stage: { ...s.stage!, mix: { ...s.stage!.mix!, own: true } } }), fits = (k: number) => { const s = shots[k]; return !!s?.stage?.plain && !!s.pageId && !s.stage.mix; };
  if (isTogether(kind)) {
    let len = 1; while (len < (kind === 'duo' ? 2 : kind === 'suite' ? 5 : 4) && fits(n + len) && shots.slice(n, n + len).every((q) => q.pageId !== shots[n + len].pageId || !near(q.rect, shots[n + len].rect))) len++;
    if (len < (kind === 'duo' ? 2 : 3)) return null;
    shots.splice(n, len, ...together(shots, n, len, kind).map(own)); b = n + len - 1;
  } else { const s = styled({ ...p, shots }, shots, n, kind, { aspect: W / H, tight: tightOf(W), heroes: rivals(p) }); if (!s) return null; shots[n] = own(s); b = n; }
  const after = shots[b + 1];
  if (after?.transition === 'glide' && !after.stage?.mix) shots[b + 1] = { ...after, transition: 'cut', transitionDur: 0 };
  return withPauses({ ...p, shots });
}
/** an edit whose panels are cut out one by one (« Case par case ») */
export const cutOut = (p: Project) => p.shots.filter((s) => s.stage?.plain).length * 2 > p.shots.length;
/** the height of the words: under the panel on a vertical video, above the app's description; lower on a wide one */
const wordsAt = (f: Format) => (FORMATS[f].w > FORMATS[f].h ? 0.86 : 0.72);
/** the camera of a panel cut out, computed again: another shape of video, or another panel */
function filmed(s: Shot, pg: Page, W: number, A: number): CamKey[] {
  const r = s.rect, tight = tightOf(W)(pg), e = aimAt(pg, r), eye = { x: (e.x - r.x) / r.w, y: (e.y - r.y) / r.h };
  const move = (Object.keys(AS) as CaseMove[]).find((m) => AS[m] === s.stage!.treat) ?? 'avance', look = { aspect: A, tight, d: s.duration, letters: pg.letters, faces: pg.faces, bodies: pg.bodies };
  const { from, to } = wayAcross(move, eye, shapeOf(r, A, tight).wide, undefined, lookedAt(r, pg, caseWidth(r, A, tight)));
  const mix = s.stage!.mix;
  if (mix?.to) return pageCamera(r, mix.to, { ...look, at: mix.hit ?? 0 });
  const large = mix?.screen ? screenCamera(clearPart(r, A, s.shape, pg.panels), eye, { ...look, toward: gazeOf(r, pg, A), back: move === 'recule', hit: s.sfx === 'impact', anyway: mix.own }) : null;
  return (large ? thrownAt(large, mix!.hit ?? 0, s.duration) : mix?.screen ? null : mix?.kind === 'plein' ? coverCamera(r, eye, look) : null) ?? caseCamera(r, move, from, to, look);
}
/**
 * another panel for one shot, picked by hand or by an AI: its time and its words stay, the camera is made for the new
 * drawing. In « Case par case » it is cut out like the others and keeps its style when the new panel lends itself to it.
 */
export function withPanel(p: Project, id: string, pageId: string, rect: Rect, o: { /** the camera move asked for */ treat?: Treat; /** changed by an AI: the shot stays Forge's, a new staging may film it again */ auto?: boolean } = {}): Project {
  const was = p.shots.find((s) => s.id === id), pg = p.pages.find((g) => g.id === pageId), { w: W, h: H } = FORMATS[p.format];
  if (!was || !pg) return p;
  const kind = was.stage?.mix?.kind, plain = !!was.stage?.plain && !!pg.width;
  // a board holds the panels of its neighbours: undone first, made again after
  const x = plain && kind ? withStyle(p, id, null) ?? p : p, n = x.shots.findIndex((s) => s.id === id), r = { ...rect };
  const shots = x.shots.map((s, i): Shot => {
    // a glide or a slide went from one panel to the other: with a new one it is a plain cut
    const loose = (i === n || i === n + 1) && !!s.stage?.plain && (s.transition === 'glide' || s.transition === 'slide') ? { transition: 'cut' as Transition, transitionDur: 0, sfx: s.sfx === 'auto' ? ('none' as const) : s.sfx } : {};
    if (i !== n) return loose.transition && s.stage ? { ...s, ...loose, stage: { ...s.stage, way: undefined } } : s;
    const fresh: Shot = { ...s, ...loose, pageId, rect: r, focus: undefined, zone: undefined, shape: undefined, balloons: undefined, group: undefined, relief: undefined, sound: undefined, inPage: undefined, shared: undefined, text: undefined, desc: undefined, seen: undefined, chars: undefined, auto: o.auto ? s.auto : undefined, cutout: s.stage ? undefined : s.cutout };
    if (!plain) return { ...fresh, path: undefined, stage: undefined };
    const cut: Shot = { ...fresh, stage: { ...s.stage!, react: undefined, treat: o.treat && ASKED[o.treat] ? AS[ASKED[o.treat]!] : s.stage!.treat, aim: r, asked: undefined, way: undefined, paths: undefined } };
    return { ...cut, path: filmed(cut, pg, W, W / H) };
  });
  const out = { ...x, shots };
  return (plain && kind && withStyle(out, id, kind)) || out;
}
/** the styles the user's own Claude asked for (engine/directed), where the panel lends itself to them; the others stay as they were */
export function withDirectedStyles(p: Project): Project {
  let x = p;
  for (const { id, style } of styledShots(p)) {
    const s = x.shots.find((q) => q.id === id), kind = style === 'seule' ? null : style;
    if (s && (s.stage?.mix?.kind ?? null) !== kind) x = withStyle(x, id, kind) ?? x;
  }
  return x;
}
/**
 * the same edit in another shape of video: each panel cut out is framed again for it (a tall one stands whole in a
 * wide video), its timing, order and sounds untouched. The framing of the first shape is kept and comes back with it.
 */
export function withFormat(p0: Project, format: Format): Project {
  if (format === p0.format) return p0;
  // the great moments are framed for the shape they are seen in: taken off, then laid again; those of the user come back where they were
  const hand = p0.shots.flatMap((s) => { const m = s.stage?.moment; return m?.own && m.act ? [{ id: s.id, act: m.act, at: m.at, lightAt: m.lightAt }] : []; }), held = p0.shots.some(isGrand) ? { ...p0, shots: unfollowed(p0.shots.map((s) => (isGrand(s) ? calm(s) : s))) } : p0;
  let y = formatted(held, format);
  for (const { id, ...o } of hand) y = withGrandAt(y, id, o) ?? { ...y, shots: y.shots.map((s) => (s.id === id && s.stage ? { ...s, stage: { ...s.stage, moment: { ...o, own: true as const } } } : s)) };
  return withGrands(y);
}
function formatted(p0: Project, format: Format): Project {
  // only a phone plays a video again by itself
  const p = format === '16:9' ? withoutLoopBack(p0) : p0;
  const { w: W, h: H } = FORMATS[format], A = W / H, x: Project = { ...p, format };
  // which panels fill the screen depends on its shape: they go back to their frame, and are chosen again
  const again = p.staging === 'cases' && simplyTold(p) && p.shots.some((s) => ruled(s) || handled(s) || s.stage?.paths?.[format]?.mix);
  x.shots = p.shots.map((s0) => {
    const s = again ? unruled(s0, true) : s0;
    const pg = p.pages.find((q) => q.id === s.pageId);
    if (!s.stage?.plain || !s.path?.length || !pg?.width) return s;
    const r = s.rect, kept = s.stage.paths?.[format], stage = { ...s.stage, paths: { ...s.stage.paths, [p.format]: { r, path: s.path, ...(again && handled(s0) ? { path: s0.path!, mix: s0.stage!.mix } : {}) } } };
    // large, with a camera the user had moved: as it was left
    if (again && kept?.mix && near(kept.r, r)) return { ...s, path: kept.path, transition: 'cut', transitionDur: 0, relief: undefined, ...(kept.mix.screen === 'opens' && s.sfx === 'none' ? { sfx: 'auto' as const } : {}), stage: { ...stage, full: true, mix: kept.mix } };
    if (kept && near(kept.r, r)) return { ...s, stage, path: kept.path };
    return { ...s, stage, path: filmed(s, pg, W, A) };
  });
  if (p.staging === 'cases' && p.subtitleStyle.y === wordsAt(p.format)) x.subtitleStyle = { ...p.subtitleStyle, y: wordsAt(format) };
  if (!again) return x;
  return alternating(x, p.shots.some((s) => s.relief));
}
/** the panels alternate again around what changed */
function alternating(p0: Project, deep: boolean): Project {
  const p = withoutGrands(p0);
  const x = { ...p, shots: alternate(p, layoutShots(p), alternationOf(p)) };
  return clearOfWords(deep ? withRelief(x) : x);
}
/** the camera was kept far from this panel, its page being too small; drawn larger, the panel can be larger on screen too */
function keptFar(s: Shot, pg: Page, W: number, A: number): boolean {
  if (!pg.fine || !s.auto || !s.stage?.plain || s.stage.mix || isGrand(s) || !s.path?.length) return false;
  const was = caseWidth(s.rect, A, tightOf(W)({ ...pg, fine: undefined })), now = caseWidth(s.rect, A, tightOf(W)(pg));
  return now < was * 0.97 && Math.min(...s.path.map((k) => k.vw)) >= was * 0.98;
}
/** the panels in their frame that a small page had kept small, filmed again from closer; a camera set by hand stays */
function closer(p: Project): { project: Project; n: number } {
  const { w: W, h: H } = FORMATS[p.format], A = W / H, of = new Map(p.pages.map((g) => [g.id, g])); let n = 0;
  const shots = p.shots.map((s) => { const pg = s.pageId ? of.get(s.pageId) : undefined; if (!pg || !keptFar(s, pg, W, A)) return s; n++; return { ...s, path: filmed(s, pg, W, A) }; });
  return n ? { project: { ...p, shots }, n } : { project: p, n };
}
/** the panels of a page seen from so close that they deserve to be drawn once more (engine/upscale) */
export function smallPanels(p: Project, pg: Page): Rect[] {
  const { w: W, h: H } = FORMATS[p.format], tight = tightOf(W)({ ...pg, fine: 'x', closer: undefined }), out: Rect[] = [];
  for (const s of p.shots) if (s.pageId === pg.id && s.stage?.plain && caseWidth(s.rect, W / H, 1) < tight && !out.some((r) => near(r, s.rect))) out.push(s.rect);
  return out;
}
/**
 * Pages drawn larger since the edit was made: the panels they kept small are filmed from closer, those that would have
 * been blurred can now fill the screen, and the alternation is decided again. `null` when nothing is gained; what the
 * user chose stays (engine/alternate).
 */
export function withLargerPages(p0: Project): { project: Project; more: number; closer: number } | null {
  if (p0.staging !== 'cases') return null;
  const { project: p, n } = closer(p0);
  if (!simplyTold(p) || !p.shots.some(ruled)) return n ? { project: clearOfWords(p), more: 0, closer: n } : null;
  const large = (l: Shot[]) => l.filter((s) => s.stage?.mix?.screen).length, x = alternating(p, p.shots.some((s) => s.relief)), more = large(withoutGrands(x).shots) - large(withoutGrands(p).shots);
  return more > 0 ? { project: x, more, closer: n } : n ? { project: clearOfWords(p), more: 0, closer: n } : null;
}
/** the edit with this opening; a splash or a page fills the screen, so the panels of a story alternate again after it */
export function openedOn(p0: Project, id: OpeningId): Project {
  const p = withoutGrands(p0), x = withOpening(p, id), turn = p.staging === 'cases' && simplyTold(p) && [x.opening, p.opening].some((o) => o === 'splash' || o === 'page' || o === 'couverture');
  return turn ? alternating(x, p.shots.some((s) => s.relief)) : p.staging === 'cases' ? withGrands(x) : x;
}
/** a Short cut out of a long video is seen by people who know nothing of it: its first picture fills the screen, and it is
 * the one its first words speak of (the page of the character who says them, else the panel shown, alone, else its page) */
export function startsLarge(p0: Project): Project {
  const p = withoutGrands(p0);
  const x = withoutOpening(p), first = layoutShots(x)[0]?.shot;
  if (p.staging !== 'cases' || !first?.pageId || first.stage?.full) return withGrands(x);
  if (saidFirst(x) && openingsFor(x).includes('page')) return openedOn(x, 'page');
  const pg = x.pages.find((g) => g.id === first.pageId), { w: W, h: H } = FORMATS[x.format], A = W / H, l = layoutShots(x)[1]?.shot;
  const r = pg && clearPart(first.rect, A, first.shape, pg.panels), path = r && first.stage?.plain && screenCamera(r, heroFocus(r, pg) ?? { x: 0.5, y: 0.45 }, { aspect: A, tight: tightOf(W)(pg), d: first.duration, letters: pg.letters, faces: pg.faces, bodies: pg.bodies, hit: true, anyway: true });
  // too small in the scan to fill the screen: its page does, then the camera is thrown at it
  if (!path) return openingsFor(x).includes('page') ? openedOn(x, 'page') : withGrands(x);
  const was = { path: first.path, transition: first.transition, transitionDur: first.transitionDur, sfx: first.sfx }, { way: _w, ...stage } = first.stage!;
  const large: Project = { ...x, shots: x.shots.map((s) => (s.id === first.id ? { ...s, path, relief: undefined, stage: { ...stage, full: true, mix: { kind: 'plein', screen: 'first', own: true, was } }, why: `${s.why ? s.why + ' · ' : ''}le Short s’ouvre sur cette case, en plein écran` } : l && s.id === l.id && s.transition === 'glide' ? { ...s, transition: 'cut', transitionDur: 0 } : s)) };
  return simplyTold(p) ? alternating(large, p.shots.some((s) => s.relief)) : withGrands(large);
}
/** after a line that strikes, the face of the one who hears it takes the end of the sentence */
function withFaces(beats: (Beat | TimedShot)[], rtl: boolean): void {
  let last = -Infinity, n = 0;
  for (let i = 0; i < beats.length && n < REACT.max; i++) {
    const b = beats[i], z = beats[i + 1]; if (!('says' in b) || !(b.hit || b.says.has('shock')) || b.first || b.last || b.pg.strip || b.at < REACT.from || b.at - last < REACT.apart) continue;
    const next = z && 'says' in z ? z : null, t = turnAt(b.words, b.at, b.end, SAYS.shock); if (t === null) continue;
    const r = faceAfter(b.pg, rowsOf(b.pg.panels ?? [], rtl).flat(), b.aim, next?.pg.id === b.pg.id ? next.aim : null); if (!r) continue;
    const words = b.words.filter((w) => w.s >= t - 0.01);
    beats.splice(i + 1, 0, { ...b, at: t, end: b.end, words, text: words.map((w) => w.w).join(' '), aim: { ...r }, says: new Set(), hit: false, opens: false, react: true });
    b.end = t; last = b.at; n++; i++;
  }
}
function filmCases(beats: (Beat | TimedShot)[], g: Geo & { order: (pg: { id: string }) => number }, enterEvery: number, lean: Partial<Record<CaseMove, number>>): Shot[] {
  // letters said in a second: the camera goes with the voice, faster where it hurries, slower where it takes its time
  const speed = (b: Beat) => { const l = b.words, t = l.length ? l[l.length - 1].e - l[0].s : 0; return l.length > 2 && t > 0.6 ? l.reduce((n, w) => n + w.w.length, 0) / t : 0; };
  const speeds = beats.flatMap((b) => ('says' in b && speed(b) ? [speed(b)] : [])).sort((x, y) => x - y), usual = speeds[Math.floor(speeds.length / 2)] || 1, rate = (b: Beat) => speed(b) || usual;
  let struck = false;
  const out: Shot[] = [], moves: CaseMove[] = [], count = new Map<string, number>();
  type Seen = { page: string; strip?: true; rect: Rect; to: { x: number; y: number } };
  let last: Seen | null = null, entered = 0, pushed = -9, heard = -9;
  for (const b of beats) {
    if (!('says' in b)) { out.push(b.shot); last = null; continue; }
    const prev = last as Seen | null;
    const { pg, base } = b, d = b.end - b.at, own = near(b.aim, aimOf(base)), box = own ? heardBox(base) : null, when = box && heardAt(base.match!.heard!, b.words), cited = when ? box : null, quote = !!cited || (b.first && !!base.match?.quote);
    const r = quote ? speakerIn(g, pg, b.aim, cited) : b.aim, tight = Math.min(g.W / (STAGE_UPSCALE * (pg.fine ? pg.closer ?? FINE_CLOSER : 1)), pg.width);
    const part = (x: number, y: number) => ({ x: Math.min(1, Math.max(0, (x - r.x) / r.w)), y: Math.min(1, Math.max(0, (y - r.y) / r.h)) });
    const shown = quote || !own ? null : markOf(b, r), e = shown ? mid(shown.m.rect) : aimAt(pg, r, own ? base.focus : undefined), eye = part(e.x, e.y), shape = shapeOf(r, g.A, tight), same: boolean = !!prev && prev.page === pg.id && near(prev.rect, r);
    const heads = (pg.faces ?? []).filter((f) => covers(f, r) > 0.6).map((f) => part(f.x + f.w / 2, f.y + f.h / 2));
    // a masked hero, a figure from behind: no face, but someone to go to all the same
    for (const q of pg.bodies ?? []) if (covers(q, r) > 0.6 && !pg.faces?.some((f) => covers(f, q) > 0.6)) heads.push(part(q.x + q.w / 2, q.y + Math.min(q.h * 0.4, q.w * 0.3)));
    /* the way in: glide to the next panel of the page while the sentence goes on, slide to another part of the story, else a plain cut */
    // (or, now and then, the next panel of the page pushes this one, from the side where it is drawn)
    // a webtoon is read by scrolling: its panels follow each other from below, as the voice goes on
    const scroll = !!pg.strip && !!prev?.strip && !same && !b.hit && d >= 0.7;
    let transition: Transition = 'cut', way: [number, number] | undefined;
    // after a blow, a moment of calm: the drawing held still, a plain cut, so that the blow is felt
    const calm = struck && !b.hit && !b.react && !same && !scroll && d < 4; struck = b.hit && !b.first;
    if (b.react) pushed = b.at;
    else if (calm) pushed = Math.max(pushed, b.end - PUSH_EVERY);
    else if (scroll) { transition = 'slide'; way = [0, prev!.page === pg.id ? (r.y < prev!.rect.y ? -1 : 1) : g.order(pg) < g.order({ id: prev!.page }) ? -1 : 1]; pushed = b.at; }
    else if (prev && !b.hit) {
      if (prev.page === pg.id && (!b.opens || same)) transition = 'glide';
      else if (prev.page !== pg.id && b.opens && b.at - entered > (ELSEWHERE.test(plain(b.text)) ? 6 : enterEvery)) { transition = 'slide'; way = [0, g.order(pg) < g.order({ id: prev.page }) ? -1 : 1]; entered = pushed = b.at; }
      else if (prev.page === pg.id && d >= 0.9 && b.at - pushed >= PUSH_EVERY) { transition = 'slide'; way = wayTo(prev.rect, r); pushed = b.at; }
    }
    const gaze = quote || shown || same ? null : lookedAt(r, pg, caseWidth(r, g.A, tight));
    // held still, a very long panel would show less than half of its drawing
    const long = d > 1.2 && r.w > caseWidth(r, g.A, tight) * 2.2;
    const asked = b.opens && base.match?.move ? ASKED[base.match.move] : undefined, n = moves.length, worn = moves[n - 1] === asked && moves[n - 2] === asked;
    const move: CaseMove = b.react ? 'avance' : calm && !quote && !long ? 'tenu' : pg.strip && shape.tall && d >= 1 && !same ? 'glisse' : asked && !worn && (asked !== 'glisse' || shape.wide || shape.tall) ? asked : caseMove({ says: b.says as Set<CaseSay>, words: b.words.length, d, ...shape, first: b.first, last: b.last, lean: gaze ? { ...lean, glisse: (lean?.glisse ?? 0) + 0.6 } : lean }, moves);
    moves.push(move);
    if (!gaze || move !== 'glisse') { const x = eye.x + roomBefore(r, pg, caseWidth(r, g.A, tight)); eye.x = Math.min(1, Math.max(0, x)); }
    // from the other end of the panel, or from another face, to where the eye goes; the same panel again: from where the camera is
    const other = heads.filter((h) => Math.hypot((h.x - eye.x) * r.w, (h.y - eye.y) * r.h) > tight * 0.4).sort((a, c) => Math.abs(c.x - eye.x) - Math.abs(a.x - eye.x))[0];
    let { from, to }: Record<'from' | 'to', { x: number; y: number }> = pg.strip && shape.tall && move === 'glisse' ? { from: { x: eye.x, y: 0.1 }, to: { x: eye.x, y: Math.max(eye.y, 0.88) } } : wayAcross(move, eye, shape.wide, other, gaze);
    if (same && prev) { from = prev.to; if (Math.hypot(to.x - from.x, to.y - from.y) < 0.15) to = other ?? { x: from.x > 0.5 ? 0.15 : 0.85, y: from.y }; }
    const path = quote ? sayingIt(g, r, tight, e, ...[cited ? [cited] : pg.letters ?? [], pg.faces ?? []].map((l) => l.filter((o) => covers(o, r) > 0.6)) as [Rect[], Rect[]], cited && when ? { line: Math.max(...base.match!.heard!.words.map((w) => w.h)), at: (when.s - b.at) / d, d } : undefined) : shown ? toDetail(g, r, tight, shown.m, (shown.s - b.at) / d, d) : caseCamera(r, move, from, to, { aspect: g.A, tight, d, letters: pg.letters, faces: pg.faces, bodies: pg.bodies, pace: rate(b) / usual });
    // what the drawing itself makes heard, once in a while
    const drawn = quote || b.at - heard < 5 || b.at < 1 ? null : soundOf(pg, r, own ? base.text : undefined);
    if (drawn) heard = b.at;
    const say = (['shock', 'reveal', 'oppose', 'place', 'move', 'look'] as Say[]).find((x) => b.says.has(x)), key = root(base.id), k = count.get(key) ?? 0; count.set(key, k + 1);
    const duration = r3(d), motion: Motion = move === 'recule' ? 'zoom-out' : 'zoom-in', whole = own && !quote;
    out.push({
      ...base, id: k ? `${key}_s${k}` : key, pageId: pg.id, layout: 'full', framing: 'fit', group: undefined, zone: undefined, shape: whole ? base.shape : undefined, focus: undefined, balloons: undefined, relief: undefined, cutout: undefined,
      inPage: undefined, shared: undefined, linear: undefined, keepFrame: undefined, tp: undefined, rect: r, motion, intensity: 0.2, duration, path, shake: 0,
      transition, transitionDur: transition === 'cut' ? 0 : r3(scroll ? Math.min(0.6, d * 0.35) : Math.min(0.42, d * 0.3)), sfx: b.hit ? 'impact' : transition === 'slide' && !scroll && prev?.page !== pg.id ? 'auto' : 'none', sound: drawn ? { id: drawn.sound.id, at: drawn.sound.at, t: r3(Math.min(0.35, d * 0.3)), gain: 0.6 } : undefined,
      ...(k ? { caption: { ...base.caption, text: '' }, nameTag: undefined } : {}),
      stage: { treat: AS[move], aim: { ...b.aim }, plain: true, ...(way ? { way } : {}), ...(b.hit && !b.first ? { full: true as const } : {}), ...(b.react ? { react: true as const } : {}) }, why: `Mise en scène : ${b.react ? 'la réaction, le visage d’une autre case de la page' : quote ? 'la case où c’est dit, puis son visage' : `la case seule, ${gaze && move === 'glisse' ? 'la caméra suit son regard' : CASE_FR[move]}`}${say ? ` (${SAY_FR[say]})` : ''}${b.hit ? ' · temps fort' : calm ? ' · un temps de calme après le choc' : ''}${drawn ? ` · « ${drawn.word} » s’entend` : ''}${b.opens && !k && base.match?.why ? ` · ${base.match.by ?? 'IA'} : ${base.match.why}` : ''}`,
      auto: { duration, layout: 'full', motion, style: base.auto?.style ?? 'dynamic' },
    });
    last = { page: pg.id, strip: pg.strip, rect: r, to };
  }
  return out;
}
/** the detail this idea points at, and when it is named */
function markOf(b: Beat, r: Rect): { m: Pointed; s: number } | null {
  for (const m of b.base.point ?? []) { const s = m.pageId === b.pg.id && covers(m.rect, r) > 0.6 ? (m.said ? calledAt(m, b.words) : m.own ? b.at + (m.at ?? 0.3) : null) : null; if (s !== null) return { m, s }; }
  return null;
}
/** the whole panel, then the detail: the camera is there when it is named, and holds while the hand draws */
function toDetail(g: Geo, r: Rect, tight: number, m: Pointed, at: number, d: number): CamKey[] {
  const wide = Math.max(r.w, tight), room = shownWith(m, wide * 0.7, g.A), z = Math.max(tight, Math.min(wide, Math.max(m.rect.w * 2.2, m.rect.h * 2.2 * g.A, room.w * 1.12, room.h * 1.12 * g.A))), h = z / g.A, c = mid(room);
  const cx = z >= r.w ? mid(r).x : Math.min(r.x + r.w - z / 2, Math.max(r.x + z / 2, c.x)), cy = r.h <= h ? mid(r).y : Math.min(r.y + r.h - h / 2, Math.max(r.y + h / 2, c.y)), go = at * d >= 0.6;
  const from = go ? { cx: mid(r).x, cy: mid(r).y, vw: wide } : { cx, cy, vw: Math.min(wide, z * 1.06) };
  return [{ t: 0, cx: r3(from.cx), cy: r3(from.cy), vw: r3(from.vw), ease: 'smooth' }, ...(go ? [{ t: r3(Math.min(0.85, at)), cx: r3(cx), cy: r3(cy), vw: r3(z), ease: 'smooth' as const }] : []), { t: 1, cx: r3(cx), cy: r3(cy), vw: r3(Math.max(tight, z * 0.97)), ease: 'smooth' }];
}
/** how tall a line of a balloon must be to be read on a phone, against the width of the frame */
const READABLE = 0.036;
/** the panel where the first words are said: the balloon and the one who says it, then closer to the face, the balloon still whole */
function sayingIt(g: Geo, r: Rect, tight: number, eye: { x: number; y: number }, said: Rect[], faces: Rect[], read?: { line: number; at: number; d: number }): CamKey[] {
  // the words nearest to the face: the ones being said; both stay in the picture
  const words = [...said].sort((a, b) => Math.hypot(mid(a).x - eye.x, mid(a).y - eye.y) - Math.hypot(mid(b).x - eye.x, mid(b).y - eye.y))[0], air = r.w * 0.03;
  const face = faces.find((f) => eye.x >= f.x && eye.x <= f.x + f.w && eye.y >= f.y && eye.y <= f.y + f.h);
  let keep = [words, face].filter((k): k is Rect => !!k);
  // a face too far from the balloon would make its words too small: the balloon first, then whoever stands next to it
  if (read && words) {
    const room = Math.max(tight, read.line / READABLE), fits = (f: Rect) => Math.max(f.x + f.w, words.x + words.w) - Math.min(f.x, words.x) + air * 2 <= room, far = (f: Rect) => Math.hypot(mid(f).x - mid(words).x, mid(f).y - mid(words).y);
    if (!face || !fits(face)) { const next = faces.filter(fits).sort((a, b) => far(a) - far(b))[0]; keep = next ? [words, next] : [words]; eye = mid(next ?? words); }
  }
  const left = Math.max(r.x, Math.min(eye.x, ...keep.map((k) => k.x - air))), right = Math.min(r.x + r.w, Math.max(eye.x, ...keep.map((k) => k.x + k.w + air)));
  const vw = Math.max(r.w, tight), near = Math.max(vw * 0.74, (r.h * g.A) / 0.6);
  // a balloon read with the voice: close enough for its letters to be read on a phone
  const z = Math.max(tight, Math.min(vw, Math.max(read ? Math.min(near, read.line / READABLE) : near, right - left)));
  // the face in the middle, moved just enough for the words
  const want = Math.min(left + z / 2, Math.max(right - z / 2, eye.x)), cx = z >= r.w ? mid(r).x : Math.min(r.x + r.w - z / 2, Math.max(r.x + z / 2, want));
  if (read) {
    // higher than the frame once this close: the balloon and the face decide what is seen
    const h = z / g.A, all = keep.length ? keep : [r], top = Math.min(...all.map((k) => k.y)), bot = Math.max(...all.map((k) => k.y + k.h)), cy = r.h <= h ? mid(r).y : Math.min(r.y + r.h - h / 2, Math.max(r.y + h / 2, (top + bot) / 2));
    // there when the first word is said; no time to go: it opens there, and keeps coming a little closer
    const go = read.at * read.d >= 0.7, far = go ? { cx: mid(r).x, cy: mid(r).y, vw } : { cx, cy, vw: Math.min(vw, z * 1.06) };
    return [{ t: 0, cx: r3(far.cx), cy: r3(far.cy), vw: r3(far.vw), ease: 'smooth' }, ...(go ? [{ t: r3(Math.min(0.85, read.at)), cx: r3(cx), cy: r3(cy), vw: r3(z), ease: 'smooth' as const }] : []), { t: 1, cx: r3(cx), cy: r3(cy), vw: r3(go ? Math.max(tight, right - left, z * 0.97) : z), ease: 'smooth' }];
  }
  return [{ t: 0, cx: r3(mid(r).x), cy: r3(mid(r).y), vw: r3(vw), ease: 'smooth' }, { t: 1, cx: r3(cx), cy: r3(mid(r).y), vw: r3(z), ease: 'smooth' }];
}
/** a sound effect lettered in this panel: a word alone on its line, never one said in a balloon among others */
function soundOf(pg: Page, r: Rect, text?: string): ReturnType<typeof drawnSound> {
  const read = cachedLines(pg.mediaId)?.filter((l) => l.x + l.w / 2 > r.x && l.x + l.w / 2 < r.x + r.w && l.y + l.h / 2 > r.y && l.y + l.h / 2 < r.y + r.h).map((l) => l.text) ?? text?.split(/[.!?…\n«»"]+/) ?? [];
  for (const l of read) { const w = l.trim().split(/\s+/); if (w.length <= 2) { const s = drawnSound(l); if (s) return s; } }
  return null;
}

/**
 * the subtitles cut on the meaning, a few words at a time, on the exact words of the voice. `cuts` = when a new panel
 * comes on screen (seconds): its words come with it, never in one group with those said over the panel before
 */
export function stagedSubtitles(subs: Subtitle[], cuts: number[] = []): Subtitle[] {
  const firsts = new Set<number>(), said = subs.flatMap((s) => s.words ?? []);
  for (const c of cuts) { const w = said.find((v) => v.s >= c - 0.02); if (w && w.s < c + 0.3) firsts.add(w.s); }
  const one = (words: Subtitle['words']): Subtitle => ({ s: words[0].s, e: words[words.length - 1].e, text: words.map((w) => w.w).join(' '), words, ...(firsts.has(words[0].s) ? { cut: true } : {}) });
  const parts = !firsts.size ? subs : subs.flatMap((s) => { if (!s.words?.length) return [s]; const out: Subtitle['words'][] = [[]]; for (const w of s.words) { if (firsts.has(w.s) && out[out.length - 1].length) out.push([]); out[out.length - 1].push(w); } return out.map(one); });
  const ch = chunksOf(parts);
  return ch.map((c, i) => ({ ...(firsts.has(c.s) ? { cut: true } : {}), s: c.s, e: r3(Math.max(c.e, leaves(c, ch[i + 1], 0.35))), text: c.words.map((w) => w.w).join(' '), words: c.words.map((w) => ({ w: w.w, s: w.s, e: w.e })) }));
}

/** the words of a staged edit; `again`: staged before, the look the user gave them stays */
const withWords = (x: Project, again: boolean): Project => ({ ...x, subtitles: stagedSubtitles(x.subtitles, x.staging === 'cases' ? layoutShots(x).slice(1).map((t) => t.start) : []), subtitleStyle: x.subtitleStyle.mode === 'lettreur' ? x.subtitleStyle : { ...x.subtitleStyle, mode: again ? x.subtitleStyle.mode : 'vivant', preset: 'tiktok', anim: again && SUB_ANIMS.includes(x.subtitleStyle.anim) ? x.subtitleStyle.anim : 'pop', size: 1.18, y: x.staging === 'cases' ? wordsAt(x.format) : 0.72 } });
/** someone dies: the music waits until it is told */
const DEATH = / (meur\w*|mort|morte|morts|tue|tuee?s?|tuer|assassin\w*|dies|died|dead|killed|kills) /;

/**
 * the whole finish of a staged edit, in place of `withProFinish`: staging, quoted balloons lit, the darkest
 * moments in red and black, the music following the story, the loop. Run again with another variant at any time.
 */
/** a story told simply: the voice and the music alone, until sounds are asked for; made again, it keeps what was chosen since */
const soundsOf = (x: Project, again: boolean): Pick<Project, 'autoSfx' | 'ambience'> => {
  const sound = { volume: 0.45, perMin: 3 };
  if (!simplyTold(x)) return { autoSfx: { on: true, ...(x.autoSfx ?? {}), ...sound }, ambience: x.ambience ?? { on: true } };
  return { autoSfx: { ...(x.autoSfx ?? {}), on: again && !!x.autoSfx?.on, ...sound }, ambience: again && x.ambience ? x.ambience : { on: false } };
};
export function withStagedFinish(p0: Project, id: StagingId): Project {
  // the opening is laid over the staged edit, and the end goes back to it: taken off, then put back on the new one
  const p = withoutOpening(withoutLoopBack(p0));
  let x = withStaging(p.staging ? p : withTaste(p).project, id);
  if (x === p || !x.staging) return p0;
  if (id === 'cases') {
    if (x.directed?.length) x = withDirectedStyles(x);
    x = withMoments({ ...x, grands: x.grands ?? true });
    // nothing over the picture: the panels, the words, and the music silent before the strong moments
    const words = narration(x).sentences.flatMap((s) => s.words), hits: CaseHit[] = layoutShots(x).filter((t) => t.shot.stage && t.shot.sfx === 'impact').map((t) => ({ t: t.start, end: t.end, death: DEATH.test(plain(words.filter((w) => w.s >= t.start - 0.05 && w.s < t.end).map((w) => w.w).join(' '))) }));
    const curve = caseMusic(hits);
    x = { ...x, fx: (x.fx ?? []).filter((f) => f.id !== 'hook_auto' && !/^(punch|duo|spot|chap|epic)_/.test(f.id)), ...soundsOf(x, !!p0.staging), musicCurve: curve.length ? curve : undefined, loopEnd: undefined };
    if (x.subtitles.length) x = withWords(x, !!p0.staging);
    x = p0.opening ? openedOn(x, p0.opening) : x;
    // on a phone the video starts again by itself: its end goes back to its first picture
    // the great moments last, once the words and the end are where they will be
    return withGrands(x.format === '9:16' && videoDuration(x) <= 185 ? withLoopBack(x) : x);
  }
  const V = suited(STAGINGS[id], subjectOf(p));
  const fx = (x.fx ?? []).filter((f) => f.id !== 'hook_auto' && !/^(punch|duo|spot|chap|epic)_/.test(f.id));
  // a balloon is lit only where the whole page is filmed: elsewhere it would light the wrong place
  const spots = spotlights(x).filter((s) => !(x.overlays ?? []).some((o) => o.start < s.start + s.duration && s.start < o.start + o.duration));
  if (spots.length) x = withSpotCamera(x, spots);
  const duo: FxItem[] = [];
  // red and black is for a death or a destruction, and only once in a while
  const said = narration(x).sentences.flatMap((s) => s.words), deadly = (m: FxItem) => SAYS.shock.test(plain(said.filter((w) => w.s >= m.start - 0.05 && w.s < m.start + m.duration + 1.5).map((w) => w.w).join(' ')));
  if (V.dark) for (const m of darkMoments(x).filter(deadly)) if (!duo.length || m.start - duo[duo.length - 1].start > 40) duo.push(m);
  const epic = epicMoments(x, V.epic).filter((e) => !duo.some((d) => e.start < d.start + d.duration && d.start < e.start + e.duration));
  x = { ...x, fx: [...fx, ...spots, ...duo, ...epic], autoSfx: { on: true, ...(x.autoSfx ?? {}), volume: 0.45 }, ambience: x.ambience ?? { on: true } };
  if (x.subtitles.length) x = withWords(x, !!p0.staging);
  const c = musicCurve(x);
  x = { ...x, musicCurve: c.length ? c : undefined, loopEnd: true };
  return p0.opening ? withBreaths(withOpening(x, p0.opening)) : x;
}

/** back to one plain shot per panel, ready for the classic finish */
export function withoutStaging(p0: Project): Project {
  if (!p0.staging) return p0;
  const p = withoutOpening(withoutLoopBack(p0));
  const shots: Shot[] = [];
  for (const s of p.shots.map(alone)) {
    if (!s.stage) { shots.push(s); continue; }
    const last = shots[shots.length - 1], rect = aimOf(s);
    if (last && root(last.id) === root(s.id) && last.pageId === s.pageId && (near(last.rect, rect) || s.stage.react)) { last.duration = r3(last.duration + s.duration); last.auto = last.auto && { ...last.auto, duration: last.duration }; continue; }
    shots.push({ ...s, rect, stage: undefined, path: undefined, relief: undefined, cutout: undefined, sound: undefined, shared: undefined, inPage: undefined, framing: 'fit', sfx: 'auto', shake: 0, why: undefined });
  }
  const st = p.subtitleStyle;
  return { ...p, shots, staging: undefined, overlays: (p.overlays ?? []).filter((o) => !o.auto), fx: p.fx.filter((f) => !/^(duo|spot|epic)_/.test(f.id)),
    subtitleStyle: st.preset === 'tiktok' && SUB_ANIMS.includes(st.anim) && !st.mode ? { ...st, mode: 'simple' } : st };
}

/** what a staged edit is made of, for the report: « 14 voyages, 9 avancées… » */
export function stagingSummary(p: Project): Record<Treat, number> {
  const n: Record<Treat, number> = { travel: 0, push: 0, open: 0, page: 0, tilt: 0, card: 0, split: 0, stack: 0 };
  for (const s of p.shots) if (s.stage) n[s.stage.treat]++;
  return n;
}
