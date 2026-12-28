/**
 * THE CHANNEL'S GROUND — the set behind the panels, the same from one video to the next (« Arrière-plan → Ma chaîne »).
 *
 * Drawn by code from the account's name and colour, never from a picture. It stays dark and slow: the panel is what
 * is looked at, the words are read over it. The name belongs to the drawing and passes behind the panels: it is never
 * set apart above them. It moves with the time of the video, not of the shot, so it runs on
 * unbroken when the panels change. Pure function of (size, look, t): the preview is the export.
 */
import { hashSeed, rng } from './rng';
import { shadeAt, shadesOf } from './shades';

type Ctx = CanvasRenderingContext2D;
export type GroundId = 'noms' | 'planche' | 'rayons';
export const GROUNDS: { id: GroundId; label: string; desc: string }[] = [
  { id: 'noms', label: 'Mur de noms', desc: 'Ton nom en grandes lettres, des lignes qui glissent lentement' },
  { id: 'planche', label: 'Planche vide', desc: 'Des cases de comics vides qui défilent, ton nom dans certaines' },
  { id: 'rayons', label: 'Rayons', desc: 'Trame de points et rayons, ton nom en grand derrière' },
];
export interface GroundLook {
  id: GroundId; /** the account's name, as written on the networks */ name: string; /** hex */ tint: string;
  /** several shades of the colour instead of one (engine/shades) */ shades?: boolean;
  /** how strong the moment is, 0..1: the light goes from the deep shade to the light one */ mood?: number;
  /** the light takes this colour (the one of the panel) instead of the channel's */ glow?: string;
  /** the low end of the music at this instant, 0..1 */ beat?: number;
}

/** the share of the frame given to the picture: the same framing, a margin of ground around it */
export const CARD = 0.95;
interface Pt { x: number; y: number }
/** a panel's outline kept inside a rectangle (its straight edges stay straight) */
export function cutToCard(poly: Pt[], r: { x: number; y: number; w: number; h: number }): Pt[] {
  let out = poly;
  for (const [axis, at, sign] of [['x', r.x, 1], ['x', r.x + r.w, -1], ['y', r.y, 1], ['y', r.y + r.h, -1]] as const) {
    const src = out, d = (p: Pt) => (p[axis] - at) * sign;
    out = [];
    src.forEach((p, i) => {
      const q = src[(i + 1) % src.length], a = d(p), b = d(q);
      if (a >= 0) out.push(p);
      if (a >= 0 !== b >= 0) out.push({ x: p.x + ((q.x - p.x) * a) / (a - b), y: p.y + ((q.y - p.y) * a) / (a - b) });
    });
  }
  return out;
}

const BASE = '#0b0b0d', FONT = '"Anton", Impact, sans-serif';
/** seconds → px for a 1080 px wide frame: slow enough not to be followed by the eye */
const SPEED = 16;
const rgba = (hex: string, a: number) => { const n = parseInt(hex.replace('#', '').padEnd(6, '0').slice(0, 6), 16) || 0; return `rgba(${n >> 16},${(n >> 8) & 255},${n & 255},${a})`; };
/** `v` brought back between 0 and `n` */
const turnOf = (v: number, n: number) => ((v % n) + n) % n;
const white = (a: number) => `rgba(255,255,255,${a})`;

const cache = new Map<string, HTMLCanvasElement>();
/** a picture made once per size and look; the last few are kept */
function once(key: string, w: number, h: number, draw: (x: Ctx) => void): HTMLCanvasElement {
  let c = cache.get(key);
  if (c) return c;
  c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(w)); c.height = Math.max(1, Math.round(h));
  draw(c.getContext('2d')!);
  if (cache.size > 24) cache.delete(cache.keys().next().value!);
  // the letters may still be loading: never keep a picture made with the wrong ones
  if (typeof document === 'undefined' || !document.fonts || document.fonts.check(`40px ${FONT}`)) cache.set(key, c);
  return c;
}

/** the size of letters that makes `text` as wide as `w`, at most `most` */
function fit(x: Ctx, text: string, w: number, most: number): number {
  x.font = `100px ${FONT}`;
  return Math.min(most, (w / Math.max(1, x.measureText(text).width)) * 100);
}

function wall(ctx: Ctx, W: number, H: number, U: number, k: string, g: GroundLook, name: string, t: number, by: Pt) {
  const S = g.shades ? shadesOf(g.tint) : null, tints = S ? [S.base, S.deep, S.light] : [g.tint];
  const fs = (H > W ? 104 : 84) * U, row = fs * 1.16, tilt = H > W ? -0.03 : -0.012, D = Math.hypot(W, H);
  const m = once('m' + k, 4, 4, () => {}).getContext('2d')!;
  m.font = `${fs}px ${FONT}`;
  const unit = m.measureText(name).width + fs * 0.42, n = Math.ceil(D / unit) + 2;
  const strip = (kind: number, hue = 0) => once(`w${kind}.${hue}` + k, unit * n, row, (x) => {
    x.font = `${fs}px ${FONT}`; x.textBaseline = 'middle'; x.lineJoin = 'round'; x.lineWidth = 2.6 * U;
    for (let i = 0; i < n; i++) {
      if (kind === 1) { x.strokeStyle = S ? rgba(S.light, 0.26) : white(0.2); x.strokeText(name, i * unit, row * 0.52); }
      else { x.fillStyle = kind === 2 ? rgba(tints[hue], hue === 1 ? 0.78 : S ? 0.46 : 0.36) : S ? rgba(S.deep, 0.2) : white(0.1); x.fillText(name, i * unit, row * 0.52); }
    }
  });
  ctx.save();
  ctx.translate(W / 2, H / 2); ctx.rotate(tilt);
  for (let r = Math.floor((by.y - D / 2) / row); r <= Math.ceil((by.y + D / 2) / row); r++) {
    const kind = r % 4 === 0 ? 2 : r % 2 ? 1 : 0, dir = r % 2 ? 1 : -1;
    const off = turnOf(dir * t * SPEED * U + r * unit * 0.37 - by.x, unit);
    const im = strip(kind, kind === 2 ? turnOf(r / 4, tints.length) : 0), y = r * row - row / 2 - by.y;
    ctx.drawImage(im, -D / 2 - unit + off, y);
    // the coloured names light up with the low end of the music
    if (kind === 2 && g.beat && g.beat > 0.02) { ctx.globalAlpha = 0.75 * g.beat; ctx.drawImage(im, -D / 2 - unit + off, y); ctx.globalAlpha = 1; }
  }
  ctx.restore();
}

/** the rows of the empty page: height, then the width of each panel (shares) */
const ROWS: [number, number[]][] = [[0.24, [0.62, 0.38]], [0.17, [0.3, 0.34, 0.36]], [0.26, [1]], [0.17, [0.42, 0.58]], [0.16, [0.34, 0.24, 0.42]]];
function emptyPage(ctx: Ctx, W: number, H: number, U: number, k: string, g: GroundLook, name: string, t: number, by: Pt) {
  const S = g.shades ? shadesOf(g.tint) : null, w = W * 1.25, h = Math.max(H, W * 1.2) * 1.05, gut = 20 * U, lean = 34 * U;
  const tile = once('p' + k, w, h, (x) => {
    let y = 0, cell = 0;
    for (const [hh, ws] of ROWS) {
      const rh = hh * h;
      let px = 0;
      ws.forEach((s, i) => {
        const y0 = y + gut / 2, y1 = y + rh - gut / 2, l = lean / 2, tinted = cell % 5 === 1 || (!!S && cell % 5 === 3), hue = S && cell % 5 === 3 ? S.deep : S && cell % 2 ? S.light : g.tint, named = cell % 5 === 0 || s === 1;
        // the page goes on past its edges: what leans out on one side comes back on the other
        for (const turn of i === 0 || i === ws.length - 1 ? [-w, 0, w] : [0]) {
        const x0 = turn + px * w + gut / 2, x1 = turn + (px + s) * w - gut / 2;
        x.save();
        x.beginPath(); x.moveTo(x0 + l, y0); x.lineTo(x1 + l, y0); x.lineTo(x1 - l, y1); x.lineTo(x0 - l, y1); x.closePath();
        x.fillStyle = tinted ? rgba(hue, 0.2) : white(0.055 + 0.015 * (cell % 3)); x.fill();
        x.strokeStyle = tinted ? rgba(hue, 0.55) : S ? rgba(S.light, 0.24) : white(0.2); x.lineWidth = 2.4 * U; x.stroke();
        x.clip();
        // printed dots, fading across the panel
        if (cell % 2) {
          const step = 17 * U, flip = cell % 4 === 1;
          x.fillStyle = tinted ? rgba(hue, 0.5) : white(0.12);
          for (let yy = y0, a = 0; yy < y1; yy += step, a++) for (let xx = x0 - lean + (a % 2 ? step / 2 : 0); xx < x1 + lean; xx += step) {
            const f = (yy - y0) / (y1 - y0), r = step * 0.42 * Math.max(0, (flip ? 1 - f : f) - 0.25);
            if (r > 0.6 * U) { x.beginPath(); x.arc(xx, yy, r, 0, 7); x.fill(); }
          }
        }
        if (named) {
          const fs = fit(x, name, (x1 - x0) * 0.8, (y1 - y0) * 0.5);
          x.font = `${fs}px ${FONT}`; x.textAlign = 'center'; x.textBaseline = 'middle';
          x.fillStyle = s === 1 ? rgba(g.tint, 0.3) : white(0.13);
          x.fillText(name, (x0 + x1) / 2, (y0 + y1) / 2 + fs * 0.03);
        }
        x.restore();
        }
        px += s; cell++;
      });
      y += rh;
    }
  });
  const oy = turnOf(t * SPEED * 1.1 * U + by.y, h), ox = turnOf(by.x, w), D = Math.hypot(W, H) / 2;
  ctx.save();
  ctx.translate(W / 2, H / 2); ctx.rotate(-0.09);
  for (let y = -h * 1.5 - oy; y < D; y += h) for (let x = -w * 1.5 - ox; x < D; x += w) if (y + h > -D && x + w > -D) ctx.drawImage(tile, x, y);
  ctx.restore();
}

function rays(ctx: Ctx, W: number, H: number, U: number, k: string, g: GroundLook, name: string, t: number, by: Pt) {
  const cx = W / 2, cy = H * 0.43, D = Math.hypot(W, H), n = 18, turn = t * 0.022 + ((by.x + by.y) / W) * 0.7;
  const S = g.shades ? shadesOf(g.tint) : null;
  ctx.fillStyle = rgba(S?.deep ?? g.tint, (S ? 0.24 : 0.13) * (1 + 0.6 * (g.beat ?? 0)));
  ctx.beginPath();
  for (let i = 0; i < n; i++) { const a = turn + (i / n) * Math.PI * 2, b = a + Math.PI / n; ctx.moveTo(cx, cy); ctx.lineTo(cx + Math.cos(a) * D, cy + Math.sin(a) * D); ctx.lineTo(cx + Math.cos(b) * D, cy + Math.sin(b) * D); }
  ctx.fill();
  ctx.drawImage(once('r' + k, W, H, (x) => {
    const step = 21 * U;
    for (let y = 0, a = 0; y < H + step; y += step, a++) for (let xx = a % 2 ? step / 2 : 0; xx < W + step; xx += step) {
      const d = Math.hypot((xx - cx) / W, (y - cy) / H) / 0.68, r = step * 0.46 * Math.max(0, d - 0.42);
      if (r > 0.7 * U) { x.fillStyle = rgba(g.tint, Math.min(0.5, 0.12 + d * 0.25)); x.beginPath(); x.arc(xx, y, r, 0, 7); x.fill(); }
    }
    x.font = `${fit(x, name, W * 0.9, H * 0.2)}px ${FONT}`; x.textAlign = 'center'; x.textBaseline = 'middle'; x.lineJoin = 'round';
    x.strokeStyle = rgba(S?.light ?? g.tint, 0.4); x.lineWidth = 3 * U; x.fillStyle = rgba(g.tint, 0.08);
    for (const y of [0.12, 0.43, 0.86]) { x.fillText(name, cx, H * y); x.strokeText(name, cx, H * y); }
  }), 0, 0);
}
let dusted: HTMLCanvasElement | null = null;
/**
 * A dark blue that fades over a whole screen only has some thirty shades to do it with: the eye sees their edges, and
 * the video makes them worse. One to three levels of light scattered at random, always the same, hide them.
 */
function dust(): HTMLCanvasElement | null {
  if (dusted) return dusted;
  const c = document.createElement('canvas'), n = 256; c.width = c.height = n;
  const x = c.getContext('2d'); if (!x?.createImageData) return null;
  const im = x.createImageData(n, n), r = rng(hashSeed('poussiere'));
  for (let i = 0; i < im.data.length; i += 4) { im.data[i] = im.data[i + 1] = im.data[i + 2] = 255; im.data[i + 3] = Math.floor((r() + r()) * 2); }
  x.putImageData(im, 0, 0);
  return (dusted = c);
}

/** the whole frame, opaque. `t` = seconds of the video; `by`: how far the panels have pushed it (shares of the width) */
export function drawGround(ctx: Ctx, W: number, H: number, g: GroundLook, t: number, by: Pt = { x: 0, y: 0 }) {
  const U = Math.min(W, H) / 1080, name = (g.name.trim() || 'Ma chaîne').toLocaleUpperCase('fr'), k = `:${W}x${H}:${g.tint}${g.shades ? '+' : ''}:${name}`, S = g.shades ? shadesOf(g.tint) : null, base = S?.night ?? BASE, beat = g.beat ?? 0;
  ctx.save();
  ctx.beginPath(); ctx.rect(0, 0, W, H); ctx.clip();
  ctx.fillStyle = base; ctx.fillRect(0, 0, W, H);
  const mood = g.mood ?? 0.5, lit = g.glow ?? (S ? shadeAt(S, mood) : g.tint), a = (S || g.glow ? 0.2 + 0.14 * mood : 0.1) * (1 + 0.55 * beat);
  const glow = ctx.createRadialGradient(W / 2, H * 0.43, 0, W / 2, H * 0.43, Math.max(W, H) * (0.62 + 0.05 * beat));
  glow.addColorStop(0, rgba(lit, a)); glow.addColorStop(1, rgba(lit, 0));
  ctx.fillStyle = glow; ctx.fillRect(0, 0, W, H);
  (g.id === 'planche' ? emptyPage : g.id === 'rayons' ? rays : wall)(ctx, W, H, U, k, g, name, t, { x: by.x * W, y: by.y * W });
  // calmer where the words are read
  const calm = ctx.createLinearGradient(0, H * 0.58, 0, H);
  calm.addColorStop(0, rgba(base, 0)); calm.addColorStop(0.3, rgba(base, 0.5)); calm.addColorStop(0.7, rgba(base, 0.5)); calm.addColorStop(1, rgba(base, 0.1));
  ctx.fillStyle = calm; ctx.fillRect(0, H * 0.58, W, H * 0.42);
  const d = dust(); if (d) { ctx.fillStyle = ctx.createPattern(d, 'repeat')!; ctx.fillRect(0, 0, W, H); }
  ctx.restore();
}
