/**
 * THE IDENTITY OF A VIDEO — the opening, the colour of its subtitles, its silences, and how close it is to the
 * videos made before. With the angle (engine/angle) and the music (engine/library), this is what keeps two
 * videos of the same channel from looking like the same video.
 *
 * Nothing is invented: an opening shows the video's own panels, a question is one the voice really asks, the
 * colour comes from the comic's own pages. Pure and deterministic; `lib/identity` keeps the memory.
 */
import { FORMATS, type CaptionAnim, type FxItem, type Page, type Project, type Shot } from '../types';
import { clearPart, pageCamera, screenCamera, thrownAt } from './alternate';
import type { CamKey } from './camerapath';
import type { Mix } from './mix';
import { narration } from './narration';
import { heroFocus } from './pageFaces';
import { layoutShots } from './timeline';

export type OpeningId = 'direct' | 'couverture' | 'page' | 'splash' | 'image' | 'detail' | 'fin' | 'question';
export const OPENINGS: Record<OpeningId, { label: string; hint: string }> = {
  direct: { label: 'Direct', hint: 'La première phrase sur son image, sans détour' },
  page: { label: 'La page', hint: 'Dès la première image, les cases de la page découpées en plein écran, puis la caméra plonge sur celle où c’est dit, seule' },
  splash: { label: 'Splash', hint: 'Dès la première image, la plus grande planche du numéro en plein écran, avec un coup' },
  couverture: { label: 'La couverture', hint: 'La vraie couverture en plein écran : son titre s’en décolle, vient vers toi et passe, puis l’histoire commence' },
  image: { label: 'Image choc', hint: 'Une seconde sur la plus forte case de la vidéo, puis le début' },
  detail: { label: 'Détail', hint: 'Tout près d’un détail de la première image, puis on découvre' },
  fin: { label: 'La fin d’abord', hint: 'Une seconde sur la dernière image, puis on remonte au début' },
  question: { label: 'Question', hint: 'La question que pose ta voix, écrite en grand sur la première image' },
};
export const OPENING_IDS = Object.keys(OPENINGS) as OpeningId[];
export const isOpeningId = (v: unknown): v is OpeningId => typeof v === 'string' && Object.prototype.hasOwnProperty.call(OPENINGS, v);

/** the shot added in front by an opening; the first one keeps its place in time minus this */
const TAG = '_opn', TITLE = 'opn_question';
/** seconds given to it: long enough to be seen, short enough for the first words to find their own picture */
const shares = (first: Shot) => first.duration >= 1.5;
const lenIn = (first: Shot) => (shares(first) ? r3(Math.min(1.1, first.duration * 0.5)) : first.duration);
const r3 = (v: number) => +v.toFixed(3);
type R = Shot['rect'];
const aim = (s: Shot): R => s.stage?.aim ?? s.rect;
const same = (a: R, b: R) => Math.abs(a.x - b.x) + Math.abs(a.y - b.y) + Math.abs(a.w - b.w) + Math.abs(a.h - b.h) < 24;

/** the question of the voice, short enough to be read at once; the last one asked, which is the one the video leaves open */
export function questionOf(p: Project): string | null {
  const all = narration(p).sentences.map((s) => s.words.map((w) => w.w).join(' ').trim()).filter((t) => /\?["”’»)\s]*$/.test(t));
  // « Et toi, … tu sauves qui ? »: the call to the viewer goes, then the first clauses while the whole is too long
  const cut = (t0: string) => { let t = t0.replace(/^(et |and )?(toi|vous|you)\s*,\s*/i, ''); while (t.length > 52 && /[,;:]\s/.test(t)) t = t.replace(/^[^,;:]*[,;:]\s+/, ''); return t.trim(); };
  // « tu choisis lequel ? » alone says nothing on a first picture: what it points to must be in it
  const alone = (t: string) => !/(?<!\p{L})(lequel|laquelle|lesquels|lesquelles|celui|celle|which one)(?!\p{L})/iu.test(t) || /(?<!\p{L})(entre|ou|between|or)(?!\p{L})/iu.test(t);
  const short = all.map(cut).filter((t) => t.length >= 8 && t.length <= 52 && t.split(/\s+/).length >= 3 && alone(t));
  const q = short[short.length - 1];
  return q ? q[0].toUpperCase() + q.slice(1) : null;
}

const pageOf = (p: Project, s?: Shot): Page | undefined => p.pages.find((x) => x.id === s?.pageId);
/** a drawing of the story: no cover, no credits, no diagram */
const story = (p: Project, s?: Shot): s is Shot => { const pg = pageOf(p, s); return !!s && !!pg && !s.diagram && !s.titleBg && !s.cutout && !pg.skip && !pg.hide?.length && (!pg.kind || pg.kind === 'story' || pg.kind === 'splash' || pg.kind === 'spread'); };

/** the strongest panel of the video, away from its first seconds and its end (another opening shows that); null when none stands out */
function strongest(p: Project, first: Shot): Shot | null {
  const area = (s: Shot) => { const pg = pageOf(p, s)!, r = aim(s); return (r.w * r.h) / Math.max(1, pg.width * pg.height); };
  const t = layoutShots(p), last = t[t.length - 1].shot, seen = (s: Shot, o: Shot) => s.pageId === o.pageId && same(aim(s), aim(o));
  const pool = t.filter((q) => q.start > 6 && story(p, q.shot) && !seen(q.shot, first) && !seen(q.shot, last)).map((q) => q.shot);
  const score = (s: Shot) => area(s) * 2 + (s.sfx === 'impact' ? 0.6 : 0) + (pageOf(p, s)!.kind === 'splash' ? 0.6 : 0);
  const best = pool.reduce<Shot | null>((a, s) => (!a || score(s) > score(a) + 1e-9 ? s : a), null);
  return best && area(best) > 0.12 ? best : null;
}

/** the seconds a splash holds: until the voice starts something else, so that the picture never changes in the middle of its first words */
function splashFor(p: Project, first: Shot): number {
  if (!shares(first)) return first.duration;
  const w = narration(p).sentences.flatMap((s) => s.words), max = Math.min(1.7, first.duration - 0.7);
  const i = w.findIndex((q, k) => k > 0 && q.s >= 0.65 && q.s <= max && /[.!?…,;:]["”’»)]*$/.test(w[k - 1].w));
  // in the silence between the two, close to the second
  return i < 0 ? lenIn(first) : r3(Math.max(Math.min(w[i - 1].e + 0.04, w[i].s), w[i].s - 0.08));
}
/** where its blow falls: in the first silence of the voice, so that it can be strong and cover no word; null without one */
function blowIn(p: Project, d: number): number | null {
  const w = narration(p).sentences.flatMap((s) => s.words), i = w.findIndex((q, k) => q.e >= 0.2 && q.e + 0.45 <= d && (w[k + 1]?.s ?? Infinity) - q.e >= 0.25);
  return i < 0 ? null : r3(w[i].e + 0.03);
}
/**
 * The great drawing a video can open on: a full page or nearly, whether the edit shows it later or not. A page where
 * a blow falls comes first; never what is seen right after the first words, and what closes the video last of all.
 */
function splashOf(p: Project): { page: Page; rect: R; shape?: Shot['shape'] } | null {
  const t = layoutShots(p), end = t[t.length - 1]?.end ?? 0, size = (r: R) => r.w * r.h;
  let best: { page: Page; rect: R; shape?: Shot['shape'] } | null = null, top = 0;
  for (const g of p.pages) {
    if (!g.width || g.skip || g.hide?.length || (g.kind && !['story', 'splash', 'spread'].includes(g.kind))) continue;
    const on = t.filter((q) => q.shot.pageId === g.id && story(p, q.shot));
    if (on.some((q) => q.start < 6)) continue;
    // framed for the edit, a drawing leaves out the small panels laid over the page
    const shot = on.map((q) => q.shot).sort((a, b) => size(aim(b)) - size(aim(a)))[0], panel = [...(g.panels ?? [])].sort((a, b) => size(b) - size(a))[0];
    const mine = shot && (!panel || size(aim(shot)) > size(panel) * 0.6), rect = mine ? aim(shot) : panel;
    if (!rect) continue;
    const share = size(rect) / (g.width * g.height);
    if (share < 0.38) continue;
    const v = share + (g.kind === 'splash' || g.kind === 'spread' ? 0.3 : 0) + (on.some((q) => q.shot.sfx === 'impact') ? 0.5 : 0) - (on.some((q) => q.start > end * 0.9) ? 0.6 : 0);
    if (v > top + 1e-9) { top = v; best = { page: g, rect, shape: mine ? shot.shape : undefined }; }
  }
  return best;
}
/** the splash as the first shot of the video: on the whole screen from its first frame, the camera thrown at it; `null` without a drawing for it */
function splashShot(p: Project, first: Shot): Shot | null {
  const s = splashOf(p); if (!s) return null;
  const { w: W, h: H } = FORMATS[p.format], g = s.page, aspect = W / H, r = clearPart(s.rect, aspect, s.shape, g.panels), d = splashFor(p, first), at = blowIn(p, d);
  const cam = screenCamera(r, heroFocus(r, g) ?? { x: 0.5, y: 0.45 }, { aspect, tight: Math.min(W / 2.2, g.width), d, letters: g.letters, faces: g.faces, bodies: g.bodies, hit: true, anyway: true });
  if (!cam) return null;
  return opensOn(first, 'splash', g, s.rect, d, thrownAt(cam, at ?? 0, d), at === null ? {} : { hit: at, quiet: true }, s.shape);
}
/** the cover of the issue, whole, its title in view: the camera hardly moves, the title does (engine/coverShot) */
function coverShot(p: Project, first: Shot): Shot | null {
  const l = p.pages.filter((q) => q.width > 300 && !q.hide?.length && !q.strip), g = l.find((q) => q.kind === 'cover') ?? l.find((q) => q.kind === 'variant'); if (!g) return null;
  const { w: W, h: H } = FORMATS[p.format], A = W / H, vw = Math.min(g.width, g.height * A), vh = vw / A, d = splashFor(p, first), at = blowIn(p, d), rect = { x: 0, y: 0, w: g.width, h: g.height };
  // a title is at the top: a wide picture shows that part
  const cy = vh / 2 + Math.min(g.height - vh, g.height * 0.02), view = (k: number) => ({ cx: g.width / 2, cy: vh / 2 + (cy - vh / 2) * k, vw: r3(vw * k) });
  const shot = opensOn(first, 'couverture', g, rect, d, [{ t: 0, ...view(1), ease: 'linear' }, { t: 1, ...view(0.965), ease: 'linear' }], at === null ? {} : { hit: at, quiet: true });
  return { ...shot, relief: null, stage: { ...shot.stage!, cover: true } };
}
/** the first shot of the video, on the whole screen from its first frame, with a blow */
function opensOn(first: Shot, id: 'page' | 'splash' | 'couverture', g: Page, rect: R, d: number, path: CamKey[], more: Partial<Mix>, shape?: Shot['shape']): Shot {
  const auto = first.auto ?? { duration: first.duration, layout: first.layout, motion: first.motion, style: 'dynamic' as const };
  return {
    ...first, id: first.id + TAG, pageId: g.id, rect: { ...rect }, shape, layout: 'full', framing: 'fit', shared: true, focus: undefined, balloons: undefined, cutout: undefined, inPage: undefined, point: undefined, relief: undefined, match: undefined,
    duration: d, motion: 'zoom-in', path, transition: 'cut', transitionDur: 0, sfx: 'impact', shake: 0.45, auto: { ...auto, duration: d, layout: 'full', motion: 'zoom-in' }, why: `Ouverture « ${OPENINGS[id].label} » : ${OPENINGS[id].hint.toLowerCase()}`,
    stage: { treat: 'push', aim: { ...rect }, plain: true, full: true, mix: { kind: 'plein', screen: 'first', own: true, ...more, was: { path, transition: 'cut', transitionDur: 0, sfx: 'none' } } },
  };
}

/**
 * The page where the first words are said, whole on the screen from the first frame, then the camera thrown at the
 * panel that says them: what is heard is what is seen, and the page keeps the strength its author gave it.
 */
function pageShot(p: Project, first: Shot): Shot | null {
  const g = pageOf(p, first), l = g?.panels ?? [], to = aim(first);
  if (!g?.width || !story(p, first) || g.strip || l.length < 3 || l.some((q) => q.w * q.h > g.width * g.height * 0.6)) return null;
  // each is cut out of the paper: they must stand apart, and hold most of the page
  const over = (a: R, b: R) => Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x)) * Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y));
  if (l.some((a, i) => l.some((b, j) => j > i && over(a, b) > 0.02 * Math.min(a.w * a.h, b.w * b.h)))) return null;
  // its panels, without the paper around them
  const x = Math.min(...l.map((q) => q.x)), y = Math.min(...l.map((q) => q.y)), e = g.width * 0.009, r: R = { x: x + e, y: y + e, w: Math.max(...l.map((q) => q.x + q.w)) - x - e * 2, h: Math.max(...l.map((q) => q.y + q.h)) - y - e * 2 };
  const { w: W, h: H } = FORMATS[p.format], d = splashFor(p, first), at = blowIn(p, d);
  // upright, a little of the dark above and below rather than a balloon cut at the side
  const said = g.letters ?? [], wide = said.length ? Math.max(...said.map((q) => q.x + q.w)) - Math.min(...said.map((q) => q.x)) + g.width * 0.012 : 0, grow = Math.min(r.h * 0.03, Math.max(0, (Math.min(wide, r.w) * H) / W - r.h) / 2, r.y, g.height - r.y - r.h);
  r.y -= grow; r.h += grow * 2;
  const hit = at ?? r3(Math.min(0.5, d * 0.35));
  const path = pageCamera(r, to, { aspect: W / H, tight: Math.min(W / 2.2, g.width), d, letters: g.letters, faces: g.faces, at: hit });
  return { ...opensOn(first, 'page', g, r, d, path, { hit, ...(at === null ? {} : { quiet: true as const }), to: { ...to } }), relief: null };
}

/** the voice opens on what a character says in the panel shown: « La nuit tombe. » over his balloon */
export const saidFirst = (p: Project): boolean => !!layoutShots(withoutOpening(p))[0]?.shot.match?.quote;

/** the openings this edit can really have (each needs its material and a first shot long enough) */
export function openingsFor(p0: Project): OpeningId[] {
  const p = withoutOpening(p0), t = layoutShots(p), first = t[0]?.shot, last = t[t.length - 1]?.shot;
  const out: OpeningId[] = ['direct'];
  if (!first || p.aroll || !first.pageId || first.diagram || first.titleBg) return out;
  const room = first.duration >= 0.6 && !first.cutout && !(p.overlays ?? []).some((o) => o.start < lenIn(first));
  if (room && pageShot(p, first)) out.push('page');
  if (room && splashShot(p, first)) out.push('splash');
  if (room && coverShot(p, first)) out.push('couverture');
  if (room && strongest(p, first)) out.push('image');
  if (room && story(p, first)) out.push('detail');
  if (room && t.length > 6 && story(p, last) && !(last.pageId === first.pageId && same(aim(last), aim(first)))) out.push('fin');
  if (questionOf(p)) out.push('question');
  return out;
}

/** the edit without its opening: exactly the shots it was made from */
export function withoutOpening(p: Project): Project {
  const i = p.shots.findIndex((s) => s.id.endsWith(TAG)), fx = (p.fx ?? []).filter((f) => f.id !== TITLE);
  if (i < 0 && !p.opening) return p;
  const shots = [...p.shots];
  if (i >= 0 && p.openingUnder) shots[i] = { ...p.openingUnder, duration: shots[i].duration };
  else if (i >= 0) {
    const [open] = shots.splice(i, 1), next = shots[i], d = next && r3(next.duration + open.duration);
    if (next) shots[i] = { ...next, duration: d, transition: 'cut', transitionDur: 0, caption: open.caption.text && !next.caption.text ? open.caption : next.caption, auto: next.auto && { ...next.auto, duration: d } };
  }
  return { ...p, shots, fx, opening: undefined, openingUnder: undefined };
}

/** the same edit with this opening; the voice, the subtitles and the length do not move */
export function withOpening(p0: Project, id: OpeningId): Project {
  const p = withoutOpening(p0);
  if (!openingsFor(p).includes(id)) return { ...p, opening: 'direct' };
  if (id === 'direct') return { ...p, opening: id };
  if (id === 'question') {
    const title: FxItem = { id: TITLE, kind: 'hook', start: 0, duration: 2.4, text: questionOf(p)!.toUpperCase() };
    return { ...p, opening: id, fx: [...(p.fx ?? []), title] };
  }
  if (id === 'splash' || id === 'page' || id === 'couverture') {
    const first = layoutShots(p)[0].shot, open = (id === 'page' ? pageShot : id === 'couverture' ? coverShot : splashShot)(p, first)!, at = p.shots.findIndex((s) => s.id === first.id);
    if (!shares(first)) return { ...p, opening: id, openingUnder: first, shots: p.shots.map((s, k) => (k === at ? open : s)) };
    const d = r3(first.duration - open.duration), rest: Shot = { ...first, duration: d, transition: 'cut', transitionDur: 0, ...(first.auto ? { auto: { ...first.auto, duration: d } } : {}) };
    return { ...p, opening: id, shots: [...p.shots.slice(0, at), open, rest, ...p.shots.slice(at + 1)] };
  }
  const t = layoutShots(p), first = t[0].shot, src = id === 'image' ? strongest(p, first)! : id === 'fin' ? t[t.length - 1].shot : first;
  const pg = pageOf(p, src)!, r = aim(src), ratio = p.format === '9:16' ? 9 / 16 : p.format === '4:5' ? 4 / 5 : p.format === '1:1' ? 1 : 16 / 9;
  // the whole panel for a strong picture, a third of it for a detail; never past what the scan gives
  const full = Math.min(pg.width, pg.height * ratio, Math.max(r.w, r.h * ratio)), sharp = Math.min(full, 1080 / 2.2);
  const vw = id === 'detail' ? Math.max(sharp, Math.min(r.w, r.h * ratio) * 0.42) : Math.max(sharp, Math.min(r.w, r.h * ratio));
  const f = src.focus ?? { x: 0.5, y: 0.42 }, hold = (c: number, half: number, max: number) => Math.min(Math.max(half, max - half), Math.max(half, c));
  const view = (k: number) => { const w = Math.min(full, Math.max(sharp, vw * k)); return { cx: hold(r.x + f.x * r.w, w / 2, pg.width), cy: hold(r.y + f.y * r.h, w / ratio / 2, pg.height), vw: w }; };
  const LEN = lenIn(first);
  const auto = first.auto ?? { duration: first.duration, layout: first.layout, motion: first.motion, style: 'dynamic' as const };
  const open: Shot = {
    ...first, id: first.id + TAG, pageId: pg.id, rect: { x: 0, y: 0, w: pg.width, h: pg.height }, layout: 'full', framing: 'fill', shared: true, shape: undefined, focus: undefined, balloons: undefined, cutout: undefined, inPage: undefined,
    duration: LEN, motion: 'zoom-in', stage: { treat: 'push', aim: { ...r } }, path: [{ t: 0, ...view(1.12), ease: 'out' }, { t: 1, ...view(1), ease: 'out' }],
    sfx: 'none', shake: 0, auto: { ...auto, duration: LEN, layout: 'full', motion: 'zoom-in' }, why: `Ouverture « ${OPENINGS[id].label} » : ${OPENINGS[id].hint.toLowerCase()}`,
  };
  const at = p.shots.findIndex((s) => s.id === first.id);
  if (!shares(first)) {
    // too short to be cut in two: the opening takes its place; the detail opens onto the picture within it
    const whole: Shot = { ...open, transition: first.transition, transitionDur: first.transitionDur, sfx: first.sfx, caption: first.caption, ...(id === 'detail' ? { path: [{ t: 0, ...view(1), hold: 0.25, ease: 'smooth' as const }, { t: 1, ...view(Math.min(r.w, r.h * ratio) / vw), ease: 'smooth' as const }] } : {}) };
    return { ...p, opening: id, openingUnder: first, shots: p.shots.map((s, k) => (k === at ? whole : s)) };
  }
  const d = r3(first.duration - LEN);
  const rest: Shot = { ...first, duration: d, transition: id === 'detail' ? 'cut' : 'flash', transitionDur: id === 'detail' ? 0 : 0.25, auto: { ...auto, duration: d } };
  return { ...p, opening: id, shots: [...p.shots.slice(0, at), open, rest, ...p.shots.slice(at + 1)] };
}

/* ------------------------------------------------------------ the colour of the comic, for the words that matter */

/** degrees between two hues */
export const hueGap = (a: number, b: number) => { const d = Math.abs(a - b) % 360; return d > 180 ? 360 - d : d; };
export function hueOf(hex: string): number {
  const n = parseInt(hex.replace('#', ''), 16), r = (n >> 16) & 255, g = (n >> 8) & 255, b = n & 255, m = Math.max(r, g, b), d = m - Math.min(r, g, b);
  if (!d) return 0;
  return ((m === r ? (g - b) / d + 6 : m === g ? (b - r) / d + 2 : (r - g) / d + 4) * 60) % 360;
}
const luma = (r: number, g: number, b: number) => { const f = (v: number) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4); return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b); };
/** a vivid colour of this hue, light enough to be read over any drawing with its black outline */
export function vivid(hue: number): string {
  for (let l = 0.52; ; l += 0.02) {
    const c = (1 - Math.abs(2 * l - 1)) * 0.95, x = c * (1 - Math.abs(((hue / 60) % 2) - 1)), m = l - c / 2, k = Math.floor(hue / 60) % 6;
    const [r, g, b] = ([[c, x, 0], [x, c, 0], [0, c, x], [0, x, c], [x, 0, c], [c, 0, x]][k]).map((v) => v + m);
    if (luma(r, g, b) > 0.26 || l > 0.8) return '#' + [r, g, b].map((v) => Math.round(Math.min(1, v) * 255).toString(16).padStart(2, '0')).join('').toUpperCase();
  }
}
/** the vivid hues of some pictures (RGBA pixels), the most present first; none for a black and white comic */
export function comicHues(pixels: ArrayLike<number>[]): number[] {
  const bins = new Float64Array(24); let seen = 0;
  for (const d of pixels) for (let i = 0; i + 3 < d.length; i += 4) {
    const r = d[i], g = d[i + 1], b = d[i + 2], m = Math.max(r, g, b), c = m - Math.min(r, g, b); seen++;
    if (m < 70 || c < 60 || c / m < 0.45) continue;
    const h = ((m === r ? (g - b) / c + 6 : m === g ? (b - r) / c + 2 : (r - g) / c + 4) * 60) % 360;
    // skin, wood and old paper are not the colour of a comic
    if (h > 8 && h < 50 && c / m < 0.8) continue;
    bins[Math.floor(h / 15) % 24] += (c / 255) ** 2;
  }
  if (bins.reduce((a, b) => a + b, 0) < seen * 0.004) return [];
  const smooth = [...bins].map((v, i) => v + 0.5 * (bins[(i + 1) % 24] + bins[(i + 23) % 24])), top = Math.max(...smooth);
  return smooth.map((v, i) => ({ v, h: i * 15 + 7.5 })).filter((q, i) => q.v > top * 0.06 && q.v >= smooth[(i + 1) % 24] && q.v > smooth[(i + 23) % 24]).sort((a, b) => b.v - a.v).map((q) => q.h);
}
/** the colour of this video: the comic's own, the first one far enough from those of the last videos */
export function accentFrom(hues: number[], recent: number[] = []): string | null {
  if (!hues.length) return null;
  return vivid(hues.find((h) => recent.slice(0, 2).every((r) => hueGap(h, r) >= 35)) ?? hues[0]);
}
/** the ways the words come in that suit the staged subtitles */
export const SUB_ANIMS: CaptionAnim[] = ['pop', 'words', 'slide'];

/* ------------------------------------------------------------ the silences of the music */

/** the music holds its breath before the strong moments (0.7 s, almost nothing), four at most, well apart */
export function withBreaths(p: Project): Project {
  if (!p.audio.some((c) => c.kind === 'music')) return p;
  const curve = p.musicCurve ?? [], out: [number, number][] = [...curve];
  const at = (t: number) => { let v = curve.length ? curve[0][1] : 1; for (const [kt, kv] of curve) if (kt <= t) v = kv; return v; };
  const quiet = curve.filter((k) => k[1] <= 0.2).map((k) => k[0]), done: number[] = [];
  for (const t of layoutShots(p)) {
    if (done.length >= 4 || t.start < 5 || t.shot.sfx !== 'impact' || quiet.some((q) => Math.abs(q - t.start) < 6) || done.some((q) => t.start - q < 14)) continue;
    done.push(t.start);
    const a = t.start - 0.85, inside = (k: [number, number]) => k[0] > a && k[0] < t.start + 0.1;
    for (let i = out.length - 1; i >= 0; i--) if (inside(out[i])) out.splice(i, 1);
    out.push([r3(a), at(a)], [r3(t.start - 0.7), 0.06], [r3(t.start - 0.02), 0.06], [r3(t.start + 0.1), at(t.start + 0.1)]);
  }
  if (!done.length) return p;
  if (!curve.length) out.push([0, 1]);
  return { ...p, musicCurve: out.sort((a, b) => a[0] - b[0]) };
}

/* ------------------------------------------------------------ too close to the last ones? */

export interface Fingerprint { p: string; name: string; at: string; opening?: string; angle?: string; accent: number; anim: string; music?: string; /** share of the time given to each camera treatment */ moves: Record<string, number>; /** share of each visible transition */ trans: Record<string, number>; pace: number }
export function fingerprint(p: Project, at: string): Fingerprint {
  const t = layoutShots(p), total = Math.max(0.1, t.reduce((n, q) => n + q.end - q.start, 0)), moves: Record<string, number> = {}, trans: Record<string, number> = {};
  for (const q of t) { const k = q.shot.diagram ? 'schema' : q.shot.stage?.treat ?? q.shot.motion; moves[k] = (moves[k] ?? 0) + (q.end - q.start) / total; }
  const cuts = p.shots.slice(1); for (const s of cuts) trans[s.transition] = (trans[s.transition] ?? 0) + 1 / cuts.length;
  const d = t.map((q) => q.end - q.start).sort((a, b) => a - b);
  return { p: p.id, name: p.name, at, opening: p.opening, angle: p.angle, accent: hueOf(p.accent), anim: p.subtitleStyle.anim, music: p.audio.find((c) => c.kind === 'music')?.mediaId, moves, trans, pace: d[Math.floor(d.length / 2)] ?? 0 };
}
export type Trait = 'opening' | 'moves' | 'trans' | 'pace' | 'subs' | 'music';
export const TRAIT_FR: Record<Trait, string> = { opening: 'même ouverture', moves: 'mêmes mouvements de caméra', trans: 'mêmes transitions', pace: 'même rythme', subs: 'mêmes sous-titres', music: 'même musique' };
const WEIGHT: Record<Trait, number> = { opening: 0.25, moves: 0.25, trans: 0.1, pace: 0.05, subs: 0.15, music: 0.2 };
/** 0 (nothing in common) to 1 (the same recipe), and what is shared */
export function likeness(a: Fingerprint, b: Fingerprint): { score: number; same: Trait[] } {
  const mix = (x: Record<string, number>, y: Record<string, number>) => [...new Set([...Object.keys(x), ...Object.keys(y)])].reduce((n, k) => n + Math.min(x[k] ?? 0, y[k] ?? 0), 0);
  const v: Record<Trait, number> = {
    opening: (a.opening ?? 'direct') === (b.opening ?? 'direct') ? 1 : 0,
    // most edits share half of their moves whatever is done: only what goes past that counts
    moves: Math.max(0, mix(a.moves, b.moves) - 0.5) * 2, trans: Math.max(0, mix(a.trans, b.trans) - 0.5) * 2,
    pace: Math.max(0, 1 - Math.abs(a.pace - b.pace) / 1),
    subs: (hueGap(a.accent, b.accent) < 25 ? 0.6 : 0) + (a.anim === b.anim ? 0.4 : 0),
    music: a.music || b.music ? (a.music === b.music ? 1 : 0) : 0.5,
  };
  return { score: (Object.keys(v) as Trait[]).reduce((n, k) => n + v[k] * WEIGHT[k], 0), same: (Object.keys(v) as Trait[]).filter((k) => v[k] >= 0.7 && !(k === 'music' && !a.music)).sort((x, y) => WEIGHT[y] - WEIGHT[x]) };
}
export const TOO_CLOSE = 0.65;
/** the closest of the last four videos (there are five openings: older than that, a viewer has forgotten); null when there is none to compare with */
export function closest(me: Fingerprint, past: Fingerprint[]): { like: Fingerprint; score: number; same: Trait[] } | null {
  return past.filter((q) => q.p !== me.p).slice(0, 4).map((like) => ({ like, ...likeness(me, like) })).sort((a, b) => b.score - a.score)[0] ?? null;
}
