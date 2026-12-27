/**
 * WHAT ELSE MOVES IN A PANEL (engine/alive): the fire, the smoke, the water and the lightning the artist drew, the lids,
 * the mouth, the fist, the ship. A judge of pictures (engine/clip) says what the panel shows; the colours of the
 * drawing say where; SAM 2.1 cuts out what jumps or crosses. When one of them is not sure, that one stays still.
 */
import { blur, widen, type AliveEye, type AliveMore, type Flow } from './alive';
import type { Seen } from './findThing';
import type { Rect } from '../types';

/** what is kept of the search, in shares of the panel */
export interface Matter {
  flow: Flow | null; /** does lightning, a beam, a power shine here? */ spark: boolean;
  /** the other characters, one outline each (N × N) */ others: Uint8Array[];
  mouth: Rect | null; fist: { x: number; y: number; r: number } | null; /** what crosses the panel (N × N) */ fly: Uint8Array | null;
}
const LABELS = ['fire and flames', 'an explosion', 'smoke', 'the sea or a river', 'lightning', 'a glowing beam of energy', 'clouds in the sky', 'a calm face', 'people talking', 'a forest', 'a building', 'a fist', 'a weapon', 'a spaceship', 'an airplane', 'the sun shining', 'a portrait with bright light behind'] as const;
type Label = (typeof LABELS)[number];
const words = new Map<readonly string[], Promise<ArrayLike<number>[]>>();
/** how much each label looks like the panel */
async function judge(art: HTMLCanvasElement, labels: readonly string[]): Promise<number[]> {
  const { embedImages, embedTexts, dot } = await import('./clip'), c = document.createElement('canvas'), x = c.getContext('2d')!, z = 224 / Math.max(art.width, art.height), w = art.width * z, h = art.height * z;
  c.width = c.height = 224; x.fillStyle = '#777'; x.fillRect(0, 0, 224, 224); x.imageSmoothingQuality = 'high'; x.drawImage(art, (224 - w) / 2, (224 - h) / 2, w, h);
  let texts = words.get(labels); if (!texts) words.set(labels, texts = embedTexts(labels.map((l) => `a comic book drawing of ${l}`)).catch((e) => { words.delete(labels); throw e; }));
  const [t, blob] = await Promise.all([texts, new Promise<Blob>((ok) => c.toBlob((b) => ok(b!), 'image/png'))]), [v] = await embedImages([blob]); return t.map((q) => dot(v, q));
}
/** the same, minus the best of them (0: this one; −0.01: nearly as much) */
export async function judged(art: HTMLCanvasElement): Promise<Record<Label, number>> { const s = await judge(art, LABELS), top = Math.max(...s); return Object.fromEntries(LABELS.map((l, i) => [l, s[i] - top])) as Record<Label, number>; }
/** pure: what the judge and the colours agree on. Shares of the scenery that look like each */
export function settle(j: Record<Label, number>, seen: { hot: number; pale: number; blue: number; bright: number; light: number }): { flow: Flow | null; spark: boolean } {
  const near = (gap: number, ...l: Label[]) => Math.max(...l.map((q) => j[q])) >= -gap;
  const flow: Flow | null = near(0.0062, 'fire and flames', 'an explosion') && seen.hot > 0.03 ? 'feu' : near(0.002, 'the sea or a river') && seen.blue > 0.12 ? 'eau' : near(0.0012, 'smoke', 'clouds in the sky') && seen.pale > 0.08 ? 'fumee' : null;
  return { flow, spark: near(0.009, 'lightning', 'a glowing beam of energy') && Math.max(j.lightning, j['a glowing beam of energy']) >= Math.max(j['a calm face'], j['people talking'], j['the sun shining'], j['a portrait with bright light behind']) && seen.bright > 0.006 && seen.bright < 0.4
    // a whole sky of light behind someone is a sun: it has its rays already (engine/alivePrep), it does not crackle
    && seen.light < 0.14 };
}

export interface Look { hot: Float32Array; pale: Float32Array; blue: Float32Array; bright: Float32Array; /** share of the scenery in full light */ light: number }
/** pure: n × n pixels → what looks like flames, smoke or clouds, water, a power; `off`: characters and lettering, where nothing is looked for */
export function matterOf(px: ArrayLike<number>, n: number, off: Float32Array): Look {
  const all: Look = { hot: new Float32Array(n * n), pale: new Float32Array(n * n), blue: new Float32Array(n * n), bright: new Float32Array(n * n), light: 0 }, l = new Float32Array(n * n), sat = new Float32Array(n * n), hue = new Float32Array(n * n);
  for (let i = 0; i < n * n; i++) {
    const r = px[i * 4] / 255, g = px[i * 4 + 1] / 255, b = px[i * 4 + 2] / 255, hi = Math.max(r, g, b), d = hi - Math.min(r, g, b);
    l[i] = 0.299 * r + 0.587 * g + 0.114 * b; sat[i] = hi ? d / hi : 0; hue[i] = !d ? 0 : ((hi === r ? ((g - b) / d + 6) % 6 : hi === g ? (b - r) / d + 2 : (r - g) / d + 4) * 60) % 360;
  }
  const wide = blur(l, n, Math.max(1, Math.round(n / 14)));
  let free = 1, lit = 0; const dark = new Float32Array(n * n);
  for (let i = 0; i < n * n; i++) {
    const X = i % n, Y = (i - X) / n, rim = Math.min(X, Y, n - 1 - X, n - 1 - Y) < n * 0.012, k = 1 - off[i], s = sat[i], h = hue[i], v = l[i];
    // the yellow and the orange of a flame, or the white in its heart
    all.hot[i] = k * (((h > 14 && h < 62 && s > 0.5) || (h > 340 && s > 0.75) || (h <= 14 && s > 0.7)) && v > 0.42 ? 1 : v > 0.93 && s < 0.3 ? 0.6 : 0);
    all.pale[i] = k * (v > 0.4 && s < 0.34 && !(v > 0.97 && s < 0.03) ? 1 : 0); all.blue[i] = k * (h > 165 && h < 250 && s > 0.22 && v > 0.12 ? 1 : 0);
    // much lighter than what is around it: a page in full light does not crackle
    all.bright[i] = (rim ? 0 : k) * (v > 0.8 && v - wide[i] > 0.17 ? 1 : v > 0.62 && v - wide[i] > 0.24 && s > 0.12 ? 0.8 : 0);
    if (k > 0.5) { free++; if (v > 0.85) lit++; } if (v < 0.3) dark[i] = 1;
  }
  all.light = lit / free; all.bright = fromHeart(all.bright, l, n);
  // specks are hatching, not matter
  for (const q of ['hot', 'pale', 'blue'] as const) { const m = blur(all[q], n, Math.max(1, Math.round(n / 64))); all[q] = m.map((v, i) => (v > 0.42 ? Math.min(1, (v - 0.42) * 3.2) : 0) * (1 - off[i])); }
  // a cloud drifts, not the birds nor the people drawn on it
  const ink = blur(widen(dark, n, 2), n, 1); all.pale = all.pale.map((v, i) => v * (1 - Math.min(1, ink[i] * 1.5)));
  return all;
}
/** pure: a power has a heart, nearly white, and it glows around; what is only light (a cloud, paper, skin) has no heart, what is
 * shut in by ink (a balloon the finder missed, an eye) does not glow: both are left out */
export function fromHeart(m: Float32Array, l: ArrayLike<number>, n: number): Float32Array {
  const out = new Float32Array(n * n), seen = new Uint8Array(n * n);
  for (let i = 0; i < m.length; i++) {
    if (seen[i] || m[i] <= 0) continue;
    const part = [i]; seen[i] = 1; let heart = 0;
    // strands of light a cell or two apart belong together
    for (let k = 0; k < part.length; k++) { const j = part[k], x = j % n, y = (j - x) / n; if (l[j] > 0.945) heart++; for (let b = -2; b <= 2; b++) for (let a = -2; a <= 2; a++) { const X = x + a, Y = y + b, q = Y * n + X; if (X >= 0 && Y >= 0 && X < n && Y < n && !seen[q] && m[q] > 0) { seen[q] = 1; part.push(q); } } }
    if (part.length <= n * 0.06 || heart <= part.length * 0.12) continue;
    const mine = new Set(part); let ring = 0, ink = 0;
    for (const j of part) { const x = j % n, y = (j - x) / n; for (const [a, b] of [[3, 0], [-3, 0], [0, 3], [0, -3]]) { const X = x + a, Y = y + b, q = Y * n + X; if (X >= 0 && Y >= 0 && X < n && Y < n && !mine.has(q)) { ring++; if (l[q] < 0.16) ink++; } } }
    if (ink <= ring * 0.66) for (const j of part) out[j] = m[j];
  }
  return out;
}
const share = (m: Float32Array) => { let n = 0; for (const v of m) n += v > 0.3 ? 1 : 0; return n / m.length; };
export const shares = (l: Look) => ({ hot: share(l.hot), pale: share(l.pale), blue: share(l.blue), bright: share(l.bright), light: l.light });
/** pure: where a mask lies: its middle, its way (unit), how long for its width */
export function axisOf(m: ArrayLike<number>, n: number, ax = 1, ay = 1): { x: number; y: number; dx: number; dy: number; long: number; k: number } {
  let k = 0, sx = 0, sy = 0; for (let i = 0; i < n * n; i++) { const v = m[i]; if (v > 0) { k += v; sx += v * ((i % n) + 0.5); sy += v * (Math.floor(i / n) + 0.5); } }
  if (!k) return { x: 0.5, y: 0.5, dx: 1, dy: 0, long: 1, k: 0 };
  const cx = sx / k, cy = sy / k; let a = 0, b = 0, c = 0;
  for (let i = 0; i < n * n; i++) { const v = m[i]; if (v > 0) { const x = ((i % n) + 0.5 - cx) * ax, y = (Math.floor(i / n) + 0.5 - cy) * ay; a += v * x * x; b += v * x * y; c += v * y * y; } }
  const t = 0.5 * Math.atan2(2 * b, a - c), mid = (a + c) / 2, d = Math.hypot((a - c) / 2, b);
  return { x: cx / n, y: cy / n, dx: Math.cos(t), dy: Math.sin(t), long: Math.sqrt((mid + d) / Math.max(1e-6, mid - d)), k: k / (n * n) };
}

/** pure: the mouth among what the finder saw: in the lower half of the face, no wider than it */
export function mouthOf(found: Seen[], face: Rect): Rect | null {
  const inFace = (b: Seen) => { const x = b.x + b.w / 2, y = b.y + b.h / 2; return x > face.x + face.w * 0.02 && x < face.x + face.w * 0.98 && y > face.y + face.h * 0.52 && y < face.y + face.h * 1.02; };
  const b = found.filter((q) => q.s > 0.33 && inFace(q) && q.w > face.w * 0.16 && q.w < face.w * 0.8 && q.h < face.h * 0.34).sort((p, q) => q.s - p.s)[0];
  return b ? { x: b.x, y: b.y, w: b.w, h: b.h } : null;
}
/** pure: the line between the lips is the darkest one across the middle of the mouth (px: w × h of the panel) */
export function lipLine(px: ArrayLike<number>, w: number, h: number, m: Rect): number {
  let best = m.y + m.h * 0.5, low = 1e9; const x0 = Math.floor((m.x + m.w * 0.28) * w), x1 = Math.ceil((m.x + m.w * 0.72) * w);
  for (let y = Math.floor((m.y + m.h * 0.18) * h); y < (m.y + m.h * 0.8) * h; y++) { let v = 0, k = 0; for (let x = x0; x < x1; x++) { const i = (y * w + x) * 4; v += 0.299 * px[i] + 0.587 * px[i + 1] + 0.114 * px[i + 2]; k++; } if (k && v / k < low) { low = v / k; best = (y + 0.5) / h; } }
  return best;
}
/** pure: is this eye drawn open, with a white and a pupil? A slit in the dark, a mask with white eyes do not blink */
export function opened(px: ArrayLike<number>, w: number, h: number, e: Rect): boolean {
  const l: number[] = []; for (let y = Math.floor((e.y + e.h * 0.2) * h); y < (e.y + e.h * 0.85) * h; y++) for (let x = Math.floor((e.x + e.w * 0.12) * w); x < (e.x + e.w * 0.88) * w; x++) { const i = (y * w + x) * 4; if (i >= 0 && i + 2 < px.length) l.push(0.299 * px[i] + 0.587 * px[i + 1] + 0.114 * px[i + 2]); }
  if (l.length < 24) return false;
  // the lid is made of the skin above the eye: under a heavy brow there is only ink to pull down
  let ink = 0, k = 0; for (let y = Math.max(0, Math.floor((e.y - e.h * 0.45) * h)); y < (e.y + e.h * 0.05) * h; y++) for (let x = Math.floor((e.x + e.w * 0.25) * w); x < (e.x + e.w * 0.75) * w; x++) { const i = (y * w + x) * 4; k++; if (0.299 * px[i] + 0.587 * px[i + 1] + 0.114 * px[i + 2] < 72) ink++; }
  if (ink > k * 0.24) return false;
  l.sort((a, b) => a - b); const at = (k: number) => l[Math.floor((l.length - 1) * k)]; return at(0.12) < 92 && at(0.88) > 104 && at(0.88) - at(0.12) > 62;
}

const WEARS = ['a superhero with a flowing cape', 'a person wearing a cloak', 'a superhero in a tight costume', 'a man in a suit', 'a close-up of a face', 'a woman with long hair', 'a person in casual clothes', 'an empty landscape'];
/** pure: beside the neck, above the arms, on the figure: where a cape held at the shoulders is seen first */
export function capePoints(face: Rect, figure: ArrayLike<number>, n: number): { x: number; y: number }[] {
  const cx = face.x + face.w / 2, on = (x: number, y: number) => x > 0.015 && x < 0.985 && y > 0.01 && y < 0.985 && figure[Math.floor(y * n) * n + Math.floor(x * n)] > 0.5, out: { x: number; y: number }[] = [];
  // on each side, the highest part of the figure past the neck, from the chin down (the hair is above): the arm is under it
  for (const s of [-1, 1]) for (const k of [1.3, 1.65, 2.5, 3.4]) { const x = cx + s * face.w * k; for (let y = face.y + face.h * 0.88; y < face.y + face.h * 2.6; y += face.h * 0.06) if (on(x, y) && on(x, y + face.h * 0.12)) { out.push({ x, y: y + face.h * 0.1 }); break; } }
  return out;
}
/** pure: is this piece a cape? It holds at the shoulders, leaves the face and the chest alone, and stands behind the chest (`near`: the depth map, side `m`) */
export function capeLike(mask: ArrayLike<number>, n: number, face: Rect, near: ArrayLike<number>, m: number): boolean {
  const cx = face.x + face.w / 2, at = (x: number, y: number) => { const X = Math.floor(x * n), Y = Math.floor(y * n); return X >= 0 && Y >= 0 && X < n && Y < n ? mask[Y * n + X] : 0; }, deep = (i: number) => near[Math.floor((Math.floor(i / n) / n) * m) * m + Math.floor(((i % n) / n) * m)];
  if (at(cx, face.y + face.h * 0.5) > 0.5 || at(cx, face.y + face.h * 1.7) > 0.5) return false;
  const l: number[] = [], chest: number[] = []; for (let i = 0; i < n * n; i++) if (mask[i] > 0.5) l.push(deep(i));
  for (let y = face.y + face.h * 1.35; y < Math.min(0.97, face.y + face.h * 2); y += 1 / n) for (let x = cx - face.w * 0.5; x < cx + face.w * 0.5; x += 1 / n) if (x > 0 && x < 1) chest.push(deep(Math.floor(y * n) * n + Math.floor(x * n)));
  const mid = (a: number[]) => a.sort((p, q) => p - q)[Math.floor(a.length / 2)] ?? 0;
  return l.length > n * n * 0.006 && l.length < n * n * 0.4 && chest.length > 8 && mid(l) < mid(chest) - 0.035;
}
/** the cape of the figure, found without being shown: only when the judge sees one; nothing when a piece could be an arm */
export async function findCape(q: { key: string; art: HTMLCanvasElement; n: number; face: Rect; figure: Float32Array; near: ArrayLike<number>; nearN: number }): Promise<Float32Array | null> {
  const s = await judge(q.art, WEARS); if (s.indexOf(Math.max(...s)) !== 0) return null;
  const { samMask } = await import('./samCut'), cx = q.face.x + q.face.w / 2, f = q.face; let out: Float32Array | null = null;
  for (const p of capePoints(f, q.figure, q.n)) {
    if (out && out[Math.floor(p.y * q.n) * q.n + Math.floor(p.x * q.n)] > 0.5) continue;
    const m = await samMask('alive:' + q.key, q.art, { box: null, points: [{ ...p, keep: true }, { x: cx, y: f.y + f.h * 0.6, keep: false }, ...(f.y + f.h * 1.7 < 0.98 ? [{ x: cx, y: f.y + f.h * 1.7, keep: false }] : [])] });
    if (m && capeLike(m, q.n, f, q.near, q.nearN)) out = out ? out.map((v, i) => Math.max(v, m[i])) as Float32Array : m;
  }
  return out;
}

export interface MatterAsk {
  key: string; art: HTMLCanvasElement; n: number; figure: Float32Array | null; letters: Rect[]; /** the main face, the other faces and bodies */ face: Rect | null; others: Rect[];
  /** what a hand touched: this jumps at the screen, this crosses the panel */ fistAt?: { x: number; y: number }; flyAt?: { x: number; y: number }; /** must a mouth, a fist be looked for? */ want: { mouth: boolean; fist: boolean };
  /** the finder, null when this computer is too small for it */ seen: ((thing: string) => Promise<Seen[]>) | null;
}
const boxed = (l: Rect[], n: number, m: number) => { const o = new Float32Array(n * n); for (const b of l) for (let y = Math.max(0, Math.floor((b.y - m) * n)); y < Math.min(n, Math.ceil((b.y + b.h + m) * n)); y++) for (let x = Math.max(0, Math.floor((b.x - m) * n)); x < Math.min(n, Math.ceil((b.x + b.w + m) * n)); x++) o[y * n + x] = 1; return o; };
export const pixels = (art: HTMLCanvasElement, w: number, h = w) => { const c = document.createElement('canvas'), x = c.getContext('2d', { willReadFrequently: true })!; c.width = w; c.height = h; x.imageSmoothingQuality = 'high'; x.drawImage(art, 0, 0, w, h); return x.getImageData(0, 0, w, h).data; };
const bytes = (m: Float32Array) => Uint8Array.from(m, (v) => Math.round(v * 255));
/** seconds: what this panel holds, once */
export async function findMatter(q: MatterAsk): Promise<Matter> {
  const { samMask } = await import('./samCut'), { n } = q, key = 'alive:' + q.key, others: Float32Array[] = [], part = (m: Float32Array) => { let k = 0; for (const v of m) if (v > 0.5) k++; return k / m.length; };
  const over = (a: Float32Array, b: Float32Array) => { let k = 0, all = 0; for (let i = 0; i < a.length; i++) if (a[i] > 0.5) { all++; if (b[i] > 0.5) k++; } return k / Math.max(1, all); };
  for (const b of q.others.slice(0, 3)) {
    const m = await samMask(key, q.art, { box: b, points: [{ x: b.x + b.w / 2, y: b.y + b.h * 0.42, keep: true }] }), k = m ? part(m) : 0;
    if (m && k > 0.012 && k < 0.5 && (!q.figure || over(m, q.figure) < 0.3) && !others.some((o) => over(m, o) > 0.5)) others.push(m);
  }
  const j = await judged(q.art).catch(() => null), off = boxed(q.letters, n, 0.008); for (const m of [q.figure, ...others]) if (m) for (let i = 0; i < off.length; i++) off[i] = Math.max(off[i], m[i]);
  // a face nobody could cut out: its light hair would pass for lightning, its skin for fire
  const it = j && !(q.face && !q.figure) ? settle(j, shares(matterOf(pixels(q.art, n), n, off))) : { flow: null, spark: false };
  let mouth: Rect | null = null; if (q.want.mouth && q.face && q.seen) mouth = mouthOf(await q.seen('mouth'), q.face);
  // a fist, a weapon: where it was touched, else what the finder is sure of
  const round = (m: Float32Array | null, at?: { x: number; y: number }) => { const k = m ? part(m) : 0; if (!m || k < 0.002 || k > 0.4) return null; const a = axisOf(m, n, q.art.width / Math.min(q.art.width, q.art.height), q.art.height / Math.min(q.art.width, q.art.height)), U = Math.min(q.art.width, q.art.height); return { x: at?.x ?? a.x, y: at?.y ?? a.y, r: Math.min(0.34, Math.max(0.09, Math.sqrt((k * q.art.width * q.art.height) / U / U / Math.PI) * (at ? 0.8 : 1.05))) }; };
  let fist: Matter['fist'] = null;
  if (q.fistAt) fist = round(await samMask(key, q.art, { box: null, points: [{ ...q.fistAt, keep: true }] }), q.fistAt) ?? { ...q.fistAt, r: 0.16 };
  else if (q.want.fist && q.seen) for (const thing of ['fist', ...(j && j['a weapon'] > -0.008 ? ['weapon'] : [])]) {
    const b = (await q.seen(thing)).find((s) => s.s >= 0.36 && s.w * s.h < 0.3 && s.w * s.h > 0.004 && !(q.face && s.x < q.face.x + q.face.w / 2 && s.x + s.w > q.face.x + q.face.w / 2 && s.y < q.face.y + q.face.h / 2 && s.y + s.h > q.face.y + q.face.h / 2));
    if (b) { const U = Math.min(q.art.width, q.art.height); fist = { x: b.x + b.w / 2, y: b.y + b.h / 2, r: Math.min(0.34, Math.max(0.09, (Math.max(b.w * q.art.width, b.h * q.art.height) / U) * 0.55)) }; break; }
  }
  let fly: Float32Array | null = null; const ok = (m: Float32Array | null) => (m && part(m) > 0.0015 && part(m) < 0.3 ? m : null);
  if (q.flyAt) fly = ok(await samMask(key, q.art, { box: null, points: [{ ...q.flyAt, keep: true }] }));
  else if (q.seen && j && Math.max(j['a spaceship'], j['an airplane']) > -0.001) { const b = (await q.seen(j['a spaceship'] >= j['an airplane'] ? 'spaceship' : 'airplane')).find((s) => s.s >= 0.45 && s.w * s.h < 0.3); if (b) fly = ok(await samMask(key, q.art, { box: b, points: [] })); }
  return { ...it, others: others.map(bytes), mouth, fist, fly: fly && bytes(fly) };
}

const DARK = 0.42; // the plane that does not move (engine/alivePrep)
/** quick: from what was found to what the card reads */
export function assembleMatter(q: { art: HTMLCanvasElement; n: number; figure: Float32Array | null; letters: Rect[]; near: ArrayLike<number>; nearN: number; eyes: Rect[] }, m: Matter): AliveMore {
  const { n } = q, w = q.art.width, h = q.art.height, U = Math.min(w, h), full = pixels(q.art, w, h), off = boxed(q.letters, n, 0.008), masks = m.others.map((o) => Float32Array.from(o, (v) => v / 255));
  const all = Float32Array.from(off); for (const o of [q.figure, ...masks]) if (o) for (let i = 0; i < all.length; i++) all[i] = Math.max(all[i], o[i]);
  const look = matterOf(pixels(q.art, n), n, all), flowing = m.flow === 'feu' ? look.hot : m.flow === 'eau' ? look.blue : m.flow === 'fumee' ? look.pale : null;
  const soft = (a: Float32Array, wide: number, r: number) => blur(widen(a, n, wide), n, r), flow = flowing && soft(flowing, 1, 3).map((v, i) => v * (1 - all[i])), spark = m.spark ? soft(look.bright, 1, 1) : null;
  // each other character stands on one plane: its own, as near as the depth map says of its middle
  const near = new Float32Array(n * n), step = q.nearN / n; for (let i = 0; i < near.length; i++) near[i] = q.near[Math.floor(Math.floor(i / n) * step) * q.nearN + Math.floor((i % n) * step)];
  for (const o of masks) { const l: number[] = []; for (let i = 0; i < o.length; i += 3) if (o[i] > 0.5) l.push(near[i]); if (!l.length) continue; l.sort((a, b) => a - b); const z = l[Math.floor(l.length / 2)], wide = widen(o, n, 2); for (let i = 0; i < near.length; i++) if (wide[i] > 0.5) near[i] = z; }
  const planes = blur(near, n, 1), words = blur(off, n, 3), stuff = new ImageData(n, n);
  for (let i = 0; i < n * n; i++) { stuff.data[i * 4] = (flow?.[i] ?? 0) * 255; stuff.data[i * 4 + 1] = Math.min(1, spark?.[i] ?? 0) * 255; stuff.data[i * 4 + 2] = (planes[i] + (DARK - planes[i]) * Math.min(1, words[i] * 1.4)) * 255; stuff.data[i * 4 + 3] = 255; }
  const a = spark && axisOf(spark, n, w / U, h / U), tint = [0, 0, 0]; let sum = 1e-6;
  if (spark) { const small = pixels(q.art, n); for (let i = 0; i < n * n; i++) { const R = small[i * 4], G = small[i * 4 + 1], B = small[i * 4 + 2], hi = Math.max(R, G, B, 1), k = spark[i] * ((hi - Math.min(R, G, B)) / hi) * hi; tint[0] += R * k; tint[1] += G * k; tint[2] += B * k; sum += k; } }
  const top = Math.max(1, ...tint.map((v) => v / sum)), fly = m.fly && Float32Array.from(m.fly, (v) => v / 255);
  const eye = (e: Rect) => opened(full, w, h, e) && (e.h * h) / U > 0.012;
  return {
    stuff, flow: m.flow, lids: q.eyes.slice(0, 4).map(eye),
    spark: a && a.k > 0.002 ? { k: 1, tint: (sum > 1 ? tint.map((v) => 0.35 + 0.65 * (v / sum / top)) : [0.75, 0.88, 1]) as [number, number, number], x: a.x, y: a.y, ax: a.dx, ay: a.dy, line: a.long > 4.5 } : null,
    mouth: m.mouth ? { x: m.mouth.x + m.mouth.w / 2, y: lipLine(full, w, h, m.mouth), rx: (m.mouth.w * w) / U / 2, ry: (m.mouth.h * h) / U / 2 } as AliveEye : null, fist: m.fist, fly: fly ? crossing(full, w, h, fly, n) : null,
  };
}
/** what crosses, cut out, and its way: along its length, from the edge it is nearest to behind it */
function crossing(px: ArrayLike<number>, w: number, h: number, m: Float32Array, n: number): AliveMore['fly'] {
  const U = Math.min(w, h), a = axisOf(m, n, w / U, h / U), cut = new ImageData(w, h), soft = blur(m, n, 1), s = wayOf(a);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = (y * w + x) * 4, fx = Math.min(n - 1.001, (x / w) * n), fy = Math.min(n - 1.001, (y / h) * n), X = Math.floor(fx), Y = Math.floor(fy), u = fx - X, v = fy - Y, at = (p: number, r: number) => soft[Math.min(n - 1, r) * n + Math.min(n - 1, p)]; cut.data[i] = px[i]; cut.data[i + 1] = px[i + 1]; cut.data[i + 2] = px[i + 2]; cut.data[i + 3] = 255 * Math.min(1, Math.max(0, ((at(X, Y) * (1 - u) + at(X + 1, Y) * u) * (1 - v) + (at(X, Y + 1) * (1 - u) + at(X + 1, Y + 1) * u) * v - 0.3) * 2.5)); }
  return { cut, dx: (a.dx * s * U) / w, dy: (a.dy * s * U) / h };
}
/** pure: which way along its length: away from the nearest edge, so that it has room to go through */
export const wayOf = (a: { x: number; y: number; dx: number; dy: number }): 1 | -1 => { const v = a.dx * (0.5 - a.x) + a.dy * (0.5 - a.y); return Math.abs(v) < 0.02 ? (a.dx >= 0 ? 1 : -1) : v > 0 ? 1 : -1; };
