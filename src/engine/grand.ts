/**
 * THE GREAT MOMENT — every twenty-five seconds or so in a short video, on the words that ask for it: the panel waits in its frame while a light rises
 * in it, opens to the whole screen on the very word, and one single thing happens there: it blows up, a blow lands,
 * someone arrives in the light, or the camera draws back from a face to everything around it. All the rest of the edit
 * stays as it is told, panel after panel. The drawing is only moved, lit and cut into pieces (gl/grand.glsl); nothing is
 * drawn that the artist did not draw. Pure: the choice from the words of the voice, the camera, and what is seen at an
 * instant. The panel itself is the living one of engine/alive.
 */
import type { Page, Project, Rect, Shot } from '../types';
import { clearPart, goesOn, ruled, SEEN, signed, simplyTold, SOFT } from './alternate';
import { evalPath, type CamKey, type View } from './camerapath';
import { partOf, plainLift } from './cases';
import type { Mix } from './mix';
import { calm, isBreaking, MOMENT_GAP, strongWord, WORDS, wordKey, wordsIn, type Moment, type Said } from './moments';
import { heroFocus } from './pageFaces';
import { hashSeed } from './rng';
import type { TimedShot } from './timeline';

export type GrandAct = 'explose' | 'coup' | 'arrive' | 'final';
export const GRAND_FR: Record<GrandAct, string> = { explose: 'Tout explose', coup: 'Le coup tombe', arrive: 'Il arrive dans la lumière', final: 'La caméra recule et révèle tout' };
/** without the light: the drawing alone moves */
const PLAIN: Record<GrandAct, string> = { explose: 'la case s’ouvre en plein écran et le dessin bouge', coup: 'la case s’ouvre en plein écran sous le choc', arrive: 'la case s’ouvre en plein écran et prend vie', final: 'la caméra recule jusqu’à toute l’image' };
const WHY: Record<GrandAct, string> = { explose: 'la case s’ouvre en plein écran et tout éclate', coup: 'la case s’ouvre en plein écran sous le choc', arrive: 'la case s’ouvre en plein écran, la lumière monte derrière lui', final: 'du visage à toute l’image, dans la lumière' };
/** seconds: the frame opens, the light rises before the word, what is needed after it, the word said too early for the panel to be seen in its frame first */
export const GRAND_TIME = { open: 0.3, build: 1.1, after: 0.8, framed: 0.3, least: 1.2 } as const;

const clamp = (v: number, a = 0, b = 1) => Math.min(b, Math.max(a, v)), r1 = (v: number) => Math.round(v * 10) / 10, r3 = (v: number) => Math.round(v * 1000) / 1000;
const ease = (k: number) => { const q = clamp(k); return q * q * (3 - 2 * q); };

/* ------------------------------------------------------------ what is seen at an instant */

export interface Blast {
  /** seconds since the word, negative before it */ u: number;
  /** the whole picture goes to white for an instant; the camera is thrown at the light; the light itself; its rays, cut by whoever stands in front of it */
  flash: number; push: number; glow: number; rays: number;
  /** all that is far from the light sinks in the dark; the figure is only a shape in front of it */ dark: number; sil: number;
  shake: number; /** how many waves run through the picture, and their strength */ rings: number; ring: number;
  /** 0..1: pieces of the drawing thrown out; sparks */ shards: number; embers: number;
  /** the figure comes forward (share of its size), and what floats is blown away from the light */ near: number; wind: number;
}
interface Act { flash: number; push: number; glow: [number, number]; rays: [number, number]; dark: [number, number]; /** before the word, at the word */ sil: [number, number]; fade: number; shake: number; rings: number; ring: number; shards: number; embers: number; near: number; wind: number }
const ACTS: Record<GrandAct, Act> = {
  explose: { flash: 0.72, push: 1, glow: [1, 0.3], rays: [1, 0.4], dark: [0.62, 0.46], sil: [0.3, 0.86], fade: 1.5, shake: 1, rings: 3, ring: 1, shards: 1, embers: 1, near: 0.055, wind: 2.6 },
  coup: { flash: 0.55, push: 1.25, glow: [0.72, 0.12], rays: [0.6, 0.12], dark: [0.4, 0.22], sil: [0.1, 0.4], fade: 3.6, shake: 0.95, rings: 2, ring: 1.15, shards: 0.42, embers: 0.5, near: 0.075, wind: 1.8 },
  arrive: { flash: 0.3, push: 0.35, glow: [0.86, 0.5], rays: [1, 0.7], dark: [0.5, 0.3], sil: [0.8, 0.8], fade: 1.7, shake: 0.28, rings: 1, ring: 0.42, shards: 0, embers: 0.7, near: 0.05, wind: 1.1 },
  final: { flash: 0.34, push: 0.4, glow: [0.82, 0.5], rays: [0.9, 0.56], dark: [0.3, 0.3], sil: [0.12, 0.34], fade: 2.2, shake: 0.34, rings: 1, ring: 0.6, shards: 0, embers: 1, near: 0.03, wind: 1 },
};
/** pure: `u` seconds after the word (negative before) */
export function blastAt(act: GrandAct, u: number): Blast {
  const a = ACTS[act], on = u >= 0, up = on ? 1 : ease(1 + u / GRAND_TIME.build), rise = up * up, gone = (k: number) => (on ? Math.exp(-u * k) : 0), settle = (from: number, to: number, k: number) => to + (from - to) * Math.exp(-u * k);
  return {
    u,
    // seen by everyone, over before it hides anything
    flash: a.flash * gone(10), push: a.push * gone(5.5),
    glow: on ? settle(a.glow[0], a.glow[1], 1.5) : a.glow[0] * 0.55 * rise, rays: on ? settle(a.rays[0], a.rays[1], 1.1) : a.rays[0] * 0.42 * rise,
    dark: on ? settle(a.dark[0], a.dark[1], 1.2) : a.dark[0] * up, sil: on ? a.sil[1] * Math.exp(-u * a.fade) : a.sil[0] * up,
    shake: a.shake * gone(2.7) + (on ? 0 : 0.05 * a.shake * rise), rings: on ? a.rings : 0, ring: a.ring,
    shards: on ? a.shards : 0, embers: a.embers * (on ? 1 : rise * 0.8),
    near: a.near * (on ? 1 - Math.exp(-u * 4.5) : 0), wind: a.wind * gone(1.3),
  };
}

/** light laid over the drawing (flash, rays, waves, sparks): only when it is asked for, or in an edit with every effect */
export const litUp = (p: Project): boolean => !!p.grandLight || !simplyTold(p);
/** the same instant with nothing laid over the drawing: only the camera and what the artist drew move */
export const sober = (b: Blast): Blast => ({ ...b, flash: 0, push: b.push * 0.4, glow: 0, rays: 0, dark: 0, sil: 0, shake: b.shake * 0.35, rings: 0, ring: 0, shards: 0, embers: 0 });

/** how the camera is thrown: shares of what is seen, then radians. The same at every playing */
export function joltAt(k: number, t: number, seed: number): [number, number, number] {
  if (k < 0.004) return [0, 0, 0];
  const w = (f: number, s: number) => Math.sin(6.2832 * (f * t + s + seed)) * 0.62 + Math.sin(6.2832 * (f * 1.73 * t + s * 2.3 + seed * 3)) * 0.38;
  return [w(9.3, 0.1) * 0.021 * k, w(11.1, 0.47) * 0.025 * k, w(6.7, 0.8) * 0.014 * k];
}
type At = { x: number; y: number };
/** where the light is (shares of the panel): where it was touched, the fist of a blow, else the brightest part of the scenery; always in what the frame shows */
export function lightOf(act: GrandAct, hand: At | undefined, fist: At | null, bright: At, seen: [number, number, number, number]): At {
  const q = hand ?? (act === 'coup' && fist ? fist : bright), w = seen[2] - seen[0], h = seen[3] - seen[1];
  const x = clamp(q.x, seen[0] + w * 0.08, seen[2] - w * 0.08), y = clamp(q.y, seen[1] + h * 0.08, seen[3] - h * 0.12);
  return x === q.x && y === q.y ? q : { x, y };
}
/** the middle of the light in a small picture (`n` × `n`): what shines more than all that is around it (the heart of a fire rather than the pale sky over it), never a balloon in a corner; `words`: the balloons and the faces (shares of the panel), that the light would wash out */
export function brightest(d: ArrayLike<number>, n: number, words: Rect[] = []): At {
  // how far a point is from the nearest balloon, 0 on it
  const away = (x: number, y: number) => words.reduce((m, q) => Math.min(m, Math.hypot(Math.max(0, q.x - x, x - q.x - q.w), Math.max(0, q.y - y, y - q.y - q.h))), 1), off = new Uint8Array(n * n); if (words.length) for (let i = 0; i < off.length; i++) off[i] = away(((i % n) + 0.5) / n, (Math.floor(i / n) + 0.5) / n) < 0.025 ? 1 : 0;
  const L = new Float32Array(n * n); for (let i = 0; i < L.length; i++) L[i] = Math.max(0, (0.299 * d[i * 4] + 0.587 * d[i * 4 + 1] + 0.114 * d[i * 4 + 2]) / 255 - 0.4);
  const mean = (x: number, y: number, R: number) => { let sum = 0, c = 0; for (let j = Math.max(0, y - R); j <= Math.min(n - 1, y + R); j++) for (let i = Math.max(0, x - R); i <= Math.min(n - 1, x + R); i++) if (!off[j * n + i]) { sum += L[j * n + i]; c++; } return sum / Math.max(1, c); };
  let best = -1e9, at = 0; const R = Math.max(1, Math.round(n / 14)), wide = Math.round(n / 4);
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { if (off[y * n + x]) continue; const near = mean(x, y, R); if (near < 0.05) continue; const v = (near - 0.62 * mean(x, y, wide)) * (1 - 0.5 * Math.hypot(x / n - 0.5, (y / n - 0.42) * 0.8)) * (words.length ? Math.min(1, 0.12 + away((x + 0.5) / n, (y + 0.5) / n) / 0.28) : 1); if (v > best) { best = v; at = y * n + x; } }
  // nothing shines in it: in the upper half, clear of the balloons
  if (best < -1e8) { let to: At = { x: 0.5, y: 0.35 }, most = -1e9; if (words.length) for (let y = 0.12; y < 0.56; y += 0.04) for (let x = 0.12; x < 0.9; x += 0.04) { const v = Math.min(0.34, away(x, y)) - 0.25 * Math.hypot(x - 0.5, y - 0.35); if (v > most) { most = v; to = { x, y }; } } return to; }
  return { x: ((at % n) + 0.5) / n, y: (Math.floor(at / n) + 0.5) / n };
}

/* ------------------------------------------------------------ the camera */

export interface GrandLook { aspect: number; tight: number; d: number; /** when the word is said (s) */ at: number; letters?: Rect[]; faces?: Rect[]; bodies?: Rect[]; /** where the camera is when the shot starts, in its frame or already on the whole screen */ from: View; opens: boolean }
/** the camera of a great moment; `null` when the drawing would be blurred on the whole screen. `r`: the part of the panel that may fill it */
export function grandCamera(act: GrandAct, r: Rect, eye: { x: number; y: number }, o: GrandLook): CamKey[] | null {
  const A = o.aspect, vw = Math.min(r.w, r.h * A), vh = vw / A, tight = o.tight * SOFT, at = clamp(o.at / o.d);
  if (vw < tight) return null;
  const face = (o.faces ?? []).filter((f) => f.x + f.w / 2 > r.x && f.x + f.w / 2 < r.x + r.w && f.y + f.h / 2 > r.y && f.y + f.h / 2 < r.y + r.h).sort((a, b) => b.w * b.h - a.w * a.h)[0];
  // a face is never cut by the closing in
  const least = Math.min(vw, Math.max(tight, face ? Math.max(face.w * 1.35, face.h * 1.35 * A) : 0));
  const part = (k: number): View => { const w = Math.max(least, vw * k), q = partOf(r, A, eye, o.letters, o.faces, w, o.bodies); return { cx: q.x + q.w / 2, cy: q.y + q.h / 2, vw: w }; };
  const key = (t: number, v: View, e: CamKey['ease'] = 'smooth'): CamKey => ({ t: r3(clamp(t)), cx: r1(v.cx), cy: r1(v.cy), vw: r1(v.vw), ease: e, straight: true });
  const secs = (s: number) => at + s / o.d, wide = part(1), near = part(0.94), end = (v: View) => key(1, v);
  // before the word: it leans in, hardly; then everything goes at once
  const wait = o.at > 0.05 ? [key(0, o.from), key(at, { ...o.from, vw: o.from.vw * (o.opens ? 0.95 : 0.97) }, 'out')] : [key(0, o.from, 'out')];
  if (act === 'explose') { const back = secs(1.1); return [...wait, key(secs(GRAND_TIME.open), near, 'out'), ...(back < 0.92 ? [key(back, wide)] : []), end(part(0.95))]; }
  if (act === 'coup') return [...wait, key(secs(0.17), near, 'out'), end(part(0.9))];
  if (act === 'final') { const slow = Math.min(1.5, (o.d - o.at) * 0.6); return [...wait, key(secs(slow), wide), end(part(0.97))]; }
  // someone arrives: from what he stands on up to his face, when the drawing is tall enough
  const room = wide.cy + vh / 2 < r.y + r.h - vh * 0.08 ? Math.min(vh * 0.34, r.y + r.h - (wide.cy + vh / 2)) : 0;
  return [...wait, key(secs(GRAND_TIME.open), { ...wide, cy: wide.cy + room }), end(room ? part(0.96) : part(0.93))];
}
/** what the frame shows of a panel laid as a card; it sits a little high, over its words */
const framedAt = (s: Shot, k: number, aspect: number): View => { const v = evalPath(s.path!, k), h = v.vw / aspect; return { cx: v.cx, vw: v.vw, cy: aspect >= 1 ? v.cy : v.cy + h * plainLift(s.rect.h / h) }; };

/* ------------------------------------------------------------ on a shot */

export interface GrandBy { aspect: number; /** the narrowest view of a page still sharp (page px) */ tight: (g: Page) => number }
export const isGrand = (s: Shot): boolean => s.stage?.moment?.kind === 'grand';
/** laid by Forge itself: chosen again whenever what is around it changes; not one whose camera the user moved since */
export const grandByForge = (s: Shot): boolean => { const m = s.stage?.mix; return isGrand(s) && !s.stage!.moment!.own && (m?.screen === 'first' || (!!s.path && m?.cam === signed(s.path))); };
/** a panel that Forge made alive between two of them (engine/moments planLives) */
export const livesByForge = (s: Shot): boolean => !!s.stage?.moment?.gentle && !s.stage.moment.own;
/** the edit as it was before Forge laid them, and the panels that came alive between them */
export const withoutGrands = (p: Project): Project => (p.shots.some((s) => grandByForge(s) || livesByForge(s)) ? { ...p, shots: unfollowed(p.shots.map((s) => (grandByForge(s) || livesByForge(s) ? calm(s) : s))) } : p);
const near0 = (a: Rect, b: Rect) => Math.abs(a.x - b.x) + Math.abs(a.y - b.y) + Math.abs(a.w - b.w) + Math.abs(a.h - b.h) < 24;
/** the next shot of the same drawing goes on from where the great moment ends; its own camera is kept beside it */
export function followed(shots: Shot[]): Shot[] {
  return shots.map((s, i) => {
    const a = shots[i - 1], m = s.stage?.mix; if (!a || !isGrand(a) || !a.path?.length || m?.screen !== 'stays' || isGrand(s) || !ruled(s) || a.pageId !== s.pageId || !near0(a.rect, s.rect)) return s;
    const q = goesOn(s, a); return { ...q, stage: { ...q.stage!, mix: { ...q.stage!.mix!, prior: m.prior ?? { path: s.path!, ...(m.cam !== undefined ? { cam: m.cam } : {}) } } } };
  });
}
/** once the great moment before it is gone, its camera comes back, unless the user moved it since */
export function unfollowed(shots: Shot[]): Shot[] {
  if (!shots.some((s) => s.stage?.mix?.prior)) return shots;
  return shots.map((s, i) => { const m = s.stage?.mix; if (!m?.prior || (i && isGrand(shots[i - 1]))) return s; const { prior, cam: _c, ...mix } = m; return ruled(s) ? { ...s, path: prior.path, stage: { ...s.stage!, mix: { ...mix, ...(prior.cam !== undefined ? { cam: prior.cam } : {}) } } } : { ...s, stage: { ...s.stage!, mix: { ...mix, ...(m.cam !== undefined ? { cam: m.cam } : {}) } } }; });
}

/** the shot with its great moment, `at` seconds in; `null` when the panel does not lend itself to it. The shot as it was is kept beside it */
export function grand(p: Project, shots: Shot[], n: number, act: GrandAct, at: number, by: GrandBy, own?: true): Shot | null {
  const s = shots[n] && isGrand(shots[n]) ? calm(shots[n]) : shots[n], g = p.pages.find((q) => q.id === s?.pageId), stage = s?.stage, mix = stage?.mix, d = s?.duration ?? 0;
  if (!g?.width || !stage?.plain || stage.cover || !s.path?.length || s.layout !== 'full' || s.diagram || g.strip || d < GRAND_TIME.least || (mix && !mix.screen)) return null;
  const first = mix?.screen === 'first', stays = mix?.screen === 'stays';
  const t = r3(clamp(first ? mix.hit ?? at : at, 0, d - GRAND_TIME.after)), opens = !first && !stays && t >= GRAND_TIME.framed;
  const r = clearPart(s.rect, by.aspect, s.shape, g.panels), eye = heroFocus(r, g) ?? { x: 0.5, y: 0.45 };
  const look = { aspect: by.aspect, tight: by.tight(g), d, at: t, letters: g.letters, faces: g.faces, bodies: g.bodies };
  const from = mix?.screen === 'opens' || stays ? evalPath(s.path, 0) : opens ? closeUp(act, s, r, g, by) ?? framedAt(s, 0, by.aspect) : null, wide = Math.min(r.w, r.h * by.aspect);
  // the whole screen would only show one part of a wide panel: it stays in its frame, unless asked for by hand
  if (!first && !own && (wide * wide) / by.aspect < SEEN * 0.85 * s.rect.w * s.rect.h) return null;
  const path = first ? s.path : grandCamera(act, r, eye, { ...look, from: from ?? { cx: r.x + clamp(eye.x * r.w, wide / 2, r.w - wide / 2), cy: r.y + clamp(eye.y * r.h, wide / by.aspect / 2, r.h - wide / by.aspect / 2), vw: wide }, opens });
  if (!path) return null;
  const { mix: _m, full, way, moment, ...rest } = stage;
  const m: Mix = first ? mix : { kind: 'plein', screen: opens ? 'opens' : stays ? 'stays' : 'large', cam: signed(path), ...(opens ? { opensAt: t } : {}), ...(own ? { own } : {}), was: mix?.was ?? { path: s.path, transition: s.transition, transitionDur: s.transitionDur, sfx: s.sfx, shake: s.shake, ...(s.why ? { why: s.why } : {}), ...(s.relief !== undefined ? { relief: s.relief } : {}), ...(full ? { full } : {}), ...(way ? { way } : {}) } };
  const was: Moment['was'] = { transition: s.transition, transitionDur: s.transitionDur, sfx: s.sfx, relief: s.relief ?? null, ...(full ? { full: true as const } : {}), cam: { path: s.path, shake: s.shake, relief: s.relief, ...(mix ? { mix } : {}), ...(way ? { way } : {}), ...(s.why ? { why: s.why } : {}) } };
  return {
    ...s, path, relief: undefined, ...(first ? {} : { shake: 0 }),
    // already on the whole screen at its first frame: the camera does not travel to it
    ...(!opens && !first && !stays && s.transition === 'glide' ? { transition: 'cut' as const, transitionDur: 0 } : {}), ...(s.sfx === 'none' ? { sfx: 'auto' as const } : {}),
    stage: { ...rest, full: true, mix: m, moment: { ...moment, kind: 'grand', act, at: t, ...(own ? { own } : {}), was } },
  };
}
/** the last picture starts on the face, inside its frame, when there is much more around it */
function closeUp(act: GrandAct, s: Shot, r: Rect, g: Page, by: GrandBy): View | null {
  if (act !== 'final') return null;
  const f = faceOf(g, r), wide = Math.min(r.w, r.h * by.aspect), w = f && Math.max(by.tight(g) * SOFT, f.w * 2.6, f.h * 2.4 * by.aspect, wide * 0.62); if (!f || !w || w > wide * 0.8) return null;
  const h = w / by.aspect; return { cx: clamp(f.x + f.w / 2, r.x + w / 2, r.x + r.w - w / 2), cy: clamp(f.y + f.h * 0.55, s.rect.y + h / 2, s.rect.y + s.rect.h - h / 2), vw: w };
}
const faceOf = (g: Page | undefined, r: Rect): Rect | undefined => (g?.faces ?? []).filter((f) => f.x + f.w / 2 > r.x && f.x + f.w / 2 < r.x + r.w && f.y + f.h / 2 > r.y && f.y + f.h / 2 < r.y + r.h).sort((a, b) => b.w * b.h - a.w * a.h)[0];

/* ------------------------------------------------------------ which ones */

/** up to here a video is short: watched at once, its strong moments close to each other */
const SHORT = 300;
/** how many a video holds: the beginning, the end, and between them wherever the story asks for one; fewer for the time it lasts in a long one */
export const grandsFor = (seconds: number): number => (seconds < 12 ? 1 : seconds < 24 ? 2 : seconds <= SHORT ? 2 + Math.round(seconds / 32) : 11 + Math.floor((seconds - SHORT) / 80));
/** seconds between two of them */
export const grandGap = (seconds: number): number => (seconds > SHORT ? Math.min(24, 15 + (seconds - SHORT) / 30) : clamp(seconds / 12, 5, 15));

export interface PlanBy extends GrandBy { /** the words of the voice, in order (seconds of the video) */ words: Said[]; says: (text: string) => Set<string>; /** shots where one was tried and taken back */ off?: ReadonlySet<string> }
interface Idea { i: number; act: GrandAct; at: number; score: number; said: string }
/** the whole edit with its few great moments, on the words that ask for them; those laid by hand stay */
export function planGrands(p: Project, timed: TimedShot[], by: PlanBy): Shot[] {
  const shots = withoutGrands(p).shots, T = Math.min(timed.length, shots.length), total = timed[T - 1]?.end ?? 0;
  if (!T || p.aroll) return shots;
  const pages = new Map(p.pages.map((g) => [g.id, g]));
  // a balloon that is read, a mark drawn by hand, what was chosen by hand: left alone
  const free = (i: number) => { const s = shots[i], m = s.stage?.moment, x = s.stage?.mix; return !!s.pageId && !!s.stage?.plain && !!s.path?.length && !s.diagram && !s.point?.length && !s.stage.bars && !by.off?.has(s.id) && !m?.own && !m?.never && !m?.kind && !isBreaking(s.transition) && !isBreaking(shots[i + 1]?.transition) && (!x || x.screen === 'first' || (!!x.screen && !x.own)) && (x?.screen === 'first' || !(s.match?.heard && !s.match.heard.off)); };
  const words = wordsIn(timed.slice(0, T), by.words);
  const taste = (i: number) => (hashSeed(`${p.id}·grand·${shots[i].id}`) % 1000) / 1000;
  const inTime = (i: number) => words[i].filter((q) => q.s - timed[i].start <= shots[i].duration - GRAND_TIME.after && q.s >= timed[i].start - 0.06), into = (i: number, q: { s: number }) => r3(Math.max(0, q.s - timed[i].start));
  const find = (i: number, re: RegExp) => inTime(i).find((q) => re.test(` ${wordKey(q.w)} `));
  /** a large drawing, with someone in it, and the time to look at it */
  const worth = (i: number, at: number) => {
    const s = shots[i], g = pages.get(s.pageId!), share = g ? (s.rect.w * s.rect.h) / Math.max(1, g.width * g.height) : 0, d = s.duration;
    return clamp(share * 1.5, 0, 0.8) + (g?.kind === 'splash' || g?.kind === 'spread' ? 0.4 : 0) + (faceOf(g, s.rect) || g?.bodies?.some((b) => b.x + b.w / 2 > s.rect.x && b.x + b.w / 2 < s.rect.x + s.rect.w && b.y + b.h / 2 > s.rect.y && b.y + b.h / 2 < s.rect.y + s.rect.h) ? 0.4 : 0) + (d >= 2 ? 0.3 : 0) + (at >= 0.6 && d - at >= 1.3 ? 0.35 : 0) + (s.sfx === 'impact' ? 0.5 : 0) + 0.15 * taste(i);
  };
  const ideasOf = (i: number): Idea[] => {
    if (!free(i) || shots[i].duration < GRAND_TIME.least) return [];
    const out: Idea[] = [], says = by.says(words[i].map((q) => q.w).join(' ')), strong = strongWord(inTime(i));
    const add = (act: GrandAct, q: { s: number; w?: string; text?: string } | undefined | null, score: number) => { if (q) { const at = into(i, q); out.push({ i, act, at, score: score + worth(i, at), said: (q.text ?? q.w ?? '').replace(/^[^\p{L}\d]+|[^\p{L}\d]+$/gu, '') }); } };
    add('explose', find(i, WORDS.BREAK), 3.2); add('explose', find(i, WORDS.POWER), 2.5); add('coup', find(i, WORDS.BLOW), 2.8); add('coup', find(i, WORDS.GONE), 2.5); add('coup', find(i, WORDS.FALL), 2.3);
    add('arrive', find(i, WORDS.COMES), 2.6); add('arrive', find(i, WORDS.LIFE), 2.1);
    if (strong) {
      const score = 1.1 + strong.score * 0.16 + (says.has('reveal') || says.has('shock') ? 0.8 : 0), s = shots[i], g = pages.get(s.pageId ?? ''); add(says.has('shock') || s.sfx === 'impact' ? 'coup' : 'arrive', strong, score);
      // nothing in the words asks for one action rather than another: from the face to the whole picture, when there is much more around it
      if (g && into(i, strong) >= GRAND_TIME.framed && closeUp('final', s, clearPart(s.rect, by.aspect, s.shape, g.panels), g, by)) add('final', strong, score - 0.1);
    }
    return out.sort((a, b) => b.score - a.score);
  };
  const most = grandsFor(total), apart = grandGap(total), kept: Idea[] = [], byHand = shots.flatMap((s, i) => (isGrand(s) || s.stage?.moment?.never ? [timed[i].start] : []));
  // the other strong moments of an edit with every effect keep their distance too
  const others = shots.flatMap((s, i) => ((s.stage?.moment?.kind && !isGrand(s)) || isBreaking(s.transition) ? [timed[i].start] : [])), clear = (i: number) => !others.some((t) => Math.abs(t - timed[i].start) < MOMENT_GAP[1]);
  const done = new Map<number, Shot>(), room = (i: number, gap = apart) => clear(i) && ![...byHand, ...kept.map((k) => timed[k.i].start)].some((t) => Math.abs(t - timed[i].start) < gap);
  const lay = (c: Idea): boolean => { const s = grand(p, shots, c.i, c.act, c.at, by); if (!s) return false; const t = `grand moment${c.said ? ` sur « ${c.said} »` : ''} : ${(litUp(p) ? WHY : PLAIN)[c.act]}`; done.set(c.i, { ...s, why: s.why ? `${s.why} · ${t}` : t }); kept.push(c); return true; };
  const left = () => kept.length + byHand.length < most;
  // it opens strongly: the first picture, on its blow or on its strong word
  if (left() && free(0) && room(0)) {
    const s = shots[0], l = ideasOf(0), m = s.stage!.mix;
    if (m?.screen === 'first') lay({ i: 0, act: l[0] && l[0].act !== 'arrive' ? l[0].act : 'coup', at: m.hit ?? 0, score: 9, said: '' }); else l.some(lay);
  }
  // how it ends: the last words of the story, never the picture that only closes the loop
  const closing = shots.map((_, i) => i).filter((i) => i > 0 && i < T && timed[i].start >= Math.max(total * 0.78, total - 16) && shots[i].duration >= 1.6);
  const ends = closing.flatMap((i) => { const q = strongWord(inTime(i)), g = pages.get(shots[i].pageId ?? ''); if (!q || !free(i)) return []; const at = into(i, q), act: GrandAct = g && closeUp('final', shots[i], clearPart(shots[i].rect, by.aspect, shots[i].shape, g.panels), g, by) && at >= GRAND_TIME.framed ? 'final' : 'arrive', known = ideasOf(i)[0]; return [{ i, act: known && known.act === 'explose' ? known.act : act, at: known && known.act === 'explose' ? known.at : at, said: q.text, score: worth(i, at) + q.score * 0.12 + (act === 'final' ? 0.5 : 0) + 1.6 * (timed[i].start / Math.max(1, total) - 0.78) / 0.22 }]; }).sort((a, b) => b.score - a.score);
  if (total >= 24) for (const c of ends) if (left() && room(c.i) && lay(c)) break;
  // the summit, a little after the middle; in a long video, the others where the story asks for them the most
  const rest = shots.flatMap((_, i) => (i > 0 && i < T && timed[i].start >= Math.min(6, total * 0.2) ? ideasOf(i).slice(0, 2) : [])).map((c) => ({ ...c, score: c.score + (total <= SHORT ? 0.9 * Math.exp(-(((timed[c.i].start / total - 0.68) / 0.24) ** 2)) : 0) }));
  // the same action again counts for less: they do not look alike
  const least = total <= SHORT ? 2.6 : 3.2, worthNow = (c: Idea) => c.score - 0.45 * kept.filter((k) => k.act === c.act).length;
  while (left() && rest.length) { let b = 0; for (let j = 1; j < rest.length; j++) if (worthNow(rest[j]) > worthNow(rest[b]) + 1e-9) b = j; const [c] = rest.splice(b, 1); if (c.score >= least && room(c.i) && !done.has(c.i)) lay(c); }
  return done.size ? followed(shots.map((s, i) => done.get(i) ?? s)) : shots;
}
/** by hand: which action the words of this shot ask for, and when; `at`: the instant chosen by the user */
export function grandAsked(p: Project, start: number, s: Shot, words: Said[]): { act: GrandAct; at: number } {
  const l = words.filter((q) => q.s >= start - 0.06 && q.s - start <= s.duration - GRAND_TIME.after), hit = ([['explose', WORDS.BREAK], ['coup', WORDS.BLOW], ['arrive', WORDS.COMES], ['coup', WORDS.GONE], ['coup', WORDS.FALL], ['explose', WORDS.POWER], ['arrive', WORDS.LIFE]] as const).flatMap(([act, re]) => { const q = l.find((x) => re.test(` ${wordKey(x.w)} `)); return q ? [{ act, at: r3(Math.max(0, q.s - start)) }] : []; })[0];
  if (hit) return hit;
  const strong = strongWord(l), last = p.shots[p.shots.length - 1]?.id === s.id;
  return { act: last ? 'final' : s.sfx === 'impact' ? 'coup' : 'arrive', at: r3(strong ? Math.max(0, strong.s - start) : clamp(s.duration * 0.35, 0.3, Math.max(0.3, s.duration - 1.4))) };
}
