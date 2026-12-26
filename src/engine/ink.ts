import { hashSeed, rng } from './rng';

/**
 * "Encre" art direction: diagrams and maps drawn like a printed comic page
 * instead of app UI. Newsprint, black ink with a hand wobble, flat spot
 * colour, Ben-Day dots, hard offset shadows (never blurred), yellow narrative
 * captions and real speech balloons. All deterministic: the wobble only
 * changes 8 times a second ("line boil"), like hand-drawn animation.
 */
type Ctx = CanvasRenderingContext2D;

export const INK = '#15120f';
export let PAPER = '#efe5cf';
export let PAPER_CARD = '#fbf6ea';
export let CAPTION = '#ffd94a';
/** the captions and the paper of a video that plays on the shades of its colour take the lightest ones; set by the renderer at each image */
export const inkFor = (caption?: string, paper?: string, card?: string) => { CAPTION = caption ?? '#ffd94a'; PAPER = paper ?? '#efe5cf'; PAPER_CARD = card ?? '#fbf6ea'; };
export const LETTER = '"Comic Neue", "Comic Sans MS", cursive';
export const TITLE = '"Bangers", "Comic Sans MS", cursive';

/** wobble seed: stable within 1/8 s, so lines "boil" gently */
export const boil = (t: number) => Math.floor(t * 8);

/** a hand-inked closed shape through the corners of a rectangle */
function wobblyRect(ctx: Ctx, x: number, y: number, w: number, h: number, amp: number, seed: number) {
  const r = rng(seed);
  const j = () => (r() - 0.5) * 2 * amp;
  const pts = [[x, y], [x + w, y], [x + w, y + h], [x, y + h]];
  ctx.beginPath();
  pts.forEach(([px, py], i) => {
    const [nx, ny] = pts[(i + 1) % 4];
    if (i === 0) ctx.moveTo(px + j(), py + j());
    // one slight bow per edge
    ctx.quadraticCurveTo((px + nx) / 2 + j() * 1.5, (py + ny) / 2 + j() * 1.5, nx + j(), ny + j());
  });
  ctx.closePath();
}

export interface InkBoxOpts { fill?: string; stroke?: string; lw: number; shadow?: string; shadowOff?: number; seed: number; amp?: number }

/** panel-like box: hard offset shadow, flat fill, wobbly ink border */
export function inkBox(ctx: Ctx, x: number, y: number, w: number, h: number, o: InkBoxOpts) {
  const amp = o.amp ?? o.lw * 0.35;
  if (o.shadow) {
    const d = o.shadowOff ?? o.lw * 2.2;
    ctx.fillStyle = o.shadow;
    wobblyRect(ctx, x + d, y + d, w, h, amp, o.seed + 7);
    ctx.fill();
  }
  if (o.fill) {
    ctx.fillStyle = o.fill;
    wobblyRect(ctx, x, y, w, h, amp, o.seed);
    ctx.fill();
  }
  ctx.strokeStyle = o.stroke ?? INK;
  ctx.lineWidth = o.lw;
  ctx.lineJoin = 'round';
  wobblyRect(ctx, x, y, w, h, amp, o.seed);
  ctx.stroke();
}

/**
 * A brush stroke along a path: the width swells in the middle and tapers at
 * both ends like a loaded brush. `upTo` (0..1) draws only the first part.
 */
export function brush(ctx: Ctx, pts: [number, number][], width: number, color: string, seed: number, upTo = 1, dash?: number) {
  if (pts.length < 2 || upTo <= 0) return;
  const r = rng(seed);
  const len: number[] = [0];
  for (let i = 1; i < pts.length; i++) len.push(len[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
  const total = len[len.length - 1] || 1;
  const stop = total * upTo;
  ctx.save();
  ctx.fillStyle = color;
  ctx.strokeStyle = color;
  ctx.lineCap = 'round';
  const jit = width * 0.25;
  for (let i = 1; i < pts.length; i++) {
    if (len[i - 1] >= stop) break;
    const u = len[i] / total;
    if (dash && Math.floor(len[i - 1] / dash) % 2 === 1) continue;
    const taper = Math.sin(Math.PI * Math.min(1, Math.max(0, u))) * 0.6 + 0.4;
    ctx.lineWidth = width * taper * (0.85 + r() * 0.3);
    const f = Math.min(1, (stop - len[i - 1]) / Math.max(1e-6, len[i] - len[i - 1]));
    const [ax, ay] = pts[i - 1], [bx, by] = pts[i];
    ctx.beginPath();
    ctx.moveTo(ax + (r() - 0.5) * jit, ay + (r() - 0.5) * jit);
    ctx.lineTo(ax + (bx - ax) * f, ay + (by - ay) * f);
    ctx.stroke();
  }
  ctx.restore();
}

/** points on a gently bowed path from a to b (for routes and links) */
export function bowPath(x0: number, y0: number, x1: number, y1: number, bow = 0.15, steps = 48): [number, number][] {
  const mx = (x0 + x1) / 2 - (y1 - y0) * bow, my = (y0 + y1) / 2 + (x1 - x0) * bow;
  const out: [number, number][] = [];
  for (let k = 0; k <= steps; k++) {
    const t = k / steps, a = (1 - t) * (1 - t), b = 2 * (1 - t) * t, c = t * t;
    out.push([a * x0 + b * mx + c * x1, a * y0 + b * my + c * y1]);
  }
  return out;
}

/** solid ink arrowhead at the end of a path */
export function arrowHead(ctx: Ctx, pts: [number, number][], upTo: number, size: number, color: string) {
  if (pts.length < 2 || upTo <= 0.02) return;
  const i = Math.max(1, Math.min(pts.length - 1, Math.round(upTo * (pts.length - 1))));
  const [x, y] = pts[i], [px, py] = pts[i - 1];
  const a = Math.atan2(y - py, x - px);
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(a);
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(size * 0.6, 0);
  ctx.lineTo(-size * 0.6, -size * 0.55);
  ctx.lineTo(-size * 0.3, 0);
  ctx.lineTo(-size * 0.6, size * 0.55);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

/** Ben-Day dots filling the current clip, bigger towards `toward` */
export function benDay(ctx: Ctx, x: number, y: number, w: number, h: number, color: string, step: number, gradient: 'left' | 'right' | 'flat' = 'flat', alpha = 1) {
  ctx.save();
  ctx.beginPath();
  ctx.rect(x, y, w, h);
  ctx.clip();
  ctx.fillStyle = color;
  ctx.globalAlpha = alpha;
  for (let yy = y, row = 0; yy < y + h + step; yy += step * 0.866, row++) {
    for (let xx = x + (row % 2 ? step / 2 : 0); xx < x + w + step; xx += step) {
      const u = gradient === 'flat' ? 0.7 : gradient === 'right' ? (xx - x) / w : 1 - (xx - x) / w;
      const r = step * 0.42 * Math.max(0.08, Math.min(1, u));
      ctx.beginPath();
      ctx.arc(xx, yy, r, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.restore();
}

let newsprint: HTMLCanvasElement | null = null;
/**
 * Paper grain, as scanned paper looks: no visible period, a soft cloudy
 * mottling (fibre density), a finer tooth, and a few darker fibres. Built once
 * from value noise on a 512 tile (seeded, so every frame is identical).
 */
function paperGrain(): HTMLCanvasElement {
  if (newsprint) return newsprint;
  const N = 512;
  newsprint = document.createElement('canvas');
  newsprint.width = newsprint.height = N;
  const x = newsprint.getContext('2d')!;
  const im = x.createImageData(N, N);
  const r = rng(hashSeed('newsprint-2'));
  // value noise octaves on wrapping grids, so the tile repeats without a seam
  const octave = (cells: number) => {
    const g = Float32Array.from({ length: cells * cells }, () => r() * 2 - 1);
    const at = (i: number, j: number) => g[((j + cells) % cells) * cells + ((i + cells) % cells)];
    return (px: number, py: number) => {
      const fx = (px / N) * cells, fy = (py / N) * cells;
      const i = Math.floor(fx), j = Math.floor(fy);
      const u = fx - i, v = fy - j, su = u * u * (3 - 2 * u), sv = v * v * (3 - 2 * v);
      const a = at(i, j) + (at(i + 1, j) - at(i, j)) * su;
      const b = at(i, j + 1) + (at(i + 1, j + 1) - at(i, j + 1)) * su;
      return a + (b - a) * sv;
    };
  };
  const cloud = octave(6), mottle = octave(24), tooth = octave(128);
  const val = new Float32Array(N * N);
  for (let py = 0; py < N; py++) for (let px = 0; px < N; px++) {
    val[py * N + px] = cloud(px, py) * 5 + mottle(px, py) * 3 + tooth(px, py) * 2.5 + (r() - 0.5) * 6;
  }
  // a few fibres: short, thin, slightly darker strands in random directions
  for (let k = 0; k < 220; k++) {
    let fx = r() * N, fy = r() * N;
    const ang = r() * Math.PI * 2, len = 6 + r() * 26, dk = 4 + r() * 7;
    for (let s = 0; s < len; s++) {
      const px = ((Math.round(fx) % N) + N) % N, py = ((Math.round(fy) % N) + N) % N;
      val[py * N + px] -= dk * Math.sin((s / len) * Math.PI);
      fx += Math.cos(ang + Math.sin(s * 0.3) * 0.3); fy += Math.sin(ang + Math.sin(s * 0.3) * 0.3);
    }
  }
  for (let p = 0; p < N * N; p++) {
    const v = 250 + val[p];
    im.data[p * 4] = v; im.data[p * 4 + 1] = v - 1; im.data[p * 4 + 2] = v - 4; im.data[p * 4 + 3] = 255;
  }
  x.putImageData(im, 0, 0);
  return newsprint;
}

/**
 * Printed paper: the paper colour, its grain (multiplied, so it reads as the
 * sheet itself), and — for diagrams only — a sweep of spot-colour dots in one
 * corner. Behind a comic panel there is no decoration (`tone` false): only
 * paper, as on a real page.
 */
export function paperBackground(ctx: Ctx, W: number, H: number, accent: string, U: number, t: number, tone = true) {
  ctx.fillStyle = PAPER;
  ctx.fillRect(0, 0, W, H);
  ctx.save();
  ctx.globalCompositeOperation = 'multiply';
  const pat = ctx.createPattern(paperGrain(), 'repeat')!;
  // grain at print scale whatever the frame size (a 1080 frame shows about two tiles across)
  const k = Math.max(0.5, Math.min(W, H) / 1080) * 1.1;
  pat.setTransform?.(new DOMMatrix([k, 0, 0, k, 0, 0]));
  ctx.fillStyle = pat;
  ctx.fillRect(0, 0, W, H);
  ctx.restore();
  if (!tone) return;
  // a slow sweep of spot-colour dots across one corner: the printed "tone"
  const drift = Math.sin(t * 0.4) * U * 0.6;
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(W * 0.45 + drift, H);
  ctx.lineTo(W, H * 0.48 + drift);
  ctx.lineTo(W, H);
  ctx.closePath();
  ctx.clip();
  benDay(ctx, 0, 0, W, H, accent, U * 0.9, 'right', 0.55);
  ctx.restore();
}

/** the frame is a comic panel: thick ink border with a gutter of paper */
export function panelFrame(ctx: Ctx, W: number, H: number, U: number, seed: number) {
  const g = U * 0.55;
  ctx.save();
  ctx.strokeStyle = INK;
  ctx.lineWidth = U * 0.32;
  wobblyRect(ctx, g, g, W - 2 * g, H - 2 * g, U * 0.05, seed);
  ctx.stroke();
  ctx.restore();
}

/** set the font, shrinking it until `text` fits `maxW` */
function fitFont(ctx: Ctx, text: string, family: string, weight: string, size: number, maxW: number) {
  let s = size;
  ctx.font = `${weight} ${s}px ${family}`;
  while (ctx.measureText(text).width > maxW && s > size * 0.45) { s *= 0.92; ctx.font = `${weight} ${s}px ${family}`; }
  return s;
}

/**
 * Narrative caption (the yellow "récitatif" box of comics): sharp corners,
 * ink border, hard shadow, slightly tilted. Returns its size.
 */
export function caption(ctx: Ctx, text: string, sub: string | undefined, x: number, y: number, size: number, o: { align?: 'left' | 'center'; tilt?: number; fill?: string; seed: number; maxW?: number; a?: number }) {
  const a = o.a ?? 1;
  if (a <= 0) return { w: 0, h: 0 };
  const label = text.toUpperCase();
  const fs = fitFont(ctx, label, TITLE, '400', size, (o.maxW ?? 1e9) - size * 1.2);
  const tw = ctx.measureText(label).width;
  let sw = 0, ss = fs * 0.5;
  if (sub) { ss = fitFont(ctx, sub, LETTER, '700', fs * 0.52, (o.maxW ?? 1e9) - size * 1.2); sw = ctx.measureText(sub).width; }
  const w = Math.max(tw, sw) + fs * 1.0, h = fs * 1.25 + (sub ? ss * 1.35 : 0);
  const x0 = o.align === 'center' ? x - w / 2 : x;
  ctx.save();
  ctx.globalAlpha *= Math.min(1, a * 1.4);
  ctx.translate(x0 + w / 2, y + h / 2);
  // slaps on: a little too big, settles
  const s = a >= 1 ? 1 : 1 + (1 - a) * 0.18;
  ctx.scale(s, s);
  ctx.rotate((o.tilt ?? 0) * (0.6 + 0.4 * a));
  ctx.translate(-w / 2, -h / 2);
  inkBox(ctx, 0, 0, w, h, { fill: o.fill ?? CAPTION, lw: fs * 0.09, shadow: INK, shadowOff: fs * 0.16, seed: o.seed });
  ctx.fillStyle = INK;
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'left';
  ctx.font = `400 ${fs}px ${TITLE}`;
  ctx.fillText(label, fs * 0.5, fs * 0.68);
  if (sub) {
    ctx.font = `700 ${ss}px ${LETTER}`;
    ctx.fillText(sub, fs * 0.5, fs * 1.3 + ss * 0.55);
  }
  ctx.restore();
  return { w, h };
}

/** speech balloon (rounded, ink outline) with a tail toward the speaker */
export function balloon(ctx: Ctx, x: number, y: number, w: number, h: number, tailX: number, tailY: number, lw: number, seed: number) {
  const cx = x + w / 2, cy = y + h / 2, rx = w / 2, ry = h / 2;
  const at = (t: number): [number, number] => {
    const c = Math.cos(t), s = Math.sin(t), wob = 1 + Math.sin(t * 3 + seed) * 0.012;
    // rounder than an ellipse: a superellipse
    return [cx + Math.sign(c) * Math.abs(c) ** 0.75 * rx * wob, cy + Math.sign(s) * Math.abs(s) ** 0.75 * ry * wob];
  };
  const ang = Math.atan2((tailY - cy) / ry, (tailX - cx) / rx);
  const b1 = at(ang - 0.22), b2 = at(ang + 0.12);
  ctx.save();
  ctx.lineJoin = 'round';
  ctx.strokeStyle = INK;
  ctx.lineWidth = lw;
  ctx.fillStyle = '#fff';
  ctx.beginPath();
  for (let k = 0; k <= 72; k++) { const [px, py] = at((k / 72) * Math.PI * 2); if (k) ctx.lineTo(px, py); else ctx.moveTo(px, py); }
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  // tail: white wedge over the outline, then its two inked sides
  ctx.beginPath();
  ctx.moveTo(b1[0], b1[1]);
  ctx.quadraticCurveTo((b1[0] + tailX) / 2, (b1[1] + tailY) / 2 + lw, tailX, tailY);
  ctx.quadraticCurveTo((b2[0] + tailX) / 2, (b2[1] + tailY) / 2, b2[0], b2[1]);
  ctx.fill();
  ctx.stroke();
  // hide the outline segment inside the tail's base
  ctx.beginPath();
  ctx.moveTo(b1[0], b1[1]);
  ctx.lineTo(b2[0], b2[1]);
  ctx.lineTo((b1[0] + b2[0]) / 2 + (cx - (b1[0] + b2[0]) / 2) * 0.08, (b1[1] + b2[1]) / 2 + (cy - (b1[1] + b2[1]) / 2) * 0.08);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

/**
 * A place circled with a felt pen on the map: the loop draws itself and
 * overshoots its start, as a hand does.
 */
export function feltCircle(ctx: Ctx, x: number, y: number, r: number, color: string, lw: number, p: number, seed: number) {
  if (p <= 0) return;
  const rnd = rng(seed);
  const start = rnd() * Math.PI * 2, sweep = Math.PI * 2.25 * Math.min(1, p);
  const pts: [number, number][] = [];
  for (let k = 0; k <= 60; k++) {
    const t = start + (sweep * k) / 60;
    const rr = r * (1 + 0.12 * Math.sin(t * 2 + seed) + 0.06 * (k / 60));
    pts.push([x + Math.cos(t) * rr * 1.15, y + Math.sin(t) * rr]);
  }
  brush(ctx, pts, lw, color, seed + 3);
}

/** newsprint grain over an existing picture (maps), multiply */
export function paperTexture(ctx: Ctx, W: number, H: number, alpha: number) {
  paperGrain();
  ctx.save();
  ctx.globalCompositeOperation = 'multiply';
  ctx.globalAlpha = alpha;
  ctx.fillStyle = ctx.createPattern(newsprint!, 'repeat')!;
  ctx.fillRect(0, 0, W, H);
  ctx.restore();
}
