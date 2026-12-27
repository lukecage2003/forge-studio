/**
 * MÉLANGE DES STYLES — « Case par case » without monotony.
 *
 * One panel alone stays the rule; now and then the story asks for something else, always made of the real panels:
 *   duo     « il demande… elle répond » : both panels together, the one who speaks lit
 *   pile    « un par un » : quick panels arrive one after the other and stay
 *   regard  a look, a shock : a narrow band on the eyes
 *   detail  a wide panel whole, and the face that matters comes out of it, larger
 *   plein   a great drawing : the panel opens to the whole screen
 *   mur     another place, another day : the wall of the panels already told, then down into the next one
 *   rafale  « tous ceux qui… » : the panels already told flash by, faster and faster, then the shot's own holds
 *   suite   a scene told in one breath : the camera travels from panel to panel without a cut
 *   dominos the panels already told fall one on another, up to the strongest, which stays up (in space)
 *   couloir we walk between the panels hung on the walls and stop in front of the right one (in space)
 *   diagonale « pendant ce temps » : two scenes at once on a screen cut in two, then one takes the whole of it
 *   vote    « qui gagne ? » : two heroes, three seconds to answer
 *   mosaique the last shot : every panel of the video comes together and makes the cover
 * What is said and what is drawn choose; two of them never follow each other, the same one comes back late.
 * Pure data and geometry, deterministic: no canvas here (engine/render draws the cards), preview = export.
 */
import type { Page, Project, Rect, Shot, Transition } from '../types';
import type { CamKey } from './camerapath';
import { coverCamera, partOf, wayTo, type CaseSay } from './cases';
import { EASE } from './motion';
import { asksCrowd, dropAt, isBreaking } from './moments';
import { heroFocus } from './pageFaces';
import { hashSeed } from './rng';
import type { TimedShot } from './timeline';

export type MixKind = 'duo' | 'pile' | 'regard' | 'detail' | 'plein' | 'mur' | 'rafale' | 'suite' | 'dominos' | 'couloir' | 'diagonale' | 'vote' | 'mosaique';
export const MIX_FR: Record<MixKind, string> = { duo: 'Face à face', pile: 'Cases empilées', regard: 'Bande sur le regard', detail: 'Case et détail', plein: 'Plein écran', mur: 'Mur des cases', rafale: 'Rafale de cases', suite: 'Plan-séquence', dominos: 'Les dominos', couloir: 'Le couloir de cases', diagonale: 'Pendant ce temps', vote: '« Qui gagne ? »', mosaique: 'La mosaïque finale' };
/** said in the « pourquoi » of a shot, for the styles the story asked for by name */
const MIX_WHY: Partial<Record<MixKind, string>> = { dominos: 'les cases tombent une à une, la plus forte reste debout', couloir: 'on avance entre les cases déjà racontées, jusqu’à celle-ci', diagonale: 'deux scènes au même moment : l’écran coupé en deux', vote: '« qui gagne ? » : trois secondes pour répondre', mosaique: 'toutes les cases de la vidéo forment la couverture' };
/** the styles held over several shots */
export type Together = 'duo' | 'pile' | 'suite';
export const isTogether = (k?: MixKind | null): k is Together => k === 'duo' || k === 'pile' || k === 'suite';
export interface Piece { pageId: string; rect: Rect; shape?: { x: number; y: number }[] }
/** seconds since the blow of a shot; negative before it */
export const sinceHit = (s: Shot, local: number): number => local - (s.stage?.mix?.hit ?? 0);
export interface Mix {
  kind: MixKind;
  /** the other panels on screen, in their order; `i`: the place of the shot's own panel among them */
  with?: Piece[]; i?: number;
  /** chosen by hand: a new automatic mix leaves it */
  own?: true;
  /** « duo »: the two panels run into each other (a duel) */
  clash?: true;
  /** « pile »: the panels fall with all their weight */
  heavy?: true;
  /** « plein », in a story told simply (engine/alternate): on the whole screen at once, opened from its frame, or already there */
  screen?: 'large' | 'opens' | 'stays' | /** the first picture of the video: already large on its first frame */ 'first'; /** the camera it was given: another one now, and the user's hand is on it */ cam?: string; /** nearly still, for the words to keep off what is written in the drawing */ calm?: true; /** seconds into the shot where its blow falls (its start when absent) */ hit?: number; /** « opens »: seconds it waits in its frame first (engine/grand) */ opensAt?: number; /** its own camera, before it went on from where a great moment ends (engine/grand) */ prior?: { path: CamKey[]; cam?: string }; /** …in a silence of the voice: it can be loud */ quiet?: true; /** a whole page on the screen: the panel the camera then dives on */ to?: Rect;
  /** « vote »: the voice is silent so long for it, at the end of the shot (engine/pauses) */
  pause?: { at: number; d: number };
  /** the shot as it was, to go back to the panel alone */
  was: { path?: CamKey[]; full?: true; transition: Transition; transitionDur: number; way?: [number, number]; sfx: Shot['sfx']; shake?: number; relief?: Shot['relief']; why?: string };
}
/** one panel laid on the frame: the part of it in view (page px), where (screen px), how */
export interface Card { piece: Piece; view: Rect; box: Rect; /** degrees */ rot: number; /** 0 = lit, 1 = black */ dim: number; /** a line around this part of the panel (page px) */ mark?: Rect }

const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v)), lerp = (a: number, b: number, k: number) => a + (b - a) * k;
const near = (a: Rect, b: Rect) => Math.abs(a.x - b.x) + Math.abs(a.y - b.y) + Math.abs(a.w - b.w) + Math.abs(a.h - b.h) < 24;
const within = (f: Rect, r: Rect, slack = 0.04) => f.x > r.x - f.w * slack && f.y > r.y - f.h * slack && f.x + f.w < r.x + r.w + f.w * slack && f.y + f.h < r.y + r.h + f.h * slack;
/** the largest face drawn whole in a panel */
const faceIn = (pg: Page | undefined, r: Rect) => (pg?.faces ?? []).filter((f) => within(f, r)).sort((a, b) => b.w * b.h - a.w * a.h)[0] as Rect | undefined;
const eyeIn = (pg: Page | undefined, r: Rect) => heroFocus(r, pg) ?? { x: 0.5, y: 0.45 };

/** all the panels of the board, the shot's own in its place; the others as their own shots show them now (a panel changed by hand changes everywhere) */
export function piecesOf(p: Project, s: Shot): Piece[] {
  const m = s.stage?.mix, o = m?.with ?? [], i = m?.i ?? o.length, l = [...o.slice(0, i), pieceOf(s), ...o.slice(i)];
  if (!isTogether(m?.kind)) return l;
  const n = p.shots.findIndex((x) => x.id === s.id);
  return l.map((q, k) => { const x = n < 0 || k === i ? null : p.shots[n + k - i], b = x?.stage?.mix; return x?.pageId && b?.kind === m!.kind && b.i === k ? pieceOf(x) : q; });
}
const pieceOf = (s: Shot): Piece => ({ pageId: s.pageId!, rect: s.rect, ...(s.shape ? { shape: s.shape } : {}) });
/** a shot drawn as several cards, or as a card of its own shape (the others keep the camera of the shot) */
export const isBoard = (s?: Shot | null): boolean => !!s?.pageId && !!s.stage?.mix && !OPENS.has(s.stage.mix.kind);
/** the styles that end on the panel filmed as usual: they are only the way to it */
const OPENS: ReadonlySet<MixKind> = new Set<MixKind>(['plein', 'mur', 'dominos', 'couloir', 'diagonale', 'mosaique']);

/* ------------------------------------------------------------ where the cards go */

/** the part of the frame the cards may use: the words hold under it */
const zone = (W: number, H: number): Rect => (H > W ? { x: W * 0.055, y: H * 0.085, w: W * 0.89, h: H * 0.535 } : { x: W * 0.06, y: H * 0.07, w: W * 0.88, h: H * 0.63 });
/** the height of the band on a look, and how closely the narrowest view may be enlarged */
const BAND = { tall: 0.235, wide: 0.36 }, DEEP = 3.08, GAP = 0.022;
const bandOf = (W: number, H: number) => H * (H > W ? BAND.tall : BAND.wide);

/** the shape a panel takes in a box: its own when it can, cut by a quarter at most when the box asks for it */
function shapeIn(r: Rect, bw: number, bh: number, cut = 0.74): { w: number; h: number } {
  const a = r.w / r.h, b = bw / bh, k = a > b ? Math.max(b, a * cut) : Math.min(b, a / cut);
  return k > b ? { w: bw, h: bw / k } : { w: bh * k, h: bh };
}

/** the two panels of a face to face: one above the other or side by side, whichever shows more of them */
function duoBoxes(a: Rect, b: Rect, W: number, H: number): Rect[] {
  const Z = zone(W, H), g = Math.min(W, H) * GAP * 1.4;
  const rows = [a, b].map((r) => shapeIn(r, Z.w * 0.95, (Z.h - g) / 2)), h = rows[0].h + rows[1].h + g, y = Z.y + (Z.h - h) / 2;
  const row = [{ x: Z.x, y, ...rows[0] }, { x: Z.x + Z.w - rows[1].w, y: y + rows[0].h + g, ...rows[1] }];
  // side by side, each as wide as its drawing asks, the two together as wide as the frame
  const ka = clamp(a.w / a.h, 0.45, 1.6), kb = clamp(b.w / b.h, 0.45, 1.6), wa = clamp((Z.w - g) * (ka / (ka + kb)), (Z.w - g) * 0.36, (Z.w - g) * 0.64);
  const cols = [shapeIn(a, wa, Z.h * 0.94), shapeIn(b, Z.w - g - wa, Z.h * 0.94)], w = cols[0].w + cols[1].w + g, x = Z.x + (Z.w - w) / 2, mid = Z.y + Z.h / 2, off = H * 0.012;
  const col = [{ x, y: mid - cols[0].h / 2 - off, ...cols[0] }, { x: x + cols[0].w + g, y: mid - cols[1].h / 2 + off, ...cols[1] }];
  // the smaller of the two decides: nobody is a stamp in a corner
  const worth = (l: Rect[]) => Math.min(...l.map((q) => q.w * q.h)) * 2 + l.reduce((n, q) => n + q.w * q.h, 0);
  return worth(row) >= worth(col) ? row : col;
}

/** where each quick panel lands: wide ones make a stack of strips, the others a heap */
function pileBoxes(l: Rect[], W: number, H: number): { box: Rect; rot: number }[] {
  const Z = zone(W, H), n = l.length, g = Math.min(W, H) * GAP;
  if (l.every((r) => r.w / r.h > 1.8)) {
    const w = Math.min(Z.w, (Z.h - g * (n - 1)) / l.reduce((s, r) => s + r.h / r.w, 0)), hs = l.map((r) => (w * r.h) / r.w), all = hs.reduce((s, h) => s + h, 0) + g * (n - 1);
    let y = Z.y + (Z.h - all) / 2;
    return hs.map((h) => { const box = { x: (W - w) / 2, y, w, h }; y += h + g; return { box, rot: 0 }; });
  }
  const at = [[-0.05, -0.04, -3.2], [0.055, 0.02, 2.6], [-0.04, 0.045, -1.8], [0.045, -0.03, 3.4], [0, 0.012, -1.2]];
  return l.map((r, i) => {
    const { w, h } = shapeIn(r, Z.w * 0.9, Z.h * 0.9, 1), [x, y, rot] = at[(i + 5 - (n % 5)) % 5];
    return { box: { x: W / 2 - w / 2 + x * Z.w, y: Z.y + Z.h / 2 - h / 2 + y * Z.h, w, h }, rot };
  });
}

/** the band on the eyes: what it shows of the panel and the shape it takes */
function bandView(f: Rect, r: Rect, W: number, H: number): { view: Rect; box: Rect; fill: number } {
  const bh = bandOf(W, H), bw = W * 1.06, h = Math.min(r.h, Math.max(f.h * 0.62, ((W / DEEP) * bh) / bw)), w = Math.min(r.w, (h * bw) / bh);
  const x = clamp(f.x + f.w / 2 - w / 2, r.x, r.x + r.w - w), y = clamp(f.y + f.h * 0.44 - h / 2, r.y, r.y + r.h - h), box = (bh * w) / h, cy = H * (H > W ? 0.375 : 0.4);
  return { view: { x, y, w, h }, box: { x: W / 2 - box / 2, y: cy - bh / 2, w: box, h: bh }, fill: f.h / h };
}

/** the wide panel and the face that comes out of it: under it on a phone, beside it on a wide screen (away from the face, which stays in view) */
function detailBoxes(f: Rect, r: Rect, W: number, H: number): { strip: Rect; view: Rect; box: Rect; from: Rect } {
  const Z = zone(W, H), tall = H > W, sh = Math.min((Z.w * (tall ? 1 : 0.7) * r.h) / r.w, Z.h * (tall ? 0.5 : 0.8)), sw = (sh * r.w) / r.h, right = f.x + f.w / 2 > r.x + r.w / 2;
  const y = tall ? Z.y + sh * 0.86 : Z.y, bh = Math.min(Z.y + Z.h - y, W * 0.78), aspect = tall ? clamp((Z.w * 0.74) / bh, 0.8, 1.25) : 0.92, bw = bh * aspect;
  const all = Math.min(Z.w, sw + bw * 0.92), x0 = (W - all) / 2, strip = tall ? { x: (W - sw) / 2, y: Z.y, w: sw, h: sh } : { x: right ? x0 + all - sw : x0, y: Z.y + (Z.h - sh) / 2, w: sw, h: sh };
  // as close as the drawing allows, all the face in it
  const vw = Math.min(r.w * 0.7, r.h * aspect, Math.max(f.w * 1.75, f.h * 1.35 * aspect, bw / DEEP));
  const vh = vw / aspect, view = { x: clamp(f.x + f.w / 2 - vw / 2, r.x, r.x + r.w - vw), y: clamp(f.y + f.h * 0.52 - vh / 2, r.y, r.y + r.h - vh), w: vw, h: vh }, k = sw / r.w;
  const from = { x: strip.x + (view.x - r.x) * k, y: strip.y + (view.y - r.y) * k, w: vw * k, h: vh * k };
  return { strip, view, box: { x: tall ? clamp(from.x + from.w / 2 - bw / 2, Z.x, Z.x + Z.w - bw) : right ? x0 : x0 + all - bw, y, w: bw, h: bh }, from };
}

/* ------------------------------------------------------------ the boards, moment by moment */

const shrink = (v: Rect, k: number): Rect => ({ x: v.x + (v.w * (1 - k)) / 2, y: v.y + (v.h * (1 - k)) / 2, w: v.w * k, h: v.h * k });
const between = (a: Rect, b: Rect, k: number): Rect => ({ x: lerp(a.x, b.x, k), y: lerp(a.y, b.y, k), w: lerp(a.w, b.w, k), h: lerp(a.h, b.h, k) });
const go = (local: number, from: number, d: number) => EASE.push(clamp((local - from) / Math.max(0.01, d), 0, 1));

/** the cards of a board at one moment of its shot, the one in front last; [] when the shot is not a board */
export function boardAt(p: Project, s: Shot, local: number, W: number, H: number): Card[] {
  const m = s.stage?.mix;
  if (!m || !isBoard(s)) return [];
  const page = (q: Piece) => p.pages.find((g) => g.id === q.pageId), l = piecesOf(p, s), i = m.i ?? l.length - 1, at = clamp(local / Math.max(0.01, s.duration), 0, 1);
  const part = (q: Piece, box: Rect) => { const g = page(q); return partOf(q.rect, box.w / box.h, eyeIn(g, q.rect), g?.letters, g?.faces, undefined, g?.bodies); };
  if (m.kind === 'duo' && l.length === 2) {
    const boxes = duoBoxes(l[0].rect, l[1].rect, W, H), light = go(local, 0, 0.26);
    const cards = l.map((piece, k): Card => {
      // the one who speaks comes closer, slowly; the other waits where he is
      const talks = k === i, near0 = k < i ? 1 : 0, close = talks ? at : near0;
      return { piece, view: shrink(part(piece, boxes[k]), 1 - 0.07 * close), box: boxes[k], rot: k ? 0.9 : -0.9, dim: 0.62 * (talks ? (i ? 1 - light : 0) : i ? light : 1) };
    });
    // a duel: both come at once, each from his side, meet, are thrown back a little, then hold
    if (i === 0 && m.clash) {
      const k = clamp(local / CLASH, 0, 1), rush = k * k, back = clamp((local - CLASH) / 0.3, 0, 1), hit = 1 - EASE.push(back), side = boxes[0].y + boxes[0].h <= boxes[1].y + 1;
      boxes.forEach((b, q) => {
        const way = q ? 1 : -1, meet = { ...b }, other = boxes[1 - q];
        // they touch in the middle before each goes back to its own place
        if (side) meet.y += (way < 0 ? other.y - (b.y + b.h) : other.y + other.h - b.y) / 2; else meet.x += (way < 0 ? other.x - (b.x + b.w) : other.x + other.w - b.x) / 2;
        const from = { x: way < 0 ? -b.w * 1.1 : W + b.w * 0.1, y: b.y };
        cards[q] = { ...cards[q], dim: 0, box: { ...b, x: k < 1 ? lerp(from.x, meet.x, rush) : lerp(b.x, meet.x, hit), y: k < 1 ? lerp(b.y, meet.y, rush) : lerp(b.y, meet.y, hit) }, rot: cards[q].rot + way * (k < 1 ? 5 * (1 - rush) : 3.2 * hit) };
      });
      return cards;
    }
    // the first speaks alone for an instant, then the other comes in from his side
    if (i === 0) { const e = go(local, 0.12, 0.42), b = cards[1].box; cards[1].box = { ...b, x: lerp(W * 1.05, b.x, e) }; }
    return i ? cards : [cards[1], cards[0]];
  }
  if (m.kind === 'vote' && l.length === 2) {
    // the two in frames of the same shape, each around his face: neither looks smaller than the other
    // both come in from their sides and stay, breathing a little; nobody is in the shade: it is not decided
    const same = (r: Rect): Rect => ({ ...r, h: r.w / clamp(r.w / r.h, H > W ? 1.35 : 0.8, H > W ? 1.75 : 1.15) }), boxes = duoBoxes(same(l[0].rect), same(l[1].rect), W, H), e = go(local, 0, 0.36), row = boxes[0].y + boxes[0].h <= boxes[1].y + 1;
    return l.map((piece, k): Card => { const b = boxes[k], way = k ? 1 : -1; return { piece, view: shrink(part(piece, b), 1 - 0.05 * at), box: { ...b, x: b.x + (row ? way * W * 1.05 : 0) * (1 - e), y: b.y + (row ? 0 : way * H * 0.8) * (1 - e) }, rot: way * (1 + 4 * (1 - e)), dim: 0 }; });
  }
  if (m.kind === 'pile') {
    const boxes = pileBoxes(l.map((q) => q.rect), W, H), strips = boxes.every((b) => !b.rot), light = go(local, 0, 0.2);
    return l.slice(0, i + 1).map((piece, k): Card => {
      const { box, rot } = boxes[k], view = part(piece, box), last = k === i, e = last ? (m.heavy ? dropAt(local / Math.min(HEAVY, s.duration * 0.8)) : go(local, 0, Math.min(0.34, s.duration * 0.6))) : 1, side = k % 2 ? 1 : -1;
      const b = strips ? { ...box, x: lerp(side > 0 ? W * 1.05 : -box.w - W * 0.05, box.x, e) } : { ...box, y: lerp(-box.h * 1.15, box.y, e), x: box.x + side * W * 0.12 * (1 - e) };
      return { piece, view, box: b, rot: rot + (strips ? 0 : side * 9 * (1 - e)), dim: last ? 0 : k === i - 1 ? 0.46 * light : 0.46 };
    });
  }
  if (m.kind === 'rafale') {
    // each a little shorter than the one before, thrown at a slight angle; the last one is the shot's own and stays
    const cuts = burstCuts(l.length, s.duration), q = Math.max(0, cuts.findIndex((_, j) => local < (cuts[j + 1] ?? Infinity))), piece = l[q], own = q === l.length - 1, Z = zone(W, H), since = local - cuts[q], e = clamp(since / 0.09, 0, 1);
    const { w, h } = shapeIn(piece.rect, Z.w * (own ? 1 : 0.97), Z.h * 0.96, 0.6), z = own ? 1.16 - 0.16 * EASE.push(clamp(since / 0.3, 0, 1)) : 1.07 - 0.07 * e, box = { x: W / 2 - (w * z) / 2, y: Z.y + Z.h / 2 - (h * z) / 2, w: w * z, h: h * z };
    return [{ piece, view: shrink(part(piece, box), own ? 1 - 0.05 * at : 1), box, rot: own ? 0 : (((q * 47) % 9) - 4) * 0.55, dim: 0 }];
  }
  if (m.kind === 'suite') {
    // the panels hang one after the other, where the page puts them; the camera goes from one to the next and never cuts
    const spots = trail(l, W, H), gone = i ? go(local, 0, Math.min(TRAVEL, s.duration * 0.5)) : 1, from = spots[Math.max(0, i - 1)], to = spots[i], cam = { x: lerp(from.x, to.x, gone), y: lerp(from.y, to.y, gone), rot: lerp(from.rot, to.rot, gone) }, Z = zone(W, H), mx = W / 2, my = Z.y + Z.h / 2, a = (-cam.rot * Math.PI) / 180;
    // it steps back a little to travel, and comes closer to look
    const far = 1 - 0.1 * Math.sin(Math.PI * gone) * (i ? 1 : 0), out: Card[] = [];
    for (const k of [i - 1, i, i + 1]) {
      const piece = l[k];
      if (!piece || (k !== i && gone >= 1 && k < i)) continue;
      const { w, h } = shapeIn(piece.rect, Z.w, Z.h * 0.94, 0.66), dx = (spots[k].x - cam.x) * far, dy = (spots[k].y - cam.y) * far, x = mx + dx * Math.cos(a) - dy * Math.sin(a), y = my + dx * Math.sin(a) + dy * Math.cos(a), box = { x: x - (w * far) / 2, y: y - (h * far) / 2, w: w * far, h: h * far };
      if (box.x > W * 1.1 || box.y > H * 1.1 || box.x + box.w < -W * 0.1 || box.y + box.h < -H * 0.1) continue;
      const near = k === i ? at : k < i ? 1 : 0;
      out.push({ piece, view: shrink(part(piece, box), 1 - 0.08 * near), box, rot: spots[k].rot - cam.rot, dim: k === i ? 0 : k < i ? 0.35 * gone : 0.35 });
    }
    return out.sort((p, q) => q.dim - p.dim);
  }
  const own = l[i], f = faceIn(page(own), own.rect) ?? { x: own.rect.x + own.rect.w * 0.3, y: own.rect.y + own.rect.h * 0.15, w: own.rect.w * 0.4, h: own.rect.h * 0.4 };
  if (m.kind === 'regard') {
    // it opens like an eye, then drifts a little
    const { view, box } = bandView(f, own.rect, W, H), e = 0.16 + 0.84 * go(local, 0, 0.3), dx = Math.min(view.w * 0.03, Math.max(0, (own.rect.w - view.w) / 2)) * (at * 2 - 1);
    const v = { ...view, x: clamp(view.x + dx, own.rect.x, own.rect.x + own.rect.w - view.w), y: view.y + (view.h * (1 - e)) / 2, h: view.h * e };
    return [{ piece: own, view: v, box: { ...box, y: box.y + (box.h * (1 - e)) / 2, h: box.h * e }, rot: -1.6, dim: 0 }];
  }
  if (m.kind === 'detail') {
    // the panel is first alone in the middle, then it makes room while the face comes out of it
    const D = detailBoxes(f, own.rect, W, H), start = Math.min(0.6, s.duration * 0.22), e = go(local, start, 0.5), Z = zone(W, H), away = { x: (1 - e) * (W / 2 - D.strip.x - D.strip.w / 2), y: (1 - e) * (Z.y + Z.h * 0.52 - D.strip.y - D.strip.h / 2) };
    const moved = (q: Rect): Rect => ({ ...q, x: q.x + away.x, y: q.y + away.y }), strip: Card = { piece: own, view: own.rect, box: moved(D.strip), rot: 0, dim: 0.5 * e, mark: e > 0 ? D.view : undefined };
    return e <= 0 ? [strip] : [strip, { piece: { ...own, shape: undefined }, view: shrink(D.view, 1 - 0.05 * at), box: between(moved(D.from), D.box, e), rot: 0.8 * e, dim: 0 }];
  }
  return [];
}

/** seconds until the camera is on the panel: after the fall of the dominoes, at the end of the corridor */
export const DOMINO_TIME = 1.9, CORRIDOR_TIME = 2.1;
/** the dominoes: when the first falls, how long after the next one, and how long each takes (s) */
export const FIRST = 0.16, STEP = 0.15, FALL = 0.36;
/** seconds at which each hits the ground, for the sound */
export const dominoHits = (n: number) => Array.from({ length: n }, (_, k) => +(FIRST + k * STEP + FALL).toFixed(3));
/** the scenes in space, and how long each lasts before the panel is filmed as usual */
export const arrivesAt = (s: Shot): number => (s.stage?.mix?.kind === 'dominos' ? DOMINO_TIME : s.stage?.mix?.kind === 'couloir' ? CORRIDOR_TIME : 0);
/** « vote »: three seconds to answer, at the end of the shot */
export const COUNT = 3;
export const countAt = (s: Shot, local: number): number => COUNT - (s.duration - local);

/* « diagonale »: both scenes fill the screen, cut by a slanted line; then the shot's own takes the whole place */
export interface Half { card: Card; /** what is seen of it (screen px) */ clip: { x: number; y: number }[] }
/** the share of the shot during which both are there, and how long the other takes to leave (s) */
export const splitTime = (d: number) => ({ hold: Math.max(0.9, d * 0.55), go: Math.min(0.55, d * 0.2) });
/** the two halves at one moment, the other scene first; null once the shot's own has the whole screen. `view`, `card`: what the shot shows by itself (page px) */
export function splitAt2(p: Project, s: Shot, local: number, W: number, H: number, view: Rect, card: Rect): { halves: Half[]; line: { x: number; y: number }[]; open: number } | null {
  const m = s.stage?.mix, other = m?.with?.[0];
  if (m?.kind !== 'diagonale' || !other) return null;
  const { hold, go: g } = splitTime(s.duration), e = EASE.push(clamp((local - hold) / g, 0, 1)), come = EASE.push(clamp(local / 0.34, 0, 1));
  if (e >= 1) return null;
  const tall = H > W, near0 = clamp(local / s.duration, 0, 1), page = (q: Piece) => p.pages.find((x) => x.id === q.pageId), own: Piece = pieceOf(s);
  // on a phone one above the other, on a wide screen side by side; the line leans, then runs off the screen
  const mid = tall ? H * 0.5 : W * 0.5, lean = tall ? H * 0.085 : W * 0.09, off = lerp(tall ? H : W, 0, come), c = lerp(mid, -lean * 1.2, e) + off;
  const line = tall ? [{ x: -4, y: c + lean }, { x: W + 4, y: c - lean }] : [{ x: c + lean, y: -4 }, { x: c - lean, y: H + 4 }];
  const first = tall ? [{ x: -4, y: -4 }, { x: W + 4, y: -4 }, line[1], line[0]] : [{ x: -4, y: -4 }, line[0], line[1], { x: -4, y: H + 4 }], second = tall ? [line[0], line[1], { x: W + 4, y: H + 4 }, { x: -4, y: H + 4 }] : [line[0], { x: W + 4, y: -4 }, { x: W + 4, y: H + 4 }, line[1]];
  // a little larger than the screen: no edge of theirs is seen on its sides
  const o = Math.min(W, H) * 0.02, box0 = tall ? { x: -o, y: -o, w: W + o * 2, h: mid + lean + o } : { x: -o, y: -o, w: mid + lean + o, h: H + o * 2 }, box1 = tall ? { x: -o, y: mid - lean, w: W + o * 2, h: H - mid + lean + o } : { x: mid - lean, y: -o, w: W - mid + lean + o, h: H + o * 2 };
  const part = (q: Piece, b: Rect) => { const g2 = page(q); return partOf(q.rect, b.w / b.h, eyeIn(g2, q.rect), g2?.letters, g2?.faces, undefined, g2?.bodies); };
  const k = W / view.w, home = { x: (card.x - view.x) * k, y: (card.y - view.y) * k, w: card.w * k, h: card.h * k }, slow = shrink(part(own, box1), 1 - 0.05 * near0), slide = tall ? { x: 0, y: off } : { x: off, y: 0 };
  const away = -e * (tall ? H : W) * 0.18;
  return {
    line, open: e, halves: [
      { card: { piece: other, view: shrink(part(other, box0), 0.95 + 0.05 * (1 - near0)), box: { ...box0, x: box0.x + (tall ? 0 : away), y: box0.y + (tall ? away : 0) }, rot: 0, dim: 0 }, clip: first },
      { card: { piece: own, view: between(slow, card, e), box: between({ ...box1, x: box1.x + slide.x, y: box1.y + slide.y }, home, e), rot: 0, dim: 0 }, clip: second },
    ],
  };
}

/** seconds: the two panels of a duel meet; a heavy panel falls; the camera goes from one panel to the next without a cut */
export const CLASH = 0.24, HEAVY = 0.62, TRAVEL = 0.62;
/** when each panel of a burst comes on screen (s): shorter and shorter, the last one keeps the rest of the shot */
export function burstCuts(n: number, d: number): number[] {
  const all = Math.min(1.15, d * 0.55), step = Array.from({ length: n - 1 }, (_, k) => 1.5 - (0.9 * k) / Math.max(1, n - 2)), sum = step.reduce((a, b) => a + b, 0) || 1, out = [0];
  for (const w of step) out.push(+(out[out.length - 1] + (w / sum) * all).toFixed(3));
  return out;
}
/** where the panels of a scene without a cut hang (screen px from the first): each on the side where the page puts it */
function trail(l: Piece[], W: number, H: number): { x: number; y: number; rot: number }[] {
  const out = [{ x: 0, y: 0, rot: 0 }];
  for (let k = 1; k < l.length; k++) {
    const a = l[k - 1], b = l[k], [x, y] = a.pageId === b.pageId ? wayTo(a.rect, b.rect) : [k % 2 ? 1 : 0, k % 2 ? 0 : 1], p = out[k - 1];
    out.push({ x: p.x + x * W * 0.98, y: p.y + y * H * (H > W ? 0.64 : 0.94), rot: k % 2 ? 1.6 : -1.2 });
  }
  return out;
}

/** the lowest point of a board once everyone is there (screen px): the words go under it and never move between its shots */
export function boardFloor(p: Project, s: Shot, W: number, H: number): number {
  const m = s.stage?.mix, l = m?.kind === 'pile' ? pileBoxes(piecesOf(p, s).map((q) => q.rect), W, H) : boardAt(p, s, s.duration, W, H);
  return Math.max(0, ...l.map(({ box: b, rot }) => b.y + b.h + (b.w / 2) * Math.abs(Math.sin((rot * Math.PI) / 180))));
}

/** when a card lands in its shot (s), for the sound of paper laid down; null when nothing arrives */
export function landsAt(s: Shot): number | null {
  const m = s.stage?.mix;
  return m?.kind === 'pile' ? (m.heavy ? Math.min(HEAVY, s.duration * 0.8) * 0.46 : Math.min(0.2, s.duration * 0.35)) : m?.kind === 'vote' ? 0.24 : m?.kind === 'duo' && !m.i ? (m.clash ? CLASH : 0.36) : m?.kind === 'detail' ? Math.min(0.6, s.duration * 0.22) + 0.3 : null;
}

/** « mur »: how far the camera is from the wall (1 = on the panel), and where the panels already told hang (screen px, camera on the panel) */
export const WALL_TIME = 1.15;
export function wallZoom(s: Shot, local: number): number {
  if (s.stage?.mix?.kind !== 'mur') return 1;
  const far = 0.33, k = clamp((local - 0.16) / (Math.min(WALL_TIME, s.duration * 0.6) - 0.16), 0, 1);
  // the same speed to the eye from afar and from near
  return Math.exp(Math.log(far) * (1 - EASE.push(k)));
}
export function wallCards(p: Project, s: Shot, W: number, H: number): Card[] {
  if (s.stage?.mix?.kind !== 'mur') return [];
  const tall = H > W, X = W * 1.02, Y = H * (tall ? 0.8 : 1.02), cells: [number, number][] = [];
  for (let c = tall ? -1 : -2; c <= (tall ? 1 : 2); c++) for (let r = tall ? -2 : -1; r <= (tall ? 2 : 1); r++) if (c || r) cells.push([c, r]);
  // the latest hang the closest
  cells.sort((a, b) => Math.hypot(a[0] * X, a[1] * Y) - Math.hypot(b[0] * X, b[1] * Y) || a[1] - b[1] || a[0] - b[0]);
  return (s.stage.mix.with ?? []).slice(0, cells.length).map((piece, i): Card => {
    const [c, r] = cells[i], { w, h } = shapeIn(piece.rect, W * 0.86, H * (tall ? 0.6 : 0.84)), box = { x: W / 2 + c * X - w / 2, y: H / 2 + r * Y - h / 2, w, h }, g = p.pages.find((q) => q.id === piece.pageId);
    return { piece, view: partOf(piece.rect, w / h, eyeIn(g, piece.rect), g?.letters, g?.faces, undefined, g?.bodies), box, rot: ((i * 37) % 5) - 2, dim: 0.3 };
  });
}

/* ------------------------------------------------------------ the choice */

const plain = (t: string) => ` ${t.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/œ/g, 'oe').replace(/[’']/g, ' ').replace(/[^a-z0-9? ]+/g, ' ').replace(/\s+/g, ' ')} `;
const ANSWER = / (repond\w*|replique\w*|retorque\w*|refuse\w*|dit non|n a jamais|answers?|replies|refuses?|said no|says no) /;
const ASK = /( (demande\w*|dit|lance|rappelle\w*|propose\w*|menace\w*|promis|supplie\w*|asks?|tells?|says?|offers?) )|\?/;
const FEEL = / (paniqu\w*|peur|colere|triste\w*|larmes?|pleur\w*|sourit|sourire|regard\w*|yeux|visage|choque\w*|fier\w*|seul|seule|jamais|promis|afraid|angry|tears?|cr(y|ies)|smiles?|eyes|face|looks?|never|alone) /;
/** several people: one face alone would be the wrong picture */
const SEVERAL = / (ils|elles|eux|tous|toutes|deux|trois|quatre|cinq|six|(les|des) (\w+ )?(plus|hommes|femmes|gens|autres|jeunes|heros|soldats|gardiens|enfants)|they|them|all|both|two|three|four|five|six|men|women|people|heroes|soldiers) /;
const ELSEWHERE = /^ ?(pendant ce temps|au meme moment|le lendemain|plus tard|ailleurs|ce soir la|des annees|\w+ (ans|jours|mois|heures|annees) (plus tard|apres|avant)|il y a \w+ ans|le probleme|meanwhile|elsewhere|the next day|later|years ago) /;

const FALLS = / (un par un|une par une|les uns apres les autres|tour a tour|tombent|domino\w*|elimin\w*|le plus (fort|puissant|dangereux)|la plus (forte|puissante|dangereuse)|one by one|one after (the other|another)|they fall|strongest|most (powerful|dangerous)) /;
const WALK = / (cherch\w*|parcour\w*|travers\w*|chemin\w*|couloirs?|remont\w*|reven(ons|ir)|jusqu a|on arrive|enfin|search\w*|journey|walks?|through|path|back to|finally) /;
const MEANWHILE = / (pendant ce temps|au meme moment|en meme temps|de son cote|de leur cote|en parallele|tandis que|meanwhile|at the same time|on (his|her|their) side) /;
const VOTE = / (qui (va )?(gagne\w*|l emporte\w*)|qui (est|serait|sera) (vraiment )?(le|la) plus (fort|forte|puissant|puissante)|pour qui (tu )?votes?|ton favori|votre favori|who (would |will )?wins?|who is (the )?stronge\w*|who s (the )?stronge\w*|your favou?rite) /;
/** the voice asks who would win */
export const asksVote = (text: string) => VOTE.test(plain(text));

export interface MixBy {
  /** what the voice says while a shot is on screen */ said: (t: TimedShot) => string;
  says: (text: string) => Set<CaseSay>;
  /** the narrowest view of a page still sharp (page px) */ tight: (pg: Page) => number;
  aspect: number;
  /** the characters named around a shot, the most named first */ heroes?: (s: Shot) => string[];
}
interface Choice { kind: MixKind; at: number; n: number; score: number }
/** seconds between two styles, and before the same one comes back */
export const MIX_GAP = 1.8, MIX_AGAIN = 11;

/** the shot as it was before its style */
export function alone(s: Shot): Shot {
  const m = s.stage?.mix;
  if (!m || !s.stage) return s;
  const { mix: _m, full: _f, way: _w, ...stage } = s.stage, w = m.was;
  return { ...s, path: w.path ?? s.path, transition: w.transition, transitionDur: w.transitionDur, sfx: w.sfx, ...(w.shake !== undefined ? { shake: w.shake } : {}), ...(m.screen ? { relief: w.relief, why: w.why } : {}), stage: { ...stage, ...(w.full ? { full: true as const } : {}), ...(w.way ? { way: w.way } : {}) } };
}
/** the shot in a style; `null` when its panel does not lend itself to it */
export function styled(p: Project, shots: Shot[], n: number, kind: MixKind, by: Pick<MixBy, 'tight' | 'aspect' | 'heroes'>): Shot | null {
  const s = shots[n], pg = p.pages.find((g) => g.id === s.pageId), stage = s.stage;
  if (!pg || !stage?.plain) return null;
  const was: Mix['was'] = { transition: s.transition, transitionDur: s.transitionDur, sfx: s.sfx, ...(stage.full ? { full: true } : {}), ...(stage.way ? { way: stage.way } : {}) };
  // a board makes its own entrance, with its own small sound
  const cut = { transition: 'cut' as Transition, transitionDur: 0, sfx: 'auto' as const }, put = (mix: Omit<Mix, 'was'>): Shot => { const { way: _w, ...st } = stage; return { ...s, ...cut, stage: { ...st, mix: { ...mix, was } } }; };
  const W = 1080, H = W / by.aspect;
  if (kind === 'plein') {
    const path = coverCamera(s.rect, eyeIn(pg, s.rect), { aspect: by.aspect, tight: by.tight(pg), d: s.duration, letters: pg.letters, faces: pg.faces, bodies: pg.bodies });
    if (!path) return null;
    const glide = s.transition === 'glide';
    return { ...s, ...(glide ? cut : {}), path, stage: { ...stage, full: true, mix: { kind, was: { ...was, path: s.path } } } };
  }
  // the panels already told, the latest first, each once
  const told = (most: number): Piece[] => { const l: Piece[] = []; for (let k = n - 1; k >= 0 && l.length < most; k--) { const q = shots[k]; if (q.pageId && q.stage?.plain && !(q.pageId === s.pageId && near(q.rect, s.rect)) && !l.some((x) => x.pageId === q.pageId && near(x.rect, q.rect))) l.push(pieceOf(q)); } return l; };
  if (kind === 'dominos') { const l = told(6); return l.length >= 4 && s.duration >= DOMINO_TIME + 0.4 ? put({ kind, with: l.reverse(), i: l.length }) : null; }
  if (kind === 'couloir') { const l = told(8); return l.length >= 5 && s.duration >= CORRIDOR_TIME + 0.4 ? put({ kind, with: l, i: 0 }) : null; }
  if (kind === 'diagonale') { const l = told(1); return l.length && s.duration >= 2 ? put({ kind, with: l, i: 1 }) : null; }
  if (kind === 'vote') {
    // the two heroes named, each in a panel of his own, else the one before; the later half of the screen is the shot's
    const names = by.heroes?.(s) ?? [], own = names.find((x) => (s.chars ?? []).includes(x)), rival = names.find((x) => x !== own), l = told(40), hero = (q: Piece) => !!faceIn(p.pages.find((g) => g.id === q.pageId), q.rect);
    const other = (rival && l.find((q) => shots.some((x) => x.pageId === q.pageId && near(x.rect, q.rect) && x.chars?.includes(rival) && !(own && x.chars.includes(own))))) || l.find(hero) || l[0];
    return other ? put({ kind, with: [other], i: 1 }) : null;
  }
  if (kind === 'mosaique') { const l = told(90); return l.length >= 8 && s.duration >= 2 && p.pages.some((g) => g.kind === 'cover' || g.kind === 'variant') ? put({ kind, with: l, i: 0 }) : null; }
  if (kind === 'mur') {
    const seen = told(14);
    return seen.length >= 6 && s.duration >= 1.9 ? put({ kind, with: seen, i: 0 }) : null;
  }
  if (kind === 'rafale') {
    // what has been told, the latest first in memory and the oldest first on screen
    const seen = told(6);
    return seen.length >= 4 && s.duration >= 1.7 ? put({ kind, with: seen.reverse(), i: seen.length }) : null;
  }
  const f = faceIn(pg, s.rect);
  if (kind === 'regard') return f && f.w >= 80 && bandView(f, s.rect, W, H).fill >= 0.88 && bandView(f, s.rect, W, H).box.w > W * 0.8 ? put({ kind }) : null;
  if (kind === 'detail') {
    if (!f || s.rect.w / s.rect.h < 1.9 || f.h < s.rect.h * 0.24 || s.duration < 1.9) return null;
    const D = detailBoxes(f, s.rect, W, H);
    return D.box.w / D.view.w > (D.strip.w / s.rect.w) * 1.5 && D.box.w / D.view.w < DEEP * 1.12 ? put({ kind }) : null;
  }
  return null;
}
/** the same board over several shots: each has its own panel in its place */
export function together(shots: Shot[], n: number, len: number, kind: Together): Shot[] {
  const l = shots.slice(n, n + len), pieces = l.map(pieceOf);
  return l.map((s, i): Shot => {
    const { way, full, ...st } = s.stage!, was: Mix['was'] = { transition: s.transition, transitionDur: s.transitionDur, sfx: s.sfx, ...(full ? { full } : {}), ...(way ? { way } : {}) };
    return { ...s, transition: 'cut', transitionDur: 0, sfx: 'auto', stage: { ...st, mix: { kind, with: pieces.filter((_, k) => k !== i), i, was, ...(kind === 'pile' && len <= 4 && l.every((q) => q.duration >= 0.75) ? { heavy: true as const } : {}) } } };
  });
}

/** the styles of the whole edit; what was chosen by hand stays */
export function mixStyles(p: Project, timed: TimedShot[], by: MixBy): Shot[] {
  const shots = p.shots.map((s) => (s.stage?.mix && !s.stage.mix.own ? alone(s) : s)), T = timed.length, total = timed[T - 1]?.end ?? 0;
  const said = timed.map(by.said), says = said.map(by.says), text = said.map(plain), page = (s: Shot) => p.pages.find((g) => g.id === s.pageId);
  // a strong moment set by hand is not covered by a style: the two would fight on the same panel
  const chosen = (s: Shot) => !!s.stage?.moment?.own && (!!s.stage.moment.kind || isBreaking(s.transition));
  const free = (i: number) => { const s = shots[i]; return !!s?.pageId && !!s.stage?.plain && !s.stage.full && !s.stage.mix && !chosen(s) && !(s.match?.heard && !s.match.heard.off) && !s.point?.length && !!s.path?.length && !s.diagram && i > 0 && i < T - 1 && timed[i].start > 2; };
  const other = (a: Shot, b: Shot) => a.pageId !== b.pageId || !near(a.rect, b.rect), taste = (k: string) => (hashSeed(`${p.id}${k}`) % 1000) / 1000;
  const list: Choice[] = [], add = (kind: MixKind, at: number, n: number, score: number) => list.push({ kind, at, n, score: score + 0.5 * taste(`${kind}${at}`) });
  for (let i = 1; i < T - 1; i++) {
    if (!free(i)) continue;
    const s = shots[i], d = timed[i].end - timed[i].start, k = says[i];
    // quick panels in a row
    let n = 1;
    while (n < 5 && free(i + n) && timed[i + n].end - timed[i + n].start <= 1.5 && shots.slice(i, i + n).every((q) => other(q, shots[i + n]))) n++;
    if (d <= 1.5 && n >= 3 && !(free(i - 1) && timed[i - 1].end - timed[i - 1].start <= 1.5 && n === 5)) {
      // the same kind of drawing makes the best stack
      const l = shots.slice(i, i + n), same = l.every((q) => q.pageId === s.pageId && Math.abs(Math.log((q.rect.w * s.rect.h) / (q.rect.h * s.rect.w))) < 0.25);
      add('pile', i, n, 3 + (same ? 1 : 0) + n * 0.1);
    }
    // one speaks, the other answers
    if (i + 2 < T && free(i + 1) && other(s, shots[i + 1])) {
      const e = timed[i + 1].end - timed[i + 1].start, faces = [s, shots[i + 1]].filter((q) => faceIn(page(q), q.rect)).length;
      if (d >= 1.1 && e >= 1.1 && d + e <= 9.5) {
        if (ANSWER.test(text[i + 1]) && (ASK.test(text[i]) || ASK.test(text[i - 1]) || faces)) add('duo', i, 2, 2.5 + faces * 0.25);
        else if (faces === 2 && says[i + 1].has('oppose')) add('duo', i, 2, 1.3);
      }
    }
    const can = (kind: MixKind) => !!styled({ ...p, shots }, shots, i, kind, by);
    if ((ELSEWHERE.test(text[i]) || (timed[i - 1].end - timed[i - 1].start < 1.2 && ELSEWHERE.test(text[i - 1]))) && can('mur')) add('mur', i, 1, 3);
    const many = SEVERAL.test(text[i]);
    if (d >= 1 && d <= 3.4 && !many && can('regard')) add('regard', i, 1, 1 + (FEEL.test(text[i]) ? 1 : 0) + (k.has('look') || k.has('shock') ? 0.5 : 0));
    if (!many && can('detail')) add('detail', i, 1, 1.35 + (k.has('look') ? 0.3 : 0));
    if (d >= DOMINO_TIME + 0.4 && FALLS.test(text[i]) && can('dominos')) add('dominos', i, 1, 2.8);
    if (d >= CORRIDOR_TIME + 0.4 && (WALK.test(text[i]) || k.has('reveal')) && can('couloir')) add('couloir', i, 1, WALK.test(text[i]) ? 2.4 : 1.5);
    if (d >= 2 && MEANWHILE.test(text[i]) && can('diagonale')) add('diagonale', i, 1, 4);
    if (d >= 1.7 && asksCrowd(text[i]) && can('rafale')) add('rafale', i, 1, 2.6);
    if (d >= 1.8 && can('plein')) add('plein', i, 1, 1.1 + (k.has('place') ? 0.5 : 0) + (k.has('reveal') ? 0.7 : 0));
  }
  // a scene told in one breath: four to six panels of a quiet passage, once in a while
  for (let i = 1; i < T - 4; i++) {
    let n = 0, d = 0;
    while (n < 6 && free(i + n) && d < 16) { const e = timed[i + n].end - timed[i + n].start; if (e < 1.3 || e > 5 || shots[i + n].sfx === 'impact' || (n && (!other(shots[i + n - 1], shots[i + n]) || ELSEWHERE.test(text[i + n])))) break; d += e; n++; }
    if (n >= 4 && d >= 8) add('suite', i, n, 1.7 + (n === 5 ? 0.3 : 0) + (shots.slice(i, i + n).every((q) => q.pageId === shots[i].pageId) ? 0.4 : 0));
  }
  // two that may be the last shot of the video: the question put to the ones who watch, the panels that make the cover
  const lone = (i: number) => { const s = shots[i]; return !!s?.pageId && !!s.stage?.plain && !s.stage.mix && !s.diagram && !!s.path?.length && !(s.match?.heard && !s.match.heard.off) && timed[i].start > 4; }, ask = timed.findLastIndex((_, i) => lone(i) && VOTE.test(text[i]));
  if (ask > 0 && !p.aroll && styled({ ...p, shots }, shots, ask, 'vote', by)) add('vote', ask, 1, 4);
  if (T > 12 && ask !== T - 1 && lone(T - 1) && timed[T - 1].end - timed[T - 1].start >= 2.4 && styled({ ...p, shots }, shots, T - 1, 'mosaique', by)?.stage!.mix!.with!.length! >= 11) add('mosaique', T - 1, 1, 2.6);
  const kept: Choice[] = [], end = (c: Choice) => timed[c.at + c.n - 1].end, start = (c: Choice) => timed[c.at].start;
    // the same drawing never gets the same style twice
  const again = (c: Choice, q: Choice) => q.kind === c.kind && q.n === 1 && c.n === 1 && c.kind !== 'mur' && !other(shots[c.at], shots[q.at]);
  const fits = (c: Choice) => kept.every((q) => { if (again(c, q)) return false; const gap = Math.max(start(c) - end(q), start(q) - end(c)); return gap >= MIX_GAP && (Math.max(c.at - q.at - q.n, q.at - c.at - c.n) >= 1) && (q.kind !== c.kind || gap >= (c.kind === 'suite' || c.kind === 'dominos' || c.kind === 'couloir' ? 55 : c.kind === 'mur' || c.kind === 'rafale' ? 28 : MIX_AGAIN)); });
  while (list.length) {
    // what has been seen a lot waits for its turn
    const used = (c: Choice) => kept.filter((q) => q.kind === c.kind).length, worth = (c: Choice) => c.score - 0.55 * used(c);
    const c = list.reduce((a, b) => (worth(b) > worth(a) + 1e-9 ? b : a));
    list.splice(list.indexOf(c), 1);
    if (fits(c) && kept.reduce((t, q) => t + end(q) - start(q), end(c) - start(c)) <= total * 0.5) kept.push(c);
  }
  for (const c of kept.sort((a, b) => a.at - b.at)) {
    if (isTogether(c.kind)) shots.splice(c.at, c.n, ...together(shots, c.at, c.n, c.kind));
    else { const s = styled({ ...p, shots }, shots, c.at, c.kind, by); if (!s) continue; const t = MIX_WHY[c.kind]; shots[c.at] = t ? { ...s, why: s.why && !s.why.includes(t) ? `${s.why} · ${t}` : s.why ?? t } : s; }
    // the panel after a board does not grow out of it
    const after = shots[c.at + c.n];
    if (after?.transition === 'glide' && !after.stage?.mix) shots[c.at + c.n] = { ...after, transition: 'cut', transitionDur: 0 };
  }
  return shots;
}
