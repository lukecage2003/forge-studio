import type { FxItem } from '../types';
import { clamp, lerp } from '../lib/util';
import { hashSeed, rng } from './rng';
import { volumeFrame, type VolumeKind } from './volume';

/**
 * CINEMA EFFECTS — light, matter and impact laid over the finished picture:
 * shock wave, glow, rays, flare, lightning, sparks, debris, mist, star dust,
 * rift. The drawing underneath is never repainted: pixels are moved or lit,
 * nothing is generated. Each frame depends only on the effect and the time
 * (seeded), so the preview and the export are the same. Plain canvas: no
 * graphics card needed.
 */
export type CineId = 'shock' | 'glow' | 'rays' | 'flare' | 'bolt' | 'sparks' | 'debris' | 'mist' | 'stardust' | 'rift' | 'blast' | 'smoke';
export interface CineDef { id: CineId; label: string; desc: string; dur: number; color: string }
export const CINE: CineDef[] = [
  { id: 'shock', label: 'Onde de choc', desc: 'L’image se déforme en anneau depuis un point, puis revient.', dur: 0.9, color: '#ffffff' },
  { id: 'debris', label: 'Éclats', desc: 'Des morceaux projetés depuis un point.', dur: 1.3, color: '#ffb347' },
  { id: 'bolt', label: 'Éclair', desc: 'Un éclair ramifié et sa lueur.', dur: 0.6, color: '#bfe0ff' },
  { id: 'flare', label: 'Reflet d’objectif', desc: 'Une lumière forte et ses reflets, qui glissent.', dur: 1.8, color: '#ffd9a0' },
  { id: 'rays', label: 'Rayons', desc: 'Des rais de lumière partent d’un point.', dur: 3, color: '#ffe6b0' },
  { id: 'glow', label: 'Halo lumineux', desc: 'Les zones claires de l’image débordent de lumière.', dur: 2, color: '#ffffff' },
  { id: 'sparks', label: 'Braises', desc: 'Des braises montent devant l’image.', dur: 4, color: '#ff9a3c' },
  { id: 'mist', label: 'Brume', desc: 'Un voile qui passe, surtout en bas.', dur: 5, color: '#c8d2e0' },
  { id: 'stardust', label: 'Poussière d’étoiles', desc: 'Des étoiles à plusieurs profondeurs dérivent vers toi.', dur: 5, color: '#ffffff' },
  { id: 'rift', label: 'Faille', desc: 'L’image se fend en deux le long d’une ligne de lumière.', dur: 1.4, color: '#ff3b30' },
  { id: 'blast', label: 'Explosion', desc: 'Une boule de feu en volume, qui passe derrière et devant le personnage.', dur: 2.2, color: '#ff7a1e' },
  { id: 'smoke', label: 'Fumée', desc: 'Une colonne de fumée en volume, qui passe derrière et devant le personnage.', dur: 3, color: '#ff5a1e' },
];
export const CINE_BY = Object.fromEntries(CINE.map((c) => [c.id, c])) as Record<CineId, CineDef>;

type Ctx = CanvasRenderingContext2D;
let aux: HTMLCanvasElement | null = null;
let small: HTMLCanvasElement | null = null;
function copyOf(src: HTMLCanvasElement, W: number, H: number) {
  aux ??= document.createElement('canvas');
  if (aux.width !== W || aux.height !== H) { aux.width = W; aux.height = H; }
  const a = aux.getContext('2d')!; a.globalCompositeOperation = 'copy'; a.drawImage(src, 0, 0, W, H); a.globalCompositeOperation = 'source-over';
  return aux;
}
/** a small canvas for soft light: blur costs little there */
function lowRes(W: number, H: number) {
  small ??= document.createElement('canvas'); const w = Math.max(8, Math.round(W / 6)), h = Math.max(8, Math.round(H / 6)); if (small.width !== w || small.height !== h) { small.width = w; small.height = h; }
  return small.getContext('2d')!;
}
const hexA = (hex: string, a: number) => { const n = parseInt(hex.slice(1, 7), 16); return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${clamp(a, 0, 1)})`; };

/** amount of an effect over its life: quick in, soft out */
export const envelope = (t: number, dur: number, inn = 0.25, out = 0.5) => Math.min(clamp(t / Math.min(inn, dur * 0.4), 0, 1), clamp((dur - t) / Math.min(out, dur * 0.5), 0, 1));

/** a branching bolt between two points: midpoint displacement, always the same for a seed */
export function boltPath(seed: number, x0: number, y0: number, x1: number, y1: number, rough = 0.22): [number, number][] {
  const r = rng(seed); let pts: [number, number][] = [[x0, y0], [x1, y1]], d = Math.hypot(x1 - x0, y1 - y0) * rough;
  for (let k = 0; k < 6; k++) {
    const out: [number, number][] = [pts[0]];
    for (let i = 1; i < pts.length; i++) { const [ax, ay] = pts[i - 1], [bx, by] = pts[i], l = Math.hypot(bx - ax, by - ay) || 1, o = (r() - 0.5) * d; out.push([(ax + bx) / 2 - ((by - ay) / l) * o, (ay + by) / 2 + ((bx - ax) / l) * o], pts[i]); }
    pts = out; d *= 0.52;
  }
  return pts;
}

/** smoke drawn flat, on a computer without WebGL 2: soft puffs, the fire in the middle */
function flatCloud(ctx: Ctx, W: number, H: number, kind: VolumeKind, cx: number, cy: number, amt: number, t: number, dur: number, seed: number, col: string) {
  const r = rng(seed), k = t / dur, M = Math.min(W, H) * 0.5 * amt, life = clamp((1 - k) * 2, 0, 1) * clamp(t / 0.1, 0, 1), grow = 1 - Math.exp(-t * (kind === 'blast' ? 3.4 : 1.1));
  for (let i = 0; i < 34; i++) {
    const a = r() * Math.PI * 2, q = Math.sqrt(r()), z = r(), up = kind === 'smoke' ? r() * 1.7 * grow : 0;
    const x = cx + Math.cos(a) * q * M * (kind === 'smoke' ? 0.2 + 0.4 * up : 0.75 * grow), y = cy + (kind === 'smoke' ? M * (0.5 - up) : Math.sin(a) * q * M * 0.75 * grow - 0.16 * t * M), s = M * (0.22 + 0.3 * z) * (0.4 + 0.6 * grow);
    const hot = clamp((kind === 'blast' ? 1.3 - q - k * 2.4 : 0.5 - up - k) * 1.4, 0, 1), g = ctx.createRadialGradient(x - s * 0.25, y - s * 0.3, 0, x, y, s), grey = Math.round(50 + 90 * z);
    g.addColorStop(0, hot > 0.1 ? hexA(col, 0.75 * life) : `rgba(${grey},${grey},${grey + 4},${0.6 * life})`); g.addColorStop(1, 'rgba(24,22,24,0)'); ctx.fillStyle = g; ctx.fillRect(x - s, y - s, 2 * s, 2 * s);
  }
}

/** `figure` draws the character of the picture again, over what was laid behind them; absent when no outline is known */
export function drawCine(ctx: Ctx, W: number, H: number, f: FxItem, t: number, figure?: () => void) {
  const id = f.effect ?? 'shock', def = CINE_BY[id], dur = f.duration, k = clamp(t / dur, 0, 1), col = f.color ?? def.color, amt = f.size ?? 1;
  const cx = (f.x ?? 0.5) * W, cy = (f.y ?? 0.45) * H, D = Math.hypot(W, H), U = Math.min(W, H) / 1080, seed = hashSeed(f.id + id), e = envelope(t, dur);
  ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.globalAlpha = 1;
  if (id === 'shock') {
    const front = D * 0.72 * (1 - (1 - k) ** 1.7), wd = D * 0.15 * (0.5 + k), fade = (1 - k) ** 1.2, img = copyOf(ctx.canvas, W, H), N = 14;
    // each thin ring shows the picture pushed outwards: strongest in the middle of the wave, nothing at its edges
    for (let i = 0; i < N; i++) {
      const u = (i + 0.5) / N, r0 = front - wd + (wd * i) / N, r1 = front - wd + (wd * (i + 1)) / N + 1; if (r1 <= 0) continue;
      const s = 1 + (0.1 * amt * fade * Math.sin(Math.PI * u) * D * 0.25) / Math.max(D * 0.12, (r0 + r1) / 2);
      ctx.save(); ctx.beginPath(); ctx.arc(cx, cy, r1, 0, Math.PI * 2); if (r0 > 0) ctx.arc(cx, cy, r0, 0, Math.PI * 2, true); ctx.clip();
      ctx.translate(cx, cy); ctx.scale(s, s); ctx.translate(-cx, -cy); ctx.drawImage(img, 0, 0); ctx.restore();
    }
    ctx.globalCompositeOperation = 'screen';
    const g = ctx.createRadialGradient(cx, cy, Math.max(0, front - wd), cx, cy, Math.max(1, front)); g.addColorStop(0, hexA(col, 0)); g.addColorStop(0.75, hexA(col, 0.5 * fade * Math.min(1, amt))); g.addColorStop(1, hexA(col, 0)); ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
    const fl = Math.max(0, 1 - t / 0.16); if (fl) { ctx.fillStyle = hexA(col, 0.75 * fl * Math.min(1, amt)); ctx.fillRect(0, 0, W, H); }
  } else if (id === 'glow') {
    const s = lowRes(W, H), w = s.canvas.width, h = s.canvas.height; s.globalCompositeOperation = 'copy'; s.filter = `brightness(0.82) contrast(2.4) blur(${Math.max(1, w * 0.02)}px)`; s.drawImage(ctx.canvas, 0, 0, w, h); s.filter = 'none'; s.globalCompositeOperation = 'multiply'; s.fillStyle = col; s.fillRect(0, 0, w, h);
    ctx.globalCompositeOperation = 'screen'; ctx.globalAlpha = clamp(0.62 * amt * e * (0.85 + 0.15 * Math.sin(t * 5)), 0, 1); ctx.imageSmoothingQuality = 'high'; ctx.drawImage(s.canvas, 0, 0, W, H);
  } else if (id === 'rays') {
    // drawn small and blurred, so the shafts have no hard edge
    const s = lowRes(W, H), w = s.canvas.width, q = w / W, r = rng(seed); s.globalCompositeOperation = 'copy'; s.fillStyle = '#000'; s.fillRect(0, 0, w, s.canvas.height); s.globalCompositeOperation = 'lighter'; s.filter = `blur(${Math.max(1, w * 0.014)}px)`; s.save(); s.scale(q, q); s.translate(cx, cy);
    for (let i = 0; i < 18; i++) { const a = r() * Math.PI * 2 + t * (0.05 + r() * 0.07) * (i % 2 ? 1 : -1), wd = 0.02 + r() * 0.09, g = s.createRadialGradient(0, 0, 0, 0, 0, D * 0.75); g.addColorStop(0, hexA(col, 0.55 * (0.6 + 0.4 * Math.sin(t * 1.7 + i * 2)))); g.addColorStop(0.5, hexA(col, 0.16)); g.addColorStop(1, hexA(col, 0)); s.fillStyle = g; s.beginPath(); s.moveTo(0, 0); s.arc(0, 0, D, a - wd, a + wd); s.fill(); }
    s.restore(); s.filter = 'none'; ctx.globalCompositeOperation = 'screen'; ctx.globalAlpha = clamp(0.8 * amt * e, 0, 1); ctx.imageSmoothingQuality = 'high'; ctx.drawImage(s.canvas, 0, 0, W, H);
  } else if (id === 'flare') {
    ctx.globalCompositeOperation = 'screen'; const x = cx + (k - 0.5) * W * 0.22, y = cy, a = Math.sin(Math.PI * k) * Math.min(1.3, amt), dx = W / 2 - x, dy = H / 2 - y;
    const disc = (px: number, py: number, r: number, al: number) => { const g = ctx.createRadialGradient(px, py, 0, px, py, r); g.addColorStop(0, hexA(col, al)); g.addColorStop(0.4, hexA(col, al * 0.35)); g.addColorStop(1, hexA(col, 0)); ctx.fillStyle = g; ctx.beginPath(); ctx.arc(px, py, r, 0, Math.PI * 2); ctx.fill(); };
    disc(x, y, D * 0.24, 0.85 * a); disc(x, y, D * 0.05, a);
    ctx.save(); ctx.translate(x, y); ctx.scale(1, 0.012); disc(0, 0, W * 0.9, 0.9 * a); ctx.restore(); // anamorphic streak
    for (const [q, r, al] of [[0.45, 0.02, 0.3], [0.8, 0.045, 0.16], [1.25, 0.03, 0.24], [1.6, 0.075, 0.12], [2.05, 0.05, 0.18]]) disc(x + dx * q, y + dy * q, D * r, al * a);
  } else if (id === 'bolt') {
    // two strikes: the second one weaker and elsewhere
    const n = Math.floor(t / 0.09), hot = [1, 0.25, 0.9, 0.55, 0.3, 0.15][n] ?? 0, a = hot * Math.min(1.2, amt); if (a > 0.02) {
      ctx.globalCompositeOperation = 'screen'; ctx.fillStyle = hexA(col, 0.22 * a); ctx.fillRect(0, 0, W, H); ctx.lineJoin = 'round'; ctx.lineCap = 'round';
      const s = seed + (n > 1 ? 77 : 0), main = boltPath(s, cx + (n > 1 ? W * 0.12 : -W * 0.1), -H * 0.02, cx, cy), all = [main, ...[18, 30, 44].map((q, i) => { const [px, py] = main[Math.min(q, main.length - 1)], r = rng(s + i + 1); return boltPath(s + 9 * (i + 1), px, py, px + (r() - 0.5) * W * 0.6, py + r() * H * 0.22); })];
      for (const [w, c, al] of [[34, col, 0.14], [14, col, 0.4], [5, '#ffffff', 1]] as [number, string, number][]) all.forEach((p, i) => { ctx.beginPath(); p.forEach(([x, y], q) => ctx[q ? 'lineTo' : 'moveTo'](x, y)); ctx.strokeStyle = hexA(c, al * a * (i ? 0.7 : 1)); ctx.lineWidth = w * U * (i ? 0.5 : 1); ctx.stroke(); });
    }
  } else if (id === 'sparks' || id === 'stardust') {
    const r = rng(seed), up = id === 'sparks', n = Math.round((up ? 110 : 190) * clamp(amt, 0.2, 2)); ctx.globalCompositeOperation = up ? 'screen' : 'lighter'; ctx.lineCap = 'round';
    for (let i = 0; i < n; i++) {
      const z = 0.25 + r() * 0.75, a = r(), b = r(), ph = r() * 6.28, al = e * (0.35 + 0.65 * Math.abs(Math.sin(t * (2 + z * 3) + ph)));
      if (up) { const y = H * 1.05 - ((b * H * 1.1 + t * H * (0.12 + 0.3 * z)) % (H * 1.1)), x = a * W + Math.sin(t * 1.6 * z + ph) * 46 * U * z, q = (1.8 + 7 * z * z * z) * U; ctx.fillStyle = hexA(col, al * 0.26); ctx.beginPath(); ctx.arc(x, y, q * 3.4, 0, Math.PI * 2); ctx.fill(); ctx.fillStyle = hexA(i % 4 ? col : '#ffffff', al); ctx.beginPath(); ctx.arc(x, y, q, 0, Math.PI * 2); ctx.fill(); }
      else { const p = (b + t * (0.05 + 0.13 * z)) % 1, an = a * Math.PI * 2, q = p * p * D * 0.75, p0 = Math.max(0, p - 0.02 - 0.03 * amt), q0 = p0 * p0 * D * 0.75; ctx.strokeStyle = hexA(col, al * clamp(p * 3, 0, 1) * 0.85); ctx.lineWidth = (1.2 + 5 * p * z) * U; ctx.beginPath(); ctx.moveTo(cx + Math.cos(an) * q0, cy + Math.sin(an) * q0); ctx.lineTo(cx + Math.cos(an) * q, cy + Math.sin(an) * q); ctx.stroke(); }
    }
  } else if (id === 'debris') {
    const r = rng(seed), n = Math.round(130 * clamp(amt, 0.2, 2));
    for (let i = 0; i < n; i++) {
      const a = r() * Math.PI * 2, sp = 0.25 + r() * 0.9, q = (1 - (1 - k) ** 2.4) * sp * D * 0.62, x = cx + Math.cos(a) * q, y = cy + Math.sin(a) * q + k * k * H * 0.18, s = (8 + r() ** 3 * 70) * U * (0.6 + k), rot = r() * 6 + k * (r() - 0.5) * 14, light = r() > 0.55, m = 3 + Math.floor(r() * 3);
      ctx.save(); ctx.translate(x, y); ctx.rotate(rot); ctx.globalAlpha = clamp((1 - k) * 2.2, 0, 1); const sh = ctx.createLinearGradient(-s, -s, s, s); sh.addColorStop(0, light ? col : '#4a413a'); sh.addColorStop(1, light ? '#5a2410' : '#0c0a09'); ctx.fillStyle = sh; ctx.beginPath(); for (let j = 0; j < m; j++) { const b = (j / m) * Math.PI * 2, l = s * (0.5 + r() * 0.5); ctx[j ? 'lineTo' : 'moveTo'](Math.cos(b) * l, Math.sin(b) * l * 0.7); } ctx.closePath(); ctx.fill(); ctx.restore();
    }
  } else if (id === 'blast' || id === 'smoke') {
    // the source of the light: a flash that goes out, then a glow on the drawing while the fire lasts
    const heat = id === 'blast' ? Math.exp(-t * 2.6) : 0.35 * e, light = (a: number) => { const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, D * 0.6 * amt); g.addColorStop(0, hexA(col, a)); g.addColorStop(1, hexA(col, 0)); ctx.globalCompositeOperation = 'screen'; ctx.fillStyle = g; ctx.fillRect(0, 0, W, H); ctx.globalCompositeOperation = 'source-over'; };
    const v = { kind: id, x: cx / W, y: cy / H, size: (id === 'blast' ? 1.15 : 1.05) * amt, t, dur, seed, color: col } as const, lay = (c: HTMLCanvasElement) => { ctx.imageSmoothingQuality = 'high'; ctx.drawImage(c, 0, 0, W, H); };
    light(0.7 * heat);
    const back = figure && volumeFrame(W, H, v, 'back');
    if (back && figure) { lay(back); figure(); light(0.25 * heat); const front = volumeFrame(W, H, v, 'front'); if (front) { ctx.globalAlpha = 0.85; lay(front); ctx.globalAlpha = 1; } }
    else { const all = volumeFrame(W, H, v, 'all'); if (all) lay(all); else flatCloud(ctx, W, H, id, cx, cy, amt, t, dur, seed, col); }
    if (id === 'blast' && t < 0.14) { ctx.fillStyle = hexA('#fff4e0', 0.8 * (1 - t / 0.14) * Math.min(1, amt)); ctx.fillRect(0, 0, W, H); }
  } else if (id === 'mist') {
    const r = rng(seed); ctx.globalCompositeOperation = 'screen';
    for (let i = 0; i < 11; i++) { const s = W * (0.45 + r() * 0.6), x = ((r() * 1.8 + t * (0.02 + 0.03 * r())) % 1.8) * W - W * 0.4, y = H * (0.55 + r() * 0.5), g = ctx.createRadialGradient(0, 0, 0, 0, 0, s); g.addColorStop(0, hexA(col, 0.2 * amt * e)); g.addColorStop(1, hexA(col, 0)); ctx.save(); ctx.translate(x, y); ctx.scale(1, 0.42); ctx.fillStyle = g; ctx.fillRect(-s, -s, 2 * s, 2 * s); ctx.restore(); }
  } else {
    // rift: the two halves part along a jagged line, light comes through, they close again
    const img = copyOf(ctx.canvas, W, H), open = Math.sin(Math.PI * clamp(k, 0, 1)) ** 0.8 * W * 0.085 * amt, p = boltPath(seed, cx + W * 0.12, -20, cx - W * 0.12, H + 20, 0.12);
    const line = () => { ctx.beginPath(); p.forEach(([x, y], i) => ctx[i ? 'lineTo' : 'moveTo'](x, y)); };
    // inside: dark, then colour, then white heat, following the line itself
    const s0 = lowRes(W, H), q0 = s0.canvas.width / W; s0.globalCompositeOperation = 'copy'; s0.filter = 'none'; s0.fillStyle = '#050305'; s0.fillRect(0, 0, s0.canvas.width, s0.canvas.height); s0.globalCompositeOperation = 'source-over'; s0.save(); s0.scale(q0, q0); s0.lineJoin = 'round'; s0.filter = `blur(${Math.max(1, 14 * U * q0)}px)`;
    for (const [q, c, a] of [[2.1, col, 0.55], [1.15, col, 1], [0.45, '#ffffff', 0.95]] as [number, string, number][]) { s0.beginPath(); p.forEach(([x, y], i) => s0[i ? 'lineTo' : 'moveTo'](x, y)); s0.strokeStyle = hexA(c, a); s0.lineWidth = Math.max(1, open * q); s0.stroke(); }
    s0.restore(); s0.filter = 'none'; ctx.imageSmoothingQuality = 'high'; ctx.drawImage(s0.canvas, 0, 0, W, H);
    for (const s of [-1, 1]) {
      ctx.save(); ctx.translate(s * open, 0); ctx.beginPath(); p.forEach(([x, y], i) => ctx[i ? 'lineTo' : 'moveTo'](x, y)); ctx.lineTo(s < 0 ? -W : 2 * W, H + 20); ctx.lineTo(s < 0 ? -W : 2 * W, -20); ctx.closePath(); ctx.save(); ctx.clip(); ctx.drawImage(img, lerp(0, -s * open, 0.4), 0, W + 1, H); ctx.restore();
      if (open > 1) { line(); ctx.strokeStyle = hexA('#ffffff', 0.9); ctx.lineWidth = 3 * U; ctx.shadowColor = col; ctx.shadowBlur = 40 * U; ctx.stroke(); } ctx.restore();
    }
  }
  ctx.restore();
}
