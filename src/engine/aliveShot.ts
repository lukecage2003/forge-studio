/**
 * A panel that comes alive, in the edit: finds what it needs once for each panel (engine/alivePrep: some seconds with a
 * graphics card, half a minute without), keeps it in the browser, and draws the instant (engine/alive, gl/alive).
 * Without WebGL 2, or as long as nothing is ready, the panel is simply shown.
 */
import { idb } from '../lib/db';
import { heroFocus } from './pageFaces';
import type { Page, Project, Rect, Shot } from '../types';
import { aliveAt, talkAt, type AliveCue, type AliveParts } from './alive';
import type { Matter } from './aliveMatter';
import type { AliveFound } from './alivePrep';
import { paintAlive, paintGrand } from './gl/alive';
import { blastAt, brightest, joltAt, lightOf, litUp, sober } from './grand';
import { getImage, notifyMedia, type ImageAsset } from './media';
import { readingFor, type ReadWord } from './readAlong';
import { hashSeed } from './rng';
import { sharpest } from './upscale';

type Entry = AliveParts | 'pending' | 'none';
/** what was looked for in each panel that is ready: a mouth and a fist only when the shot needs them */
const looked = new Map<string, string>();
const cache = new Map<string, Entry>(), jobs = new Map<string, Promise<void>>(), shapes = new Map<string, ImageData | null>();
const r0 = (r: Rect) => [r.x, r.y, r.w, r.h].map(Math.round).join(':');
type Spot = { x: number; y: number };
const cueOf = (s: Shot): AliveCue & { taps?: Spot[]; punchAt?: Spot; flyAt?: Spot } => s.stage?.moment?.alive ?? {};
const keyOf = (g: Page, s: Shot) => `${g.fine ?? g.mediaId}:${r0(s.rect)}${cueOf(s).taps?.length ? ':' + hashSeed(JSON.stringify(cueOf(s).taps)) : ''}`;
/** what this shot asks of its panel, besides what every living panel has */
const wants = (p: Project, s: Shot) => { const c = cueOf(s); return `${speaks(p, s).length ? 'm' : ''}${c.punch === undefined ? '' : 'p' + (c.punchAt ? hashSeed(JSON.stringify(c.punchAt)) : '')}${c.flyAt ? 'f' + hashSeed(JSON.stringify(c.flyAt)) : ''}`; };
const has = (k: string, want: string) => looked.get(k) === want || (want === '' && looked.has(k));
const readings = new WeakMap<Project, Map<string, ReadWord[]>>();
/** pure: the words of the balloon the voice reads now, when the main face of the panel is the nearest to it: it is speaking */
export function speaks(p: Project, s: Shot): { s: number; e: number }[] {
  let read = readings.get(p); if (!read) readings.set(p, read = readingFor(p));
  const words = read.get(s.id) ?? []; if (!words.length) return [];
  const faces = (pageOf(p, s)?.faces ?? []).filter((f) => f.x + f.w / 2 > s.rect.x && f.x + f.w / 2 < s.rect.x + s.rect.w && f.y + f.h / 2 > s.rect.y && f.y + f.h / 2 < s.rect.y + s.rect.h).sort((a, b) => b.w * b.h - a.w * a.h);
  const x = words.reduce((n, w) => n + w.x + w.w / 2, 0) / words.length, y = Math.max(...words.map((w) => w.y + w.h)), away = (f: Rect) => Math.hypot(f.x + f.w / 2 - x, f.y + f.h * 0.7 - y);
  return faces[0] && faces.every((f) => away(f) >= away(faces[0]) - 1) ? words : [];
}
const pageOf = (p: Project, s: Shot) => p.pages.find((g) => g.id === s.pageId);
/** whose shadow comes: the figure of the next panel, when it comes alive too */
const comes = (p: Project, s: Shot): Shot | null => { const n = p.shots[p.shots.findIndex((q) => q.id === s.id) + 1]; return cueOf(s).light !== undefined && n?.stage?.moment?.kind === 'vit' && n.pageId ? n : null; };

/** what is ready for this shot, or null: the panel is then shown as it is */
export function aliveFor(p: Project, s: Shot): { A: AliveParts; who: ImageData | null } | null {
  const g = pageOf(p, s), A = g && cache.get(keyOf(g, s)), n = comes(p, s), k = n && keyOf(pageOf(p, n)!, n);
  // the shadow never changes in the middle of the shot: it is waited for
  if (!A || typeof A !== 'object' || (k && !shapes.has(k))) return null;
  return { A, who: (k && shapes.get(k)) || null };
}
export async function ensureAlive(p: Project, s: Shot, onLoad?: (pr: number) => void): Promise<void> {
  const n = comes(p, s), one = async (q: Shot) => {
    const g = pageOf(p, q), page = g && getImage(g.mediaId); if (!g || !page) return;
    const k = keyOf(g, q), had = cache.get(k);
    const want = wants(p, q);
    if (typeof had === 'object') { cache.delete(k); cache.set(k, had); if (has(k, want)) return; }
    if (jobs.has(k)) { await jobs.get(k); if (has(k, want)) return; } else if (had === 'none') return;
    const job = make(p, q, g, page, k, onLoad).catch((e) => { console.warn('Case vivante :', (e as Error).message); cache.set(k, 'none'); shapes.set(k, null); }).finally(() => jobs.delete(k)); jobs.set(k, job);
    return job;
  };
  // its outline is enough: once known, the panel itself may have left the memory
  if (n && !shapes.has(keyOf(pageOf(p, n)!, n))) await one(n);
  await one(s);
}

interface Kept { v: 1; figure: Uint8Array | null; hair: Uint8Array | null; cloth: Uint8Array | null; back: Blob | null; bare: Blob | null; /** null: not looked for yet */ eyes: Rect[] | null; face: Rect | null;
  /** what else moves (engine/aliveMatter), for these wants; the scenery without what crosses it */ matter?: Matter | null; asked?: string; clear?: Blob | null }
const bytes = (m: Float32Array | null) => m && Uint8Array.from(m, (v) => Math.round(v * 255)), shares = (m: Uint8Array | null) => m && Float32Array.from(m, (v) => v / 255);
const blobOf = (c: HTMLCanvasElement | null, type = 'image/webp', q = 0.95) => (c ? new Promise<Blob | null>((ok) => c.toBlob(ok, type, q)) : null);
async function drawn(b: Blob | null, w: number, h: number): Promise<HTMLCanvasElement | null> {
  if (!b) return null;
  const m = await createImageBitmap(b), c = document.createElement('canvas'); c.width = w; c.height = h; c.getContext('2d', { willReadFrequently: true })!.drawImage(m, 0, 0, w, h); m.close(); return c;
}
/** a panel weighs three pictures: few are held at once, the others come back from the browser in a moment */
const HOLD = 6, SIDE = 1500;

async function make(p: Project, s: Shot, g: Page, page: ImageAsset, k: string, onLoad?: (pr: number) => void): Promise<void> {
  // what is shown stays shown while something more is looked for
  if (typeof cache.get(k) !== 'object') cache.set(k, 'pending');
  const r = s.rect, { img, k: q } = sharpest(g, page), z = Math.min(1, SIDE / Math.max(r.w * q, r.h * q)), art = document.createElement('canvas');
  art.width = Math.max(16, Math.round(r.w * q * z)); art.height = Math.max(16, Math.round(r.h * q * z));
  const x = art.getContext('2d', { willReadFrequently: true })!; x.imageSmoothingQuality = 'high'; x.drawImage(img, r.x * q, r.y * q, r.w * q, r.h * q, 0, 0, art.width, art.height);
  const part = (b: Rect): Rect => ({ x: (b.x - r.x) / r.w, y: (b.y - r.y) / r.h, w: b.w / r.w, h: b.h / r.h }), mid = (b: Rect) => b.x + b.w / 2 > r.x && b.x + b.w / 2 < r.x + r.w && b.y + b.h / 2 > r.y && b.y + b.h / 2 < r.y + r.h, large = (a: Rect, b: Rect) => b.w * b.h - a.w * a.h;
  const letters = [...(g.letters ?? []), ...(s.balloons ?? [])].filter(mid).map(part), { depthMap } = await import('./layers'), P = await import('./alivePrep'), M = await import('./aliveMatter');
  const depth = await depthMap(p, s, onLoad).catch(() => null), id = 'alive:' + k;
  let kept = await idb.get<Kept>('media', id).catch(() => undefined), found: AliveFound;
  // too small a computer for the finder: nothing floats by itself and the eyes stay as they are, the rest lives; one word at a time (asked together, the second is hardly looked for)
  const { boxesOf, canFind } = await import('./findThing'), able = canFind((navigator as Navigator & { deviceMemory?: number }).deviceMemory), want = wants(p, s);
  // the finder could not be had this time: what it did not see is not written down as « nothing there »
  let missed = false; const seen = async (thing: string) => (able ? boxesOf((await blobOf(art, 'image/jpeg', 0.92))!, thing, onLoad).catch(() => { missed = true; return []; }) : []);
  if (kept?.v === 1) found = { figure: shares(kept.figure), hair: shares(kept.hair), cloth: shares(kept.cloth), back: await drawn(kept.back, art.width, art.height), bare: await drawn(kept.bare, art.width, art.height) };
  else {
    const faces = (g.faces?.length ? g.faces : await (await import('./drawnFaces')).drawnFaces(page.img, page.width, page.height).catch(() => [])).filter(mid).sort(large), face = faces[0] ? part(faces[0]) : null, body = (g.bodies ?? []).filter(mid).sort(large)[0];
    const hair = face && P.hairOf(await seen('hair'), face);
    const taps = (cueOf(s).taps ?? []).map((t) => ({ x: (t.x - r.x) / r.w, y: (t.y - r.y) / r.h })).filter((t) => t.x > 0 && t.y > 0 && t.x < 1 && t.y < 1);
    found = await P.findAlive({ key: k, art, face, body: body ? part(body) : null, hair, eyes: [], letters, taps, depth, redraw: p.look?.parallaxFill !== 'blur' });
    kept = { v: 1, figure: bytes(found.figure), hair: bytes(found.hair), cloth: bytes(found.cloth), back: await blobOf(found.back), bare: await blobOf(found.bare), eyes: null, face };
    if (!missed) void idb.put('media', id, kept).catch(() => undefined); // storage full: found again next time
  }
  if (!kept.eyes) { kept = { ...kept, eyes: kept.face ? P.eyesOf(await seen('eyes'), kept.face) : [] }; if (!missed) void idb.put('media', id, kept).catch(() => undefined); }
  if (kept.matter === undefined || (want !== '' && kept.asked !== want)) {
    const c = cueOf(s), at = (t?: Spot) => t && { x: (t.x - r.x) / r.w, y: (t.y - r.y) / r.h }, faces = (g.faces ?? []).filter(mid).map(part), bodies = (g.bodies ?? []).filter(mid).map(part), main = kept.face;
    const others = M.othersOf(main, faces, bodies);
    const matter = await M.findMatter({ key: k, art, n: P.N, figure: found.figure, letters, face: main, others, fistAt: at(c.punchAt), flyAt: at(c.flyAt), want: { mouth: want.startsWith('m'), fist: c.punch !== undefined && !c.punchAt }, seen: able ? seen : null }).catch((e) => { console.warn('Case vivante, ce qui bouge :', (e as Error).message); missed = true; return null; });
    const gone = matter?.fly && Float32Array.from(matter.fly, (v) => v / 255), clear = gone ? await P.refilled(found.back ?? art, gone, P.lettered(letters), p.look?.parallaxFill !== 'blur') : null;
    kept = { ...kept, matter, asked: want, clear: await blobOf(clear) }; if (!missed) void idb.put('media', id, kept).catch(() => undefined);
  }
  looked.set(k, want === '' ? kept.asked ?? '' : want);
  // what crosses is no longer in the scenery, nor in the figure
  const gone = kept.matter?.fly; if (gone) { found.back = (await drawn(kept.clear ?? null, art.width, art.height)) ?? found.back; if (found.figure) found.figure = found.figure.map((v, i) => Math.min(v, 1 - gone[i] / 255)); }
  const A = P.assembleAlive({ art, face: kept.face, eyes: kept.eyes ?? [], letters, depth }, found, kept.matter ?? null);
  shapes.set(k, A.shape); cache.set(k, A);
  const ready = [...cache].filter(([, v]) => typeof v === 'object'); for (const [old] of ready.slice(0, Math.max(0, ready.length - HOLD))) cache.delete(old);
  notifyMedia();
}

/** someone, seen from behind the light: head, neck, shoulders, one arm a little away from the body */
function shadowOfSomeone(): ImageData {
  const c = document.createElement('canvas'), x = c.getContext('2d', { willReadFrequently: true })!; c.width = c.height = 192; x.filter = 'blur(2.5px)'; x.fillStyle = '#fff'; x.beginPath();
  x.ellipse(94, 42, 19, 25, 0.05, 0, 7); x.fill(); x.beginPath(); x.moveTo(82, 58); x.bezierCurveTo(83, 78, 78, 82, 58, 88); x.bezierCurveTo(38, 94, 32, 108, 28, 132); x.lineTo(18, 200); x.lineTo(46, 200); x.lineTo(52, 150); x.lineTo(56, 200); x.lineTo(138, 200); x.lineTo(139, 148); x.lineTo(148, 200); x.lineTo(178, 200); x.bezierCurveTo(172, 160, 166, 128, 160, 112); x.bezierCurveTo(154, 94, 142, 91, 128, 87); x.bezierCurveTo(110, 82, 106, 76, 107, 58); x.closePath(); x.fill();
  const d = x.getImageData(0, 0, c.width, c.height); for (let i = 0; i < d.data.length; i += 4) { d.data[i] = d.data[i + 3]; d.data[i + 3] = 255; } return d;
}
let nobody: ImageData | null = null;
/** the panel at `t` seconds into the shot; `seen`: the part of the page the frame shows, `k`: screen pixels for one of the page */
export function drawAlive(ctx: CanvasRenderingContext2D, p: Project, s: Shot, { A, who }: { A: AliveParts; who: ImageData | null }, t: number, seen: Rect, k: number): void {
  const r = s.rect, x0 = Math.max(0, (seen.x - r.x) / r.w), y0 = Math.max(0, (seen.y - r.y) / r.h), x1 = Math.min(1, (seen.x + seen.w - r.x) / r.w), y1 = Math.min(1, (seen.y + seen.h - r.y) / r.h);
  if (x1 - x0 < 0.01 || y1 - y0 < 0.01) return;
  const cue = cueOf(s); if (cue.light !== undefined && !who) who = nobody ??= shadowOfSomeone();
  const d = Math.min(k, (A.w / r.w) * 1.25), look = aliveAt(A, t, s.duration, { ...cue, talk: A.more?.mouth ? talkAt(speaks(p, s), t) : 0, seed: (hashSeed(s.id) % 997) / 997 }, cue.light !== undefined ? who : null);
  // the drawing moves, nothing shines over it: unless the light was asked for, on this panel or for the whole video
  const c = paintAlive(A, litUp(p) || s.stage?.moment?.own ? look : { ...look, rays: 0, dust: 0, bloom: 0, burst: 0, lampK: 0 }, Math.max(8, Math.round((x1 - x0) * r.w * d)), Math.max(8, Math.round((y1 - y0) * r.h * d)), [x0, y0, x1, y1]);
  if (c) ctx.drawImage(c, r.x + x0 * r.w, r.y + y0 * r.h, (x1 - x0) * r.w, (y1 - y0) * r.h);
}

/** where the light of a living panel is, for a great moment: looked for in its scenery alone */
const heartOf = new WeakMap<AliveParts, { x: number; y: number }>();
function lightIn(A: AliveParts, words: Rect[]): { x: number; y: number } {
  const had = heartOf.get(A); if (had) return had;
  const n = 48, b = A.back, d = new Float32Array(n * n * 4), c = new Float32Array(n * n), step = Math.max(1, Math.floor(Math.min(b.width, b.height) / (n * 4)));
  for (let y = 0; y < b.height; y += step) for (let x = 0; x < b.width; x += step) { const i = (y * b.width + x) * 4, j = Math.min(n - 1, Math.floor((y / b.height) * n)) * n + Math.min(n - 1, Math.floor((x / b.width) * n)); for (let q = 0; q < 3; q++) d[j * 4 + q] += b.data[i + q]; c[j]++; }
  for (let j = 0; j < c.length; j++) for (let q = 0; q < 3; q++) d[j * 4 + q] /= Math.max(1, c[j]);
  const at = brightest(d, n, words); heartOf.set(A, at); return at;
}
/** the drawing of a panel alone, for a great moment whose layers could not be made */
const plainArt = new Map<string, { c: HTMLCanvasElement; sun: { x: number; y: number } }>();
function artOf(g: Page, r: Rect, words: Rect[]): { c: HTMLCanvasElement; sun: { x: number; y: number } } | null {
  const page = getImage(g.mediaId); if (!page) return null;
  const { img, k: q } = sharpest(g, page), key = `${g.fine ?? g.mediaId}:${q}:${r0(r)}:${words.length}`, had = plainArt.get(key); if (had) return had;
  const z = Math.min(1, SIDE / Math.max(r.w * q, r.h * q)), c = document.createElement('canvas'); c.width = Math.max(16, Math.round(r.w * q * z)); c.height = Math.max(16, Math.round(r.h * q * z));
  const x = c.getContext('2d', { willReadFrequently: true })!; x.imageSmoothingQuality = 'high'; x.drawImage(img, r.x * q, r.y * q, r.w * q, r.h * q, 0, 0, c.width, c.height);
  const s = document.createElement('canvas'); s.width = s.height = 32; const y = s.getContext('2d', { willReadFrequently: true })!; y.drawImage(c, 0, 0, 32, 32);
  const made = { c, sun: brightest(y.getImageData(0, 0, 32, 32).data, 32, words) }; if (plainArt.size > 2) plainArt.clear(); plainArt.set(key, made); return made;
}
/** a great moment (engine/grand) at `t` seconds into the shot: the living panel, then the light, the waves and what breaks */
export function drawGrand(ctx: CanvasRenderingContext2D, p: Project, s: Shot, ready: { A: AliveParts } | null, t: number, seen: Rect, k: number): void {
  const m = s.stage?.moment, g = pageOf(p, s), r = s.rect, act = m?.act ?? 'arrive', x0 = Math.max(0, (seen.x - r.x) / r.w), y0 = Math.max(0, (seen.y - r.y) / r.h), x1 = Math.min(1, (seen.x + seen.w - r.x) / r.w), y1 = Math.min(1, (seen.y + seen.h - r.y) / r.h);
  if (!g || x1 - x0 < 0.01 || y1 - y0 < 0.01) return;
  // the balloons and the faces of the panel, as shares of it: the light never comes from one
  const said = [...(g.letters ?? []), ...(s.balloons ?? [])], words = [...said, ...(g.faces ?? [])].filter((q) => q.x + q.w > r.x && q.x < r.x + r.w && q.y + q.h > r.y && q.y < r.y + r.h).map((q) => ({ x: (q.x - r.x) / r.w, y: (q.y - r.y) / r.h, w: q.w / r.w, h: q.h / r.h }));
  const art = ready ? null : artOf(g, r, words); if (!ready && !art) return;
  const A = ready?.A, seed = (hashSeed(s.id) % 997) / 997, W = A?.w ?? art!.c.width, H = A?.h ?? art!.c.height, told = blastAt(act, t - (m?.at ?? 0)), blast = litUp(p) ? told : sober(told), d = Math.min(k, (W / r.w) * 1.25), crop: [number, number, number, number] = [x0, y0, x1, y1];
  // a page cut out whole: the light is in the panel the camera dives to, beside the face and never on it
  const to = s.stage?.mix?.to, head = to && !m?.lightAt ? (g.faces ?? []).filter((f) => f.x + f.w / 2 > to.x && f.x + f.w / 2 < to.x + to.w && f.y + f.h / 2 > to.y && f.y + f.h / 2 < to.y + to.h).sort((a, b) => b.w * b.h - a.w * a.h)[0] : undefined;
  const eye = to && !head ? heroFocus(to, g) ?? { x: 0.5, y: 0.4 } : null, lit = m?.lightAt ?? (head ? { x: head.x + head.w / 2 + Math.sign(to!.x + to!.w / 2 - head.x - head.w / 2 || 1) * head.w * 1.1, y: Math.max(to!.y + to!.h * 0.16, head.y) } : eye && { x: to!.x + eye.x * to!.w, y: to!.y + eye.y * to!.h });
  const hand = lit ? { x: (lit.x - r.x) / r.w, y: (lit.y - r.y) / r.h } : undefined, sun = lightOf(act, hand, A?.more?.fist ?? null, A ? lightIn(A, words) : art!.sun, crop), look = A && aliveAt(A, t, s.duration, { seed });
  // no room far from the balloons (a pale sky full of them): a softer light, and they stay readable
  const near = said.reduce((m, q) => Math.min(m, Math.hypot(Math.max(0, (q.x - r.x) / r.w - sun.x, sun.x - (q.x + q.w - r.x) / r.w), Math.max(0, (q.y - r.y) / r.h - sun.y, sun.y - (q.y + q.h - r.y) / r.h))), 1), soft = Math.min(1, 0.3 + near / 0.28);
  const eased = soft < 1 ? { ...blast, flash: blast.flash * soft, glow: blast.glow * soft, rays: blast.rays * soft } : blast;
  // the living panel keeps its own light for itself: here one light only
  const c = paintGrand({ ...(A && look ? { alive: { A, L: { ...look, rays: 0, dust: 0, ...(litUp(p) ? {} : { bloom: 0 }), sway: look.sway * 1.4 } } } : { still: art!.c }), w: W, h: H, sun, warm: A?.warm ?? [0.78, 0.9, 1], blast: eased, jolt: joltAt(blast.shake, t, seed), seed }, Math.max(8, Math.round((x1 - x0) * r.w * d)), Math.max(8, Math.round((y1 - y0) * r.h * d)), crop);
  if (c) ctx.drawImage(c, r.x + x0 * r.w, r.y + y0 * r.h, (x1 - x0) * r.w, (y1 - y0) * r.h);
}
