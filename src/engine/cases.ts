/**
 * CASE PAR CASE — one phrase, one panel, simply cut out (« Mise en scène → Case par case »).
 *
 * The plainest way to tell a comic: what is said is on screen, alone on a dark ground, large, the subtitles under it.
 * No effect, no page seen whole. What makes it live is the camera, chosen by what the phrase says and by the shape of
 * the drawing: it draws back to discover a place, travels along a wide panel, goes in on a look, and holds still on
 * a hard phrase. A sound only where the drawing or the voice gives one, the music silent just before the strong moments.
 * Pure data, deterministic: this file has no canvas and no audio.
 */
import type { Rect } from '../types';
import type { CamKey } from './camerapath';

export type CaseMove = 'avance' | 'recule' | 'glisse' | 'tenu';
export const CASE_FR: Record<CaseMove, string> = { avance: 'la caméra s’approche', recule: 'la caméra recule pour montrer', glisse: 'la caméra parcourt la case', tenu: 'la case tenue, sans mouvement' };
/** shares of the panel, 0 to 1 */
interface Point { x: number; y: number }

/** the share of the frame's height a wide panel should fill: under half of it, the video looks empty; over it, no room for the words */
export const FILL = 0.55, FULL = 0.6;
/**
 * on a vertical video a wide panel goes from one edge to the other: the drawing is seen whole, or nearly once the
 * camera has crossed it, never cut down to one character (larger than this, a group already loses someone).
 */
export const FILL_TALL = 0.35, FULL_TALL = 0.4;
/** a tall panel on a vertical video: whole, never on more than this share of the frame's height, so that the words are read under it and not on a face */
const UPRIGHT = 0.64;
/** a very narrow one would be a thin strip at that size: it takes this share of the width, up to that share of the height, and the words cross its foot */
const SLIM_WIDE = 0.4, SLIM_MOST = 0.84;
/** the frames the camera crosses in a second along a long panel; the share of a view that may be given up to save a balloon or a face */
const STROLL = 0.3, STRAY = 0.26;
/** over this share of the view, balloons are all one sees: a camera never leaves from there */
const WORDY = 0.26;
const fillOf = (aspect: number) => (aspect < 1 ? FILL_TALL : FILL), fullOf = (aspect: number) => (aspect < 1 ? FULL_TALL : FULL);
/** a face lower than this share of the picture is hard to read on a phone */
export const SMALL_FACE = 0.09;
/** a frame wider than this is a wide video; the share of a tall panel's height seen in it at once */
const WIDE = 1.2, STAND = 0.74;
const r1 = (v: number) => +v.toFixed(1), clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));

/** the view of a panel at rest: all of a tall one across, a wide one large enough to fill the frame, its ends left to the camera */
export function caseWidth(r: Rect, aspect: number, tight: number): number {
  // a wide video (YouTube): a tall panel stands in the frame, most of it in view, the ground on both sides
  if (aspect > WIDE && r.h * aspect * STAND > r.w) return Math.max(tight, r.h * aspect * STAND);
  if (aspect < 1 && (r.h * aspect) / r.w > UPRIGHT) return Math.min((r.h * aspect) / UPRIGHT, Math.max(r.w / SLIM_WIDE, (r.h * aspect) / SLIM_MOST));
  return Math.max(Math.min(r.w, Math.max((r.h * aspect) / fillOf(aspect), r.w * 0.25)), Math.min(tight, r.w * 1.04));
}
/** a wide panel does not show whole at that size: there is something to travel */
export const isWide = (r: Rect, aspect: number, tight: number) => r.w > caseWidth(r, aspect, tight) * 1.3;
const isTall = (r: Rect, aspect: number, tight: number) => r.h > (caseWidth(r, aspect, tight) / aspect) * 1.12;

/**
 * how far above the middle a panel sits (share of the frame) when it fills the share `s` of its height: high enough
 * for the words to hold under it, never against the top edge. The renderer already lifts a plain panel (`PLAIN_LIFT`).
 */
export const caseLift = (s: number) => clamp(Math.max(0.065, s / 2 - 0.135), 0, Math.max(0, 0.455 - s / 2));
/** what the renderer lifts by itself, without a step while the camera moves */
export const PLAIN_LIFT = 0.065;
export const plainLift = (s: number) => PLAIN_LIFT * clamp((0.74 - s) / 0.08, 0, 1);

/**
 * where to look along one side of a panel, near the point wanted: no balloon cut by the edge of the frame, the faces
 * whole, then the characters from head to feet, the drawing rather than its text. `w` = the share of the side in view; spans are shares of the side.
 */
function stop(want: number, w: number, letters: [number, number][], faces: [number, number][], bodies: [number, number][] = [], stray = 1): { c: number; score: number } {
  if (w >= 1) return { c: 0.5, score: 0 };
  let best = { c: want, score: -1e9 };
  const seen = ([a, b]: [number, number], c: number, most = b - a) => Math.max(0, Math.min(b, c + w / 2) - Math.max(a, c - w / 2)) / Math.max(1e-6, most);
  for (let i = 0; i <= 60; i++) {
    const c = w / 2 + (i / 60) * (1 - w), off = Math.abs(c - clamp(want, w / 2, 1 - w / 2));
    // what the sentence speaks of never leaves the view, whatever would be saved elsewhere
    if (off > stray * w + 0.5 / 60) continue;
    let score = -1.6 * off;
    for (const l of letters) { const v = seen(l, c), size = Math.min(1, (l[1] - l[0]) / w); score -= v > 0.03 && v < 0.96 ? 0.25 + 0.6 * size : v ? 0.12 * size : 0; }
    // a face larger than the frame is seen as well as it can be
    for (const f of faces) { const v = seen(f, c, Math.min(w, f[1] - f[0])); score += v > 0.95 ? 0.35 : v > 0.05 ? -0.25 : 0; }
    // nobody cut in half: whole, or out of the picture; one larger than the frame fills it
    for (const f of bodies) { const v = seen(f, c, Math.min(w, f[1] - f[0])); score += v > 0.95 ? 0.14 : v > 0.05 ? -0.12 : 0; }
    if (score > best.score + 1e-9) best = { c, score };
  }
  return best;
}

export interface CaseLook { aspect: number; tight: number; /** seconds */ d: number; /** balloons and drawn faces of the page (page px) */ letters?: Rect[]; faces?: Rect[]; /** its characters, head to feet */ bodies?: Rect[]; /** how fast the voice speaks here, 1 as usual in this video: the camera goes with it */ pace?: number }
/**
 * the camera of one panel, from one point of it to another. The view never leaves the panel (a side smaller than the
 * view is centred), never goes closer than `tight`, the narrowest view still sharp, and rests where no balloon is cut.
 */
export function caseCamera(r: Rect, move: CaseMove, from: Point, to: Point, o: CaseLook): CamKey[] {
  const A = o.aspect, base = caseWidth(r, A, o.tight), upright = A < 1 && (r.h * A) / r.w > UPRIGHT, max = upright ? base * 1.12 : Math.max(r.w, r.h * A, base), least = Math.min(o.tight, base);
  // a wide panel never grows over the words; one already as tall as the frame only follows the sharpness
  // (a tall panel shown whole comes from a little further, and stops there: closer, it would push the words off)
  const nearest = upright ? base : (r.h * A) / base < fullOf(A) ? Math.max(least, (r.h * A) / fullOf(A)) : least;
  // the face looked at would be tiny on a phone: a little closer; the picture around it counts as much
  const eye = (o.faces ?? []).filter((f) => Math.abs(f.x + f.w / 2 - r.x - to.x * r.w) < f.w && Math.abs(f.y + f.h / 2 - r.y - to.y * r.h) < f.h).sort((a, b) => b.h - a.h)[0];
  const near = eye ? clamp(eye.h / (base / A) / SMALL_FACE, 0.92, 1) : 1;
  const close = (k: number) => Math.min(max, Math.max(nearest, base * k * near));
  // a short shot has no time for a long move: what is seen counts more than the way there
  const soft = Math.min(1, 0.35 + o.d / 3) * clamp(o.pace ?? 1, 0.7, 1.35);
  const inside = (q: Rect) => q.x + q.w / 2 > r.x && q.x + q.w / 2 < r.x + r.w && q.y + q.h / 2 > r.y && q.y + q.h / 2 < r.y + r.h;
  const spans = (l: Rect[] | undefined, x: boolean) => (l ?? []).filter(inside).map((q): [number, number] => (x ? [(q.x - r.x) / r.w, (q.x + q.w - r.x) / r.w] : [(q.y - r.y) / r.h, (q.y + q.h - r.y) / r.h]));
  const lx = spans(o.letters, true), ly = spans(o.letters, false), fx = spans(o.faces, true), fy = spans(o.faces, false), bx = spans(o.bodies, true), by = spans(o.bodies, false);
  /** the best place near `q`, a little wider when it saves a balloon or a face */
  const look = (q: Point, vw: number, free = true) => {
    let best: { x: number; y: number; vw: number; score: number } | null = null;
    for (const k of free ? [1, 1.12, 1.26, 1.4] : [1]) {
      const w = Math.min(max, vw * k), a = stop(q.x, w / r.w, lx, fx, bx, STRAY), b = stop(q.y, w / A / r.h, ly, fy, by, STRAY), score = a.score + b.score - 0.9 * Math.log(w / vw);
      if (!best || score > best.score + 0.02) best = { x: a.c, y: b.c, vw: w, score };
    }
    return best!;
  };
  /** nothing but balloons there: no face whole, and much of the view under them */
  const wordy = (v: { x: number; y: number; vw: number }) => {
    const w = Math.min(1, v.vw / r.w), h = Math.min(1, v.vw / A / r.h), x0 = clamp(v.x, w / 2, 1 - w / 2) - w / 2, y0 = clamp(v.y, h / 2, 1 - h / 2) - h / 2;
    const seen = (a: [number, number], from0: number, size: number) => Math.max(0, Math.min(a[1], from0 + size) - Math.max(a[0], from0));
    if (fx.some((f, i) => seen(f, x0, w) > 0.9 * (f[1] - f[0]) && seen(fy[i], y0, h) > 0.9 * (fy[i][1] - fy[i][0]))) return false;
    return lx.reduce((n, l, i) => n + seen(l, x0, w) * seen(ly[i], y0, h), 0) > WORDY * w * h;
  };
  const at = (q: Point, vw: number, t: number, ease: CamKey['ease']): CamKey => {
    const vh = vw / A, s = r.h / vh, put = (f: number, start: number, size: number, v: number) => (size <= v ? start + size / 2 : clamp(start + f * size, start + v / 2, start + size - v / 2));
    return { t, cx: r1(put(q.x, r.x, r.w, vw)), cy: r1(put(q.y, r.y, r.h, vh) + (A < 1 ? (caseLift(s) - plainLift(s)) * vh : 0)), vw: r1(vw), ease };
  };
  if (move === 'glisse') {
    const b = look(to, close(0.97)), far = Math.hypot((from.x - b.x) * r.w, (from.y - b.y) * r.h), go = Math.min(1, (STROLL * o.d * b.vw) / Math.max(1, far));
    // no faster than the eye follows: it starts nearer when the panel is too long for the time there is
    let a = b;
    // and it leaves from somebody, or from the drawing: from a wall of balloons it starts nearer to what it goes to
    for (const f of [1, 0.75, 0.5, 0.3]) { a = look({ x: b.x + (from.x - b.x) * go * f, y: b.y + (from.y - b.y) * go * f }, close(1)); if (!wordy(a)) break; }
    // both ends came down to the same place: there is nothing to travel
    if (Math.hypot((a.x - b.x) * r.w, (a.y - b.y) * r.h) > 0.1 * b.vw) return [at(a, a.vw, 0, 'smooth'), at(b, b.vw, 1, 'smooth')];
    move = 'avance';
  }
  if (move === 'tenu') { const b = look(to, close(0.98)); return [at(b, Math.min(max, b.vw * 1.03), 0, 'linear'), at(b, b.vw, 1, 'linear')]; }
  if (move === 'recule') { const b = look(to, Math.min(max, Math.max(close(1.12), nearest / 0.86))), a = look(from, Math.max(nearest, Math.min(close(1 - 0.12 * soft), b.vw * 0.92)), false); return [at(a, a.vw, 0, 'smooth'), at(b, b.vw, 1, 'smooth')]; }
  const b = look(to, close(1 - 0.08 * soft)), wide = Math.min(max, Math.max(close(1.03), b.vw * (1 + 0.09 * soft)));
  // a long panel is crossed on the way there: more of the drawing is seen
  const start = r.w > base * 1.3 ? { x: b.x + (b.x > 0.5 ? -1 : 1) * Math.min(0.5, (STROLL * 0.8 * o.d * wide) / r.w), y: from.y } : from;
  return [at(look(start, wide, false), wide, 0, 'smooth'), at(b, b.vw, 1, 'smooth')];
}

/** the part of a panel that best fills a frame of that shape: as much of it as holds (or `vw` across), no balloon cut, the faces whole */
export function partOf(r: Rect, aspect: number, eye: Point, letters?: Rect[], faces?: Rect[], vw = Math.min(r.w, r.h * aspect), bodies?: Rect[]): Rect {
  const vh = vw / aspect, inside = (q: Rect) => q.x + q.w / 2 > r.x && q.x + q.w / 2 < r.x + r.w && q.y + q.h / 2 > r.y && q.y + q.h / 2 < r.y + r.h;
  const spans = (l: Rect[] | undefined, x: boolean) => (l ?? []).filter(inside).map((q): [number, number] => (x ? [(q.x - r.x) / r.w, (q.x + q.w - r.x) / r.w] : [(q.y - r.y) / r.h, (q.y + q.h - r.y) / r.h]));
  const cx = stop(eye.x, vw / r.w, spans(letters, true), spans(faces, true), spans(bodies, true)).c, cy = stop(eye.y, vh / r.h, spans(letters, false), spans(faces, false), spans(bodies, false)).c;
  return { x: r.x + cx * r.w - vw / 2, y: r.y + cy * r.h - vh / 2, w: vw, h: vh };
}
/** a great drawing on the whole screen: the camera crosses it towards what matters, or goes in slowly; null when too much of it would be lost */
export function coverCamera(r: Rect, eye: Point, o: CaseLook): CamKey[] | null {
  const A = o.aspect, vw = Math.min(r.w, r.h * A);
  if (vw < o.tight || (vw * vw) / A / (r.w * r.h) < 0.42) return null;
  const mid = (q: Rect) => ({ x: q.x + q.w / 2, y: q.y + q.h / 2 }), end = partOf(r, A, eye, o.letters, o.faces, Math.max(o.tight, vw * 0.95), o.bodies), b = mid(end);
  // never faster than the eye follows: an eighth of the frame each second
  const reach = 0.125 * o.d, room = (c: number, v: number, a: number, s: number) => clamp(c, a + v / 2, a + s - v / 2), vh = vw / A;
  const a = r.w > vw * 1.15 ? { x: room(b.x + (eye.x > 0.5 ? -1 : 1) * vw * reach, vw, r.x, r.w), y: room(b.y, vh, r.y, r.h) } : { x: room(b.x, vw, r.x, r.w), y: room(b.y + (eye.y > 0.5 ? -1 : 1) * vh * Math.min(0.2, reach * 0.6), vh, r.y, r.h) };
  return [{ t: 0, cx: r1(a.x), cy: r1(a.y), vw: r1(vw), ease: 'smooth' }, { t: 1, cx: r1(b.x), cy: r1(b.y), vw: r1(end.w), ease: 'smooth' }];
}

/* ------------------------------------------------------------ the choice of the move */

/** what the phrase says (engine/staging `SAYS`) */
export type CaseSay = 'shock' | 'reveal' | 'oppose' | 'move' | 'place' | 'look';
export interface CaseCue { says: Set<CaseSay>; /** words of the phrase */ words: number; /** seconds */ d: number; wide: boolean; tall: boolean; /** the first or the last panel of the video */ first?: boolean; last?: boolean; /** what this video leans towards (engine/angle): less than what the phrase asks for */ lean?: Partial<Record<CaseMove, number>> }
/** the moves in the order the phrase and the drawing ask for them; one made twice in a row already waits its turn */
export function caseMove(c: CaseCue, before: CaseMove[]): CaseMove {
  const s: Record<CaseMove, number> = { avance: 1, recule: 0.7, glisse: c.wide || c.tall ? 1.5 : -1, tenu: 0.2 };
  if (c.says.has('shock')) { s.tenu += c.words <= 7 ? 2.4 : 1; s.avance += 0.4; }
  if (c.says.has('reveal')) s.recule += 1.6;
  if (c.says.has('place')) s.recule += 1.2;
  if (c.says.has('move')) s.glisse += c.wide || c.tall ? 1 : 0;
  if (c.says.has('look')) s.avance += 1.2;
  for (const m of Object.keys(s) as CaseMove[]) s[m] += clamp(c.lean?.[m] ?? 0, -0.6, 0.6);
  if (c.first) s.avance += 3;
  if (c.last) s.recule += 1;
  // under a second there is no time to travel, and a long phrase is not left standing still
  if (c.d < 1) { s.glisse -= 1.5; s.recule -= 0.6; }
  if (c.d > 3.2) s.tenu -= 2.5;
  const n = before.length, last = before[n - 1];
  if (last) s[last] -= before[n - 2] === last ? 2.6 : 0.9;
  for (const m of before.slice(-6)) s[m] -= 0.12;
  return (Object.keys(s) as CaseMove[]).reduce((a, m) => (s[m] > s[a] + 1e-9 ? m : a), 'avance');
}
export const shapeOf = (r: Rect, aspect: number, tight: number) => ({ wide: isWide(r, aspect, tight), tall: isTall(r, aspect, tight) });

/* ------------------------------------------------------------ from one panel to the next */

/** seconds between two panels that push each other: a move means something because the plain cuts stay the rule */
export const PUSH_EVERY = 3.2;
/** where the next panel comes from: the side where it lies on the page, seen from the one on screen (1 = right / below) */
export function wayTo(a: Rect, b: Rect): [number, number] {
  const dx = b.x + b.w / 2 - a.x - a.w / 2, dy = b.y + b.h / 2 - a.y - a.h / 2;
  // side by side: they share a good part of their height
  const beside = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y) > 0.4 * Math.min(a.h, b.h);
  return beside && Math.abs(dx) > 1 ? [Math.sign(dx), 0] : [0, dy < 0 ? -1 : 1];
}

/* ------------------------------------------------------------ the silences of the music */

/** a strong moment: when it falls, when its phrase ends, and whether someone dies in it */
export interface CaseHit { t: number; end: number; death: boolean }
/** at most this many, this far apart: a silence is heard because it is rare */
export const HITS = { max: 5, apart: 14, from: 5 };
/**
 * the music stops just before a strong moment and comes back on it; on a death it stays silent while it is told.
 * Gain over time, 1 elsewhere (`project.musicCurve`).
 */
export function caseMusic(hits: CaseHit[]): [number, number][] {
  const r3 = (v: number) => +v.toFixed(3), out: [number, number][] = [[0, 1]];
  for (const h of [...hits].sort((a, b) => a.t - b.t)) {
    const back = h.death ? Math.min(h.end, h.t + 3) : h.t;
    if (h.t - 0.85 <= out[out.length - 1][0]) continue;
    out.push([r3(h.t - 0.85), 1], [r3(h.t - 0.7), 0.06], [r3(back - 0.02), 0.06], [r3(back + 0.1), 1]);
  }
  return out.length > 1 ? out : [];
}
