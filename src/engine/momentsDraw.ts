/**
 * The drawing of the strong moments (engine/moments chooses them and does the geometry). Everything is painted over or
 * behind the real panel, never into it; a pure function of the time in the shot, so the preview and the export match.
 */
import type { Rect } from '../types';
import type { Layers } from './layers';
import { dropAt, DROP_HIT, figureFrom, shards, TITLE_TIME, type Air, type Edge, type Figure, type Leap, type Pt } from './moments';
import { EASE } from './motion';
import { hashSeed, rng } from './rng';

type Ctx = CanvasRenderingContext2D;
const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v)), lerp = (a: number, b: number, k: number) => a + (b - a) * k;
const FONT = '"Anton", Impact, sans-serif';
const rgb = (hex: string) => { const n = parseInt(hex.replace('#', '').padEnd(6, '0').slice(0, 6), 16) || 0; return [n >> 16, (n >> 8) & 255, n & 255] as const; };
const rgba = (hex: string, a: number) => `rgba(${rgb(hex).join(',')},${a})`;
/** towards black (k < 0) or white (k > 0) */
const shade = (hex: string, k: number) => `rgb(${rgb(hex).map((v) => Math.round(k < 0 ? v * (1 + k) : v + (255 - v) * k)).join(',')})`;

/* ------------------------------------------------------------ the figure */

const GRID = 40;
const figures = new WeakMap<Layers, Figure | null>();
/** where the figure of a panel is, read once from its layer */
export function figureIn(L: Layers): Figure | null {
  const had = figures.get(L);
  if (had !== undefined) return had;
  const c = document.createElement('canvas'); c.width = c.height = GRID;
  const x = c.getContext('2d', { willReadFrequently: true })!; x.imageSmoothingQuality = 'high'; x.drawImage(L.fg, 0, 0, GRID, GRID);
  const d = x.getImageData(0, 0, GRID, GRID).data, a = new Float32Array(GRID * GRID);
  for (let i = 0; i < a.length; i++) a[i] = d[i * 4 + 3] / 255;
  const f = figureFrom(a, GRID);
  figures.set(L, f);
  return f;
}
/** page px → screen px */
export interface Map2 { k: number; x: (v: number) => number; y: (v: number) => number }
/** already drawn in page px */
export const ONE: Map2 = { k: 1, x: (v) => v, y: (v) => v };

/** the figure laid over its panel, larger by `s` around the point that does not move */
export function drawFigure(ctx: Ctx, L: Layers, panel: Rect, leap: Leap, s: number, m: Map2, shadow = 0, dx = 0, px = 1) {
  const c = leap.clip;
  ctx.save();
  ctx.beginPath(); ctx.rect(m.x(c.x), m.y(c.y), c.w * m.k, c.h * m.k); ctx.clip();
  if (shadow > 0) { ctx.shadowColor = `rgba(0,0,0,${0.6 * shadow})`; ctx.shadowBlur = 38 * shadow; ctx.shadowOffsetY = 14 * shadow * Math.min(1, px); }
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(L.fg, m.x(leap.ax + (panel.x - leap.ax) * s) + dx, m.y(leap.ay + (panel.y - leap.ay) * s), panel.w * s * m.k, panel.h * s * m.k);
  ctx.restore();
}
/** how far out he is at one moment: he sets off at once, then keeps coming a little */
export const leapTime = (since: number, left: number) => (since <= 0 ? 0 : 0.86 * EASE.push(clamp(since / 0.42, 0, 1)) + 0.14 * clamp(since / Math.max(0.5, since + left), 0, 1));

/** echoes of the figure behind it: it has just come through there at full speed */
export function drawTrail(ctx: Ctx, L: Layers, panel: Rect, clip: Rect, side: number, since: number, m: Map2, tint: string) {
  if (since < 0 || since > 0.75) return;
  const out = EASE.push(clamp(since / 0.16, 0, 1)), back = 1 - EASE.enter(clamp((since - 0.12) / 0.6, 0, 1)), k = out * back, n = 7, far = panel.w * m.k * 0.34;
  if (k <= 0.01) return;
  const g = ghost(L, tint);
  ctx.save();
  ctx.beginPath(); ctx.rect(m.x(clip.x), m.y(clip.y), clip.w * m.k, clip.h * m.k); ctx.clip();
  for (let i = n; i >= 1; i--) {
    ctx.globalAlpha = k * 0.62 * (1 - i / (n + 1.5));
    ctx.drawImage(i % 2 ? g : L.fg, m.x(panel.x) + side * far * (i / n) * k, m.y(panel.y), panel.w * m.k, panel.h * m.k);
  }
  ctx.restore();
}
const ghosts = new WeakMap<Layers, Map<string, HTMLCanvasElement>>();
/** the outline of the figure in one flat colour (small when it is only seen passing); `edge`: grown by so many of its pixels, for a rim of light or of cut paper */
export function ghost(L: Layers, tint: string, most = 900, edge = 0): HTMLCanvasElement {
  const id = `${tint}:${most}:${edge}`, all = ghosts.get(L) ?? new Map<string, HTMLCanvasElement>(), had = all.get(id);
  if (had) return had;
  const k = Math.min(1, most / Math.max(L.fg.width, L.fg.height)), c = document.createElement('canvas'); c.width = Math.max(2, Math.round(L.fg.width * k)); c.height = Math.max(2, Math.round(L.fg.height * k));
  const x = c.getContext('2d')!; x.imageSmoothingQuality = 'high';
  if (edge) for (let i = 0; i < 20; i++) x.drawImage(L.fg, Math.cos((i / 20) * Math.PI * 2) * edge, Math.sin((i / 20) * Math.PI * 2) * edge, c.width, c.height);
  x.drawImage(L.fg, 0, 0, c.width, c.height); x.globalCompositeOperation = 'source-in'; x.fillStyle = tint; x.fillRect(0, 0, c.width, c.height);
  all.set(id, c); if (all.size > 4) all.delete(all.keys().next().value!);
  ghosts.set(L, all);
  return c;
}

/** a noise lettered in the drawing comes out of the page: larger, a little askew, it lands and trembles */
export function noiseTime(since: number): { s: number; rot: number } {
  if (since <= 0) return { s: 1, rot: 0 };
  const k = clamp(since / 0.2, 0, 1), over = 1 + 0.36 * Math.exp(-7 * Math.max(0, since - 0.2)) * Math.cos(26 * Math.max(0, since - 0.2));
  return { s: 1 + 0.42 * EASE.enter(k) * (k < 1 ? 1 : over), rot: -0.05 * EASE.enter(k) };
}

/* ------------------------------------------------------------ words */

/** letters that make `text` as wide as `w`, no taller than `most` */
export function sizeFor(ctx: Ctx, text: string, w: number, most: number): number {
  ctx.save(); ctx.font = `100px ${FONT}`;
  const s = Math.min(most, (w / Math.max(1, ctx.measureText(text).width)) * 100);
  ctx.restore();
  return s;
}
/** the size of the word behind the figure, and the box it really takes: a short word stops at a height, well before the edges */
export function wordBox(ctx: Ctx, text: string, view: { w: number; h: number }, solid: boolean): { size: number; w: number; h: number } {
  const wide = view.w * (solid ? 0.86 : 0.94), size = sizeFor(ctx, text, wide, view.h * 0.17);
  ctx.save(); ctx.font = `100px ${FONT}`; const w = (ctx.measureText(text).width / 100) * size; ctx.restore();
  // turned in space, the word in relief is a little narrower
  return { size, w: w * (solid ? 0.93 : 1), h: size * (solid ? 1.2 : 1.02) };
}
/** a word standing right behind the figure, as wide as the frame */
export function drawWord(ctx: Ctx, text: string, cx: number, y: number, size: number, since: number, left: number, tint: string) {
  if (since < 0) return;
  const e = EASE.push(clamp(since / 0.34, 0, 1)), out = clamp(left / 0.18, 0, 1), h = size * 1.02;
  ctx.save();
  ctx.beginPath(); ctx.rect(cx - 9999, y - size * 0.12, 19998, h + size * 0.2); ctx.clip();
  ctx.globalAlpha = out;
  ctx.translate(cx, y + h / 2 + (1 - e) * h * 1.1); ctx.scale(1 + 0.03 * clamp(since / 3, 0, 1), 1);
  ctx.font = `${size}px ${FONT}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.shadowColor = 'rgba(0,0,0,0.55)'; ctx.shadowBlur = size * 0.12;
  const g = ctx.createLinearGradient(0, -h / 2, 0, h / 2); g.addColorStop(0, shade(tint, 0.25)); g.addColorStop(1, tint);
  ctx.fillStyle = g; ctx.fillText(text, 0, size * 0.045);
  ctx.restore();
}

const solids = new Map<string, { face: HTMLCanvasElement; side: HTMLCanvasElement }>();
/** a word in relief, turned in space, standing in the scene: its face, and its thickness going away behind it */
export function drawSolidWord(ctx: Ctx, text: string, cx: number, y: number, size: number, since: number, left: number, tint: string) {
  if (since < 0) return;
  const key = `${text}:${Math.round(size)}:${tint}`;
  let had = solids.get(key);
  if (!had) {
    const make = (fill: string, light?: string) => {
      const c = document.createElement('canvas'), x = c.getContext('2d')!;
      x.font = `${size}px ${FONT}`;
      c.width = Math.ceil(x.measureText(text).width + size * 0.1); c.height = Math.ceil(size * 1.2);
      x.font = `${size}px ${FONT}`; x.textBaseline = 'middle'; x.textAlign = 'center';
      if (light) { const g = x.createLinearGradient(0, 0, 0, c.height); g.addColorStop(0.1, light); g.addColorStop(0.9, fill); x.fillStyle = g; } else x.fillStyle = fill;
      x.fillText(text, c.width / 2, c.height / 2 + size * 0.04);
      return c;
    };
    had = { face: make(tint, shade(tint, 0.45)), side: make(shade(tint, -0.62)) };
    if (solids.size > 10) solids.delete(solids.keys().next().value!);
    if (typeof document === 'undefined' || !document.fonts || document.fonts.check(`40px ${FONT}`)) solids.set(key, had);
  }
  const { face, side } = had, W = face.width, H = face.height, e = EASE.push(clamp(since / 0.5, 0, 1)), turn = lerp(1.25, 0.42, e) - 0.05 * clamp(since / 3, 0, 1), depth = size * 0.3, eye = W * 1.5;
  ctx.save();
  ctx.globalAlpha = clamp(since / 0.12, 0, 1) * clamp(left / 0.18, 0, 1);
  const sin = Math.sin(turn), cos = Math.cos(turn), step = Math.max(2, Math.round(W / 220));
  // a point of the letters, `u` from the middle and `z` behind the face, seen by an eye in front of the scene
  const see = (u: number, z: number) => { const X = u * cos + z * sin, Z = u * sin - z * cos + z * 2 * cos, k = eye / (eye + Z); return { x: cx + X * k, k }; };
  const put = (c: HTMLCanvasElement, z: number) => { for (let u = 0; u < W; u += step) { const a = see(u - W / 2, z), b = see(Math.min(W, u + step) - W / 2, z), k = (a.k + b.k) / 2; if (b.x > a.x) ctx.drawImage(c, u, 0, Math.min(step, W - u), H, a.x, y + (H / 2) * (1 - k) + H * (1 - k) * 0.35, b.x - a.x + 0.7, H * k); } };
  for (let i = 10; i >= 1; i--) put(side, (i / 10) * depth);
  put(face, 0);
  ctx.restore();
}

/** the point inside a word where the letters are the thickest: the camera goes through there */
const holes = new Map<string, Pt>();
function throughLetter(text: string): Pt {
  const had = holes.get(text);
  if (had) return had;
  const c = document.createElement('canvas'); c.width = 480; c.height = 160;
  const x = c.getContext('2d', { willReadFrequently: true })!, s = sizeFor(x, text, 470, 150);
  x.font = `${s}px ${FONT}`; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillStyle = '#fff'; x.fillText(text, 240, 80);
  const d = x.getImageData(0, 0, 480, 160).data, r = new Float32Array(480 * 160);
  let best = { x: 240, y: 80, r: 0 };
  // the largest square of ink ending at each pixel; its centre is far from every edge
  for (let j = 1; j < 160; j++) for (let i = 1; i < 480; i++) { const k = j * 480 + i; if (d[k * 4 + 3] < 128) continue; r[k] = 1 + Math.min(r[k - 1], r[k - 480], r[k - 481]); const mid = Math.abs(i - r[k] / 2 - 240) / 240; if (r[k] - mid * 2 > best.r) best = { x: i - r[k] / 2, y: j - r[k] / 2, r: r[k] - mid * 2 }; }
  const p = { x: (best.x - 240) / s, y: (best.y - 80) / s };
  if (typeof document === 'undefined' || !document.fonts || document.fonts.check(`40px ${FONT}`)) holes.set(text, p);
  return p;
}
/** `picture` seen through the letters of a title; false once the picture is whole */
export function drawTitle(ctx: Ctx, picture: HTMLCanvasElement, text: string, cx: number, cy: number, w: number, most: number, local: number, tint: string): boolean {
  const T = TITLE_TIME.read + TITLE_TIME.through;
  if (local >= T) return false;
  const W = picture.width, H = picture.height, x = picture.getContext('2d')!, size = sizeFor(x, text, w, most), k = clamp((local - TITLE_TIME.read) / TITLE_TIME.through, 0, 1), s = lerp(0.94, 1, EASE.enter(clamp(local / 0.5, 0, 1))) * Math.exp(Math.log((Math.hypot(W, H) * 1.6) / (size * 0.1)) * Math.pow(k, 1.9)), p = throughLetter(text);
  const word = (c: Ctx, how: 'fill' | 'stroke') => { c.translate(cx + p.x * size, cy + p.y * size); c.scale(s, s); c.translate(-p.x * size, -p.y * size); c.font = `${size}px ${FONT}`; c.textAlign = 'center'; c.textBaseline = 'middle'; if (how === 'fill') c.fillText(text, 0, 0); else c.strokeText(text, 0, 0); };
  x.save(); x.setTransform(1, 0, 0, 1, 0, 0); x.globalCompositeOperation = 'destination-in'; x.fillStyle = '#000'; word(x, 'fill'); x.restore();
  ctx.drawImage(picture, 0, 0);
  // the letters keep a line around them as long as they are letters
  if (k < 0.8) { ctx.save(); ctx.globalAlpha = 1 - k / 0.8; ctx.strokeStyle = tint; ctx.lineWidth = Math.max(1.5, size * 0.022) / Math.sqrt(s); ctx.lineJoin = 'round'; word(ctx, 'stroke'); ctx.restore(); }
  return true;
}

/* ------------------------------------------------------------ ink, edges, weather */

/** ink thrown from behind the panel: a blot, jets that end in a drop, and drops. It opens at once and then dries where it is */
export function drawInk(ctx: Ctx, card: Rect, U: number, since: number, left: number, tint: string, seed: string) {
  if (since < 0) return;
  const r = rng(hashSeed(seed)), cx = card.x + card.w / 2, cy = card.y + card.h / 2, e = EASE.snap(clamp(since / 0.3, 0, 1)), creep = 1 + 0.03 * clamp(since / 2, 0, 1), k = e * creep;
  ctx.save();
  ctx.globalAlpha = clamp(left / 0.12, 0, 1);
  ctx.fillStyle = tint; ctx.strokeStyle = tint; ctx.lineCap = 'round';
  // the side of the card in a direction: the ink starts there
  const edge = (a: number) => { const c = Math.abs(Math.cos(a)) || 1e-6, s = Math.abs(Math.sin(a)) || 1e-6; return Math.min(card.w / 2 / c, card.h / 2 / s); };
  const n = 90, bump = Array.from({ length: 9 }, () => ({ f: 2 + Math.floor(r() * 9), p: r() * 6.283, a: r() }));
  ctx.beginPath();
  for (let i = 0; i <= n; i++) {
    const a = (i / n) * Math.PI * 2, w = bump.reduce((t, b) => t + b.a * Math.sin(b.f * a + b.p), 0) / 9, R = edge(a) * 0.93 + U * (0.045 + 0.15 * w) * k;
    ctx[i ? 'lineTo' : 'moveTo'](cx + Math.cos(a) * R, cy + Math.sin(a) * R);
  }
  ctx.closePath(); ctx.fill();
  for (let i = 0; i < 40; i++) {
    const a = r() * Math.PI * 2, L = U * (0.07 + 0.3 * r() * r()), w = U * (0.006 + 0.016 * r()), far = edge(a) + L * k, c = Math.cos(a), s = Math.sin(a), base = edge(a) * 0.9, nx = -s, ny = c;
    // a jet is wide at its root and thin before its drop
    ctx.beginPath(); ctx.moveTo(cx + c * base + nx * w * 2.4, cy + s * base + ny * w * 2.4); ctx.quadraticCurveTo(cx + c * lerp(base, far, 0.45) + nx * w * 0.5, cy + s * lerp(base, far, 0.45) + ny * w * 0.5, cx + c * far, cy + s * far);
    ctx.quadraticCurveTo(cx + c * lerp(base, far, 0.45) - nx * w * 0.5, cy + s * lerp(base, far, 0.45) - ny * w * 0.5, cx + c * base - nx * w * 2.4, cy + s * base - ny * w * 2.4); ctx.closePath(); ctx.fill();
    ctx.beginPath(); ctx.arc(cx + c * far, cy + s * far, w * (0.9 + r() * 0.8) * e, 0, 7); ctx.fill();
  }
  for (let i = 0; i < 54; i++) {
    const a = r() * Math.PI * 2, d = edge(a) + U * (0.06 + 0.42 * r()) * k, q = U * 0.013 * Math.pow(r(), 2.2) + U * 0.002;
    ctx.beginPath(); ctx.ellipse(cx + Math.cos(a) * d, cy + Math.sin(a) * d, q * (1 + (1 - e) * 2), q, a, 0, 7); ctx.fill();
  }
  ctx.restore();
}

/** the outline of a card made alive: chipped by anger, trembling with fear. Points in screen px */
export function edgeOf(poly: Pt[], edge: Edge, U: number, t: number, seed: string, keep: Rect[] = []): Pt[] {
  if (edge === 'doux' || poly.length < 3) return poly;
  const r = rng(hashSeed(seed) + (edge === 'tremble' ? Math.floor(t * 11) * 7919 : 0)), out: Pt[] = [], step = U * (edge === 'casse' ? 0.05 : 0.036);
  let turn = 0; for (let i = 0; i < poly.length; i++) { const a = poly[i], b = poly[(i + 1) % poly.length]; turn += a.x * b.y - b.x * a.y; }
  const s = turn > 0 ? 1 : -1;
  poly.forEach((a, i) => {
    const b = poly[(i + 1) % poly.length], L = Math.hypot(b.x - a.x, b.y - a.y), n = Math.max(1, Math.round(L / step));
    if (L < 1) return;
    // the side towards the middle of the card
    const nx = (-(b.y - a.y) / L) * s, ny = ((b.x - a.x) / L) * s;
    out.push(a);
    for (let k = 1; k < n; k++) {
      const u = (k + (edge === 'casse' ? (r() - 0.5) * 0.7 : 0)) / n, deep = edge === 'casse' ? U * (r() < 0.16 ? 0.03 + 0.028 * r() : 0.009 * r()) : (r() - 0.35) * U * 0.011;
      const x = lerp(a.x, b.x, u), y = lerp(a.y, b.y, u), m = U * 0.012;
      // never into a word
      const read = keep.some((o) => x + nx * deep > o.x - m && x + nx * deep < o.x + o.w + m && y + ny * deep > o.y - m && y + ny * deep < o.y + o.h + m);
      out.push(read ? { x, y } : { x: x + nx * deep, y: y + ny * deep });
    }
  });
  return out;
}
/** the edges of a picture fade into nothing: a memory */
export function featherEdge(x: Ctx, card: Rect, f: number, W: number, H: number) {
  x.save(); x.setTransform(1, 0, 0, 1, 0, 0); x.globalAlpha = 1; x.globalCompositeOperation = 'destination-in';
  for (const [a, b, across] of [[card.x, card.x + card.w, true], [card.y, card.y + card.h, false]] as const) {
    const L = Math.max(1, b - a), g = across ? x.createLinearGradient(a, 0, b, 0) : x.createLinearGradient(0, a, 0, b), q = Math.min(0.5, f / L);
    // a cosine, not a straight ramp: no line is seen where the fade begins
    for (let i = 0; i <= 6; i++) { const k = 0.5 - 0.5 * Math.cos((Math.PI * i) / 6); g.addColorStop((i / 6) * q, `rgba(0,0,0,${k})`); g.addColorStop(1 - (i / 6) * q, `rgba(0,0,0,${k})`); }
    x.fillStyle = g; x.fillRect(0, 0, W, H);
  }
  x.restore();
}
/** cracks that start on the edge and go a little into the panel */
export function drawCracks(ctx: Ctx, card: Rect, U: number, since: number, tint: string, seed: string, keep: Rect[] = []) {
  const r = rng(hashSeed(seed + 'fentes')), k = EASE.push(clamp(since / 0.35, 0, 1));
  ctx.save(); ctx.lineJoin = 'bevel'; ctx.lineCap = 'butt';
  for (let i = 0; i < 6; i++) {
    const side = i % 4, u = 0.1 + 0.8 * r(), a0 = [Math.PI / 2, Math.PI, -Math.PI / 2, 0][side], from: Pt = side === 0 ? { x: card.x + u * card.w, y: card.y } : side === 1 ? { x: card.x + card.w, y: card.y + u * card.h } : side === 2 ? { x: card.x + u * card.w, y: card.y + card.h } : { x: card.x, y: card.y + u * card.h };
    let a = a0 + (r() - 0.5) * 0.9, x = from.x, y = from.y; const pts = [from], n = 5;
    for (let j = 0; j < n; j++) { const L = U * (0.02 + 0.035 * r()); a += (r() - 0.5) * 1.3; a = lerp(a, a0, 0.3); x += Math.cos(a) * L; y += Math.sin(a) * L; pts.push({ x, y }); }
    // never across a word
    if (pts.some((q) => keep.some((o) => q.x > o.x - U * 0.01 && q.x < o.x + o.w + U * 0.01 && q.y > o.y - U * 0.01 && q.y < o.y + o.h + U * 0.01))) continue;
    const seen = k * n;
    for (const [dx, w, col] of [[0, 0.0062, '#0b0b0d'], [U * 0.0022, 0.0016, rgba(tint, 0.85)]] as const) for (let j = 0; j < n && j < seen; j++) {
      const f = clamp(seen - j, 0, 1), p = pts[j], q = pts[j + 1];
      ctx.strokeStyle = col; ctx.lineWidth = Math.max(1, U * w * (1 - j / (n + 0.5)));
      ctx.beginPath(); ctx.moveTo(p.x + dx, p.y + dx); ctx.lineTo(lerp(p.x, q.x, f) + dx, lerp(p.y, q.y, f) + dx); ctx.stroke();
    }
  }
  ctx.restore();
}

/** rain, snow or embers inside the panel, in front of its scenery. `t` = seconds of the video */
export function drawAir(ctx: Ctx, air: Air, card: Rect, U: number, t: number, alpha: number, seed: string) {
  if (alpha <= 0) return;
  const r = rng(hashSeed(seed + air)), n = air === 'pluie' ? 210 : air === 'neige' ? 110 : 60, area = clamp((card.w * card.h) / (U * U), 0.35, 1.6), wrap = (v: number, m: number) => ((v % m) + m) % m;
  ctx.save();
  for (let i = 0; i < n * area; i++) {
    const near = 0.35 + 0.65 * r(), x0 = r(), y0 = r(), p = r() * 6.283;
    if (air === 'pluie') {
      const L = U * 0.075 * near, v = card.h + L * 2, y = card.y - L + wrap(y0 * v + t * U * 2.5 * near, v), x = card.x + wrap(x0 * (card.w + L) - (y - card.y) * 0.16, card.w + L);
      ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x - L * 0.16, y + L);
      // a dark edge first, so that a streak is seen on a clear sky as well as on a dark one
      const w = Math.max(0.9, U * 0.0036 * near); ctx.strokeStyle = `rgba(18,34,60,${alpha * 0.3 * near})`; ctx.lineWidth = w * 2.2; ctx.stroke();
      ctx.strokeStyle = `rgba(232,241,252,${alpha * 0.9 * near})`; ctx.lineWidth = w; ctx.stroke();
    } else if (air === 'neige') {
      const q = U * 0.0065 * near * (0.7 + 0.6 * r()), v = card.h + q * 4, y = card.y - q * 2 + wrap(y0 * v + t * U * 0.17 * near, v), x = card.x + wrap(x0 * card.w + Math.sin(t * 0.9 + p) * U * 0.03, card.w);
      ctx.beginPath(); ctx.arc(x, y, q * 1.35, 0, 7); ctx.fillStyle = `rgba(18,34,60,${alpha * 0.22 * near})`; ctx.fill();
      ctx.beginPath(); ctx.arc(x, y, q, 0, 7); ctx.fillStyle = `rgba(255,255,255,${alpha * 0.95 * near})`; ctx.fill();
    } else {
      const v = card.h * 1.1, up = wrap(y0 * v + t * U * 0.26 * near, v), y = card.y + card.h - up, x = card.x + wrap(x0 * card.w + Math.sin(t * 1.7 + p) * U * 0.035 + up * 0.08, card.w), life = 1 - up / v, q = U * 0.0042 * near * (0.6 + 0.4 * Math.sin(t * 9 + p * 5));
      // its own colour first, so that it is an ember on a clear sky too
      ctx.globalCompositeOperation = 'source-over'; ctx.fillStyle = `rgba(240,96,20,${alpha * life})`; ctx.beginPath(); ctx.arc(x, y, q, 0, 7); ctx.fill(); ctx.globalCompositeOperation = 'lighter';
      const g = ctx.createRadialGradient(x, y, 0, x, y, q * 4.5); g.addColorStop(0, `rgba(255,214,140,${alpha * life})`); g.addColorStop(0.25, `rgba(255,132,40,${alpha * 0.75 * life})`); g.addColorStop(1, 'rgba(255,80,10,0)');
      ctx.fillStyle = g; ctx.fillRect(x - q * 4.5, y - q * 4.5, q * 9, q * 9);
    }
  }
  ctx.restore();
}

/* ------------------------------------------------------------ from one panel to the next */

const broken = new Map<string, ReturnType<typeof shards>>();
/** the picture `A` in pieces flying off the blow; what is under it is already drawn */
export function drawShards(ctx: Ctx, A: HTMLCanvasElement, a: number, hit: Pt, seed: string) {
  const W = A.width, H = A.height, U = Math.min(W, H), key = `${seed}:${W}x${H}`;
  let l = broken.get(key);
  if (!l) { l = shards(W, H, hit, 46, rng(hashSeed(seed))); if (broken.size > 12) broken.delete(broken.keys().next().value!); broken.set(key, l); }
  // cracked first, for an instant, then gone
  const crack = clamp(a / 0.16, 0, 1), t = clamp((a - 0.13) / 0.87, 0, 1), r = rng(hashSeed(seed + 'vol'));
  for (const { poly, c } of l) {
    const dx = c.x - hit.x, dy = c.y - hit.y, d = Math.hypot(dx, dy) || 1, soon = clamp(1.25 - d / (U * 1.5), 0.5, 1.25), spin = (r() - 0.5) * 5, lift = r(), u = t * soon;
    const x = c.x + (dx / d) * U * (0.5 + 0.7 * lift) * u, y = c.y + (dy / d) * U * 0.5 * u - U * 0.16 * u + U * 2.3 * u * u, s = 1 + (lift - 0.3) * 0.7 * u, gap = 1 - 0.012 * crack;
    if (y - U * 0.4 > H) continue;
    ctx.save();
    ctx.translate(x, y); ctx.rotate(spin * u); ctx.scale(s * gap * Math.max(0.12, Math.abs(Math.cos(spin * u * 0.8))), s * gap);
    ctx.beginPath(); poly.forEach((p, i) => ctx[i ? 'lineTo' : 'moveTo'](p.x - c.x, p.y - c.y)); ctx.closePath();
    ctx.save(); ctx.clip(); ctx.drawImage(A, -c.x, -c.y); if (u > 0) { ctx.globalCompositeOperation = 'source-atop'; ctx.fillStyle = spin > 0 ? `rgba(255,255,255,${0.16 * Math.min(1, u * 3)})` : `rgba(0,0,0,${0.3 * Math.min(1, u * 3)})`; ctx.fillRect(-c.x, -c.y, W, H); } ctx.restore();
    ctx.restore();
  }
}

/** the panel `B` falls on the one before, which is knocked out of the frame. Both alone on nothing */
export function drawDrop(ctx: Ctx, A: HTMLCanvasElement, B: HTMLCanvasElement, a: number, side: number) {
  const W = A.width, H = A.height, after = clamp((a - DROP_HIT) / (1 - DROP_HIT), 0, 1), k = dropAt(a), tilt = side * 0.075 * (1 - Math.min(1, a / DROP_HIT)) - side * 0.016 * Math.sin(after * Math.PI * 2) * (1 - after);
  ctx.save();
  ctx.translate(W / 2 - side * W * 0.05 * after, H / 2 + H * (0.012 * Math.min(1, after * 8) + 1.35 * after * after)); ctx.rotate(-side * 0.42 * after); ctx.translate(-W / 2, -H / 2);
  ctx.drawImage(A, 0, 0);
  ctx.restore();
  ctx.save();
  ctx.translate(W / 2, H / 2 - (1 - k) * H * 1.02); ctx.rotate(tilt); const s = 1 + 0.12 * (1 - Math.min(1, a / DROP_HIT)); ctx.scale(s, s); ctx.translate(-W / 2, -H / 2);
  ctx.drawImage(B, 0, 0);
  ctx.restore();
}
/** the frame jolts when something heavy lands or two panels meet: [x, y] in px, `since` in seconds */
export function jolt(since: number, U: number, k = 1): [number, number] {
  if (since < 0 || since > 0.36) return [0, 0];
  const f = U * 0.016 * k * Math.pow(1 - since / 0.36, 2);
  return [Math.sin(since * 71) * f * 0.6, Math.cos(since * 83) * f];
}

/** short lines thrown from the place where two panels meet */
export function drawClash(ctx: Ctx, x: number, y: number, U: number, since: number, tint: string, seed: string) {
  if (since < 0 || since > 0.4) return;
  const r = rng(hashSeed(seed)), k = since / 0.4, e = EASE.enter(k);
  ctx.save(); ctx.lineCap = 'round'; ctx.globalAlpha = 1 - k * k;
  for (let i = 0; i < 34; i++) {
    const a = r() * Math.PI * 2, d = U * (0.06 + 0.42 * r()) * e, L = U * (0.03 + 0.09 * r()) * (1 - k), w = U * (0.002 + 0.006 * r());
    ctx.strokeStyle = i % 3 ? tint : '#fff'; ctx.lineWidth = w;
    ctx.beginPath(); ctx.moveTo(x + Math.cos(a) * d, y + Math.sin(a) * d); ctx.lineTo(x + Math.cos(a) * (d + L), y + Math.sin(a) * (d + L)); ctx.stroke();
  }
  const g = ctx.createRadialGradient(x, y, 0, x, y, U * 0.42 * e + 1); g.addColorStop(0, `rgba(255,255,255,${0.85 * (1 - k)})`); g.addColorStop(0.3, rgba(tint, 0.5 * (1 - k))); g.addColorStop(1, rgba(tint, 0));
  ctx.globalCompositeOperation = 'lighter'; ctx.globalAlpha = 1; ctx.fillStyle = g; ctx.fillRect(x - U * 0.5, y - U * 0.5, U, U);
  ctx.restore();
}
