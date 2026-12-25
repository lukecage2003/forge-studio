/**
 * THE CHANNEL'S GROUND — the set behind the panels, the same from one video to the next (« Arrière-plan → Ma chaîne »).
 *
 * Drawn by code from the account's name and colour, never from a picture. It stays dark and slow: the panel is what
 * is looked at, the words are read over it. It moves with the time of the video, not of the shot, so it runs on
 * unbroken when the panels change. Pure function of (size, look, t): the preview is the export.
 */
type Ctx = CanvasRenderingContext2D;
export type GroundId = 'noms' | 'planche' | 'rayons';
export const GROUNDS: { id: GroundId; label: string; desc: string }[] = [
  { id: 'noms', label: 'Mur de noms', desc: 'Ton nom en grandes lettres, des lignes qui glissent lentement' },
  { id: 'planche', label: 'Planche vide', desc: 'Des cases de comics vides qui défilent, ton nom dans certaines' },
  { id: 'rayons', label: 'Rayons', desc: 'Trame de points et rayons, ton nom en haut et en bas' },
];
export interface GroundLook { id: GroundId; /** the account's name, as written on the networks */ name: string; /** hex */ tint: string }

/** the share of the frame given to the picture: the same framing, a margin of ground around it */
export const CARD = 0.87;
/** the middle of the card, down the frame: it leaves a band above it, where the name is read whole */
export const cardAt = (aspect: number) => (aspect < 1 ? 0.557 : 0.55);
/** the middle of that band: under the tabs that TikTok, Shorts and Reels lay on the top 8 % of a vertical picture */
const band = (W: number, H: number) => H * (H > W ? 0.095 : 0.06);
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

function wall(ctx: Ctx, W: number, H: number, U: number, k: string, g: GroundLook, name: string, t: number) {
  const fs = (H > W ? 104 : 84) * U, row = fs * 1.16, tilt = H > W ? -0.03 : -0.012, D = Math.hypot(W, H);
  const m = once('m' + k, 4, 4, () => {}).getContext('2d')!;
  m.font = `${fs}px ${FONT}`;
  const unit = m.measureText(name).width + fs * 0.42, n = Math.ceil(D / unit) + 2;
  const strip = (kind: number) => once(`w${kind}` + k, unit * n, row, (x) => {
    x.font = `${fs}px ${FONT}`; x.textBaseline = 'middle'; x.lineJoin = 'round'; x.lineWidth = 2.6 * U;
    for (let i = 0; i < n; i++) {
      if (kind === 1) { x.strokeStyle = white(0.2); x.strokeText(name, i * unit, row * 0.52); }
      else { x.fillStyle = kind === 3 ? rgba(g.tint, 0.85) : kind === 2 ? rgba(g.tint, 0.34) : white(0.085); x.fillText(name, i * unit, row * 0.52); }
    }
  });
  ctx.save();
  // the brightest row runs along the band, above the card
  ctx.translate(W / 2, band(W, H)); ctx.rotate(tilt);
  const rows = Math.ceil(D / row) + 1;
  for (let r = -3; r <= rows; r++) {
    const kind = r === 0 ? 3 : r % 6 === 0 ? 2 : r % 2 ? 1 : 0, dir = r % 2 ? 1 : -1;
    const off = (((dir * t * SPEED * U + r * unit * 0.37) % unit) + unit) % unit;
    ctx.drawImage(strip(kind), -D / 2 - unit + off, r * row - row / 2);
  }
  ctx.restore();
}

/** the name written once, whole, in the band above the card */
function sign(x: Ctx, W: number, H: number, U: number, g: GroundLook, name: string, plate = false) {
  const fs = fit(x, name, W * 0.8, H * (H > W ? 0.051 : 0.08)), y = band(W, H);
  x.font = `${fs}px ${FONT}`; x.textAlign = 'center'; x.textBaseline = 'middle';
  if (plate) {
    // a caption box: what scrolls behind never runs into the letters
    const w = x.measureText(name).width + fs * 0.5, h = fs * 1.2;
    x.fillStyle = BASE; x.fillRect(W / 2 - w / 2, y - h / 2 - fs * 0.07, w, h);
    x.strokeStyle = g.tint; x.lineWidth = 5 * U; x.strokeRect(W / 2 - w / 2, y - h / 2 - fs * 0.07, w, h);
  } else { x.fillStyle = BASE; x.fillText(name, W / 2 + 6 * U, y + 6 * U); }
  x.fillStyle = rgba(g.tint, 0.9); x.fillText(name, W / 2, y);
}

/** the rows of the empty page: height, then the width of each panel (shares) */
const ROWS: [number, number[]][] = [[0.24, [0.62, 0.38]], [0.17, [0.3, 0.34, 0.36]], [0.26, [1]], [0.17, [0.42, 0.58]], [0.16, [0.34, 0.24, 0.42]]];
function emptyPage(ctx: Ctx, W: number, H: number, U: number, k: string, g: GroundLook, name: string, t: number) {
  const w = W * 1.25, h = Math.max(H, W * 1.2) * 1.05, gut = 20 * U, lean = 34 * U;
  const tile = once('p' + k, w, h, (x) => {
    let y = 0, cell = 0;
    for (const [hh, ws] of ROWS) {
      const rh = hh * h;
      let px = 0;
      ws.forEach((s, i) => {
        const x0 = px * w + (i ? gut / 2 : -lean), x1 = (px + s) * w - (i < ws.length - 1 ? gut / 2 : -lean), y0 = y + gut / 2, y1 = y + rh - gut / 2;
        const l0 = i ? lean / 2 : 0, l1 = i < ws.length - 1 ? lean / 2 : 0, tinted = cell % 5 === 1, named = cell % 5 === 0 || s === 1;
        x.save();
        x.beginPath(); x.moveTo(x0 + l0, y0); x.lineTo(x1 + l1, y0); x.lineTo(x1 - l1, y1); x.lineTo(x0 - l0, y1); x.closePath();
        x.fillStyle = tinted ? rgba(g.tint, 0.2) : white(0.055 + 0.015 * (cell % 3)); x.fill();
        x.strokeStyle = tinted ? rgba(g.tint, 0.55) : white(0.2); x.lineWidth = 2.4 * U; x.stroke();
        x.clip();
        // printed dots, fading across the panel
        if (cell % 2) {
          const step = 17 * U, flip = cell % 4 === 1;
          x.fillStyle = tinted ? rgba(g.tint, 0.5) : white(0.12);
          for (let yy = y0, a = 0; yy < y1; yy += step, a++) for (let xx = x0 - lean + (a % 2 ? step / 2 : 0); xx < x1 + lean; xx += step) {
            const f = (yy - y0) / (y1 - y0), r = step * 0.42 * Math.max(0, (flip ? 1 - f : f) - 0.25);
            if (r > 0.6 * U) { x.beginPath(); x.arc(xx, yy, r, 0, 7); x.fill(); }
          }
        }
        if (named) {
          const fs = fit(x, name, (x1 - x0) * 0.8, (y1 - y0) * 0.5);
          x.font = `${fs}px ${FONT}`; x.textAlign = 'center'; x.textBaseline = 'middle';
          x.fillStyle = s === 1 ? rgba(g.tint, 0.3) : white(0.13);
          x.fillText(name, (Math.max(0, x0) + Math.min(w, x1)) / 2, (y0 + y1) / 2 + fs * 0.03);
        }
        x.restore();
        px += s; cell++;
      });
      y += rh;
    }
  });
  const off = (t * SPEED * 1.1 * U) % h;
  ctx.save();
  ctx.translate(W / 2, H / 2); ctx.rotate(-0.09);
  for (let y = -h * 1.5 - off; y < H; y += h) if (y + h > -H) ctx.drawImage(tile, -w / 2, y);
  ctx.restore();
  sign(ctx, W, H, U, g, name, true);
}

function rays(ctx: Ctx, W: number, H: number, U: number, k: string, g: GroundLook, name: string, t: number) {
  const cx = W / 2, cy = H * 0.43, D = Math.hypot(W, H), n = 18, turn = t * 0.022;
  ctx.fillStyle = rgba(g.tint, 0.13);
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
    x.strokeStyle = rgba(g.tint, 0.4); x.lineWidth = 3 * U; x.strokeText(name, cx, H * 0.86);
    sign(x, W, H, U, g, name);
  }), 0, 0);
}

/** the whole frame, opaque. `t` = seconds of the video */
export function drawGround(ctx: Ctx, W: number, H: number, g: GroundLook, t: number) {
  const U = Math.min(W, H) / 1080, name = (g.name.trim() || 'Ma chaîne').toLocaleUpperCase('fr'), k = `:${W}x${H}:${g.tint}:${name}`;
  ctx.save();
  ctx.beginPath(); ctx.rect(0, 0, W, H); ctx.clip();
  ctx.fillStyle = BASE; ctx.fillRect(0, 0, W, H);
  const glow = ctx.createRadialGradient(W / 2, H * 0.43, 0, W / 2, H * 0.43, Math.max(W, H) * 0.62);
  glow.addColorStop(0, rgba(g.tint, 0.1)); glow.addColorStop(1, rgba(g.tint, 0));
  ctx.fillStyle = glow; ctx.fillRect(0, 0, W, H);
  (g.id === 'planche' ? emptyPage : g.id === 'rayons' ? rays : wall)(ctx, W, H, U, k, g, name, t);
  // calmer where the words are read
  const calm = ctx.createLinearGradient(0, H * 0.58, 0, H);
  calm.addColorStop(0, 'rgba(11,11,13,0)'); calm.addColorStop(0.3, 'rgba(11,11,13,0.5)'); calm.addColorStop(0.7, 'rgba(11,11,13,0.5)'); calm.addColorStop(1, 'rgba(11,11,13,0.1)');
  ctx.fillStyle = calm; ctx.fillRect(0, H * 0.58, W, H * 0.42);
  ctx.restore();
}
