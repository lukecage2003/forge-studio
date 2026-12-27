/**
 * The great pictures of « Case par case » that are drawn flat: the hero in shadow before he is named, the torch, the
 * colour that spreads, the wet ground, the glass on a hidden detail, and three ways of going to the next panel (through
 * an eye, through torn paper, from one face to the same face). engine/moments chooses them. Everything is laid over the
 * real panel or cut in its picture, never painted into it; a pure function of the time, so preview = export.
 */
import type { Rect } from '../types';
import type { Layers } from './layers';
import { BEAT, type Pt, type Spot } from './moments';
import { ghost } from './momentsDraw';
import { EASE } from './motion';
import { hashSeed, rng } from './rng';

type Ctx = CanvasRenderingContext2D;
const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v)), lerp = (a: number, b: number, k: number) => a + (b - a) * k;
const FONT = '"Anton", Impact, sans-serif';
const diag = (r: Rect) => Math.hypot(r.w, r.h);
/** erases a round of what is drawn, its edge soft */
function hole(x: Ctx, cx: number, cy: number, r: number, hard = 0.7) {
  if (r <= 0) return;
  const g = x.createRadialGradient(cx, cy, 0, cx, cy, r); g.addColorStop(0, '#000'); g.addColorStop(hard, '#000'); g.addColorStop(lerp(hard, 1, 0.5), 'rgba(0,0,0,0.45)'); g.addColorStop(1, 'rgba(0,0,0,0)');
  x.globalCompositeOperation = 'destination-out'; x.fillStyle = g; x.fillRect(cx - r, cy - r, r * 2, r * 2); x.globalCompositeOperation = 'source-over';
}

/* ------------------------------------------------------------ over the panel, in page pixels, on a sheet of their own */

/** the hero is a shape against the light; `lit` 0..1: the light reaches him */
export function drawShadow(x: Ctx, L: Layers, panel: Rect, card: Rect, U: number, lit: number, at: Pt, tint: string, glow: string) {
  if (lit >= 1) return;
  x.fillStyle = 'rgba(2,5,13,0.88)'; x.fillRect(card.x - 2, card.y - 2, card.w + 4, card.h + 4);
  const g = x.createRadialGradient(at.x, at.y, 0, at.x, at.y, U * 0.62);
  g.addColorStop(0, glow); g.addColorStop(0.32, tint); g.addColorStop(1, 'rgba(0,0,0,0)');
  x.globalAlpha = 0.72; x.fillStyle = g; x.fillRect(card.x, card.y, card.w, card.h); x.globalAlpha = 1;
  // a thin line of light around him, then his shape alone
  x.drawImage(ghost(L, glow, 1500, 3), panel.x, panel.y, panel.w, panel.h);
  x.drawImage(ghost(L, '#02040a', 1500), panel.x, panel.y, panel.w, panel.h);
  if (lit > 0) hole(x, at.x, at.y, EASE.push(lit) * diag(card) * 1.35, 0.72);
}

/** where the torch is at one moment, and how wide its light */
export function torchAt(spots: Spot[], t: number, U: number): Spot {
  const first = spots[0], w = { x: Math.sin(t * 1.9) * U * 0.011 + Math.sin(t * 4.3) * U * 0.004, y: Math.cos(t * 1.6) * U * 0.01 };
  let a: Spot = { ...first, x: first.x - U * 0.55, y: first.y - U * 0.22, at: Math.min(-0.4, first.at - 0.8) }, b = first;
  for (let i = 0; i < spots.length; i++) { b = spots[i]; if (t < b.at || i === spots.length - 1) break; a = b; b = spots[i + 1]; if (t < b.at) break; }
  // it stays a moment on what it has found before it goes on
  const stay = a === first || spots.includes(a) ? Math.min(0.45, (b.at - a.at) * 0.4) : 0, k = b.at > a.at ? EASE.standard(clamp((t - a.at - stay) / (b.at - a.at - stay), 0, 1)) : 1;
  return { x: lerp(a.x, b.x, k) + w.x, y: lerp(a.y, b.y, k) + w.y, r: lerp(a.r, b.r, k), at: t };
}
/** seconds a torch stays on the last thing it has found before the light comes: a long shot does not stay in the dark */
const FOUND = 1.1;
/** what is left before the whole panel is lit, in seconds */
export const darkLeft = (spots: Spot[], t: number, left: number): number => Math.min(left, spots[spots.length - 1].at + FOUND + 0.62 - t);
/** the panel in the dark, a round of light that goes where the story goes; it opens on the whole panel before the end */
export function drawTorch(x: Ctx, card: Rect, U: number, spots: Spot[], t: number, left: number) {
  const s = torchAt(spots, t, U), open = EASE.enter(clamp((0.62 - darkLeft(spots, t, left)) / 0.45, 0, 1)), R = lerp(s.r * EASE.enter(clamp(t / 0.3, 0, 1)), diag(card) * 1.5, open);
  if (open >= 1) return;
  x.fillStyle = 'rgba(2,4,10,0.94)'; x.fillRect(card.x - 2, card.y - 2, card.w + 4, card.h + 4);
  hole(x, s.x, s.y, R, 0.6);
  const g = x.createRadialGradient(s.x, s.y, 0, s.x, s.y, R); g.addColorStop(0, 'rgba(255,238,196,0.13)'); g.addColorStop(0.75, 'rgba(255,226,160,0.09)'); g.addColorStop(1, 'rgba(255,226,160,0)');
  x.globalAlpha = 1 - open; x.fillStyle = g; x.fillRect(s.x - R, s.y - R, R * 2, R * 2); x.globalAlpha = 1;
}

/** what is still without colour (an even grey, to be laid as a saturation): the colour runs out from the hero, uneven as paint */
export function drawColourless(x: Ctx, card: Rect, at: Pt, k: number, seed: string) {
  if (k >= 1) return;
  x.fillStyle = '#808080'; x.fillRect(card.x - 2, card.y - 2, card.w + 4, card.h + 4);
  if (k <= 0) return;
  const r = rng(hashSeed(seed + 'couleur')), R = k * diag(card) * 1.25;
  hole(x, at.x, at.y, R, 0.8);
  for (let i = 0; i < 26; i++) { const a = r() * Math.PI * 2, d = R * (0.62 + 0.42 * r()), q = R * (0.14 + 0.24 * r()); hole(x, at.x + Math.cos(a) * d, at.y + Math.sin(a) * d, q, 0.75); }
}

/** the beat of the heart: how much the picture swells, and how much it darkens around */
export function pulseAt(t: number): { s: number; dark: number } {
  const u = ((t % BEAT) + BEAT) % BEAT, hit = (at: number) => (u < at ? 0 : Math.exp(-(u - at) * 8.5) * clamp((u - at) / 0.035, 0, 1));
  const lub = hit(0.02), dub = hit(0.3);
  return { s: 1 + 0.062 * lub + 0.034 * dub, dark: clamp(lub + 0.6 * dub, 0, 1) };
}
/** the frame closes in around what beats */
export function drawHeart(ctx: Ctx, W: number, H: number, t: number, cy: number) {
  const k = clamp(t / 0.5, 0, 1), { dark } = pulseAt(t), R = Math.hypot(W, H) * 0.5, g = ctx.createRadialGradient(W / 2, cy, R * (0.3 - 0.08 * dark), W / 2, cy, R * 0.94);
  g.addColorStop(0, 'rgba(1,3,9,0)'); g.addColorStop(1, `rgba(1,3,9,${k * (0.7 + 0.26 * dark)})`);
  ctx.save(); ctx.fillStyle = g; ctx.fillRect(0, 0, W, H); ctx.restore();
}

/* ------------------------------------------------------------ on the screen */

/**
 * the ink that rises from the bottom of the frame and takes everything (`k` 0..1: nothing, all of it), or goes down
 * again over the next picture. Its edge is thick and never still, a few tongues climb ahead of it, and the light of
 * the channel runs along it. Black but not flat: under its surface it keeps a little blue.
 */
export function drawTide(ctx: Ctx, W: number, H: number, k: number, t: number, tint: string, seed: string, down = false) {
  if (k <= 0) return;
  const U = Math.min(W, H), r = rng(hashSeed(seed + 'encre')), p0 = r() * 6.283, p1 = r() * 6.283, p2 = r() * 6.283, swell = U * 0.052, n = 96;
  // in the middle of its way the tongues are the tallest; at both ends the edge is out of the frame
  const mid = Math.sin(Math.PI * clamp(k, 0, 1)), tongues = Array.from({ length: down ? 5 : 9 }, (_, i, l = down ? 5 : 9) => ({ x: ((i + 0.2 + 0.6 * r()) / l) * W, w: U * (0.02 + 0.042 * r()), h: U * (0.07 + 0.36 * r() * r()) * (down ? -0.4 : 1), f: 0.7 + r() * 1.3, p: r() * 6.283 }));
  const base = H + swell * 1.3 - k * (H + swell * 2.9);
  const y = Array.from({ length: n + 1 }, (_, i) => {
    const x = (i / n) * W, q = x / U;
    let v = base + swell * (0.52 * Math.sin(q * 7.2 + t * 1.5 + p0) + 0.31 * Math.sin(q * 17.7 - t * 2.4 + p1) + 0.17 * Math.sin(q * 40 + t * 3.5 + p2));
    for (const g of tongues) v -= g.h * mid * (0.72 + 0.28 * Math.sin(t * g.f * 2.2 + g.p)) * Math.exp(-(((x - g.x - U * 0.012 * Math.sin(t * g.f * 1.7 + g.p)) / g.w) ** 2));
    return v;
  });
  const edge = (dy: number) => { ctx.beginPath(); ctx.moveTo(-U * 0.02, y[0] + dy); for (let i = 0; i < n; i++) { const x = (i / n) * W, x1 = ((i + 1) / n) * W; ctx.quadraticCurveTo(x, y[i] + dy, (x + x1) / 2, (y[i] + y[i + 1]) / 2 + dy); } ctx.lineTo(W * 1.02, y[n] + dy); };
  ctx.save(); ctx.lineJoin = 'round';
  // the light goes out of the picture before the ink reaches it
  ctx.globalAlpha = 0.42 * (down ? k * k : Math.min(1, k * 1.15)); ctx.fillStyle = '#03050d'; ctx.fillRect(0, 0, W, H); ctx.globalAlpha = 1;
  // drops thrown ahead of it
  if (!down) for (let i = 0; i < 16; i++) {
    const g = tongues[i % tongues.length], life = (t * (0.5 + 0.35 * r()) + r()) % 1, q = U * (0.003 + 0.008 * r()) * Math.sin(Math.PI * life) * mid, x = g.x + (r() - 0.5) * U * 0.09, at = y[clamp(Math.round((x / W) * n), 0, n)] - U * (0.01 + 0.1 * r()) * (4 * life * (1 - life)) - q;
    if (q > 0.3) { ctx.beginPath(); ctx.ellipse(x, at, q, q * 1.35, 0, 0, 7); ctx.fillStyle = '#080a14'; ctx.fill(); }
  }
  edge(0); ctx.lineTo(W * 1.02, H + 4); ctx.lineTo(-U * 0.02, H + 4); ctx.closePath(); ctx.fillStyle = '#06070f'; ctx.fill();
  // seen through its surface, then the line of light
  ctx.save(); ctx.clip();
  for (let i = 14; i >= 1; i--) { edge(U * 0.0045 * i); ctx.lineWidth = U * 0.0095 * i; ctx.strokeStyle = 'rgba(38,48,84,0.034)'; ctx.stroke(); }
  ctx.restore();
  // wet, not outlined: the light catches it here and there, and slides along as it moves
  const shine = 0.35 + 0.65 * Math.min(1, mid * 1.6), wet = ctx.createLinearGradient(0, 0, W, 0), [R, G, B] = [0, 2, 4].map((i) => parseInt(tint.replace('#', '').padEnd(6, 'f').slice(i, i + 2), 16) || 0);
  for (let i = 0; i <= 24; i++) { const q = ((i / 24) * W) / U, v = Math.max(0, 0.5 + 0.5 * Math.sin(q * 9.1 + t * 1.1 + p1) * Math.cos(q * 3.7 - t * 0.7 + p2) + 0.25 * Math.sin(q * 23 - t * 2 + p0)); wet.addColorStop(i / 24, `rgba(${R},${G},${B},${(0.06 + 0.94 * Math.min(1, v * v * 1.5)).toFixed(3)})`); }
  ctx.globalCompositeOperation = 'screen'; ctx.strokeStyle = wet;
  for (const [w, a, dy] of [[0.05, 0.045, 0.024], [0.034, 0.06, 0.017], [0.02, 0.09, 0.011], [0.012, 0.16, 0.007], [0.006, 0.55, 0.004]] as const) { ctx.globalAlpha = a * shine; edge(U * dy); ctx.lineWidth = Math.max(1, U * w); ctx.stroke(); }
  ctx.restore();
}

/** the panel seen again in the wet ground under it: upside down, broken by the water, gone a little further. `src`: the panel alone on nothing */
export function drawWet(ctx: Ctx, src: HTMLCanvasElement, card: Rect, U: number, t: number, H: number, seed: string) {
  const top = card.y + card.h + U * 0.008, room = Math.min(H - top, card.h * 0.8, U * 0.5);
  if (room < U * 0.05) return;
  const step = Math.max(2, Math.round(U / 360)), x0 = Math.max(0, Math.floor(card.x - U * 0.02)), w = Math.min(src.width - x0, Math.ceil(card.w + U * 0.04));
  ctx.save();
  for (let y = 0; y < room; y += step) {
    const far = y / room, from = card.y + card.h - U * 0.004 - y * 1.15 - step; if (from < card.y) break;
    ctx.globalAlpha = 0.5 * Math.pow(1 - far, 1.5);
    const dx = (Math.sin(y * 0.055 * (900 / U) + t * 2.7) * 0.6 + Math.sin(y * 0.021 * (900 / U) - t * 1.7) * 0.4) * U * 0.011 * (0.15 + far);
    ctx.drawImage(src, x0, from, w, step, x0 + dx, top + y, w, step + 0.6);
  }
  // the drops that fall on it
  const r = rng(hashSeed(seed + 'eau'));
  for (let i = 0; i < 22; i++) {
    const T = 0.7 + 0.6 * r(), p = r(), k = (((t + p * T) / T) % 1 + 1) % 1, n = Math.floor((t + p * T) / T), q = rng(hashSeed(`${seed}${i}:${n}`)), x = card.x + q() * card.w, y = top + room * (0.06 + 0.8 * q()), R = U * (0.006 + 0.03 * k) * (0.7 + 0.6 * q());
    ctx.globalAlpha = 0.5 * (1 - k); ctx.strokeStyle = '#dcebff'; ctx.lineWidth = Math.max(1, U * 0.0018); ctx.beginPath(); ctx.ellipse(x, y, R, R * 0.3, 0, 0, 7); ctx.stroke();
  }
  ctx.restore();
}

/** « Tu l'as vu ? »: the question over the stopped picture, and the two seconds that go by around it */
export function drawQuestion(ctx: Ctx, W: number, H: number, text: string, k: number, tint: string, ink: string) {
  if (k <= 0 || k >= 1) return;
  const U = Math.min(W, H), on = EASE.push(clamp(k / 0.12, 0, 1)), off = clamp((1 - k) / 0.08, 0, 1), y = H * (H > W ? 0.4 : 0.46);
  ctx.save(); ctx.globalAlpha = Math.min(on, off); ctx.fillStyle = 'rgba(2,5,13,0.5)'; ctx.fillRect(0, 0, W, H);
  ctx.font = `100px ${FONT}`; const size = Math.min(U * 0.2, ((W * 0.86) / Math.max(1, ctx.measureText(text).width)) * 100);
  ctx.translate(W / 2, y); const s = lerp(1.5, 1, on) + 0.03 * k; ctx.scale(s, s); ctx.rotate(-0.035);
  ctx.font = `${size}px ${FONT}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.lineJoin = 'round';
  ctx.lineWidth = size * 0.16; ctx.strokeStyle = '#04070f'; ctx.strokeText(text, 0, 0); ctx.fillStyle = ink; ctx.fillText(text, 0, 0);
  // the time left, a line that empties
  const w = W * 0.42, h = size * 0.07; ctx.fillStyle = 'rgba(255,255,255,0.22)'; ctx.fillRect(-w / 2, size * 0.78, w, h); ctx.fillStyle = tint; ctx.fillRect(-w / 2, size * 0.78, w * (1 - k), h);
  ctx.restore();
}
/** the glass over a detail: where it stops, its size and how much larger things are in it; a large detail gets a larger glass, so that all of it is seen */
export function glassOver(spot: { x: number; y: number; r: number }, view: { cx: number; cy: number; vw: number }, W: number, H: number): { x: number; y: number; R: number; m: number } {
  const k = W / view.vw, U = Math.min(W, H), R = clamp(spot.r * k * 1.3, U * 0.23, Math.min(U * 0.36, H * 0.31));
  return { R, m: clamp(R / spot.r, k * 1.1, k * 3.4), x: clamp(W / 2 + (spot.x - view.cx) * k, R * 1.15, W - R * 1.15), y: clamp(H / 2 + (spot.y - view.cy) * k, R * 1.15, H - R * 1.9) };
}
/** a magnifying glass at (x, y): `paint` draws what is seen through it, already cut to its round */
export function drawGlass(ctx: Ctx, x: number, y: number, R: number, tint: string, paint: (c: Ctx) => void) {
  ctx.save();
  // its handle goes down to the right
  ctx.save(); ctx.translate(x, y); ctx.rotate(Math.PI / 4); ctx.shadowColor = 'rgba(0,0,0,0.6)'; ctx.shadowBlur = R * 0.14; ctx.shadowOffsetY = R * 0.05;
  ctx.fillStyle = '#0b1220'; ctx.beginPath(); ctx.roundRect(R * 0.98, -R * 0.09, R * 0.78, R * 0.18, R * 0.08); ctx.fill(); ctx.shadowColor = 'transparent';
  ctx.fillStyle = tint; ctx.fillRect(R * 1.0, -R * 0.09, R * 0.12, R * 0.18); ctx.restore();
  ctx.save(); ctx.shadowColor = 'rgba(0,0,0,0.65)'; ctx.shadowBlur = R * 0.2; ctx.shadowOffsetY = R * 0.06; ctx.fillStyle = '#0b1220'; ctx.beginPath(); ctx.arc(x, y, R * 1.05, 0, 7); ctx.fill(); ctx.restore();
  ctx.save(); ctx.beginPath(); ctx.arc(x, y, R, 0, 7); ctx.clip(); paint(ctx);
  const g = ctx.createRadialGradient(x, y, R * 0.8, x, y, R); g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(1, 'rgba(0,0,0,0.34)'); ctx.fillStyle = g; ctx.fillRect(x - R, y - R, R * 2, R * 2);
  ctx.restore();
  ctx.lineWidth = R * 0.075; ctx.strokeStyle = tint; ctx.beginPath(); ctx.arc(x, y, R, 0, 7); ctx.stroke();
  // the light on the glass
  ctx.lineWidth = R * 0.03; ctx.lineCap = 'round'; ctx.strokeStyle = 'rgba(255,255,255,0.75)'; ctx.beginPath(); ctx.arc(x, y, R * 0.88, -2.5, -1.9); ctx.stroke();
  ctx.restore();
}

/* ------------------------------------------------------------ from one panel to the next */

const found = new Map<string, Pt & { r: number }>();
/** the pupil of a drawn face (page px): the darkest round with light around it, where eyes are; the usual place of an eye when none stands out */
export function eyeOf(img: CanvasImageSource, k: number, f: Rect, key: string): Pt & { r: number } {
  const id = `${key}:${Math.round(f.x)}:${Math.round(f.y)}`, had = found.get(id);
  if (had) return had;
  const N = 80, c = document.createElement('canvas'); c.width = c.height = N;
  const x = c.getContext('2d', { willReadFrequently: true })!; x.imageSmoothingQuality = 'high'; x.drawImage(img, f.x * k, f.y * k, f.w * k, f.h * k, 0, 0, N, N);
  const d = x.getImageData(0, 0, N, N).data, g = new Float32Array(N * N);
  for (let i = 0; i < g.length; i++) g[i] = d[i * 4] * 0.3 + d[i * 4 + 1] * 0.59 + d[i * 4 + 2] * 0.11;
  const around: [number, number][] = [], in0: [number, number][] = [];
  for (let j = -10; j <= 10; j++) for (let i = -10; i <= 10; i++) { const q = Math.hypot(i, j); if (q <= 3.4) in0.push([i, j]); else if (q >= 5.5 && q <= 10 && Math.abs(j) <= 5) around.push([i, j]); }
  let best = { s: 34, x: 0.34 * N, y: 0.42 * N };
  for (let j = Math.round(N * 0.24); j < N * 0.6; j++) for (let i = Math.round(N * 0.14); i < N * 0.86; i++) {
    let a = 0, b = 0, n = 0; for (const [u, v] of in0) a += g[(j + v) * N + i + u]; for (const [u, v] of around) { const q = g[(j + v) * N + i + u]; if (q !== undefined) { b += q; n++; } }
    const s = b / Math.max(1, n) - a / in0.length - Math.abs(j / N - 0.42) * 90 - Math.abs(Math.abs(i / N - 0.5) - 0.17) * 40;
    if (s > best.s) best = { s, x: i, y: j };
  }
  const out = { x: f.x + (best.x / N) * f.w, y: f.y + (best.y / N) * f.h, r: f.w * 0.045 };
  if (found.size > 200) found.delete(found.keys().next().value!); found.set(id, out);
  return out;
}
/** the camera goes into an eye of `A` and comes out in `B`; `sharp` draws again, in the pixels of `A`, what would blur once enlarged */
export function drawThroughEye(ctx: Ctx, A: HTMLCanvasElement, B: HTMLCanvasElement, e: Pt & { r: number }, a: number, sharp?: (x: Ctx) => void) {
  const W = A.width, H = A.height, far = Math.hypot(W, H), S = (far * 0.66) / e.r, s = Math.exp(Math.log(S) * Math.pow(a, 1.55)), go = EASE.standard(clamp(a * 1.5, 0, 1)), cx = lerp(e.x, W / 2, go), cy = lerp(e.y, H / 2, go), R = e.r * s * EASE.enter(clamp((a - 0.12) / 0.3, 0, 1));
  ctx.save(); ctx.imageSmoothingQuality = 'high';
  if (R < far * 0.62) { ctx.save(); ctx.translate(cx, cy); ctx.scale(s, s); ctx.translate(-e.x, -e.y); ctx.drawImage(A, 0, 0); if (s > 1.05) sharp?.(ctx); ctx.restore(); }
  if (R > 0.5) {
    const b = lerp(0.5, 1, EASE.enter(clamp((a - 0.2) / 0.8, 0, 1))), dark = 1 - EASE.enter(clamp((a - 0.45) / 0.55, 0, 1));
    ctx.save(); ctx.shadowColor = '#000'; ctx.shadowBlur = Math.min(80, R * 0.25); ctx.fillStyle = '#000'; ctx.beginPath(); ctx.arc(cx, cy, Math.min(far, R), 0, 7); ctx.fill(); ctx.restore();
    ctx.save(); ctx.beginPath(); ctx.arc(cx, cy, Math.min(far, R), 0, 7); ctx.clip();
    ctx.save(); ctx.translate(lerp(cx, W / 2, go), lerp(cy, H / 2, go)); ctx.scale(b, b); ctx.drawImage(B, -W / 2, -H / 2); ctx.restore();
    if (dark > 0) { const q = Math.min(far, R), g = ctx.createRadialGradient(cx, cy, q * 0.35, cx, cy, q); g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(1, `rgba(0,0,0,${dark})`); ctx.fillStyle = g; ctx.fillRect(0, 0, W, H); }
    ctx.restore();
  }
  ctx.restore();
}

/** `A` is torn from top to bottom and its halves leave; what is under it is already drawn. `p`, `q`: two sheets to work on, as large as `A` */
export function drawTear(ctx: Ctx, A: HTMLCanvasElement, a: number, card: Rect, at: number, seed: string, p: HTMLCanvasElement, q: HTMLCanvasElement) {
  const W = A.width, H = A.height, U = Math.min(W, H), r = rng(hashSeed(seed + 'dechire')), n = 46, lean = (r() - 0.5) * 0.3, line: { y: number; x: number; f: number; g: number }[] = [];
  let walk = 0;
  for (let i = 0; i <= n; i++) { const y = card.y - U * 0.03 + (i / n) * (card.h + U * 0.06); walk = walk * 0.86 + (r() - 0.5) * U * 0.03; line.push({ y, x: at + (i / n - 0.5) * lean * card.h + walk + (r() - 0.5) * U * 0.008, f: U * (0.006 + 0.016 * r()), g: U * (0.002 + 0.006 * r()) }); }
  const half = (c: HTMLCanvasElement, left: boolean) => {
    const x = c.getContext('2d')!, k = left ? 'f' : 'g', side = left ? -U : W + U;
    x.setTransform(1, 0, 0, 1, 0, 0); x.globalAlpha = 1; x.globalCompositeOperation = 'source-over'; x.clearRect(0, 0, W, H);
    x.save(); x.beginPath(); x.moveTo(side, -U); line.forEach((l, i) => { if (!i) x.lineTo(l.x + (left ? l.f : 0), -U); x.lineTo(l.x + (left ? l.f : 0), l.y); }); x.lineTo(line[n].x + (left ? line[n].f : 0), H + U); x.lineTo(side, H + U); x.closePath(); x.clip(); x.drawImage(A, 0, 0); x.restore();
    // the white of the paper, where its two faces came apart
    x.save(); x.globalCompositeOperation = 'source-atop'; x.fillStyle = '#f3eee2'; x.beginPath(); line.forEach((l, i) => x[i ? 'lineTo' : 'moveTo'](l.x, l.y)); for (let i = n; i >= 0; i--) x.lineTo(line[i].x + line[i][k], line[i].y); x.closePath(); x.fill();
    x.strokeStyle = 'rgba(40,34,24,0.35)'; x.lineWidth = Math.max(1, U * 0.0012); x.beginPath(); line.forEach((l, i) => x[i ? 'lineTo' : 'moveTo'](left ? l.x : l.x + l.g, l.y)); x.stroke(); x.restore();
  };
  half(p, true); half(q, false);
  const rip = clamp(a / 0.45, 0, 1), tip = lerp(card.y - U * 0.02, card.y + card.h + U * 0.05, EASE.standard(rip)), go = Math.pow(clamp((a - 0.36) / 0.64, 0, 1), 1.9), step = Math.max(2, Math.round(U / 300));
  // under the tip the panel is still whole
  if (rip < 1) ctx.drawImage(A, 0, tip, W, H - tip, 0, tip, W, H - tip);
  for (const [c, side] of [[p, -1], [q, 1]] as const) {
    ctx.save();
    const px = at + side * card.w * 0.25, py = card.y + card.h * 0.8;
    ctx.translate(px + side * go * W * 0.95, py + go * go * H * 0.28); ctx.rotate(side * go * 0.5); ctx.translate(-px, -py);
    ctx.shadowColor = 'rgba(0,0,0,0)';
    // it opens like a sheet pulled by its two corners: more at the top than near the tip
    for (let y = 0; y < Math.min(H, tip); y += step) { const open = Math.pow(clamp((tip - y) / card.h, 0, 1.2), 1.4) * U * 0.16; ctx.drawImage(c, 0, y, W, step, side * open, y, W, step + 0.7); }
    ctx.restore();
  }
}

/** the same face from one drawing to the other: both are held on it while one gives way to the other. `fa`, `fb`: the face in `A` and in `B`, screen px; `sheet`: as large as they are */
export function drawSameFace(ctx: Ctx, A: HTMLCanvasElement, B: HTMLCanvasElement, fa: Rect, fb: Rect, a: number, sheet: HTMLCanvasElement) {
  const W = A.width, H = A.height, k = EASE.cinematic(a), mid = (r: Rect) => ({ x: r.x + r.w / 2, y: r.y + r.h / 2 }), ca = mid(fa), cb = mid(fb), c = { x: lerp(ca.x, cb.x, k), y: lerp(ca.y, cb.y, k) }, h = Math.exp(lerp(Math.log(fa.h), Math.log(fb.h), k));
  const put = (x: Ctx, img: HTMLCanvasElement, m: Pt, s: number) => { x.save(); x.imageSmoothingQuality = 'high'; x.translate(c.x, c.y); x.scale(s, s); x.translate(-m.x, -m.y); x.drawImage(img, 0, 0); x.restore(); };
  ctx.save(); ctx.globalAlpha = 1 - EASE.soft(clamp((a - 0.48) / 0.34, 0, 1)); if (ctx.globalAlpha > 0) put(ctx, A, ca, h / fa.h); ctx.restore();
  // the new face comes first, then the rest of its drawing around it
  const R = lerp(0, Math.hypot(W, H), Math.pow(clamp((a - 0.2) / 0.66, 0, 1), 1.7)) + h * 0.75 * EASE.enter(clamp((a - 0.16) / 0.24, 0, 1));
  if (R <= 1) return;
  const x = sheet.getContext('2d')!; x.setTransform(1, 0, 0, 1, 0, 0); x.globalAlpha = 1; x.globalCompositeOperation = 'source-over'; x.clearRect(0, 0, W, H);
  put(x, B, cb, h / fb.h);
  const g = x.createRadialGradient(c.x, c.y, 0, c.x, c.y, R); g.addColorStop(0, '#000'); g.addColorStop(0.62, '#000'); g.addColorStop(1, 'rgba(0,0,0,0)');
  x.globalCompositeOperation = 'destination-in'; x.fillStyle = g; x.fillRect(0, 0, W, H); x.globalCompositeOperation = 'source-over';
  ctx.save(); ctx.globalAlpha = clamp((a - 0.16) / 0.2, 0, 1); ctx.drawImage(sheet, 0, 0); ctx.restore();
}

/* ------------------------------------------------------------ to make people answer, and the life of the fighters */

/** « Qui gagne ? »: VS between the two, then 3, 2, 1 with the time that runs around it, and what to do. `count`: seconds since the countdown began (below 0: not yet) */
export function drawVote(ctx: Ctx, W: number, H: number, at: Pt, local: number, count: number, total: number, o: { vs: string; call: string; y: number; tint: string; deep: string; ink: string }) {
  const U = Math.min(W, H), on = EASE.pop(clamp((local - 0.3) / 0.3, 0, 1)); if (on <= 0) return;
  const live = count >= 0 && count < total, n = Math.max(1, Math.ceil(total - count)), beat = live ? 1 + 0.22 * Math.exp(-(count % 1) * 9) : 1, R = U * 0.105 * on * beat;
  ctx.save(); ctx.translate(at.x, at.y);
  ctx.shadowColor = 'rgba(0,0,0,0.65)'; ctx.shadowBlur = U * 0.03; ctx.fillStyle = '#050912'; ctx.beginPath(); ctx.arc(0, 0, R, 0, 7); ctx.fill(); ctx.shadowColor = 'transparent';
  ctx.lineWidth = R * 0.13; ctx.strokeStyle = o.deep; ctx.beginPath(); ctx.arc(0, 0, R * 0.9, 0, 7); ctx.stroke();
  ctx.strokeStyle = o.tint; ctx.beginPath(); ctx.arc(0, 0, R * 0.9, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * (live ? 1 - (count % 1) : 1)); ctx.stroke();
  ctx.font = `${R * (live ? 1.25 : 0.92)}px ${FONT}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillStyle = o.ink; ctx.fillText(live ? String(n) : o.vs, 0, R * 0.06);
  ctx.restore();
  const k = EASE.pop(clamp((count + 0.05) / 0.32, 0, 1)); if (k <= 0) return;
  ctx.save(); ctx.translate(W / 2, o.y); ctx.scale(k, k); ctx.font = `100px ${FONT}`; const size = Math.min(U * 0.1, ((W * 0.84) / Math.max(1, ctx.measureText(o.call).width)) * 100);
  ctx.font = `${size}px ${FONT}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; const w = ctx.measureText(o.call).width + size * 0.7, h = size * 1.42;
  ctx.fillStyle = o.tint; ctx.beginPath(); ctx.roundRect(-w / 2, -h / 2, w, h, h * 0.16); ctx.fill(); ctx.fillStyle = '#04070f'; ctx.fillText(o.call, 0, size * 0.05); ctx.restore();
}
/** the slanted line between two scenes that go on together */
export function drawSlant(ctx: Ctx, line: Pt[], U: number, tint: string, open: number) {
  if (open >= 1) return;
  ctx.save(); ctx.lineCap = 'butt'; for (const [w, c] of [[0.026, '#04070f'], [0.011, tint]] as const) { ctx.strokeStyle = c; ctx.lineWidth = U * w; ctx.beginPath(); ctx.moveTo(line[0].x, line[0].y); ctx.lineTo(line[1].x, line[1].y); ctx.stroke(); } ctx.restore();
}

export interface LifeLook { names: [string, string]; left: [number, number]; right: [number, number]; /** s since the blow of this shot */ since: number; /** 0..1: how much of them is in */ on: number }
/** the two bars of a fighting game: what a blow takes stays light for an instant, then goes */
export function drawLife(ctx: Ctx, W: number, H: number, b: LifeLook, c: { tint: string; deep: string; ink: string }) {
  if (b.on <= 0) return;
  const U = Math.min(W, H), tall = H > W, m = W * (tall ? 0.05 : 0.06), gap = U * 0.085, w = (W - m * 2 - gap) / 2, h = U * (tall ? 0.034 : 0.036), y = H * (tall ? 0.058 : 0.05) - (1 - EASE.enter(b.on)) * H * 0.14, lean = h * 0.55;
  ctx.save();
  for (const side of [0, 1] as const) {
    const [from, to] = side ? b.right : b.left, hurt = from - to > 0.001 && b.since >= 0, now = hurt ? to : from, trail = hurt ? lerp(from, to, EASE.standard(clamp((b.since - 0.35) / 0.45, 0, 1))) : from, jx = hurt ? Math.exp(-b.since * 9) * Math.sin(b.since * 70) * U * 0.012 : 0, x = (side ? W - m - w : m) + jx;
    const bar = (k: number, fill: string) => { if (k <= 0) return; const q = w * k, a = side ? x : x + w - q; ctx.fillStyle = fill; ctx.beginPath(); ctx.moveTo(a + (side ? lean : 0), y); ctx.lineTo(a + q, y); ctx.lineTo(a + q - (side ? 0 : lean), y + h); ctx.lineTo(a, y + h); ctx.closePath(); ctx.fill(); };
    ctx.shadowColor = 'rgba(0,0,0,0.6)'; ctx.shadowBlur = U * 0.016; ctx.fillStyle = '#04070f'; ctx.fillRect(x - U * 0.006, y - U * 0.006, w + U * 0.012, h + U * 0.012); ctx.shadowColor = 'transparent';
    bar(1, 'rgba(255,255,255,0.12)'); bar(trail, '#ffffff');
    // the end is near: the bar goes red, whatever the colour of the channel
    bar(now, now <= 0.25 ? '#ff3b3b' : c.tint);
    ctx.globalAlpha = 0.3; ctx.fillStyle = '#ffffff'; ctx.fillRect(side ? x : x + w * (1 - now), y, w * now, h * 0.28); ctx.globalAlpha = 1;
    const name = b.names[side].toUpperCase(); ctx.font = `100px ${FONT}`; const size = Math.min(h * 1.45, ((w * 0.92) / Math.max(1, ctx.measureText(name).width)) * 100);
    ctx.font = `${size}px ${FONT}`; ctx.textAlign = side ? 'right' : 'left'; ctx.textBaseline = 'top'; ctx.lineJoin = 'round'; ctx.lineWidth = size * 0.17; ctx.strokeStyle = '#04070f'; const tx = side ? W - m : m, ty = y + h + U * 0.014; ctx.strokeText(name, tx, ty); ctx.fillStyle = to <= 0 && b.since > 0.3 ? 'rgba(255,255,255,0.45)' : c.ink; ctx.fillText(name, tx, ty);
  }
  ctx.font = `${h * 1.5}px ${FONT}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.lineJoin = 'round'; ctx.lineWidth = h * 0.3; ctx.strokeStyle = '#04070f'; ctx.strokeText('VS', W / 2, y + h * 0.55); ctx.fillStyle = c.ink; ctx.fillText('VS', W / 2, y + h * 0.55);
  ctx.restore();
}
