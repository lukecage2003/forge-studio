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
  flow: Flow | null; /** does lightning, a beam, a power shine here? */ spark: boolean; /** the bright spots that are something else: a sun, a shield (N × N) */ cold?: Uint8Array;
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
export function settle(j: Record<Label, number>, seen: { hot: number; pale: number; blue: number; bright: number; light: number }): { flow: Flow | null; spark: boolean; /** how sure the close look must be */ sure: number } {
  const near = (gap: number, ...l: Label[]) => Math.max(...l.map((q) => j[q])) >= -gap;
  const flow: Flow | null = near(0.0062, 'fire and flames', 'an explosion') && seen.hot > 0.03 ? 'feu' : near(0.002, 'the sea or a river') && seen.blue > 0.12 ? 'eau' : near(0.0012, 'smoke', 'clouds in the sky') && seen.pale > 0.08 ? 'fumee' : null;
  return { flow, spark: near(0.009, 'lightning', 'a glowing beam of energy') && Math.max(j.lightning, j['a glowing beam of energy']) >= Math.max(j['a calm face'], j['people talking'], j['the sun shining'], j['a portrait with bright light behind']) && seen.bright > 0.006 && seen.bright < 0.4,
    // a whole sky of light behind someone is most often a sun: it has its rays already (engine/alivePrep). Only what is plainly a power up close crackles there
    sure: seen.light < 0.14 ? 0.003 : 0.012 };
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
  // nor any line drawn there, even a light one: what stands out of its surroundings
  const round = blur(l, n, Math.max(1, Math.round(n / 85))); for (let i = 0; i < n * n; i++) if (Math.abs(l[i] - round[i]) > 0.055) dark[i] = 1;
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
/** pure: the bright spots, largest first; what is a cell or two apart is one spot (`cells`) */
export function spotsOf(m: ArrayLike<number>, n: number): (Rect & { cells: number[] })[] {
  const seen = new Uint8Array(n * n), out: (Rect & { cells: number[] })[] = [], R = Math.max(1, Math.round(n / 40));
  for (let i = 0; i < n * n; i++) {
    if (seen[i] || m[i] <= 0.3) continue;
    const part = [i]; seen[i] = 1; let x0 = n, y0 = n, x1 = 0, y1 = 0;
    for (let k = 0; k < part.length; k++) {
      const j = part[k], x = j % n, y = (j - x) / n; x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y);
      for (let b = Math.max(0, y - R); b <= Math.min(n - 1, y + R); b++) for (let a = Math.max(0, x - R); a <= Math.min(n - 1, x + R); a++) { const q = b * n + a; if (!seen[q] && m[q] > 0.3) { seen[q] = 1; part.push(q); } }
    }
    out.push({ x: x0 / n, y: y0 / n, w: (x1 - x0 + 1) / n, h: (y1 - y0 + 1) / n, cells: part });
  }
  return out.sort((a, b) => b.cells.length - a.cells.length);
}
const POWERS = ['lightning', 'a glowing beam of energy', 'an energy blast exploding', 'a glowing ball of energy', 'glowing magic light'];
const STILL = ['the sun in the sky', 'a lamp', 'a shiny metal object', 'white letters', 'a speech balloon', 'white clothes', 'a face', 'blond hair', 'the sky'], SPOTS = [...POWERS, ...STILL];
/** each large bright spot seen up close: a sun, a shield, a balloon the finder missed do not crackle; it takes more than a hair's breadth. Null: none of them is a power */
async function coldSpots(art: HTMLCanvasElement, bright: Float32Array, n: number, sure: number): Promise<Uint8Array | null> {
  const all = spotsOf(bright, n), sum = all.reduce((a, s) => a + s.cells.length, 0), cold = new Uint8Array(n * n); let warm = 0;
  for (const s of all.slice(0, 4)) {
    if (s.cells.length < sum * 0.1) break;
    const side = Math.max(s.w * art.width * 1.5, s.h * art.height * 1.5, Math.min(art.width, art.height) * 0.3), c = document.createElement('canvas'), x = c.getContext('2d')!;
    c.width = c.height = 224; x.fillStyle = '#777'; x.fillRect(0, 0, 224, 224); x.imageSmoothingQuality = 'high'; x.drawImage(art, (s.x + s.w / 2) * art.width - side / 2, (s.y + s.h / 2) * art.height - side / 2, side, side, 0, 0, 224, 224);
    const v = await judge(c, SPOTS); if (Math.max(...v.slice(0, POWERS.length)) > Math.max(...v.slice(POWERS.length)) + sure) warm++; else for (const i of s.cells) cold[i] = 1;
  }
  return warm ? cold : null;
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

/** pure: is this face the head of that body? In its upper part, near its middle: a hero with wide arms has other people's faces in the same box */
export const headOf = (f: Rect, b: Rect) => Math.abs(f.x + f.w / 2 - b.x - b.w / 2) < b.w * 0.27 && f.y + f.h / 2 > b.y - b.h * 0.1 && f.y + f.h / 2 < b.y + b.h * 0.45;
/** pure: the others: their body, else what stands under their face, largest first; `main`: the face of the one in front */
export type Other = Rect & { face?: Rect };
export function othersOf(main: Rect | null, faces: Rect[], bodies: Rect[]): Other[] {
  // of all the faces in a body, one is its own: the largest
  const own = (b: Rect) => [...(main ? [main] : []), ...faces].filter((f) => headOf(f, b)).sort((p, q) => q.w * q.h - p.w * p.h)[0], same = (a: Rect, b: Rect) => Math.abs(a.x + a.w / 2 - b.x - b.w / 2) < a.w * 0.5 && Math.abs(a.y + a.h / 2 - b.y - b.h / 2) < a.h * 0.5;
  const theirs = bodies.map((b) => ({ b, f: own(b) })).filter((o) => !main || !(o.f ? same(main, o.f) : headOf(main, o.b)));
  return [...theirs.map((o): Other => ({ ...o.b, face: o.f })), ...faces.filter((f) => f.h > 0.1 && (!main || !same(main, f)) && !theirs.some((o) => o.f && same(o.f, f))).map((f): Other => { const x = Math.max(0, f.x - f.w), y = Math.max(0, f.y - f.h * 0.35); return { x, y, w: Math.min(1, f.x + f.w * 2) - x, h: Math.min(1, f.y + f.h * 3.85) - y, face: f }; })].sort((a, b) => b.w * b.h - a.w * a.h);
}

export interface MatterAsk {
  key: string; art: HTMLCanvasElement; n: number; figure: Float32Array | null; letters: Rect[]; /** the main face, the other characters */ face: Rect | null; others: Other[];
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
    const f = b.face, h = q.face; // shown by the face when there is one, and told who is not meant
    const m = await samMask(key, q.art, { box: b, points: [f ? { x: f.x + f.w / 2, y: f.y + f.h * 0.6, keep: true } : { x: b.x + b.w / 2, y: b.y + b.h * 0.42, keep: true }, ...(f && h ? [{ x: h.x + h.w / 2, y: h.y + h.h * 0.5, keep: false }] : [])] }), k = m ? part(m) : 0;
    if (m && k > 0.012 && k < 0.5 && (!q.figure || over(m, q.figure) < 0.3) && !others.some((o) => over(m, o) > 0.5)) others.push(m);
  }
  const j = await judged(q.art).catch(() => null), off = boxed(q.letters, n, 0.008); for (const m of [q.figure, ...others]) if (m) for (let i = 0; i < off.length; i++) off[i] = Math.max(off[i], m[i]);
  // a face nobody could cut out: its skin would pass for fire, its light hair for lightning. No fire then, and only a plain power, away from it
  const f = q.figure ? null : q.face, bare = f && boxed([{ x: f.x - f.w * 0.5, y: f.y - f.h * 0.5, w: f.w * 2, h: f.h * 1.8 }], n, 0); if (bare) for (let i = 0; i < off.length; i++) off[i] = Math.max(off[i], bare[i]);
  const seen = j && matterOf(pixels(q.art, n), n, off), it = seen ? settle(j!, shares(seen)) : { flow: null, spark: false, sure: 0 }, flow = bare ? null : it.flow;
  const cold = it.spark ? await coldSpots(q.art, seen!.bright, n, bare ? 0.012 : it.sure).catch(() => null) : null; if (cold && bare) for (let i = 0; i < cold.length; i++) if (bare[i]) cold[i] = 1;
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
  return { flow, spark: !!cold, ...(cold?.some(Boolean) ? { cold } : {}), others: others.map(bytes), mouth, fist, fly: fly && bytes(fly) };
}

const DARK = 0.42; // the plane that does not move (engine/alivePrep)
/** quick: from what was found to what the card reads */
export function assembleMatter(q: { art: HTMLCanvasElement; n: number; figure: Float32Array | null; letters: Rect[]; near: ArrayLike<number>; nearN: number; eyes: Rect[] }, m: Matter): AliveMore {
  const { n } = q, w = q.art.width, h = q.art.height, U = Math.min(w, h), full = pixels(q.art, w, h), off = boxed(q.letters, n, 0.008), masks = m.others.map((o) => Float32Array.from(o, (v) => v / 255));
  const all = Float32Array.from(off); for (const o of [q.figure, ...masks]) if (o) for (let i = 0; i < all.length; i++) all[i] = Math.max(all[i], o[i]);
  const look = matterOf(pixels(q.art, n), n, all), flowing = m.flow === 'feu' ? look.hot : m.flow === 'eau' ? look.blue : m.flow === 'fumee' ? look.pale : null;
  const soft = (a: Float32Array, wide: number, r: number) => blur(widen(a, n, wide), n, r), flow = flowing && soft(flowing, 1, 3).map((v, i) => v * (1 - all[i])), spark = m.spark ? soft(m.cold ? look.bright.map((v, i) => (m.cold![i] ? 0 : v)) as Float32Array : look.bright, 1, 1) : null;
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
/** pure: how much each pixel belongs to what was cut out, and its colour without the scenery behind it. The outline is a coarse
 * one: near it, only what differs from the scenery around counts, so that a small flyer takes no rim of sky along */
export function cutClean(px: ArrayLike<number>, w: number, h: number, m: Float32Array, n: number): Uint8ClampedArray {
  const out = new Uint8ClampedArray(w * h * 4), soft = blur(m, n, 1), deep = blur(m, n, 2), wide = widen(m, n, 2), away = m.map((_, i) => (wide[i] > 0.1 ? 0 : 1)) as Float32Array, r = Math.max(1, Math.round(n / 85)), sum = blur(away, n, r);
  // the scenery around, cell by cell
  const back = [0, 1, 2].map((c) => { const a = new Float32Array(n * n); for (let i = 0; i < n * n; i++) if (away[i]) { const x = Math.min(w - 1, Math.floor((((i % n) + 0.5) / n) * w)), y = Math.min(h - 1, Math.floor(((Math.floor(i / n) + 0.5) / n) * h)); a[i] = px[(y * w + x) * 4 + c]; } return blur(a, n, r); });
  const at = (a: Float32Array, x: number, y: number) => { const fx = Math.max(0, Math.min(n - 1.001, (x / w) * n - 0.5)), fy = Math.max(0, Math.min(n - 1.001, (y / h) * n - 0.5)), X = Math.floor(fx), Y = Math.floor(fy), u = fx - X, v = fy - Y; return (a[Y * n + X] * (1 - u) + a[Y * n + X + 1] * u) * (1 - v) + (a[(Y + 1) * n + X] * (1 - u) + a[(Y + 1) * n + X + 1] * u) * v; };
  const far: number[] = [], seen: { i: number; a: number; d: number; inner: number }[] = [];
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const a = Math.min(1, Math.max(0, (at(soft, x, y) - 0.2) * 2.5)); if (a <= 0) continue;
    const i = (y * w + x) * 4, k = at(sum, x, y), b = k > 0.02 ? back.map((q) => at(q, x, y) / k) : null, d = b ? Math.hypot(px[i] - b[0], px[i + 1] - b[1], px[i + 2] - b[2]) : 1e3;
    seen.push({ i, a, d, inner: Math.min(1, Math.max(0, (at(deep, x, y) - 0.9) * 10)) }); if (b && a > 0.9) far.push(d);
  }
  far.sort((p, q) => p - q); const full = Math.max(28, (far[Math.floor(far.length * 0.8)] ?? 60) * 0.62);
  // on the rim, where drawing and sky are mixed, the colour is that of the drawing just inside
  const core = [0, 1, 2, 3].map(() => new Float32Array(n * n)), ownOf = (p: { d: number; inner: number }) => Math.max(p.inner, Math.min(1, Math.max(0, (p.d / full - 0.3) / 0.6)));
  for (const p of seen) if (ownOf(p) >= 1) { const q = p.i / 4, x = q % w, j = Math.floor(((q - x) / w / h) * n) * n + Math.floor((x / w) * n); for (let c = 0; c < 3; c++) core[c][j] += px[p.i + c]; core[3][j]++; }
  const near = core.map((q) => blur(q, n, 1));
  for (const p of seen) {
    const own = ownOf(p), a = p.a * own; if (a < 0.02) continue;
    const q = p.i / 4, x = q % w, y = (q - x) / w, k = own < 1 ? at(near[3], x, y) : 0;
    for (let c = 0; c < 3; c++) out[p.i + c] = k > 0.01 ? px[p.i + c] * own * own + (at(near[c], x, y) / k) * (1 - own * own) : px[p.i + c];
    out[p.i + 3] = 255 * a;
  }
  return out;
}
/** what crosses, cut out, and its way: along its length, from the edge it is nearest to behind it */
function crossing(px: ArrayLike<number>, w: number, h: number, m: Float32Array, n: number): AliveMore['fly'] {
  const U = Math.min(w, h), a = axisOf(m, n, w / U, h / U), cut = new ImageData(w, h), s = wayOf(a); cut.data.set(cutClean(px, w, h, m, n));
  return { cut, dx: (a.dx * s * U) / w, dy: (a.dy * s * U) / h };
}
/** pure: which way along its length: away from the nearest edge, so that it has room to go through */
export const wayOf = (a: { x: number; y: number; dx: number; dy: number }): 1 | -1 => { const v = a.dx * (0.5 - a.x) + a.dy * (0.5 - a.y); return Math.abs(v) < 0.02 ? (a.dx >= 0 ? 1 : -1) : v > 0 ? 1 : -1; };
