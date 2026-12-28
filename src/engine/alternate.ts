/**
 * A STORY TOLD SIMPLY — one panel in its frame on the channel's ground, the next one on the whole screen, and so on.
 *
 * Nothing is laid over the drawing and nothing plays with it (no board, no badge, no count): what is spectacular is the
 * drawing itself, large, and the camera that crosses it. A panel already on screen in its frame opens until it fills
 * the picture. Which one is large is decided for the whole video at once: the strongest instants first, and never the
 * same way of showing for long. Pure functions: the same edit always gives the same choice.
 */
import type { Page, Project, Rect, Shot, Transition } from '../types';
import { partOf, plainLift, type CaseLook, type CaseSay } from './cases';
import { evalPath, type CamKey, type View } from './camerapath';
import { alone, type MixBy } from './mix';
import { heroFocus, lookedAt } from './pageFaces';
import { subjectOf } from './subject';
import type { TimedShot } from './timeline';

const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v)), r1 = (v: number) => Math.round(v * 10) / 10;
const near = (a: Rect, b: Rect) => Math.abs(a.x - b.x) + Math.abs(a.y - b.y) + Math.abs(a.w - b.w) + Math.abs(a.h - b.h) < 24;

/** a story is told simply unless asked otherwise; the other videos keep every effect */
export const simplyTold = (p: Project): boolean => (p.effects ? p.effects === 'simple' : !p.moments && subjectOf(p) === 'recit');

/** what the edit shows now: one made with every effect says so until it is made again */
export const looksSimple = (p: Project): boolean => simplyTold(p) && (!!p.effects || !p.shots.some((s) => { const x = s.stage?.mix, m = s.stage?.moment; return (!!x && !x.own && !x.screen) || (!!m?.kind && m.kind !== 'grand' && !m.gentle && !m.own); }));

/** seconds a framed panel takes to open to the whole screen */
export const OPENING = 0.5;
/** the most of a frame the camera crosses in one second: large enough to be felt, slow enough to be looked at */
const PACE = 0.24;
/** how much closer than the framed panels it may go: the picture moves, a little softness is not seen */
export const SOFT = 0.84;
/** the least of a panel the whole screen must show, all along the shot and at any instant: under it, the drawing is lost for one character and the panel stays in its frame */
export const SEEN = 0.62, AT_ONCE = 0.5;

type Pt = { x: number; y: number };
const inPoly = (p: Pt, poly: Pt[]) => { let on = false; for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) { const a = poly[i], b = poly[j]; if (a.y > p.y !== b.y > p.y && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x) on = !on; } return on; };
/**
 * The part of a panel that can fill the screen with nothing else in it: a slanted panel is taken inside its slanted
 * sides, one that carries another panel in a corner is taken beside it.
 */
export function clearPart(r: Rect, aspect: number, shape?: Pt[], panels: Rect[] = []): Rect {
  const most = (q: Rect) => Math.min(q.w, q.h * aspect) + 0.12 * Math.sqrt(q.w * q.h), best = (l: Rect[], or: Rect) => l.reduce((a, q) => (most(q) > most(a) + 1e-6 ? q : a), or);
  if (shape && shape.length > 3) {
    const N = 14, l: Rect[] = [], e = Math.min(r.w, r.h) * 0.006, ok = (x: number, y: number) => inPoly({ x, y }, shape);
    for (let a = 0; a < N; a++) for (let b = a + 4; b <= N; b++) for (let c = 0; c < N; c++) for (let d = N; d >= c + 4; d--) {
      const x0 = r.x + (r.w * a) / N, x1 = r.x + (r.w * b) / N, y0 = r.y + (r.h * c) / N, y1 = r.y + (r.h * d) / N;
      if (ok(x0 + e, y0 + e) && ok(x1 - e, y0 + e) && ok(x0 + e, y1 - e) && ok(x1 - e, y1 - e)) { l.push({ x: x0, y: y0, w: x1 - x0, h: y1 - y0 }); break; }
    }
    return l.length ? best(l, l[0]) : r;
  }
  // the line around a panel, and the paper just beyond it, stay out of the picture
  const thin = Math.min(r.w, r.h) * 0.018;
  let left: Rect = { x: r.x + thin, y: r.y + thin, w: r.w - thin * 2, h: r.h - thin * 2 };
  for (const q of panels) {
    const w = Math.min(q.x + q.w, left.x + left.w) - Math.max(q.x, left.x), h = Math.min(q.y + q.h, left.y + left.h) - Math.max(q.y, left.y);
    if (near(q, r) || q.w * q.h > r.w * r.h * 0.6 || w < r.w * 0.06 || h < r.h * 0.06) continue;
    const m = Math.min(r.w, r.h) * 0.015, x1 = left.x + left.w, y1 = left.y + left.h;
    left = best([{ ...left, w: q.x - m - left.x }, { ...left, x: q.x + q.w + m, w: x1 - q.x - q.w - m }, { ...left, h: q.y - m - left.y }, { ...left, y: q.y + q.h + m, h: y1 - q.y - q.h - m }].filter((z) => z.w > 8 && z.h > 8), { ...left, w: 1, h: 1 });
  }
  return left;
}

export interface ScreenLook extends CaseLook { /** the surface of the whole panel, when only a part of it may fill the screen (page px²) */ whole?: number; /** where the camera already is (the same panel, seen just before) */ from?: View; /** the panel was already on the whole screen */ stays?: boolean; /** a blow: the camera jumps closer at once */ hit?: boolean; /** starts on what matters and shows the rest */ back?: boolean; /** nearly still: what is written in the drawing keeps its place */ calm?: boolean; /** what the one it aims at looks at (engine/gaze, page px): it goes there from the face */ toward?: { x: number; y: number }; /** wanted large even when the screen holds only a part of it */ anyway?: boolean }
/** the camera of a panel on the whole screen; `null` when the drawing would be blurred or lose what it tells */
export function screenCamera(r: Rect, eye: { x: number; y: number }, o: ScreenLook): CamKey[] | null {
  const A = o.aspect, vw = Math.min(r.w, r.h * A), vh = vw / A, tight = o.tight * SOFT;
  if (vw < tight) return null;
  const mid = (q: Rect, w: number): View => ({ cx: r1(q.x + q.w / 2), cy: r1(q.y + q.h / 2), vw: r1(w) });
  const inX = (c: number, w: number) => clamp(c, r.x + w / 2, r.x + r.w - w / 2), inY = (c: number, w: number) => clamp(c, r.y + w / A / 2, r.y + r.h - w / A / 2);
  const roomX = r.w - vw, roomY = r.h - vh, opens = !!o.from && !o.stays, move = Math.max(0.3, o.d - (opens ? OPENING : 0));
  // a face is never cut by the closing in: the nearest view holds the one looked at
  const face = (o.faces ?? []).filter((f) => f.x + f.w / 2 > r.x && f.x + f.w / 2 < r.x + r.w && f.y + f.h / 2 > r.y && f.y + f.h / 2 < r.y + r.h).sort((a, b) => b.w * b.h - a.w * a.h)[0];
  const part = (w: number): View => {
    const v = mid(partOf(r, A, eye, o.letters, o.faces, w, o.bodies), w), h = w / A;
    // air over a head
    return face && v.cy - h / 2 > face.y - face.h * 0.5 && v.cy + h / 2 > face.y ? { ...v, cy: r1(Math.max(r.y, face.y - face.h * 0.5) + h / 2) } : v;
  };
  const least = Math.min(vw, Math.max(tight, face ? Math.max(face.w * 1.35, face.h * 1.35 * A) : 0));
  const close = (k: number) => Math.max(least, vw * (1 - k * Math.min(1, 0.4 + move / 3.5)));
  const share = (vw * vh) / (r.w * r.h), wide = part(vw), long = (roomX > vw * 0.35 || roomY > vh * 0.35) && !(o.hit && share > 0.55);
  let a: View, b: View, follow: { from: View; to: View } | null = null;
  if (long) {
    // across the drawing, towards what matters: it is seen in full, one part after the other
    b = part(close(vw > o.tight * 1.4 ? 0.07 : 0.05));
    const go = PACE * move, x = Math.min(roomX, vw * go), y = Math.min(roomY, vh * go * 0.8), dx = eye.x > 0.5 ? -1 : 1, dy = eye.y > 0.5 ? -1 : 1;
    // the side that has the more room beyond what matters is crossed
    const far = (c: number, d: number, n: number, put: (c: number, w: number) => number) => { const p = put(c + d * n, vw), q = put(c - d * n, vw); return Math.abs(p - c) >= Math.abs(q - c) * 0.6 ? p : q; };
    // someone looks at something: from the face to what it sees, when the shot is long enough to reach it
    const m = part(vw), goal = o.toward ? inX(o.toward.x, vw) - m.cx : 0, step = Math.sign(goal) * Math.min(Math.abs(goal), vw * go);
    if (o.toward && !o.hit && Math.abs(step) > vw * 0.25 && Math.abs(o.toward.x - m.cx - step) < vw * 0.45) follow = { from: m, to: { cx: r1(m.cx + step), cy: m.cy, vw: r1(Math.max(least, vw * 0.97)) } };
    a = { cx: r1(roomX > vw * 0.12 ? far(b.cx, dx, x, inX) : inX(b.cx, vw)), cy: r1(roomY > vh * 0.12 ? far(b.cy, dy, y, inY) : inY(b.cy, vw)), vw: r1(vw) };
  } else { a = wide; b = part(close(0.1)); }
  if (follow) { a = follow.from; b = follow.to; }
  else if (o.back && !opens && !(o.hit && !long)) [a, b] = [b, a];
  if (o.calm) { a = wide; b = part(Math.max(least, vw * 0.94)); }
  // what is never seen: too much of the panel, and the shot told only a corner of it
  const w = Math.max(a.vw, b.vw), seen = ((Math.abs(a.cx - b.cx) + w) * (Math.abs(a.cy - b.cy) + w / A)) / Math.max(r.w * r.h, (o.whole ?? 0) * 0.94);
  if (!o.stays && !o.anyway && (Math.min(1, seen) < SEEN || (vw * vh) / Math.max(r.w * r.h, (o.whole ?? 0) * 0.94) < AT_ONCE)) return null;
  // nor words cut on both sides from the first picture to the last: a balloon wider than the screen, in the view, keeps its panel framed
  const inView = (l: Rect) => [a, b].some((v) => l.x < v.cx && l.x + l.w > v.cx && Math.min(l.y + l.h, v.cy + v.vw / A / 2) - Math.max(l.y, v.cy - v.vw / A / 2) > l.h * 0.5);
  if (!o.stays && !o.anyway && (o.letters ?? []).some((l) => l.w > w && l.w < r.w * 1.1 && l.x + l.w / 2 > r.x && l.x + l.w / 2 < r.x + r.w && l.y + l.h / 2 > r.y && l.y + l.h / 2 < r.y + r.h && inView(l))) return null;
  const key = (t: number, v: View, ease: CamKey['ease'] = 'smooth'): CamKey => ({ t: Math.round(t * 1000) / 1000, cx: v.cx, cy: v.cy, vw: v.vw, ease, straight: true });
  // it goes on the way it was going; as near as it may, it comes back slowly
  if (o.stays && o.from) return [key(0, o.from), key(1, o.from.vw > least * 1.1 ? part(Math.max(least, o.from.vw * 0.95)) : wide)];
  if (opens) return [key(0, o.from!), key(Math.min(0.6, OPENING / o.d), a, 'out'), key(1, b)];
  // the blow: the camera is thrown at the drawing, then goes on slowly
  if (o.hit && !long) { const c = part(close(0.08)); return [key(0, a, 'out'), key(Math.min(0.4, 0.22 / o.d), c, 'out'), key(1, b)]; }
  return [key(0, a, long ? 'smooth' : 'out'), key(1, b)];
}

/** the same camera, thrown at the drawing `at` seconds into the shot instead of at once: until then it barely moves */
export function thrownAt(path: CamKey[], at: number, d: number): CamKey[] {
  if (path.length !== 3 || at <= 0 || at + 0.25 > d) return path;
  const [a, c, b] = path, r3 = (v: number) => Math.round(v * 1000) / 1000;
  return [{ ...a, ease: 'smooth' }, { ...a, t: r3(at / d), vw: r1(a.vw * 0.985), ease: 'out' }, { ...c, t: r3((at + 0.18) / d) }, b];
}

/** a whole page on the screen, then the camera thrown `at` seconds in at the panel `to`: the one who speaks and what is said */
export function pageCamera(r: Rect, to: Rect, o: ScreenLook & { at: number }): CamKey[] {
  const A = o.aspect, vw = Math.min(r.w, r.h * A), cen = (q: Rect) => ({ x: q.x + q.w / 2, y: q.y + q.h / 2 }), own = (q: Rect) => { const m = cen(q); return m.x > to.x && m.x < to.x + to.w && m.y > to.y && m.y < to.y + to.h; };
  const said = (o.letters ?? []).filter(own), far = (f: Rect) => (said.length ? Math.min(...said.map((q) => Math.hypot(cen(q).x - cen(f).x, cen(q).y - cen(f).y))) : -f.w * f.h), who = (o.faces ?? []).filter(own).sort((a, b) => far(a) - far(b))[0];
  const all = who ? [...said, who] : [to], x0 = Math.min(...all.map((q) => q.x)), y0 = Math.min(...all.map((q) => q.y)), u: Rect = { x: x0, y: y0, w: Math.max(...all.map((q) => q.x + q.w)) - x0, h: Math.max(...all.map((q) => q.y + q.h)) - y0 }, pad = Math.min(to.w, to.h) * 0.12;
  const least = Math.min(vw, o.tight * SOFT), near = clamp(Math.max(u.w + pad * 2, (u.h + pad * 2) * A), least, Math.max(least, vw * 0.7));
  const view = (w: number, q: Rect, t: number, ease: CamKey['ease']): CamKey => ({ t, cx: r1(clamp(cen(q).x, r.x + w / 2, r.x + r.w - w / 2)), cy: r1(clamp(cen(q).y, r.y + w / A / 2, r.y + r.h - w / A / 2)), vw: r1(w), ease, straight: true });
  // a strip in an upright frame stands low in it: the dark above it is for the words
  const low = (w: number): Rect => (to.h < (w / A) * 0.6 ? { ...u, y: Math.min(u.y, cen(to).y - (w / A) * 0.14 - u.h / 2) } : u);
  const end = Math.max(least, near * 0.9);
  return thrownAt([view(vw, { ...r, y: to.y, h: to.h }, 0, 'out'), view(near, low(near), Math.min(0.4, 0.22 / o.d), 'out'), view(end, low(end), 1, 'smooth')], o.at, o.d);
}

const WHY = { opens: 'la case s’ouvre en plein écran', stays: 'toujours en plein écran', large: 'en plein écran, pour alterner avec les cases encadrées' };
const FORCED = -1e6;

/** the camera an automatic choice gave, to know it again */
export const signed = (k: CamKey[]) => k.map((q) => [q.t, q.cx, q.cy, q.vw].join(' ')).join('|');
/** a panel put on the whole screen by the alternation; not one the user chose, nor one whose camera the user moved since */
export const ruled = (s: Shot): boolean => { const m = s.stage?.mix; return !!m?.screen && !m.own && !!s.path && m.cam === signed(s.path); };
/** a large panel whose camera the user moved: it stays so, in the shape of video it was made for */
export const handled = (s: Shot): boolean => !!s.stage?.mix?.screen && !s.stage.mix.own && !ruled(s);
/** a shot as it was before the panels alternated; `all`: even one whose camera the user moved */
export function unruled(s0: Shot, all?: boolean): Shot {
  const m = s0.stage?.mix, s = m && !m.own && (all || !m.screen || ruled(s0)) ? alone(s0) : s0, was = s.stage?.came;
  if (!was) return s;
  const { came: _c, ...stage } = s.stage!;
  return { ...s, ...(s.transition === 'cut' ? was : {}), stage };
}
/** the panels in their frame and those on the whole screen, one after the other; what was chosen by hand stays; `kept`: shots that must stay in their frame */
export const gazeOf = (r: Rect, g: Page, aspect: number) => { const l = lookedAt(r, g, Math.min(r.w, r.h * aspect)); return l ? { x: r.x + l.x * r.w, y: r.y + l.y * r.h } : undefined; };
export function alternate(p: Project, timed: TimedShot[], by: Pick<MixBy, 'said' | 'says' | 'tight' | 'aspect'>, kept?: ReadonlySet<string>): Shot[] {
  const shots = p.shots.map((s) => unruled(s)), T = timed.length, pages = new Map(p.pages.map((g) => [g.id, g]));
  if (!T) return shots;
  const pageOf = (s: Shot): Page | undefined => pages.get(s.pageId ?? ''), same = (i: number) => i > 0 && !!shots[i].pageId && shots[i].pageId === shots[i - 1].pageId && near(shots[i].rect, shots[i - 1].rect);
  const plain = (i: number) => !!shots[i]?.pageId && !!shots[i].stage?.plain && !!shots[i].path?.length && !shots[i].diagram;
  const free = (i: number) => { const s = shots[i], m = s?.stage?.moment; return plain(i) && !s.stage!.mix && !(m?.own && m.kind) && !(s.match?.heard && !s.match.heard.off) && !s.point?.length; };
  const look = (i: number, more: Partial<ScreenLook> = {}): ScreenLook => { const g = pageOf(shots[i])!; return { aspect: by.aspect, tight: by.tight(g), whole: shots[i].rect.w * shots[i].rect.h, d: shots[i].duration, letters: g.letters, faces: g.faces, bodies: g.bodies, toward: gazeOf(area[i], g, by.aspect), hit: shots[i].sfx === 'impact', back: shots[i].stage!.treat === 'open' || shots[i].stage!.treat === 'page', ...more }; };
  const area = shots.map((s, i) => (plain(i) ? clearPart(s.rect, by.aspect, s.shape, pageOf(s)?.panels) : s.rect)), eye = (i: number) => heroFocus(area[i], pageOf(shots[i])) ?? { x: 0.5, y: 0.45 };
  /** what is on screen when a shot ends; a framed panel sits a little high, over its words */
  const seenAt = (i: number): View => { const v = evalPath(shots[i].path!, 1), h = v.vw / by.aspect, m = shots[i].stage?.mix; return m?.screen || by.aspect >= 1 ? v : { ...v, cy: r1(v.cy + h * plainLift(shots[i].rect.h / h)) }; };
  // seen in its frame just before: it opens from there
  const openly = (i: number): ScreenLook => look(i, same(i) && shots[i - 1].path?.length ? { from: seenAt(i - 1) } : {});
  const says = timed.map((t): Set<CaseSay> => by.says(by.said(t)));
  /** how much a panel gains by being large, and by staying whole in its frame */
  const large = shots.map((s, i): number => {
    // read with the voice, balloon by balloon: already on the whole screen in its own way
    if (s.stage?.full && !free(i)) return -FORCED;
    if (!free(i) || kept?.has(s.id) || s.duration < 0.95 || !screenCamera(area[i], eye(i), openly(i))) return FORCED;
    // a blow is worth breaking the turn of the others for
    const g = pageOf(s)!, k = says[i], share = (area[i].w * area[i].h) / Math.max(1, g.width * g.height);
    return 1 + (s.sfx === 'impact' ? 3 : 0) + (k.has('reveal') ? 0.6 : 0) + (k.has('shock') ? 0.6 : 0) + (k.has('place') ? 0.4 : 0) + clamp(share * 1.4, 0, 0.9) + clamp(Math.min(area[i].w, area[i].h * by.aspect) / by.tight(g) - 1, 0, 1) * 0.3;
  });
  const framed = shots.map((s, i) => (plain(i) ? 1.1 + clamp(s.rect.w / s.rect.h / by.aspect - 2.4, 0, 3) * 0.2 : 1.1));
  // the best whole: `m` 0 framed, 1 large; `n` how many in a row (1, 2, 3 and more)
  type Way = { v: number; back: number };
  const N = 3, id = (m: number, n: number) => m * N + n - 1, table: Way[][] = [];
  for (let i = 0; i < T; i++) {
    const row: Way[] = Array.from({ length: 2 * N }, () => ({ v: -Infinity, back: -1 })), gain = [framed[i], large[i]];
    for (const m of [0, 1]) {
      if (!i) { row[id(m, 1)] = { v: gain[m], back: -1 }; continue; }
      for (const q of [0, 1]) for (let n = 1; n <= N; n++) {
        const was = table[i - 1][id(q, n)]; if (was.v === -Infinity) continue;
        const on = same(i), run = q === m ? Math.min(N, n + 1) : 1;
        // one panel over two shots: it opens; the other way round it would shrink before the eye
        const step = q === m ? (on ? (m ? 0 : -0.4) : -1.1) - (run === N ? 0.9 : 0) : on ? (m ? 0.6 : -4) : 0.4;
        const v = was.v + gain[m] + step, at = row[id(m, run)];
        if (v > at.v + 1e-9) row[id(m, run)] = { v, back: id(q, n) };
      }
    }
    table.push(row);
  }
  const on: boolean[] = Array(T).fill(false);
  for (let i = T - 1, k = table[T - 1].reduce((a, w, j, l) => (w.v > l[a].v + 1e-9 ? j : a), 0); i >= 0; k = table[i][k].back, i--) on[i] = k >= N;
  const times: Shot[] = [];
  for (let i = 0; i < T; i++) {
    const s = shots[i], before = shots[i - 1];
    if (!on[i] || !free(i)) {
      // the panel after a large one does not grow out of it
      if (on[i - 1] && before?.stage?.mix?.screen && s.transition === 'glide' && !same(i) && s.stage && !s.stage.mix) shots[i] = { ...s, transition: 'cut', transitionDur: 0, stage: { ...s.stage!, came: { transition: s.transition, transitionDur: s.transitionDur } } };
      continue;
    }
    const follows = same(i) && !!before.path?.length, stays = follows && on[i - 1] && (!!before.stage?.mix?.screen || !!before.stage?.full), opens = follows && !stays && !before.stage?.mix;
    // the same drawing seen large again is crossed the other way
    const from = stays || opens ? seenAt(i - 1) : undefined, first = look(i), again = times.filter((q) => q.pageId === s.pageId && near(q.rect, s.rect)).length % 2 === 1;
    const path = screenCamera(area[i], eye(i), { ...first, from, stays, back: !!first.back !== again });
    if (!path) continue;
    if (!stays) times.push(s);
    const { way, full, ...stage } = s.stage!, why = stays ? WHY.stays : opens ? WHY.opens : WHY.large, hit = s.sfx === 'impact';
    // a webtoon goes on scrolling, whatever the size of its panels
    const scrolls = !!pageOf(s)?.strip && s.transition === 'slide' && !stays && !opens && !hit;
    shots[i] = {
      ...s, path, ...(scrolls ? {} : { transition: 'cut' as Transition, transitionDur: 0 }), ...(opens && s.sfx === 'none' ? { sfx: 'auto' as const } : {}), relief: undefined, why: s.why ? `${s.why} · ${why}` : why,
      stage: { ...stage, ...(scrolls && way ? { way } : {}), full: true, mix: { kind: 'plein', screen: stays ? 'stays' : opens ? 'opens' : 'large', cam: signed(path), was: { path: s.path, transition: s.transition, transitionDur: s.transitionDur, sfx: s.sfx, shake: s.shake, ...(s.why ? { why: s.why } : {}), ...(s.relief !== undefined ? { relief: s.relief } : {}), ...(full ? { full } : {}), ...(way ? { way } : {}) } } },
      ...(hit ? { shake: Math.max(s.shake, 0.3) } : {}),
    };
  }
  return shots;
}

/** what goes on from a panel that now holds still starts where it is */
export function goesOn(s: Shot, before: Shot): Shot {
  const a = evalPath(before.path!, 1), path: CamKey[] = [{ t: 0, ...a, ease: 'smooth' }, { t: 1, ...a, vw: r1(a.vw * 0.97), ease: 'smooth' }];
  return { ...s, path, stage: { ...s.stage!, mix: { ...s.stage!.mix!, cam: signed(path) } } };
}
/** one panel of the alternation nearly still, so that what is written in it keeps away from the words; `null`: it goes back to its frame */
export function calmer(p: Project, id: string, by: Pick<MixBy, 'tight' | 'aspect'>): Shot | null {
  const s = p.shots.find((q) => q.id === id), g = s && p.pages.find((q) => q.id === s.pageId), m = s?.stage?.mix;
  if (!s || !g || !m?.screen || m.screen === 'stays' || m.calm) return null;
  const q = clearPart(s.rect, by.aspect, s.shape, g.panels), from = m.screen === 'opens' ? evalPath(s.path!, 0) : undefined;
  const path = screenCamera(q, heroFocus(q, g) ?? { x: 0.5, y: 0.45 }, { aspect: by.aspect, tight: by.tight(g), d: s.duration, letters: g.letters, faces: g.faces, bodies: g.bodies, from, calm: true });
  return path && { ...s, path, relief: undefined, stage: { ...s.stage!, mix: { ...m, cam: signed(path), calm: true } } };
}
