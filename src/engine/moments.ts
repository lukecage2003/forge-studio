/**
 * MOMENTS FORTS — what a panel cut out can do when the story asks for more than a glide (« Case par case »).
 *
 * The rule of the edit stays the plain panel and its camera. Two or three times in a short video, further apart in a
 * long one, the picture itself reacts to what is said: the hero comes out of his panel, the panel breaks, falls, or
 * turns like a page; a word stands behind the figure; everything stops for an instant before a blow. Lighter touches
 * (the speed of the camera on a strong word, the edge of the panel, rain between the figure and its scenery, the eye
 * that finds the next face where the last one was) come more often, because nobody notices them as effects.
 * Always the real drawing: moved, cut or covered, never redrawn. Pure data and geometry, deterministic, no canvas
 * here (engine/momentsDraw draws): preview = export. Everything automatic can be taken off, what was set by hand stays.
 */
import type { Page, Project, Rect, Shot, Transition } from '../types';
import { evalPath } from './camerapath';
import type { GrandAct } from './grand';
import { CARD } from './ground';
import { heroesSaid, shows } from './heroes';
import { STRESS } from './lettering';
import { hashSeed } from './rng';
import { memoryOf, RECALL_TIME, REMINDS, talkOf } from './recall';
import type { Mix } from './mix';
import { layoutShots, type TimedShot } from './timeline';

export type MomentKind = 'sort' | 'trainee' | 'bruit' | 'mot' | 'mot3d' | 'titre' | 'numero' | 'relief' | 'ombre' | 'torche' | 'couleur' | 'popup' | 'saga' | 'coeur' | 'loupe' | 'vit' | 'souvenir' | 'maree' | 'grand';
export type Edge = 'casse' | 'tremble' | 'doux';
export type Air = 'pluie' | 'neige' | 'braises';
/** where the voice is heard (engine/soundStage) */
export type Place = 'grotte' | 'radio';
/** the transitions made of the panels themselves */
export type Breaking = 'eclats' | 'tourne' | 'tombe' | 'oeil' | 'dechire' | 'visage';
/** a place of the panel the light goes to (page px), when it is there (s in the shot) */
export interface Spot { x: number; y: number; r: number; at: number }
export interface Moment {
  /** the strong moment of the shot, one at most */
  kind?: MomentKind;
  /** when it happens, seconds in the shot */
  at?: number;
  /** `torche`: where the light goes, in order; `loupe`: the detail */
  spots?: Spot[];
  /** the voice is silent so long for it: opened in the edit, closed again with the moment (engine/pauses) */
  pause?: { at: number; d: number };
  /** the ground is wet: the panel is reflected under it */ wet?: true;
  /** the voice sounds as if it were there */ place?: Place;
  /** a few notes that belong to this hero (engine/soundStage) */ theme?: string;
  /** `vit` (engine/alive): when the eyes light up, when a light comes up with someone's shadow (s in the shot), how it begins and ends, what was touched to make it float (page px) */
  alive?: { eyes?: number; light?: number; from?: 'light' | 'dark'; out?: true; taps?: { x: number; y: number }[];
    /** when a fist or a weapon jumps at the screen (s in the shot), and where it was touched; what crosses the panel, touched; a light of the place */ punch?: number; punchAt?: { x: number; y: number }; flyAt?: { x: number; y: number }; lamp?: 'alerte' | 'neon' };
  /** `vit` in the simple edit: laid by Forge between the great moments, taken back with them */ gentle?: true;
  /** `souvenir` (engine/recall): the shot whose panel comes back for a second */ memory?: string;
  /** `grand` (engine/grand): the one thing that happens once the panel fills the screen; where its light comes from, when it was touched (page px) */ act?: GrandAct; lightAt?: { x: number; y: number }; /** a great moment was taken away here by hand: Forge lays no other in its place */ never?: true;
  /** the word shown (`mot`, `mot3d`, `titre`) */
  text?: string;
  /** ink thrown behind the panel, seconds in the shot */
  ink?: number;
  edge?: Edge; air?: Air;
  /** the camera goes there at once on the strong word: seconds in the shot */
  ramp?: number;
  /** everything stops: the last seconds of the shot */
  still?: number;
  /** the music is heard as through a wall (engine/soundMoments) */ hush?: true;
  /** the last word echoes in the silence after it */ echo?: true;
  /** the drums stop so many seconds before this shot, and come back on it */ drums?: number;
  /** chosen by hand: the automatic choice leaves it */
  own?: true;
  /** the shot as it was */
  was?: { transition: Transition; transitionDur: number; sfx: Shot['sfx']; relief: Shot['relief'] | null; /** the panel grew to the whole frame */ full?: true; /** `gentle`: what was said of the shot */ why?: string | null; /** `grand` gives the shot a camera of its own */ cam?: { path: Shot['path']; shake: number; relief?: Shot['relief']; mix?: Mix; way?: [number, number]; why?: string } };
}

export const MOMENT_FR: Record<MomentKind | Breaking, string> = {
  sort: 'Le héros sort de sa case', trainee: 'Traînée de vitesse', bruit: 'Le bruit dessiné jaillit', mot: 'Mot géant derrière le héros', mot3d: 'Mot en relief dans la scène', titre: 'Titre rempli par le dessin', numero: 'Le numéro s’ouvre en 3D', relief: 'La case se creuse en relief',
  ombre: 'L’ombre d’abord', torche: 'La lampe torche', couleur: 'La couleur qui arrive', popup: 'Le livre pop-up', saga: 'La saga vue de loin', coeur: 'Le cœur qui bat', loupe: '« Tu l’as vu ? »', vit: 'La case prend vie', souvenir: '« Souviens-toi » : une case d’avant revient', maree: 'L’encre noire monte et avale la case', grand: 'Grand moment en plein écran',
  eclats: 'La case vole en éclats', tourne: 'La page se tourne', tombe: 'La case tombe de tout son poids', oeil: 'À travers l’œil', dechire: 'La page déchirée', visage: 'Deux époques, un visage',
};
export const PLACE_FR: Record<Place, string> = { grotte: 'Ma voix dans une grotte', radio: 'Ma voix à la radio' };
export const EDGE_FR: Record<Edge, string> = { casse: 'Bord brisé (colère)', tremble: 'Bord tremblé (peur)', doux: 'Bord doux (souvenir)' };
export const AIR_FR: Record<Air, string> = { pluie: 'Pluie', neige: 'Neige', braises: 'Braises' };
/** a figure cut out of its scenery is needed */
export const FIGURE: ReadonlySet<string> = new Set<MomentKind>(['sort', 'trainee', 'bruit', 'mot', 'mot3d', 'ombre', 'popup']);
export const isBreaking = (k: string): k is Breaking => k in BREAK_TIME;
/** seconds */
export const TITLE_TIME = { read: 0.85, through: 0.6 };
export const BREAK_TIME: Record<Breaking, number> = { eclats: 0.7, tourne: 0.75, tombe: 0.62, oeil: 0.95, dechire: 0.8, visage: 0.95 };
/** « Tu l'as vu ? »: everything stops this long, then the glass comes; the colour takes this long to fill the panel; a beat of the heart */
/** « Tu l'as vu ? »: when the picture stops, and when the glass comes in (s in the shot) */
export const stopOf = (m: Moment, d: number): { from: number; found: number } => { const from = m.at ?? 0; return { from, found: from + Math.min(LOOK_TIME, Math.max(0.6, d - from - 1.2)) }; };
export const LOOK_TIME = 2, COLOUR_TIME = 1.15, BEAT = 0.92, REVEAL_TIME = 0.55;
/** `maree`: the ink takes this long to swallow the picture (it is black when the shot ends), then to go down over the next one */
export const TIDE = { most: 2.3, least: 0.9, out: 0.6 } as const;
/** seconds until the camera is on the panel, once it has seen every issue */
export const SAGA_TIME = 2.6;

const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
const r3 = (v: number) => +v.toFixed(3);
const plain = (t: string) => ` ${t.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/œ/g, 'oe').replace(/[’']/g, ' ').replace(/[^a-z0-9? ]+/g, ' ').replace(/\s+/g, ' ')} `;

/* ------------------------------------------------------------ the time of the camera */

/**
 * where the camera is on its way at the share `p` of the shot: slow, at once, slow again around a strong word, and
 * stopped at the end when everything is suspended. 0 and 1 stay 0 and 1: the shots on both sides are never disturbed.
 */
export function cameraTime(s: Shot, p: number): number {
  const m = s.stage?.moment;
  // the length of the shot has changed since: the camera still leaves on the word
  if (m?.kind === 'grand') { const a = s.stage!.mix?.opensAt, k = s.path?.[1]?.t, d = Math.max(0.05, s.duration); if (a === undefined || !k || k >= 1 || Math.abs(a / d - k) < 0.002) return p; const q = Math.min(0.98, a / d); return p < q ? (p / q) * k : k + ((p - q) / (1 - q)) * (1 - k); }
  if (m?.kind === 'loupe') return Math.min(p, (m.at ?? 0) / Math.max(0.05, s.duration));
  if (!m || (m.ramp === undefined && !m.still)) return p;
  const d = Math.max(0.05, s.duration), stop = m.still ? clamp(1 - m.still / d, 0.4, 1) : 1, q = clamp(p / stop, 0, 1);
  if (m.ramp === undefined) return q;
  // a fifth of the way before the word, three fifths in a fifth of a second, the rest after
  const a = clamp(m.ramp / d / stop, 0.08, 0.86), w = Math.min(0.2 / d / stop, 0.3 * (1 - a)), b = a + w;
  if (q <= a) return 0.2 * (q / a);
  if (q < b) { const k = (q - a) / w; return 0.2 + 0.6 * (1 - Math.pow(1 - k, 3)); }
  return 0.8 + 0.2 * ((q - b) / Math.max(1e-6, 1 - b));
}
/** how stopped the picture is, 0..1 (it loses a little of its light and colour, as if held under glass) */
export function stillness(s: Shot, local: number): number {
  const m = s.stage?.moment;
  if (!m?.still) return 0;
  return clamp((local - (s.duration - m.still)) / 0.07, 0, 1);
}

/* ------------------------------------------------------------ the figure out of its panel */

export interface Sides { l: boolean; t: boolean; r: boolean; b: boolean }
/** the figure in its panel: where it is (shares of the panel) and the sides of the panel it is cut by */
export interface Figure { box: Rect; touch: Sides; /** its outline on a coarse grid of `n` × `n`, 0..1 */ grid: Float32Array; n: number }

/** pure: the figure read from the transparency of its layer (`a`: n × n shares of opacity) */
export function figureFrom(a: Float32Array, n: number): Figure | null {
  let x0 = n, y0 = n, x1 = -1, y1 = -1;
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (a[y * n + x] > 0.4) { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); }
  if (x1 < 0) return null;
  // a side is cut when a real part of it is on the edge, not a corner of hair
  const side = (on: (i: number) => number) => { let k = 0; for (let i = 0; i < n; i++) if (on(i) > 0.4) k++; return k >= Math.max(2, n * 0.05); };
  return { box: { x: x0 / n, y: y0 / n, w: (x1 + 1 - x0) / n, h: (y1 + 1 - y0) / n }, touch: { l: side((i) => a[i * n]), r: side((i) => a[i * n + n - 1]), t: side((i) => a[i]), b: side((i) => a[(n - 1) * n + i]) }, grid: a, n };
}

export interface Leap { /** the part of the page where the figure may be seen */ clip: Rect; /** the point that does not move when it comes forward */ ax: number; ay: number; /** the edges of the card once it has closed in */ cut: Rect; /** how far out of the card the figure is then, share of the card's shorter side */ out: number }
/** out by this much, it is clearly seen */
export const LEAP_OUT = 0.05;
/**
 * how a figure comes out of its panel (page px): it stays where it is drawn, at its own size, and the edges of the
 * card close in behind it, so its head or its arm ends up in front of the frame. Nothing is enlarged over someone
 * else, no hole is uncovered. An edge only closes in where the drawing of the figure is whole: where the artist cut it
 * at the border of his panel, a straight cut would be seen in the air. Nor does an edge go over lettering or someone else's face (`keep`).
 */
export function leapOf(card: Rect, panel: Rect, view: Rect, f: Figure, keep: Rect[] = []): Leap {
  const F = { x: panel.x + f.box.x * panel.w, y: panel.y + f.box.y * panel.h, w: f.box.w * panel.w, h: f.box.h * panel.h }, U = Math.max(1, Math.min(card.w, card.h));
  const free: Sides = { l: !f.touch.l, t: !f.touch.t, r: !f.touch.r, b: !f.touch.b }, x1 = card.x + card.w, y1 = card.y + card.h;
  const cut = { l: card.x, t: card.y, r: x1, b: y1 }, inside = keep.filter((k) => k.x < x1 && k.x + k.w > card.x && k.y < y1 && k.y + k.h > card.y);
  // the head first, then the side where it leans out; the card gives up a fifth of itself at the most, and only an
  // edge the figure really goes past moves at all
  if (free.t) { const v = Math.min(F.y + F.h * 0.3, card.y + card.h * 0.2); if (v > F.y) cut.t = Math.max(card.y, v); }
  if (free.l) { const v = Math.min(F.x + F.w * 0.22, card.x + card.w * 0.15); if (v > F.x) cut.l = Math.max(card.x, v); }
  if (free.r) { const v = Math.max(F.x + F.w * 0.78, x1 - card.w * 0.15); if (v < F.x + F.w) cut.r = Math.min(x1, v); }
  // words and the other faces are never cut by the edge
  for (const k of inside) {
    if (k.y < cut.t && k.x + k.w > cut.l && k.x < cut.r) cut.t = Math.max(card.y, Math.min(cut.t, k.y - U * 0.015));
    if (k.x < cut.l && k.y + k.h > cut.t) cut.l = Math.max(card.x, Math.min(cut.l, k.x - U * 0.015));
    if (k.x + k.w > cut.r && k.y + k.h > cut.t) cut.r = Math.min(x1, Math.max(cut.r, k.x + k.w + U * 0.015));
  }
  const out = Math.max(free.t ? cut.t - F.y : 0, free.l ? cut.l - F.x : 0, free.r ? F.x + F.w - cut.r : 0, 0) / U, far = Math.max(view.w, view.h) * 2;
  const c = { x: free.l ? view.x - far : cut.l, y: free.t ? view.y - far : cut.t, r: free.r ? view.x + view.w + far : cut.r, b: cut.b };
  return { clip: { x: c.x, y: c.y, w: c.r - c.x, h: c.b - c.y }, ax: free.l === free.r ? F.x + F.w / 2 : free.r ? F.x : F.x + F.w, ay: Math.min(F.y + F.h, y1), cut: { x: cut.l, y: cut.t, w: cut.r - cut.l, h: cut.b - cut.t }, out };
}

/** what the edge of the card may not cut (page px): the lettering, and the faces that are not the figure's own */
export function keptBy(pg: Page | undefined, f: Figure, panel: Rect): Rect[] {
  const his = (q: Rect) => { const x = Math.floor(((q.x + q.w / 2 - panel.x) / panel.w) * f.n), y = Math.floor(((q.y + q.h / 2 - panel.y) / panel.h) * f.n); return x >= 0 && y >= 0 && x < f.n && y < f.n && f.grid[y * f.n + x] > 0.4; };
  return [...(pg?.letters ?? []), ...(pg?.faces ?? []).filter((q) => !his(q))];
}

/** the share of a box (page px) hidden by the figure */
export function hiddenBy(f: Figure, panel: Rect, q: Rect): number {
  let on = 0, all = 0;
  for (let i = 0; i < 24; i++) for (let j = 0; j < 8; j++) {
    const x = (q.x + ((i + 0.5) / 24) * q.w - panel.x) / panel.w, y = (q.y + ((j + 0.5) / 8) * q.h - panel.y) / panel.h;
    all++;
    if (x >= 0 && x < 1 && y >= 0 && y < 1) on += f.grid[Math.min(f.n - 1, Math.floor(y * f.n)) * f.n + Math.min(f.n - 1, Math.floor(x * f.n))];
  }
  return on / all;
}
/**
 * the height where a word behind the figure is still read: a head or a shoulder over it, no more than a third hidden, `least` of it at the
 * least, never over lettering nor over someone else's face (`keep`), and of its `letters` at most one lost, in a long word only: with
 * three gone in the middle nobody reads it, however little of the whole is hidden. It never goes above `top`, the edge of the frame. null when it would be lost */
export function wordPlace(f: Figure, panel: Rect, card: Rect, w: number, h: number, keep: Rect[] = [], least = 0, letters = 0, top = -Infinity): number | null {
  let best: { y: number; score: number } | null = null;
  // it is by the top of the letters that a word is read
  const gone = (q: Rect) => { let n = 0; for (let i = 0; i < letters; i++) { const l = { x: q.x + (i / letters) * q.w, y: q.y, w: q.w / letters, h: q.h }; if (hiddenBy(f, panel, { ...l, h: l.h / 2 }) > 0.35 || hiddenBy(f, panel, l) > 0.7) n++; } return n; };
  for (let i = 0; i <= 16; i++) {
    const y = card.y - h * 0.45 + (i / 16) * (card.h * 0.72), q = { x: card.x + (card.w - w) / 2, y, w, h }, k = hiddenBy(f, panel, q);
    if (k > 0.36 || k < least || keep.some((o) => Math.max(0, Math.min(o.x + o.w, q.x + w) - Math.max(o.x, q.x)) * Math.max(0, Math.min(o.y + o.h, y + h) - Math.max(o.y, y)) > o.w * o.h * 0.12)) continue;
    if (y < top || (letters && gone(q) > (letters >= 7 ? 1 : 0))) continue;
    // some of it hidden is what puts it behind; the higher the better
    const score = -Math.abs(k - 0.2) * 3 - (i / 16) * 0.5 - (k < 0.03 ? 0.6 : 0);
    if (!best || score > best.score + 1e-9) best = { y, score };
  }
  return best?.y ?? null;
}

/* ------------------------------------------------------------ the pieces of a broken panel */

export interface Pt { x: number; y: number }
/** a rectangle broken around a point: cells of Voronoi, closer together near the blow. Straight cuts by half-planes: no library needed for so few */
export function shards(w: number, h: number, hit: Pt, n: number, seed: () => number): { poly: Pt[]; c: Pt }[] {
  const pts: Pt[] = [], R = Math.hypot(w, h) * 0.62;
  for (let i = 0; i < n; i++) { const a = seed() * Math.PI * 2, d = R * Math.pow(seed(), 1.7) + R * 0.02; pts.push({ x: clamp(hit.x + Math.cos(a) * d, 0, w), y: clamp(hit.y + Math.sin(a) * d, 0, h) }); }
  return pts.map((p, i) => {
    let poly: Pt[] = [{ x: 0, y: 0 }, { x: w, y: 0 }, { x: w, y: h }, { x: 0, y: h }];
    for (let j = 0; j < pts.length && poly.length; j++) {
      if (j === i) continue;
      const q = pts[j], mx = (p.x + q.x) / 2, my = (p.y + q.y) / 2, nx = q.x - p.x, ny = q.y - p.y, side = (v: Pt) => (v.x - mx) * nx + (v.y - my) * ny, next: Pt[] = [];
      if (!nx && !ny) continue;
      poly.forEach((v, k) => {
        const u = poly[(k + 1) % poly.length], a = side(v), b = side(u);
        if (a <= 0) next.push(v);
        if (a <= 0 !== b <= 0) next.push({ x: v.x + ((u.x - v.x) * a) / (a - b), y: v.y + ((u.y - v.y) * a) / (a - b) });
      });
      poly = next;
    }
    const c = poly.reduce((m, v) => ({ x: m.x + v.x / poly.length, y: m.y + v.y / poly.length }), { x: 0, y: 0 });
    return { poly, c };
  }).filter((q) => q.poly.length > 2);
}

/** a heavy card that falls: 0 = above the frame, 1 = laid; it bounces twice, less and less. `k` = share of the fall */
export function dropAt(k: number): number {
  const t = clamp(k, 0, 1), a = 0.46, b = 0.76;
  if (t < a) return (t / a) * (t / a);
  if (t < b) { const u = (t - a) / (b - a); return 1 - 0.085 * 4 * u * (1 - u); }
  const u = (t - b) / (1 - b);
  return 1 - 0.022 * 4 * u * (1 - u);
}
/** when it hits the ground (share of the fall) */
export const DROP_HIT = 0.46;

/* ------------------------------------------------------------ the eye that stays where it was */

const mid = (r: Rect) => ({ x: r.x + r.w / 2, y: r.y + r.h / 2 });
const within = (f: Rect, r: Rect) => f.x > r.x - f.w * 0.1 && f.y > r.y - f.h * 0.1 && f.x + f.w < r.x + r.w + f.w * 0.1 && f.y + f.h < r.y + r.h + f.h * 0.1;
/** the face the eye is on in a view: the largest one seen whole */
function lookedAt(pg: Page | undefined, r: Rect, v: { cx: number; cy: number; vw: number }, aspect: number): Rect | null {
  const box = { x: v.cx - v.vw / 2, y: v.cy - v.vw / aspect / 2, w: v.vw, h: v.vw / aspect };
  return (pg?.faces ?? []).filter((f) => within(f, r) && within(f, box)).sort((a, b) => b.w * b.h - a.w * a.h)[0] ?? null;
}
/**
 * « Raccord du regard »: on a plain cut from one face to another, the next panel opens with its face where the last
 * one was, so that the eye has nothing to look for. Only the start of the camera moves, inside what the panel allows
 * (a side already whole in the frame does not move), and it still ends where it was going.
 */
export function matchLooks(p: Project, aspect: number): Shot[] {
  const pages = new Map(p.pages.map((g) => [g.id, g]));
  return p.shots.map((s, i): Shot => {
    const a = p.shots[i - 1];
    if (!a?.pageId || !s.pageId || s.transition !== 'cut' || !a.stage?.plain || !s.stage?.plain || a.stage.mix || s.stage.mix || a.stage.full || s.stage.full || s.stage.moment?.own || !a.path?.length || (s.path?.length ?? 0) !== 2 || s.match?.quote) return s;
    const va = evalPath(a.path, 1), vb = s.path![0], fa = lookedAt(pages.get(a.pageId), a.rect, va, aspect), fb = lookedAt(pages.get(s.pageId), s.rect, vb, aspect);
    if (!fa || !fb) return s;
    const A = mid(fa), B = mid(fb), sx = (A.x - va.cx) / va.vw, sy = ((A.y - va.cy) / va.vw) * aspect, was = Math.hypot((B.x - vb.cx) / vb.vw - sx, (((B.y - vb.cy) / vb.vw) * aspect - sy) / aspect);
    if (was < 0.05) return s;
    const vw = vb.vw, vh = vw / aspect, r = s.rect, room = (want: number, start: number, size: number, v: number, now: number) => (size <= v * 1.001 ? now : clamp(want, start + v / 2, start + size - v / 2));
    const cx = room(B.x - sx * vw, r.x, r.w, vw, vb.cx), cy = room(B.y - (sy / aspect) * vw, r.y, r.h, vh, vb.cy), now = Math.hypot((B.x - cx) / vw - sx, (B.y - cy) / vw - sy / aspect);
    // a real gain, or the framing chosen for the drawing stays
    if (was - now < 0.05 || now > 0.12) return s;
    return { ...s, path: [{ ...vb, cx: r3(cx), cy: r3(cy) }, s.path![1]], why: s.why && !s.why.includes('raccord') ? `${s.why} · raccord du regard` : s.why };
  });
}

/* ------------------------------------------------------------ the sounds lettered in the drawing */

/** the largest sound drawn in a panel (« BOUM », « THWOP ! »): lettering the detector found outside every balloon */
export function noiseIn(pg: Page | undefined, r: Rect): Rect | null {
  if (!pg?.letters || (pg.kind && pg.kind !== 'story' && pg.kind !== 'splash')) return null;
  const free = pg.noises ?? ((pg.bubbles ?? -1) >= 0 ? pg.letters.slice(pg.bubbles) : []);
  // a caption is a flat strip at the top of its panel; a sound is large
  return free.filter((q) => within(q, r) && q.w > r.w * 0.17 && q.h > r.h * 0.08 && q.h > q.w * 0.14).sort((a, b) => b.w * b.h - a.w * a.h)[0] ?? null;
}
/** the drawn sound as a figure to cut out: its own corner of the panel, so that its outline is fine */
export function noiseCut(q: Rect): NonNullable<Shot['relief']> {
  const pad = Math.min(q.w, q.h) * 0.18, rect = { x: Math.round(q.x - pad), y: Math.round(q.y - pad), w: Math.round(q.w + pad * 2), h: Math.round(q.h + pad * 2) }, u = (v: number) => r3(v);
  const box = { x: u((q.x - rect.x) / rect.w), y: u((q.y - rect.y) / rect.h), w: u(q.w / rect.w), h: u(q.h / rect.h) };
  return { rect, k: 1, by: { box, points: [0.1, 0.3, 0.5, 0.7, 0.9].map((k) => ({ x: u(box.x + box.w * k), y: u(box.y + box.h / 2), keep: true })) } };
}

/* ------------------------------------------------------------ what the story asks for */

const BREAK = / (explos\w*|detrui\w*|detruit\w*|bris\w*|cass\w*|eclat\w*|pulveris\w*|aneanti\w*|fracass\w*|massacr\w*|ravag\w*|explod\w*|destroy\w*|shatter\w*|smash\w*|broke\w*|crush\w*) /;
const FALL = / (tomb\w*|chut\w*|effondr\w*|ecras\w*|s abat\w*|ecroul\w*|atterri\w*|poids|lourd\w*|falls?|fell|crash\w*|collaps\w*|lands?|heavy) /;
const RUSH = / (fonce\w*|cour(t|ent|ir|ait)|bondi\w*|saut\w*|s elanc\w*|charg(e|ent|er)|attaqu\w*|frapp\w*|vitesse|rapide\w*|poursui\w*|s envol\w*|file|se jette\w*|rush\w*|runs?|ran|jumps?|charges?|attacks?|strikes?|speed|fast) /;
const COMES = / (arriv\w*|debarqu\w*|apparai\w*|apparu\w*|surgi\w*|revien\w*|revenu\w*|voici|se dresse\w*|se leve\w*|entre en scene|devien\w*|arrives?|appears?|returns?|rises?|stands?|becomes?|meet) /;
const DUEL = / (contre|affront\w*|duel|combat\w*|face a|se bat\w*|oppos\w*|rival\w*|versus|against|fights?|faces) /;
const CROWD = / (tous les|toutes les|partout|des (dizaines|centaines|milliers|millions)|chaque|au fil des|depuis toujours|tant de|toute l histoire|tout ce que|everywhere|every|dozens|hundreds|thousands|all of) /;
const ISSUE = / (numeros?|comics?|tomes?|volumes?|chapitres?|albums?|issues?|episodes?) /;
const ELSEWHERE = / (pendant ce temps|au meme moment|le lendemain|plus tard|ailleurs|ce soir la|des annees|il y a \w+ ans|\w+ (ans|jours|mois|annees) (plus tard|apres|avant)|meanwhile|elsewhere|the next day|later|years ago) /;
const ANGER = / (colere|rage|furieu\w*|haine|hait|hurl\w*|crie\w*|veng\w*|trahi\w*|menac\w*|anger|angry|furious|hate\w*|screams?|yells?|betray\w*|revenge) /;
const FEAR = / (peur|terreur|terrifi\w*|horreur|panique\w*|trembl\w*|cauchemar\w*|angoiss\w*|effray\w*|hant\w*|fear|terror|terrified|horror|panic\w*|nightmare\w*|scared) /;
const MEMORY = / (souvien\w*|souvenir\w*|enfance|enfant|autrefois|jadis|passe|il y a longtemps|se rappelle\w*|a l epoque|remember\w*|memor\w*|childhood|long ago|once|past) /;
const DARK = / (sombre\w*|obscur\w*|tenebres?|nuit|cherch\w*|fouill\w*|enquet\w*|mystere\w*|mysterieu\w*|secret\w*|indices?|dans le noir|decouvr\w*|dark\w*|night|search\w*|myster\w*|clues?|hidden|discover\w*) /;
const LIFE = / (en vie|vivant\w*|la vie|renai\w*|espoir|se reveill\w*|reveil|pouvoirs?|lumiere|couleurs?|retrouv\w*|transform\w*|guerit?|sauv\w*|alive|life|hope|awak\w*|powers?|light|colou?rs?|reborn|heals?|saves?|saved) /;
const TALE = / (histoires?|racont\w*|legend\w*|livres?|contes?|mythe\w*|origines?|il etait une fois|story|stories|tells?|books?|tales?|myth\w*|origins?|once upon) /;
const HEART = / (coeurs?|battements?|souffle|dernier souffle|retient son|entre la vie|agoni\w*|hearts?|heartbeat|breath|dying) /, HUSHED = / (silence|plus rien|seul|seule|dernier\w*|derniere\w*|survi\w*|silent|nothing left|alone|surviv\w*) /;
/** what lights the eyes up: a look, a power, a rage */
const BLAZE = / (yeux|regards?|pouvoirs?|puissan\w*|energie|rage|colere|fureur|furieu\w*|dieux?|divin\w*|cosmique|eyes?|powers?|powerful|energy|fury|wrath|gods?|cosmic) /;
const EYE = / (yeux|oeil|regard\w*|vision\w*|dans sa tete|dans son esprit|pens(e|ent|ait)|rev(e|es|ent|ait)|imagin\w*|eyes?|visions?|in (his|her) mind|thinks?|dreams?|imagines?) /;
const TEAR = / (dechir\w*|separ\w*|rompt|rompu\w*|rupture|divis\w*|quitt\w*|trahi\w*|abandonn\w*|tears?|torn|split\w*|divid\w*|leaves|betray\w*|abandon\w*) /;
/** what makes the picture go under: a death, a disappearance, nothing left */
const GONE = / (meurt|meurent|mourir|mourr\w*|mort\w*|disparai\w*|disparu\w*|disparition|aneanti\w*|englouti\w*|aval\w*|submerg\w*|neant|tenebres|fin du monde|fin de tout|perd tout|tout perdu|plus aucun espoir|dies?|dying|death|dead|vanish\w*|disappear\w*|swallow\w*|void|oblivion|darkness|end of (the world|everything)) /;
const LOOK = / (regard\w* bien|(l |vous l |tu l )?a(s|vez) (deja )?(vu|remarque)|remarqu\w*|details?|cache\w*|au fond|en arriere plan|easter egg|look closely|did you (see|notice)|notice\w*|hidden|in the background) /;
const CAVE = / (grottes?|cavernes?|caves?|tunnels?|cryptes?|cathedrales?|temples?|tombeaux?|mausolees?|necropoles?|catacombes?|cite des morts|souterrain\w*|gouffre|tombs?|catacombs?|caverns?|crypt|cathedral|underground) /, RADIO = / (radio|transmission|communicat\w*|haut parleurs?|telephone|au bout du fil|talkie|message enregistre|speaker|phone|transmission|recorded message) /;
const RAIN = / (pluie|pleut|averse|orage|tempete|deluge|rain\w*|storm\w*) /, SNOW = / (neige\w*|glace\w*|glacial\w*|blizzard|hiver|snow\w*|frozen|winter) /, FIRE = / (feu|flamm\w*|brul\w*|incendi\w*|enfer|braise\w*|cendre\w*|volcan\w*|lave|fire|flames?|burn\w*|hell|ash\w*|ember\w*) /;

/** a blow, a weapon: it comes at the screen; an alarm, a neon sign: the light of the place; flames, a storm, a power drawn there: they move */
const BLOW = / (frapp\w*|coups?|poings?|cogn\w*|assen\w*|brandi\w*|degain\w*|epees?|marteau|hache|punch\w*|hits|strik\w*|swings?|fists?|sword|hammer) /, ALARM = / (alarmes?|alertes?|sirenes?|evacu\w*|code rouge|alarms?|red alert|sirens?) /, NEON = / (neons?|enseignes?|neon) /, POWER = / (eclairs?|foudre|electri\w*|energie|portail|rayons?|lasers?|tirs?|explos\w*|lightning|thunder\w*|electric\w*|energy|portal|beams?|blasts?|explod\w*) /;

export interface Said { w: string; s: number; e: number }
export interface MomentBy { /** the words of the voice, in order (seconds of the video) */ words: Said[]; aspect: number; says: (text: string) => Set<string>; /** 0 none, 1 a few, 2 more */ level: 0 | 1 | 2; /** panels where a figure could not be cut out (shot ids) */ flat?: ReadonlySet<string> }

const SMALL = new Set('bonjour salut bonsoir hello bienvenue merci video videos alors ainsi apres avant avec avoir bien cela celle celui cette comme dans depuis donc elle elles encore entre etait etre fait faire leur leurs mais meme moins nous parce pendant pour pourtant quand quelque sans sera sont sous tout toute toutes tous tres vers voila votre vous about after again also because been before being could does from have into just more only over some than that their them then there these they this those very what when where which while with would your'.split(' '));
/** a word as the lists above know it: no accent, no « l’ » */
export const wordKey = (w: string) => bare(w);
/** what the great moments listen for (engine/grand) */
export const WORDS = { BREAK, FALL, BLOW, GONE, COMES, LIFE, POWER };
const bare = (w: string) => w.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/œ/g, 'oe').replace(/^(l|d|j|m|t|s|n|c|qu)[’']/, '').replace(/[^a-z0-9-]/g, '');
/** the word worth writing large in what is said, and when it is said */
export function strongWord(words: Said[]): { text: string; s: number; score: number } | null {
  let best: { text: string; s: number; score: number } | null = null;
  words.forEach((q, i) => {
    const b = bare(q.w), n = b.length;
    if (n < 4 || n > 11 || SMALL.has(b)) return;
    const clean = q.w.replace(/^[^\p{L}\d]*((l|d|j|m|t|s|n|c|qu)[’'])?/iu, '').replace(/[^\p{L}\d-]+$/u, '');
    const score = (STRESS.has(clean.toLowerCase()) ? 3 : 0) + (n >= 5 && n <= 9 ? 1.2 : 0) + (/[!]$/.test(q.w) ? 1 : 0) + (i === words.length - 1 || /[.!?…]$/.test(q.w) ? 1.1 : 0) + n * 0.05;
    if (!best || score > best.score + 1e-9) best = { text: clean, s: q.s, score };
  });
  return best;
}

/** when the ink starts (s in the shot): on the word when there is time for it, always early enough to have covered everything at the end */
export function tideStart(d: number, said?: number, start = 0): number {
  const last = Math.max(0.1, d - TIDE.least), usual = Math.max(0.1, d - Math.min(TIDE.most, d * 0.62));
  return r3(said === undefined ? usual : clamp(said - start, Math.min(usual, last), last));
}
/** how much of the frame the ink covers at `t` (s of the video), 0..1, and whether it goes down again; null: none */
export function tideAt(timed: TimedShot[], i: number, t: number): { k: number; down: boolean } | null {
  const now = timed[i], m = now?.shot.stage?.moment;
  if (m?.kind === 'maree') {
    const a = now.start + (m.at ?? 0), u = clamp((t - a) / Math.max(0.05, now.end - 0.07 - a), 0, 1);
    // slow at first, then nothing stops it
    if (u > 0) return { k: 0.32 * u + 0.68 * u * u * u * (1 + 0.6 * (1 - u)), down: false };
  }
  const old = timed[i - 1]; if (old?.shot.stage?.moment?.kind !== 'maree' || now.start - old.end > 0.05) return null;
  const u = clamp((t - now.start) / Math.min(TIDE.out, (now.end - now.start) * 0.6), 0, 1);
  return u < 1 ? { k: 1 - u * u * (3 - 2 * u), down: true } : null;
}
/** the shot without its automatic moment */
export function calm(s: Shot): Shot {
  const m = s.stage?.moment;
  if (!m || !s.stage) return s;
  const { moment: _m, ...stage } = s.stage, w = m.was;
  // a great moment had taken the camera and the whole screen: both are given back
  if (w?.cam) { const { mix: _x, full: _f, ...rest } = stage, c = w.cam; return { ...s, path: c.path, shake: c.shake, why: c.why, transition: w.transition, transitionDur: w.transitionDur, sfx: w.sfx, relief: c.relief, stage: { ...rest, ...(w.full ? { full: true as const } : {}), ...(c.mix ? { mix: c.mix } : {}), ...(c.way ? { way: c.way } : {}) } }; }
  return { ...s, stage: { ...stage, ...(w?.full ? { full: true as const } : {}) }, ...(w ? { transition: w.transition, transitionDur: w.transitionDur, sfx: w.sfx, relief: w.relief ?? undefined, ...(w.why !== undefined ? { why: w.why ?? undefined } : {}) } : {}) };
}
/** the shot with a moment; what it already had is kept beside it */
const WHOLE: ReadonlySet<MomentKind> = new Set(['ombre', 'torche', 'couleur', 'popup', 'saga', 'numero', 'coeur', 'vit']);
/** the moments that make a sound of their own (engine/sfx): « Case par case » keeps its panels silent, not these */
const HEARD: ReadonlySet<MomentKind> = new Set(['sort', 'trainee', 'bruit', 'titre', 'numero', 'ombre', 'couleur', 'popup', 'saga', 'loupe', 'vit', 'souvenir', 'maree']);
export function moved(s: Shot, m: Omit<Moment, 'was'>, o: { transition?: Breaking; relief?: Shot['relief'] } = {}): Shot {
  const was: Moment['was'] = s.stage?.moment?.was ?? { transition: s.transition, transitionDur: s.transitionDur, sfx: s.sfx, relief: s.relief ?? null, ...(s.stage?.full ? { full: true as const } : {}) };
  const next: Moment = { ...s.stage?.moment, ...m, was };
  // a figure that comes out of its panel needs an edge to come out of, ink a place to be thrown on
  const { full, ...stage } = s.stage!, whole = full && next.kind !== 'sort' && !next.edge && next.ink === undefined;
  return {
    ...s, stage: { ...stage, ...(whole ? { full } : {}), moment: next },
    // what changes the whole panel from its first instant: the camera would arrive on it as it is, then everything would jump
    ...(!o.transition && s.transition === 'glide' && next.kind && WHOLE.has(next.kind) ? { transition: 'cut' as const, transitionDur: 0 } : {}),
    ...(o.transition ? { transition: o.transition, transitionDur: r3(Math.min(BREAK_TIME[o.transition], s.duration * 0.45)), sfx: s.sfx === 'impact' ? s.sfx : 'auto' as const } : {}),
    ...(!o.transition && m.kind && HEARD.has(m.kind) && s.sfx === 'none' ? { sfx: 'auto' as const } : {}),
    ...(o.relief ? { relief: o.relief } : {}),
  };
}

/** what surrounds a panel without being its strong moment */
export const TOUCHES = ['edge', 'air', 'hush', 'echo', 'drums', 'wet', 'place', 'theme'] as const;
/** the detail under the glass: its middle and how much is seen around it (page px) */
const spotOn = (q: Rect, panel: Rect): Spot => ({ x: Math.round(q.x + q.w / 2), y: Math.round(q.y + q.h / 2), r: Math.round(clamp(Math.max(q.w, q.h) * 0.62, Math.min(panel.w, panel.h) * 0.07, Math.max(Math.min(panel.w, panel.h) * 0.5, Math.max(panel.w, panel.h) * 0.3))), at: 0 });
/** where a torch goes in a panel: what is drawn beside him first, then the hero; nothing to look for, no torch */
export function spotsIn(pg: Page | undefined, s: Shot, d: number): Spot[] {
  const r = s.rect, faces = (pg?.faces ?? []).filter((f) => within(f, r)).sort((a, b) => b.w * b.h - a.w * a.h), least = Math.min(r.w, r.h) * 0.15, most = Math.min(r.w, r.h) * 0.36;
  const hero = faces[0]; if (!hero) return [];
  const spot = (q: Rect, k: number): Omit<Spot, 'at'> => ({ x: Math.round(q.x + q.w / 2), y: Math.round(q.y + q.h / 2), r: Math.round(clamp(Math.max(q.w, q.h) * k, least, most)) }), x = hero.x + hero.w / 2;
  const others = faces.slice(1).filter((f) => Math.hypot(f.x + f.w / 2 - x, f.y - hero.y) > r.w * 0.2).slice(0, 2).map((f) => spot(f, 1));
  // alone in his panel: the light starts on the other side, on the scenery
  const l = others.length ? others : [{ x: Math.round(x < r.x + r.w / 2 ? r.x + r.w * 0.78 : r.x + r.w * 0.22), y: Math.round(r.y + r.h * 0.62), r: Math.round((least + most) / 2) }], all = [...l, spot(hero, 0.95)];
  return all.map((q, i) => ({ ...q, at: r3(0.3 + (i / Math.max(1, all.length - 1)) * Math.max(0.5, d * 0.52 - 0.3)) }));
}
/** a figure needs room and a picture large enough: the panel of the shot, whole */
const cutOf = (s: Shot): NonNullable<Shot['relief']> => ({ rect: { ...s.rect }, k: 1 });
interface Idea { i: number; what: MomentKind | Breaking | 'clash' | 'encre'; score: number; at?: number; text?: string; spots?: Spot[]; memory?: string; why: string }
/** seconds between two strong moments, and how many a video holds */
export const MOMENT_GAP = { 1: 8, 2: 5 } as const;
export const momentsFor = (seconds: number, level: 0 | 1 | 2) => (!level ? 0 : seconds < 20 ? level : Math.round(seconds <= 75 ? 3 * (level === 2 ? 1.7 : 1) : (3 + (seconds - 75) / 32) * (level === 2 ? 1.6 : 1)));

/** may the picture of this shot do something: a panel cut out, alone, not being read nor drawn on */
const free = (s: Shot) => !!s.pageId && !!s.stage?.plain && !!s.path?.length && !s.diagram && !s.point?.length && !(s.match?.heard && !s.match.heard.off) && !s.stage.moment?.own;
const panelAlone = (s: Shot) => free(s) && !s.stage!.mix;
/** the camera comes closer or steps back, but does not travel */
const quiet = (s: Shot, aspect: number) => { const a = evalPath(s.path!, 0), b = evalPath(s.path!, 1), w = Math.min(a.vw, b.vw); return Math.abs(b.cx - a.cx) < w * 0.12 && Math.abs(b.cy - a.cy) < (w / aspect) * 0.14; };
/** seen whole in the frame when the shot starts and in its middle */
const seen = (s: Shot, q: Rect, aspect: number) => [0, 0.5].every((k) => { const v = evalPath(s.path!, k), h = v.vw / aspect; return within(q, { x: v.cx - v.vw / 2, y: v.cy - h / 2, w: v.vw, h }); });

/** the words of each shot: both lists go forward together, however long the video */
export function wordsIn(timed: { start: number; end: number }[], words: Said[]): Said[][] {
  let w = 0;
  return timed.map((t) => { while (w < words.length && words[w].s < t.start - 0.06) w++; const from = w; let e = w; while (e < words.length && words[e].s < t.end - 0.06) e++; return words.slice(from, e); });
}
/** what a living panel does on the words said over it (s in the shot): the eyes light up, a fist jumps at the screen, a light of the place */
function cuesOf(words: Said[], start: number, d: number, text: string, someone: boolean): NonNullable<Moment['alive']> {
  const word = words.find((q) => BLAZE.test(` ${bare(q.w)} `) && q.s - start >= 0.4 && q.s - start <= d - 1.3);
  const blow = !word && someone ? words.find((q) => BLOW.test(` ${bare(q.w)} `) && q.s - start >= 0.3 && q.s - start <= d - 1) : undefined, lamp = ALARM.test(text) ? 'alerte' as const : NEON.test(text) ? 'neon' as const : null;
  return { ...(word ? { eyes: r3(word.s - start) } : {}), ...(blow ? { punch: r3(blow.s - start) } : {}), ...(lamp ? { lamp } : {}) };
}

/** the strong moments and the light touches of the whole edit; what was chosen by hand stays */
export function planMoments(p: Project, timed: TimedShot[], by: MomentBy): Shot[] {
  const shots = p.shots.map((s) => (s.stage?.moment && !s.stage.moment.own ? calm(s) : s)), T = timed.length, total = timed[T - 1]?.end ?? 0;
  if (!by.level || !T) return shots;
  const taste = (k: string) => (hashSeed(`${p.id}·${k}`) % 1000) / 1000, pages = new Map(p.pages.map((g) => [g.id, g])), page = (s: Shot) => pages.get(s.pageId ?? '');
  // the words of each shot: both lists go forward together, however long the video
  const words = wordsIn(timed, by.words);
  // who is named: a hero is shown in shadow only the first time, and gets his few notes when he comes back often
  const heard = heroesSaid(p, by.words), firsts = new Map<string, number>(), times = new Map<string, number>();
  heard.forEach((h) => { if (!firsts.has(h.name)) firsts.set(h.name, h.s); times.set(h.name, (times.get(h.name) ?? 0) + 1); });
  let hh = 0;
  const named = timed.map((t) => { while (hh < heard.length && heard[hh].s < t.start - 0.06) hh++; const from = hh; let e = hh; while (e < heard.length && heard[e].s < t.end - 0.06) e++; return heard.slice(from, e); });
  const text = words.map((l) => plain(l.map((q) => q.w).join(' '))), says = text.map((t) => by.says(t)), len = timed.map((t) => t.end - t.start);
  const face = (s: Shot) => (page(s)?.faces ?? []).filter((f) => within(f, s.rect)).sort((a, b) => b.w * b.h - a.w * a.h)[0], big = (s: Shot) => { const f = face(s); return !!f && f.h > s.rect.h * 0.13; };
  const someone = (s: Shot) => !by.flat?.has(s.id) && (big(s) || (page(s)?.bodies ?? []).some((b) => within(b, s.rect) && b.h > s.rect.h * 0.45)), lively = (s: Shot) => { const f = face(s); return !by.flat?.has(s.id) && !!f && f.h > s.rect.h * 0.17 && f.h < s.rect.h * 0.85; }, inside = (i: number, t: number) => r3(clamp(t - timed[i].start, 0.12, Math.max(0.12, len[i] - 0.6)));

  const who = named.map((l) => [...new Set(l.map((h) => h.name))]), talk = talkOf(text);
  const ideas: Idea[] = [], add = (i: number, what: Idea['what'], score: number, why: string, o: { at?: number; text?: string; spots?: Spot[]; memory?: string } = {}) => ideas.push({ i, what, score: score + 0.7 * taste(what + i), why, ...o });
  for (let i = 1; i < T; i++) {
    const s = shots[i], prev = shots[i - 1], d = len[i], x = text[i], k = says[i], hit = s.sfx === 'impact', strong = strongWord(words[i]), at = strong ? inside(i, strong.s) : 0.25;
    // the voice asks to look, and Forge knows where: everything stops, then a glass on it
    if (timed[i].start >= 2.4 && !!s.stage?.plain && !s.stage.mix && !s.stage.moment?.own && s.point?.length && s.point[0].pageId === s.pageId && LOOK.test(x) && !p.aroll && d >= 0.9) add(i, 'loupe', 3.3, '« tu l’as vu ? » : la vidéo s’arrête, puis la loupe montre le détail', { spots: [spotOn(s.point[0].rect, s.rect)] });
    if (timed[i].start < 2.4 || !free(s)) continue;
    if (s.stage!.mix) { if (s.stage!.mix.kind === 'duo' && s.stage!.mix.i === 0 && !s.stage!.mix.own && (DUEL.test(x) || DUEL.test(text[i + 1] ?? '') || k.has('oppose'))) add(i, 'clash', 2.7, 'deux cases qui se percutent : un duel'); continue; }
    // from one panel to the next, over a cut: something breaks, falls, or the page turns
    if (panelAlone(prev) && !prev.stage!.moment?.own && d >= 0.95 && len[i - 1] >= 0.6) {
      if (BREAK.test(x)) add(i, 'eclats', 3.1, 'ça casse dans l’histoire, la case aussi'); else if (hit) add(i, 'eclats', 2.2, 'le choc casse la case d’avant');
      if (FALL.test(x)) add(i, 'tombe', 2.7, 'la case tombe avec ce que tu dis'); else if (hit) add(i, 'tombe', 1.9, 'le choc, de tout son poids');
      if (ELSEWHERE.test(x) && s.pageId !== prev.pageId) add(i, 'tourne', 2.3, 'on change de moment : la page se tourne');
      const a = face(prev), b = face(s), both = named[i].concat(named[i - 1]).map((h) => h.name).find((n) => shows(prev, n) && shows(s, n)) ?? (s.chars ?? []).find((n) => shows(prev, n));
      if (a && a.h > prev.rect.h * 0.24 && (EYE.test(x) || EYE.test(text[i - 1]))) add(i, 'oeil', 3, 'on passe par ses yeux');
      if (TEAR.test(x)) add(i, 'dechire', 2.8, 'ça se déchire dans l’histoire, la case aussi');
      if (a && b && both && prev.pageId !== s.pageId && Math.min(a.h / prev.rect.h, b.h / s.rect.h) > 0.14) add(i, 'visage', 2.6 + (page(prev)?.source !== page(s)?.source ? 0.6 : 0) + (ELSEWHERE.test(x) || MEMORY.test(x) ? 0.4 : 0), `${both}, d’un dessin à l’autre : visage sur visage`);
    }
    const still0 = quiet(s, by.aspect), noise = by.flat?.has(s.id) ? null : noiseIn(page(s), s.rect);
    if (noise && d >= 1 && seen(s, noise, by.aspect)) add(i, 'bruit', hit || k.has('shock') ? 3.4 : 2.5, 'le bruit dessiné jaillit de la case', { at: hit ? 0.1 : r3(Math.min(0.5, d * 0.3)) });
    if (d >= 1.25 && someone(s)) {
      if (!still0) { /* the camera travels: he would come out of a frame that leaves him */ } else if (COMES.test(x)) add(i, 'sort', 3, 'il arrive : il sort de sa case', { at }); else if (k.has('reveal') || hit) add(i, 'sort', 2.2, hit ? 'temps fort : il sort de sa case' : 'révélation : il sort de sa case', { at: hit ? 0.12 : at }); else if (k.has('move')) add(i, 'sort', 1.5, 'il avance vers nous', { at });
      if (RUSH.test(x)) add(i, 'trainee', 2.5, 'ça va vite : il laisse une traînée', { at });
      // said early enough to be read
      const word = strongWord(words[i].filter((q) => q.s < timed[i].end - 1));
      if (word && word.score >= 2.2 && d >= 1.6) { add(i, 'mot', 1.15 + word.score * 0.18 + (k.has('reveal') ? 0.4 : 0), `le mot fort derrière lui : « ${word.text} »`, { at: inside(i, word.s), text: word.text }); if (d >= 1.9) add(i, 'mot3d', 1 + word.score * 0.16, `le mot fort posé dans la scène : « ${word.text} »`, { at: inside(i, word.s), text: word.text }); }
    }
    if (still0 && d >= 1.5 && someone(s)) {
      const h = named[i].find((q) => firsts.get(q.name) === q.s && q.s - timed[i].start >= 0.35 && q.s - timed[i].start <= d - 0.75);
      if (h) add(i, 'ombre', 3.1, `${h.name} : une ombre, puis la lumière quand tu dis son nom`, { at: r3(h.s - timed[i].start) });
      if (d >= 2.6 && TALE.test(x) && s.rect.w < s.rect.h * 1.9) add(i, 'popup', 2.5, 'on raconte une histoire : la case se dresse comme un livre pop-up', { at: 0 });
    }
    if (d >= 2.2 && DARK.test(x) && !hit) { const spots = spotsIn(page(s), s, d); if (spots.length) add(i, 'torche', 2.5, 'dans le noir : la lumière suit ce que tu racontes', { at: 0, spots }); }
    if (d >= 2 && LIFE.test(x) && !by.flat?.has(s.id)) add(i, 'couleur', 2.7, 'la couleur revient avec lui', { at: inside(i, strong?.s ?? timed[i].start + 0.4) });
    if (d >= 1.9 && !hit && (HEART.test(x) || (HUSHED.test(x) && big(s)))) add(i, 'coeur', HEART.test(x) ? 3 : 1.7, 'tout se tait : on n’entend plus que son cœur', { at: 0 });
    // from one issue to the next: all of them side by side
    if (d >= 3.2 && page(s)?.source && page(prev)?.source && page(s)!.source !== page(prev)!.source && new Set(p.pages.map((g) => g.source).filter(Boolean)).size >= 3) add(i, 'saga', ISSUE.test(x) ? 3.2 : 2.3, 'on change de numéro : toute la saga vue de loin', { at: 0 });
    if (d >= 3.1 && ISSUE.test(x) && !ideas.some((q) => q.what === 'numero')) add(i, 'numero', 3, 'tu parles du numéro : il s’ouvre et on plonge dans la page', { at: 0 });
    // a quiet picture with someone in it: it lives by its depth
    if (still0 && d >= 2.3 && !hit && someone(s)) add(i, 'relief', 1.5 + Math.min(0.5, (d - 2.3) * 0.25), 'plan calme : le dessin prend de la profondeur', { at: 0 });
    // a face large enough, and time to look at it: hair, cape, light and depth
    if (still0 && d >= 2.2 && !hit && lively(s)) add(i, 'vit', 2.05 + Math.min(0.2, (d - 2.2) * 0.1) + (BLAZE.test(x) ? 0.7 : 0), 'plan calme sur un visage : la case prend vie', { at: 0 });
    // a blow said over someone: the fist, the weapon comes at the screen; an alarm: a red light turns in the panel
    if (still0 && d >= 1.7 && someone(s) && BLOW.test(x)) add(i, 'vit', 2.75, 'le coup part vers l’écran', { at: 0 });
    if (d >= 2 && (ALARM.test(x) || NEON.test(x)) && !by.flat?.has(s.id)) add(i, 'vit', 2.6, ALARM.test(x) ? 'l’alerte : une lumière rouge tourne dans la case' : 'un néon vacille dans la case', { at: 0 });
    // the flames, the storm, the power that the voice names and that the artist drew
    if (still0 && d >= 1.9 && (FIRE.test(x) || POWER.test(x)) && !by.flat?.has(s.id)) add(i, 'vit', 2.3, 'ce qui brûle ou crépite dans le dessin bouge', { at: 0 });
    // someone dies, a world goes: the ink rises and takes the picture; the next one comes out of it
    if (d >= 1.8 && i < T - 1 && GONE.test(x) && !isBreaking(shots[i + 1].transition)) add(i, 'maree', 2.6, 'tout disparaît : l’encre noire monte et avale la case', { at: tideStart(d, words[i].find((q) => GONE.test(` ${plain(q.w).trim()} `))?.s, timed[i].start) });
    // the voice speaks again of something already shown: its panel comes back a second
    if (d >= RECALL_TIME + 0.6 && timed[i].start > 14) {
      const asked = REMINDS.test(x), old = memoryOf(timed, i, talk, who, asked ? 0.75 : 2.6);
      if (old) add(i, 'souvenir', asked ? 3.2 : 2.35, `« souviens-toi »${old.by ? ` (${old.by})` : ''} : la case d’avant revient une seconde`, { at: r3(clamp(strong ? strong.s - timed[i].start - 0.1 : 0.3, 0.25, d - RECALL_TIME - 0.25)), memory: old.id });
    }
    if (hit && d >= 0.9) add(i, 'encre', 1.4, 'le choc fait gicler l’encre', { at: 0 });
  }
  // each one is prepared once, some seconds of work: a long video does not have hundreds
  const lives = Math.min(14, Math.max(1, Math.round(total / 30)));
  const kept: Idea[] = [], gap = MOMENT_GAP[by.level], most = momentsFor(total, by.level), used = new Map<string, number>();
  const worth = (c: Idea) => c.score - (c.what === 'vit' ? 0.45 : 1.1) * (used.get(c.what) ?? 0);
  // sorted once per round of the same kind is enough: a long video has hundreds of ideas, not thousands of moments
  while (kept.length < most && ideas.length) {
    let b = 0; for (let j = 1; j < ideas.length; j++) if (worth(ideas[j]) > worth(ideas[b]) + 1e-9) b = j;
    const [c] = ideas.splice(b, 1), t = timed[c.i].start;
    // in a long video the same effect is new again after a few minutes
    if (kept.some((q) => { const g = Math.abs(timed[q.i].start - t); return g < gap || (q.what === c.what && g < Math.min(c.what === 'vit' ? 20 : 45, total / 3)); })) continue;
    if (c.what === 'vit' && kept.filter((q) => q.what === 'vit').length >= lives) continue;
    kept.push(c); used.set(c.what, Math.max(0, (used.get(c.what) ?? 0) + (total > 180 ? 0.35 : 1)));
  }
  const why = (s: Shot, t: string): Shot => ({ ...s, why: s.why && !s.why.includes(t) ? `${s.why} · ${t}` : s.why ?? t }), strongAt = new Set(kept.map((c) => c.i));
  for (const c of kept) {
    const s = shots[c.i];
    if (c.what === 'clash') shots[c.i] = why({ ...s, stage: { ...s.stage!, mix: { ...s.stage!.mix!, clash: true } } }, c.why);
    else if (c.what === 'encre') shots[c.i] = why(moved(s, { ink: 0 }), c.why);
    else if (isBreaking(c.what)) shots[c.i] = why(moved(s, c.what === 'tombe' ? { ink: r3(BREAK_TIME.tombe * DROP_HIT) } : {}, { transition: c.what }), c.why);
    else shots[c.i] = why(moved(s, { kind: c.what, at: c.at ?? 0.2, ...(c.text ? { text: c.text } : {}), ...(c.spots ? { spots: c.spots } : {}), ...(c.memory ? { memory: c.memory } : {}) }, c.what === 'bruit' ? { relief: noiseCut(noiseIn(page(s), s.rect)!) } : FIGURE.has(c.what) ? { relief: cutOf(s) } : {}), c.why);
  }
  // the eyes light up on the word that calls for it; and when someone comes next, his light and his shadow come first
  for (const c of kept) if (c.what === 'vit') {
    const i = c.i, d = len[i], j = i + 1, n = shots[j];
    const next = n && d >= 3 && len[j] >= 2.2 && panelAlone(n) && !n.stage!.moment && !isBreaking(n.transition) && n.sfx !== 'impact' && quiet(n, by.aspect) && lively(n) && lively(shots[i]) && (COMES.test(text[j]) || named[j].some((h) => firsts.get(h.name) === h.s));
    shots[i] = moved(shots[i], { alive: next ? { light: r3(Math.max(0.3, d - 3.2)), out: true } : cuesOf(words[i], timed[i].start, d, text[i], someone(shots[i])) });
    if (!next) continue;
    const said = words[j].find((q) => BLAZE.test(` ${bare(q.w)} `) && q.s - timed[j].start >= 1 && q.s - timed[j].start <= len[j] - 1.3);
    shots[j] = why({ ...moved(n, { kind: 'vit', at: 0, alive: { from: 'light', ...(said ? { eyes: r3(said.s - timed[j].start) } : {}) } }), transition: 'cut', transitionDur: 0 }, 'il arrive dans la lumière qui montait'); strongAt.add(j);
  }
  // a second of the voice's silence before a blow: everything stops with it
  for (const i of strongAt) {
    const s = shots[i], a = shots[i - 1], hard = s.sfx === 'impact' || s.transition === 'eclats' || s.transition === 'tombe' || s.transition === 'dechire' || says[i].has('shock');
    if (!hard || !a || !panelAlone(a) || a.stage!.moment || len[i - 1] < 0.9) continue;
    const last = words[i - 1][words[i - 1].length - 1], quiet = Math.min(0.42, timed[i].start - (last?.e ?? timed[i].start - 0.3));
    if (quiet >= 0.12) shots[i - 1] = why(moved(a, { still: r3(quiet) }), 'tout s’arrête juste avant le choc');
  }
  /* what the sound does: the last word echoes before a strong moment, the drums stop and come back on it; rarely, or nobody hears it any more */
  let echo = -99, drums = -99;
  for (const i of [...strongAt].sort((a, b) => a - b)) {
    const s = shots[i], a = shots[i - 1], t = timed[i].start, last = words[i - 1]?.[words[i - 1].length - 1], next = words[i][0]?.s ?? timed[i].end;
    if (s.stage!.moment && t >= 9 && t - drums >= 38 && (s.sfx === 'impact' || isBreaking(s.transition) || says[i].has('reveal'))) { shots[i] = why(moved(s, { drums: r3(Math.min(3.6, t - 1)) }), 'la batterie s’arrête puis revient ici'); drums = t; }
    if (a && last && t - echo >= 40 && panelAlone(a) && !a.stage!.moment?.still && next - last.e >= 0.42) { shots[i - 1] = why(moved(a, { echo: true }), 'le dernier mot résonne'); echo = t; }
  }
  /* where the voice is heard, and the few notes of a hero who comes back: both rare */
  let place = -99, theme = -99; const themes = new Map<string, number>();
  for (let i = 0; i < T; i++) {
    const s = shots[i], t = timed[i].start, x = text[i], where: Place | null = CAVE.test(x) ? 'grotte' : RADIO.test(x) ? 'radio' : null;
    if (!panelAlone(s)) continue;
    if (where && t >= 3 && t - place >= 40 && len[i] >= 1.2 && len[i] <= 9) { shots[i] = why(moved(s, { place: where }), where === 'grotte' ? 'ta voix résonne comme dans une grotte' : 'ta voix passe par une radio'); place = t; }
    const h = named[i].find((q) => (times.get(q.name) ?? 0) >= 3 && t - (themes.get(q.name) ?? -99) >= 45);
    if (h && t >= 2 && t - theme >= 24 && !shots[i].stage!.moment?.kind && s.sfx !== 'impact') { shots[i] = why(moved(shots[i], { theme: h.name }), `le thème de ${h.name}`); theme = t; themes.set(h.name, t); }
  }
  /* the light touches */
  let ramp = -9, edge = -99, air = -99;
  for (let i = 1; i < T; i++) {
    const s = shots[i], t = timed[i].start, x = text[i], near0 = strongAt.has(i) || strongAt.has(i - 1);
    if (!panelAlone(s)) continue;
    const m = s.stage!.moment, strong = strongWord(words[i]), seen = plain(`${s.desc ?? ''}`), sky: Air | null = RAIN.test(x) || RAIN.test(seen) ? 'pluie' : SNOW.test(x) || SNOW.test(seen) ? 'neige' : FIRE.test(x) || FIRE.test(seen) ? 'braises' : null;
    if (sky && len[i] >= 1.3 && t - air >= 25 && !m?.kind) { shots[i] = why(moved(shots[i], { air: sky, ...(sky === 'pluie' ? { wet: true as const } : {}) }, someone(s) ? { relief: s.relief ?? cutOf(s) } : {}), { pluie: 'il pleut dans la case, et le sol la reflète', neige: 'il neige dans la case', braises: 'des braises montent dans la case' }[sky]); air = t; }
    const mood: Edge | null = ANGER.test(x) ? 'casse' : FEAR.test(x) ? 'tremble' : MEMORY.test(x) ? 'doux' : null;
    if (mood && len[i] >= 0.9 && t - edge >= 16 && m?.kind !== 'sort') { shots[i] = why(moved(shots[i], { edge: mood }), { casse: 'bord brisé : la colère', tremble: 'bord tremblé : la peur', doux: 'bord doux : un souvenir' }[mood]); edge = t; }
    if (!near0 && strong && strong.score >= 3 && len[i] >= 1.5 && t - ramp >= 7 && s.path!.length === 2 && !shots[i].stage!.moment?.kind) {
      const at = strong.s - timed[i].start;
      if (at > 0.3 && at < len[i] - 0.35) { shots[i] = why(moved(shots[i], { ramp: r3(at) }), `la caméra part d’un coup sur « ${strong.text} »`); ramp = t; }
    }
  }
  return shots;
}
/** words of the story that ask for many panels at once, or for a scene told without a cut (engine/mix) */
export const asksCrowd = (text: string) => CROWD.test(plain(text));
export const asksDuel = (text: string) => DUEL.test(plain(text));

/* ------------------------------------------------------------ the simple edit */

/** how many panels come alive between the great moments of a simple edit, all along a video of an hour too: each one is prepared once, some seconds of work */
export const livesFor = (seconds: number): number => (seconds < 12 ? 0 : seconds <= 300 ? Math.round(seconds / 20) : Math.min(45, 15 + Math.floor((seconds - 300) / 80)));
/** seconds between one of them and what moves before or after it */
export const lifeGap = (seconds: number): number => (seconds > 300 ? Math.min(30, 12 + (seconds - 300) / 40) : clamp(seconds / 26, 4, 12));
/**
 * The simple edit keeps its panels in their frame or on the whole screen; between its great moments some of them come
 * alive: hair, cape, eyes, light, depth, and what the voice names (eyes that light up, a blow, an alarm). Nothing else
 * changes: neither the camera nor how the panels follow each other. `p`: with its great moments already laid.
 */
export function planLives(p: Project, timed: TimedShot[], said: Said[], aspect: number): Shot[] {
  const shots = p.shots, T = Math.min(timed.length, shots.length), total = timed[T - 1]?.end ?? 0, most = livesFor(total);
  if (!most || p.aroll) return shots;
  const pages = new Map(p.pages.map((g) => [g.id, g])), words = wordsIn(timed, said), gap = lifeGap(total), ideas: { i: number; score: number; cue: NonNullable<Moment['alive']>; why: string }[] = [];
  // the same drawing goes on in the next shot: it would stop moving all at once
  const same = (a?: Shot, b?: Shot) => !!a && !!b && a.pageId === b.pageId && Math.abs(a.rect.x - b.rect.x) + Math.abs(a.rect.y - b.rect.y) + Math.abs(a.rect.w - b.rect.w) + Math.abs(a.rect.h - b.rect.h) < 24;
  for (let i = 1; i < T; i++) {
    const s = shots[i], d = timed[i].end - timed[i].start, x = s.stage?.mix, before = shots[i - 1], after = shots[i + 1];
    if (d < 1.8 || !free(s) || s.stage!.moment || s.stage!.cover || s.stage!.bars || (x && !x.screen) || s.sfx === 'impact' || s.transition === 'glide' || after?.transition === 'glide' || same(before, s) || same(s, after)) continue;
    const g = pages.get(s.pageId!), v = evalPath(s.path!, 0.5), shown = { x: v.cx - v.vw / 2, y: v.cy - v.vw / aspect / 2, w: v.vw, h: v.vw / aspect };
    // a face large enough in its panel, and that the camera shows
    const f = (g?.faces ?? []).filter((q) => within(q, s.rect) && within(q, shown)).sort((a, b) => b.w * b.h - a.w * a.h)[0], k = f ? f.h / s.rect.h : 0, lively = k > 0.17 && k < 0.85;
    const text = plain(words[i].map((q) => q.w).join(' ')), someone = k > 0.13 || (g?.bodies ?? []).some((b) => within(b, s.rect) && b.h > s.rect.h * 0.45), asked = cuesOf(words[i], timed[i].start, d, text, someone), cue = p.grandLight ? asked : { ...asked, lamp: undefined }, burns = d >= 1.9 && (FIRE.test(text) || POWER.test(text));
    if (!lively && cue.punch === undefined && !cue.lamp && !burns) continue;
    const why = cue.punch !== undefined ? 'le coup part vers l’écran' : cue.eyes !== undefined && lively ? 'son regard s’allume' : cue.lamp === 'alerte' ? 'l’alerte : une lumière rouge tourne dans la case' : cue.lamp ? 'un néon vacille dans la case' : burns ? 'ce qui brûle ou crépite dans le dessin bouge' : p.grandLight ? 'la case prend vie : cheveux, cape, regard, lumière' : 'la case prend vie : cheveux, cape, regard';
    ideas.push({ i, cue, why, score: (lively ? 1 + (k > 0.24 && k < 0.65 ? 0.25 : 0) : 0.5) + Math.min(0.5, (d - 1.8) * 0.35) + (cue.eyes !== undefined || cue.punch !== undefined ? 0.8 : 0) + (cue.lamp ? 0.6 : 0) + (burns ? 0.5 : 0) + 0.25 * ((hashSeed(`${p.id}·vit·${s.id}`) % 1000) / 1000) });
  }
  const at = timed.slice(0, T).flatMap((t) => (t.shot.stage?.moment?.kind ? [t.start] : [])), out = [...shots]; let n = 0;
  for (const c of ideas.sort((a, b) => b.score - a.score || a.i - b.i)) {
    if (n >= most) break;
    const t = timed[c.i].start, s = shots[c.i]; if (at.some((q) => Math.abs(q - t) < gap)) continue;
    const was: Moment['was'] = { transition: s.transition, transitionDur: s.transitionDur, sfx: s.sfx, relief: s.relief ?? null, why: s.why ?? null, ...(s.stage!.full ? { full: true as const } : {}) };
    // what moves by itself is silent; a blow and eyes that light up are heard
    out[c.i] = { ...s, relief: undefined, ...(s.sfx === 'none' && (c.cue.eyes !== undefined || c.cue.punch !== undefined) ? { sfx: 'auto' as const } : {}), why: s.why ? `${s.why} · ${c.why}` : c.why, stage: { ...s.stage!, moment: { kind: 'vit', at: 0, gentle: true, alive: c.cue, was } } };
    at.push(t); n++;
  }
  return n ? out : shots;
}

/* ------------------------------------------------------------ by hand */

/** the edges of the card on the ground: the picture is laid a little smaller than the frame (engine/ground) */
export const cardShare = (p: Project, s: Shot) => (p.background === 'chaine' && s.stage?.plain ? CARD : 1);
/** one shot given a moment by hand, or none (`null`): its other settings stay; null when the panel does not lend itself to it */
export function withMoment(p: Project, id: string, what: MomentKind | Breaking | null, words: Said[] = []): Project | null {
  const n = p.shots.findIndex((s) => s.id === id), s = p.shots[n];
  if (n < 0 || !s.stage?.plain || !s.pageId) return null;
  // what surrounds the panel (edge, weather, sound) is not the strong moment: it stays
  const m = s.stage.moment, kept = m ? Object.fromEntries(TOUCHES.filter((k) => m[k]).map((k) => [k, m[k]])) as Pick<Moment, (typeof TOUCHES)[number]> : {}, touches: Omit<Moment, 'was'> | null = Object.keys(kept).length ? { ...kept, ...(m!.own ? { own: true } : {}) } : null;
  const base = touches ? moved(calm(s), touches, m!.air && s.relief ? { relief: s.relief } : {}) : calm(s), put = (x: Shot) => ({ ...p, shots: p.shots.map((q, i) => (i === n ? x : q)) });
  if (!what) return put(base);
  if (isBreaking(what)) {
    // through an eye, from one face to the same face: they have to be there
    const faced = (q: Shot) => (p.pages.find((g) => g.id === q.pageId)?.faces ?? []).some((f) => within(f, q.rect) && f.h > q.rect.h * (what === 'oeil' ? 0.2 : 0.1)), a = p.shots[n - 1];
    return n && !((what === 'oeil' || what === 'visage') && (!faced(a) || (a.stage?.mix && a.stage.mix.kind !== 'plein'))) && !(what === 'visage' && !faced(s)) ? put(moved(base, { own: true }, { transition: what })) : null;
  }
  // chosen by hand, a panel without anyone lives too: its fire, its smoke, its light, its depth
  if (what === 'vit') return put(moved(base, { kind: what, own: true, at: 0, alive: {} }));
  if (what === 'relief') return put(moved(base, { kind: what, own: true, at: 0 }));
  if (what === 'maree') return s.duration >= TIDE.least + 0.3 ? put(moved(base, { kind: what, own: true, at: tideStart(s.duration) })) : null;
  if (what === 'numero' || what === 'coeur') return put(moved(base, { kind: what, own: true, at: 0 }));
  const pg = p.pages.find((g) => g.id === s.pageId), start0 = layoutStart(p, n);
  if (what === 'souvenir') {
    // the best of the earlier panels, however little they share: it was asked for; never one that has nothing to do with it
    const timed = layoutShots(p), said = timed.map((t) => words.filter((w) => w.s >= t.start - 0.06 && w.s < t.end - 0.06)), heard = heroesSaid(p, words), at = timed.findIndex((t) => t.shot.id === id);
    const old = s.duration < RECALL_TIME + 0.5 ? null : memoryOf(timed, at, talkOf(said.map((l) => plain(l.map((w) => w.w).join(' ')))), timed.map((t) => heard.filter((h) => h.s >= t.start - 0.06 && h.s < t.end - 0.06).map((h) => h.name)), 0.3);
    return old ? put(moved(base, { kind: what, own: true, at: r3(clamp(s.duration * 0.3, 0.25, s.duration - RECALL_TIME - 0.2)), memory: old.id })) : null;
  }
  if (what === 'saga') return new Set(p.pages.map((g) => g.source).filter(Boolean)).size >= 3 && pg?.source && s.duration >= SAGA_TIME + 0.3 ? put(moved(base, { kind: what, own: true, at: 0 })) : null;
  if (what === 'loupe') { const q = s.point?.find((x) => x.pageId === s.pageId); return q && !p.aroll ? put(moved(base, { kind: what, own: true, at: 0, spots: [spotOn(q.rect, s.rect)] })) : null; }
  if (what === 'torche') { const spots = spotsIn(pg, s, s.duration); return spots.length ? put(moved(base, { kind: what, own: true, at: 0, spots })) : null; }
  if (what === 'couleur') return put(moved(base, { kind: what, own: true, at: r3(Math.min(0.5, s.duration * 0.2)) }));
  if (what === 'popup') return s.rect.w > s.rect.h * 1.9 ? null : put(moved(base, { kind: what, own: true, at: 0 }, { relief: cutOf(s) }));
  if (what === 'ombre') { const h = heroesSaid(p, words).find((q) => q.s >= start0 && q.s < start0 + s.duration - 0.4); return put(moved(base, { kind: what, own: true, at: r3(h ? Math.max(0.35, h.s - start0) : Math.min(1.1, s.duration * 0.4)) }, { relief: cutOf(s) })); }
  if (what === 'bruit') { const q = noiseIn(p.pages.find((g) => g.id === s.pageId), s.rect); return q ? put(moved(base, { kind: what, own: true, at: 0.2 }, { relief: noiseCut(q) })) : null; }
  if (what === 'sort' || what === 'trainee') return put(moved(base, { kind: what, own: true, at: 0.2 }, { relief: cutOf(s) }));
  const start = layoutStart(p, n), strong = strongWord(words.filter((q) => q.s < start + s.duration - 0.8)) ?? strongWord(words), text = (what === 'titre' && s.caption?.text) || strong?.text;
  if (!text) return null;
  if (what === 'titre') return put(moved(base, { kind: what, own: true, at: 0, text }));
  return put(moved(base, { kind: what, own: true, at: r3(clamp(strong!.s - start, 0, Math.max(0, s.duration - 0.9))), text }, { relief: cutOf(s) }));
}
/** when a shot starts, for an edit without a face-cam */
const layoutStart = (p: Project, n: number) => (p.shots[n].start ?? p.shots.slice(0, n).reduce((t, s) => t + s.duration, 0));
/** the light touches by hand: edge and weather of one panel */
export function withTouch(p: Project, id: string, t: { edge?: Edge | null; air?: Air | null; hush?: boolean; echo?: boolean; drums?: boolean; wet?: boolean; place?: Place | null; theme?: string | null }): Project {
  return { ...p, shots: p.shots.map((s): Shot => {
    if (s.id !== id || !s.stage?.plain) return s;
    const m = s.stage.moment ?? {}, { edge = m.edge ?? null, air = m.air ?? null, hush = !!m.hush, echo = !!m.echo, drums = !!m.drums, wet = !!m.wet, place = m.place ?? null, theme = m.theme ?? null } = t, { edge: _e, air: _a, hush: _h, echo: _o, drums: _d, wet: _w, place: _p, theme: _t, ...rest } = m;
    return moved({ ...s, stage: { ...s.stage, moment: rest } }, { ...(edge ? { edge } : {}), ...(air ? { air } : {}), ...(hush ? { hush } : {}), ...(echo ? { echo } : {}), ...(drums ? { drums: m.drums ?? 1.2 } : {}), ...(wet ? { wet: true as const } : {}), ...(place ? { place } : {}), ...(theme ? { theme } : {}), own: true }, air && !s.relief ? { relief: cutOf(s) } : {});
  }) };
}
/** the panel that comes alive, set by hand: what is given changes, `null` takes it away */
export function withAlive(p: Project, id: string, a: { [K in keyof NonNullable<Moment['alive']>]?: NonNullable<Moment['alive']>[K] | null }): Project {
  return { ...p, shots: p.shots.map((s): Shot => {
    const m = s.stage?.moment; if (s.id !== id || m?.kind !== 'vit') return s;
    const alive = Object.fromEntries(Object.entries({ ...m.alive, ...a }).filter(([, v]) => v !== null && v !== undefined)) as NonNullable<Moment['alive']>;
    const { gentle: _g, ...rest } = m;
    return { ...s, stage: { ...s.stage!, moment: { ...rest, alive, own: true } } };
  }) };
}
