/**
 * A panel that comes alive, in the edit: finds what it needs once for each panel (engine/alivePrep: some seconds with a
 * graphics card, half a minute without), keeps it in the browser, and draws the instant (engine/alive, gl/alive).
 * Without WebGL 2, or as long as nothing is ready, the panel is simply shown.
 */
import { idb } from '../lib/db';
import type { Page, Project, Rect, Shot } from '../types';
import { aliveAt, type AliveCue, type AliveParts } from './alive';
import type { AliveFound } from './alivePrep';
import { paintAlive } from './gl/alive';
import { getImage, notifyMedia, type ImageAsset } from './media';
import { hashSeed } from './rng';
import { sharpest } from './upscale';

type Entry = AliveParts | 'pending' | 'none';
/** the panels whose eyes were looked for: only when they are to light up */
const looked = new Set<string>();
const cache = new Map<string, Entry>(), jobs = new Map<string, Promise<void>>(), shapes = new Map<string, ImageData | null>();
const r0 = (r: Rect) => [r.x, r.y, r.w, r.h].map(Math.round).join(':');
const cueOf = (s: Shot): AliveCue & { taps?: { x: number; y: number }[] } => s.stage?.moment?.alive ?? {};
const keyOf = (g: Page, s: Shot) => `${g.fine ?? g.mediaId}:${r0(s.rect)}${cueOf(s).taps?.length ? ':' + hashSeed(JSON.stringify(cueOf(s).taps)) : ''}`;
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
    if (typeof had === 'object') { cache.delete(k); cache.set(k, had); if (cueOf(q).eyes === undefined || looked.has(k)) return; }
    if (jobs.has(k)) { await jobs.get(k); if (cueOf(q).eyes === undefined || looked.has(k)) return; } else if (had === 'none') return;
    const job = make(p, q, g, page, k, onLoad).catch((e) => { console.warn('Case vivante :', (e as Error).message); cache.set(k, 'none'); shapes.set(k, null); }).finally(() => jobs.delete(k)); jobs.set(k, job);
    return job;
  };
  // its outline is enough: once known, the panel itself may have left the memory
  if (n && !shapes.has(keyOf(pageOf(p, n)!, n))) await one(n);
  await one(s);
}

interface Kept { v: 1; figure: Uint8Array | null; hair: Uint8Array | null; cloth: Uint8Array | null; back: Blob | null; bare: Blob | null; /** null: not looked for yet */ eyes: Rect[] | null; face: Rect | null }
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
  const letters = [...(g.letters ?? []), ...(s.balloons ?? [])].filter(mid).map(part), { depthMap } = await import('./layers'), P = await import('./alivePrep');
  const depth = await depthMap(p, s, onLoad).catch(() => null), id = 'alive:' + k;
  let kept = await idb.get<Kept>('media', id).catch(() => undefined), found: AliveFound;
  // too small a computer for the finder: nothing floats by itself and the eyes stay as they are, the rest lives; one word at a time (asked together, the second is hardly looked for)
  const { boxesOf, canFind } = await import('./findThing'), able = canFind((navigator as Navigator & { deviceMemory?: number }).deviceMemory), lit = cueOf(s).eyes !== undefined;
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
  if (lit && !kept.eyes) { kept = { ...kept, eyes: kept.face ? P.eyesOf(await seen('eyes'), kept.face) : [] }; if (!missed) void idb.put('media', id, kept).catch(() => undefined); }
  if (kept.eyes) looked.add(k);
  const A = P.assembleAlive({ art, face: kept.face, eyes: kept.eyes ?? [], letters, depth }, found);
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
export function drawAlive(ctx: CanvasRenderingContext2D, s: Shot, { A, who }: { A: AliveParts; who: ImageData | null }, t: number, seen: Rect, k: number): void {
  const r = s.rect, x0 = Math.max(0, (seen.x - r.x) / r.w), y0 = Math.max(0, (seen.y - r.y) / r.h), x1 = Math.min(1, (seen.x + seen.w - r.x) / r.w), y1 = Math.min(1, (seen.y + seen.h - r.y) / r.h);
  if (x1 - x0 < 0.01 || y1 - y0 < 0.01) return;
  const cue = cueOf(s); if (cue.light !== undefined && !who) who = nobody ??= shadowOfSomeone();
  const d = Math.min(k, (A.w / r.w) * 1.25), look = aliveAt(A, t, s.duration, { ...cue, seed: (hashSeed(s.id) % 997) / 997 }, cue.light !== undefined ? who : null);
  const c = paintAlive(A, look, Math.max(8, Math.round((x1 - x0) * r.w * d)), Math.max(8, Math.round((y1 - y0) * r.h * d)), [x0, y0, x1, y1]);
  if (c) ctx.drawImage(c, r.x + x0 * r.w, r.y + y0 * r.h, (x1 - x0) * r.w, (y1 - y0) * r.h);
}
