import type { Diagram, DiagramItem, LinkKind, Certainty } from '../../types';
import { hashSeed, rng } from '../rng';
import { clamp, lerp } from '../../lib/util';
import { alpha, contrast, mix, stateAt, type Visual } from './tokens';

/**
 * DRAWING KIT of the design system: background, title, text, picture card,
 * node, connector, legend, note. Each piece knows how the four visual systems
 * draw it; the compositions only decide where things go and when.
 * Everything is a pure function of the scene and the time.
 */
export type Ctx = CanvasRenderingContext2D;
export interface Box { x: number; y: number; w: number; h: number }
export type Picture = (ctx: Ctx, it: DiagramItem, box: Box, zoom?: number) => boolean;

/** what was written, where and how readable: the legibility check reads this instead of guessing */
export interface TextLog { text: string; size: number; min: number; ratio: number; box: Box; cut: boolean }

export interface Scene {
  ctx: Ctx; W: number; H: number;
  /** px per design px (small side = 1080) */
  U: number;
  v: Visual; d: Diagram; vertical: boolean; local: number; dur: number;
  /** where the content may go: out of the TikTok buttons and of the subtitles */
  area: Box;
  /** 0..1 arrival of element i, already eased */
  app: (i: number) => number;
  /** 0..1 raw arrival, for lines that draw themselves */
  raw: (i: number, dur?: number, delay?: number) => number;
  /** 1 = in the light, 0 = another element has it */
  focus: number[];
  values: (number | null)[];
  picture: Picture;
  log?: TextLog[];
}

export const MIN_TEXT = 26;

export function makeScene(ctx: Ctx, W: number, H: number, v: Visual, d: Diagram, local: number, dur: number, picture: Picture, opt: { subtitles?: boolean; log?: TextLog[] } = {}): Scene {
  const vertical = H > W, U = Math.min(W, H) / 1080, n = Math.max(1, d.items.length);
  const area: Box = vertical
    ? { x: W * 0.085, y: H * 0.1, w: W * 0.8, h: H * (opt.subtitles ? 0.56 : 0.7) }
    : { x: W * 0.06, y: H * 0.08, w: W * 0.88, h: H * (opt.subtitles ? 0.66 : 0.82) };
  const reveal = d.reveal ?? 'cascade';
  // the last element has arrived before 60 % of the scene: there is always time to read the whole
  const step = reveal === 'ensemble' ? 0 : Math.min(0.45, Math.max(0, dur * 0.6 - 0.35 - v.motion.dur) / Math.max(1, n - 1));
  const t0 = (i: number) => (reveal === 'voix' && d.items[i]?.at != null ? d.items[i].at! : 0.25 + step * i);
  const raw = (i: number, len = v.motion.dur, delay = 0) => clamp((local - t0(Math.min(i, n - 1)) - delay) / len, 0, 1);
  const st = stateAt(d, local);
  return { ctx, W, H, U, v, d, vertical, local, dur, area, raw, app: (i) => v.motion.ease(raw(i)), focus: st.focus, values: st.values, picture, log: opt.log };
}

/* ---------------------------------------------------------------- text */

export interface TextOpt { font?: 'title' | 'body' | 'figure'; weight?: number; color?: string; align?: 'left' | 'center' | 'right'; max?: number; lines?: number; upper?: boolean; italic?: boolean; lead?: number; track?: number; /** colour just behind the text, for the contrast */ on?: string; min?: number; baseline?: 'top' | 'middle' }

export function fontOf(S: Scene, size: number, o: TextOpt = {}) {
  const f = o.font ?? 'body';
  return `${o.italic ? 'italic ' : ''}${o.weight ?? (f === 'body' ? S.v.weight.body : S.v.weight.title)} ${size}px ${S.v.font[f]}`;
}

/** lines of a text in a width; shrinks the type (never under the legible minimum), then cuts with « … » */
function fit(S: Scene, text: string, size: number, o: TextOpt): { lines: string[]; size: number; cut: boolean } {
  const { ctx } = S, max = (o.max ?? S.area.w), nmax = o.lines ?? 2, min = (o.min ?? MIN_TEXT) * S.U;
  const wrap = (px: number) => {
    ctx.font = fontOf(S, px, o);
    const out: string[] = []; let cur = '', wide = false;
    for (const w of text.split(/\s+/)) {
      const t = cur ? cur + ' ' + w : w;
      if (cur && ctx.measureText(t).width > max) { out.push(cur); cur = w; } else cur = t;
      if (ctx.measureText(w).width > max) wide = true;
    }
    if (cur) out.push(cur);
    return { out, ok: !wide && out.length <= nmax };
  };
  let px = Math.max(size, min), r = wrap(px);
  while (!r.ok && px > min) { px = Math.max(min, px * 0.94); r = wrap(px); }
  if (r.ok) return { lines: r.out, size: px, cut: false };
  const lines = r.out.slice(0, nmax);
  let last = lines[lines.length - 1] ?? '';
  while (last.length > 1 && ctx.measureText(last + '…').width > max) last = last.slice(0, -1);
  if (lines.length) lines[lines.length - 1] = last.trimEnd() + '…';
  return { lines, size: px, cut: true };
}

/** writes a text and returns the box it takes. `size` in design px */
export function text(S: Scene, str: string, x: number, y: number, size: number, o: TextOpt = {}): Box {
  const { ctx, U, v } = S;
  const s = (o.upper ?? (v.upper && o.font !== 'body') ? str.toLocaleUpperCase('fr') : str).trim();
  if (!s) return { x, y, w: 0, h: 0 };
  ctx.save();
  const spaced = ctx as Ctx & { letterSpacing?: string };
  if ('letterSpacing' in ctx) spaced.letterSpacing = `${((o.track ?? (o.font === 'title' ? v.track.title : v.track.label)) * size * U).toFixed(2)}px`;
  const f = fit(S, s, size * U, o), lh = f.size * (o.lead ?? (o.font === 'body' || !o.font ? 1.28 : v.id === 'editorial' ? 1.12 : 1.06));
  ctx.font = fontOf(S, f.size, o);
  ctx.textAlign = o.align ?? 'left'; ctx.textBaseline = 'middle';
  ctx.fillStyle = o.color ?? v.color.ink;
  const h = lh * f.lines.length, top = o.baseline === 'middle' ? y - h / 2 : y;
  let w = 0;
  f.lines.forEach((l, i) => { w = Math.max(w, ctx.measureText(l).width); ctx.fillText(l, x, top + lh * (i + 0.5)); });
  ctx.restore();
  const bx = o.align === 'center' ? x - w / 2 : o.align === 'right' ? x - w : x;
  const box = { x: bx, y: top, w, h };
  S.log?.push({ text: s, size: f.size / U, min: o.min ?? MIN_TEXT, ratio: contrast(o.color ?? v.color.ink, o.on ?? v.color.bg), box: screenBox(ctx, box), cut: f.cut });
  return box;
}

/** size a text will take, without drawing it */
export function measure(S: Scene, str: string, size: number, o: TextOpt = {}): { w: number; h: number } {
  const s = o.upper ?? (S.v.upper && o.font !== 'body') ? str.toLocaleUpperCase('fr') : str;
  if (!s.trim()) return { w: 0, h: 0 };
  S.ctx.save();
  const f = fit(S, s, size * S.U, o);
  S.ctx.font = fontOf(S, f.size, o);
  const w = Math.max(...f.lines.map((l) => S.ctx.measureText(l).width));
  S.ctx.restore();
  return { w, h: f.lines.length * f.size * (o.lead ?? (o.font === 'body' || !o.font ? 1.28 : S.v.id === 'editorial' ? 1.12 : 1.06)) };
}

function screenBox(ctx: Ctx, b: Box): Box {
  const m = ctx.getTransform(), p = [[b.x, b.y], [b.x + b.w, b.y], [b.x, b.y + b.h], [b.x + b.w, b.y + b.h]].map(([x, y]) => [m.a * x + m.c * y + m.e, m.b * x + m.d * y + m.f]);
  const xs = p.map((q) => q[0]), ys = p.map((q) => q[1]);
  return { x: Math.min(...xs), y: Math.min(...ys), w: Math.max(...xs) - Math.min(...xs), h: Math.max(...ys) - Math.min(...ys) };
}

/* ---------------------------------------------------------- background */

const tiles = new Map<string, HTMLCanvasElement>();
export function tile(key: string, w: number, h: number, draw: (x: Ctx, w: number, h: number) => void): HTMLCanvasElement {
  const k = `${key}:${w}x${h}`;
  let c = tiles.get(k);
  if (!c) {
    c = document.createElement('canvas'); c.width = Math.max(1, Math.round(w)); c.height = Math.max(1, Math.round(h));
    draw(c.getContext('2d')!, c.width, c.height);
    tiles.set(k, c);
    if (tiles.size > 12) tiles.delete(tiles.keys().next().value!);
  }
  return c;
}

export function background(S: Scene) {
  const { ctx, W, H, U, v, local, dur } = S, c = v.color, tex = S.d.style?.texture !== false;
  const seed = hashSeed(S.d.title || S.d.kind);
  if (v.id === 'cinema') {
    ctx.fillStyle = c.bg; ctx.fillRect(0, 0, W, H);
    // one lamp, off centre, that drifts slowly
    const lx = W * (0.36 + 0.22 * (local / Math.max(1, dur))), ly = H * 0.3;
    const g = ctx.createRadialGradient(lx, ly, 0, lx, ly, Math.max(W, H) * 0.75);
    g.addColorStop(0, c.bg2); g.addColorStop(0.45, mix(c.bg2, c.bg, 0.6)); g.addColorStop(1, c.bg);
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
    if (tex) {
      const r = rng(seed);
      for (let i = 0; i < 46; i++) {
        const z = 0.3 + r() * 0.7, x = (r() * W + local * 9 * U * z) % W, y = ((r() * H - local * 14 * U * z) % H + H) % H;
        ctx.fillStyle = alpha(c.accent, 0.05 + 0.13 * r() * (0.6 + 0.4 * Math.sin(local * 1.3 + i)));
        ctx.beginPath(); ctx.arc(x, y, (0.8 + 2.4 * z * z) * U, 0, Math.PI * 2); ctx.fill();
      }
    }
  } else if (v.id === 'documentaire') {
    ctx.drawImage(tile(`doc:${c.bg}:${c.bg2}:${tex}`, W, H, (x, w, h) => {
      const g = x.createRadialGradient(w / 2, h * 0.42, 0, w / 2, h * 0.42, Math.hypot(w, h) * 0.6);
      g.addColorStop(0, mix(c.bg, '#ffffff', 0.18)); g.addColorStop(0.6, c.bg); g.addColorStop(1, c.bg2);
      x.fillStyle = g; x.fillRect(0, 0, w, h);
      if (!tex) return;
      const r = rng(41);
      for (let i = 0; i < 2600; i++) { // paper fibres
        const px = r() * w, py = r() * h, l = (4 + r() * 16) * U, a = r() * Math.PI;
        x.strokeStyle = r() > 0.5 ? alpha(c.surface, 0.22) : alpha(c.ink, 0.05); x.lineWidth = U * (0.6 + r());
        x.beginPath(); x.moveTo(px, py); x.lineTo(px + Math.cos(a) * l, py + Math.sin(a) * l); x.stroke();
      }
      // level lines of an old survey map, very light
      x.strokeStyle = alpha(c.line, 0.17); x.lineWidth = 1.6 * U;
      for (const [cx, cy] of [[0.12, 0.88], [0.9, 0.14]]) for (let k = 1; k < 9; k++) {
        x.beginPath();
        for (let q = 0; q <= 60; q++) {
          const a = (q / 60) * Math.PI * 2, rad = (k * 62 + 24 * Math.sin(a * 3 + k * 0.4) + 16 * Math.cos(a * 5 - k * 0.3)) * U;
          x[q ? 'lineTo' : 'moveTo'](w * cx + Math.cos(a) * rad, h * cy + Math.sin(a) * rad * 0.8);
        }
        x.stroke();
      }
    }), 0, 0);
  } else if (v.id === 'science') {
    ctx.drawImage(tile(`sci:${c.bg}:${c.bg2}:${tex}`, W, H, (x, w, h) => {
      x.fillStyle = c.bg; x.fillRect(0, 0, w, h);
      if (!tex) return;
      const g = 36 * U;
      for (let i = 0; i * g < Math.max(w, h); i++) {
        x.strokeStyle = alpha(c.bg2, i % 5 ? 0.55 : 1); x.lineWidth = (i % 5 ? 1 : 1.8) * U;
        x.beginPath(); x.moveTo(i * g, 0); x.lineTo(i * g, h); x.moveTo(0, i * g); x.lineTo(w, i * g); x.stroke();
      }
    }), 0, 0);
  } else {
    ctx.drawImage(tile(`edi:${c.bg}:${c.bg2}:${c.accent}:${tex}`, W, H, (x, w, h) => {
      x.fillStyle = c.bg; x.fillRect(0, 0, w, h);
      // a slab of colour cut on the slant, its dots fading into the paper
      const y0 = h * 0.25, y1 = h * 0.14;
      x.fillStyle = c.bg2; x.beginPath(); x.moveTo(0, 0); x.lineTo(w, 0); x.lineTo(w, y1); x.lineTo(0, y0); x.fill();
      if (tex) {
        const g = 19 * U, slope = (y1 - y0) / w;
        x.fillStyle = c.bg2;
        for (let j = 0; j * g < h * 0.16; j++) for (let i = 0; i * g < w + g; i++) {
          const px = (i + (j % 2) / 2) * g, k = 1 - (j * g) / (h * 0.16);
          x.beginPath(); x.arc(px, y0 + slope * px + j * g * 0.9, g * 0.56 * k * k, 0, Math.PI * 2); x.fill();
        }
      }
    }), 0, 0);
  }
}

/** what goes over the drawing: edges of a full picture, frame, corner marks */
export function finish(S: Scene, full: boolean) {
  const { ctx, W, H, U, v } = S;
  if (v.id === 'cinema' && full) {
    // darkens the edges of a picture only: never the words
    const g = ctx.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.45, W / 2, H / 2, Math.hypot(W, H) * 0.56);
    g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(1, 'rgba(0,0,0,0.6)');
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  } else if (v.id === 'science') {
    const m = 26 * U, l = 34 * U;
    ctx.strokeStyle = v.color.ink; ctx.lineWidth = v.stroke.line * U;
    for (const [x, y, sx, sy] of [[m, m, 1, 1], [W - m, m, -1, 1], [m, H - m, 1, -1], [W - m, H - m, -1, -1]]) { ctx.beginPath(); ctx.moveTo(x + l * sx, y); ctx.lineTo(x, y); ctx.lineTo(x, y + l * sy); ctx.stroke(); }
  } else if (v.id === 'editorial') {
    const m = 20 * U;
    ctx.strokeStyle = v.color.surface; ctx.lineWidth = m * 2; ctx.strokeRect(0, 0, W, H);
    ctx.strokeStyle = v.color.ink; ctx.lineWidth = v.stroke.line * U; ctx.strokeRect(m, m, W - 2 * m, H - 2 * m);
  }
}

/* --------------------------------------------------------------- title */

/** draws the title in the manner of the system and returns the room left under it */
export function title(S: Scene, over = false): Box {
  const { ctx, U, v, area: A, local } = S, c = v.color, str = S.d.title.trim();
  if (!str) return A;
  const e = v.motion.ease(clamp(local / v.motion.dur, 0, 1)), sz = v.type.title;
  let bottom = A.y;
  if (over && v.id !== 'editorial') {
    // over a picture: a veil or a sheet behind the words, so they read on any drawing
    const h = A.y + measure(S, str, sz, { font: 'title', lines: 2 }).h + v.space.m * U;
    if (v.id === 'cinema') { const g = ctx.createLinearGradient(0, 0, 0, h * 1.5); g.addColorStop(0, alpha(c.bg, 0.92)); g.addColorStop(0.6, alpha(c.bg, 0.7)); g.addColorStop(1, alpha(c.bg, 0)); ctx.fillStyle = g; ctx.fillRect(0, 0, S.W, h * 1.5); }
    else { ctx.fillStyle = c.bg; ctx.fillRect(0, 0, S.W, h + 10 * U); ctx.fillStyle = c.ink; ctx.fillRect(0, h + 10 * U, S.W, v.stroke.line * U); }
  }
  ctx.save();
  if (v.id === 'cinema') {
    // the light comes up on the words, which settle from very slightly too large
    ctx.globalAlpha = e;
    const b = measure(S, str, sz, { font: 'title', lines: 2 });
    const cx = A.x + A.w / 2, k = lerp(1.05, 1, e);
    ctx.translate(cx, A.y + b.h / 2); ctx.scale(k, k); ctx.translate(-cx, -A.y - b.h / 2);
    text(S, str, cx, A.y, sz, { font: 'title', align: 'center', lines: 2 });
    bottom = A.y + b.h + v.space.l * U;
  } else if (v.id === 'documentaire') {
    ctx.globalAlpha = e;
    const b = text(S, str, A.x, A.y, sz, { font: 'title', lines: 2 });
    ctx.globalAlpha = 1; ctx.fillStyle = c.accent;
    ctx.fillRect(A.x, A.y + b.h + 14 * U, A.w * e, v.stroke.line * U);
    bottom = A.y + b.h + v.space.l * U;
  } else if (v.id === 'science') {
    ctx.globalAlpha = e;
    const b = text(S, str, A.x + 30 * U, A.y, sz, { font: 'title', lines: 2, max: A.w - 30 * U });
    ctx.fillStyle = c.accent; ctx.fillRect(A.x, A.y + 6 * U, v.stroke.bold * 1.6 * U, (b.h - 10 * U) * e);
    bottom = A.y + b.h + v.space.m * 1.3 * U;
  } else {
    // a slanted ink plate slammed down
    const b = measure(S, str, sz, { font: 'title', lines: 2, max: A.w - 60 * U }), w = b.w + 60 * U, h = b.h + 34 * U, x = A.x - 14 * U;
    ctx.translate(x - (1 - e) * v.motion.travel * 5 * U, A.y); ctx.rotate(-0.025);
    ctx.globalAlpha = clamp(e * 3, 0, 1);
    ctx.fillStyle = c.accent; ctx.fillRect(14 * U, 14 * U, w, h);
    ctx.fillStyle = c.ink; ctx.fillRect(0, 0, w, h);
    text(S, str, 30 * U, 17 * U, sz, { font: 'title', lines: 2, max: A.w - 60 * U, color: c.surface, on: c.ink });
    bottom = A.y + h + v.space.l * U;
  }
  ctx.restore();
  return { x: A.x, y: bottom, w: A.w, h: A.y + A.h - bottom };
}

/* ------------------------------------------------------------ pictures */

/** the first letters of a name, when there is no picture */
export const initials = (s: string) => s.replace(/[^\p{L}\d ]/gu, ' ').trim().split(/\s+/).filter(Boolean).slice(0, 2).map((x) => x[0]).join('').toUpperCase() || '•';

/** picture in its frame, or the initials of the name */
export function frame(S: Scene, it: DiagramItem, b: Box, i: number, zoom = 1) {
  const { ctx, U, v } = S, c = v.color, has = !!(it.pageId && it.rect);
  const blank = () => {
    ctx.save();
    ctx.beginPath(); ctx.rect(b.x, b.y, b.w, b.h); ctx.clip();
    ctx.fillStyle = v.id === 'editorial' ? [c.accent, c.accent2, c.bg2][i % 3] : v.id === 'cinema' ? c.surface : c.bg2;
    ctx.fillRect(b.x, b.y, b.w, b.h);
    if (v.id === 'science') { // hatching, as on a technical plate
      ctx.strokeStyle = alpha(c.line, 0.5); ctx.lineWidth = v.stroke.hair * U;
      for (let q = -b.h; q < b.w; q += 18 * U) { ctx.beginPath(); ctx.moveTo(b.x + q, b.y + b.h); ctx.lineTo(b.x + q + b.h, b.y); ctx.stroke(); }
    }
    const fs = Math.min(b.w, b.h) * 0.42;
    ctx.font = fontOf(S, fs, { font: 'title' }); ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillStyle = v.id === 'editorial' ? ([c.onAccent, '#ffffff', '#ffffff'][i % 3]) : v.id === 'cinema' ? c.accent : c.ink;
    ctx.fillText(initials(it.label), b.x + b.w / 2, b.y + b.h / 2 + fs * 0.05);
    ctx.restore();
  };
  const pic = (q: Box) => { if (!has || !S.picture(ctx, it, q, zoom)) { const k = b; b = q; blank(); b = k; } };
  if (v.id === 'cinema') {
    ctx.save(); ctx.shadowColor = 'rgba(0,0,0,0.7)'; ctx.shadowBlur = 50 * U; ctx.shadowOffsetY = 18 * U; ctx.fillStyle = '#000'; ctx.fillRect(b.x, b.y, b.w, b.h); ctx.restore();
    pic(b);
    const g = ctx.createLinearGradient(0, b.y + b.h * 0.5, 0, b.y + b.h);
    g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(1, 'rgba(0,0,0,0.55)'); ctx.fillStyle = g; ctx.fillRect(b.x, b.y, b.w, b.h);
  } else if (v.id === 'documentaire') {
    // prints laid on the table by hand: only the photograph is tilted, never words or figures
    const m = Math.min(16 * U, b.w * 0.05), cx = b.x + b.w / 2, cy = b.y + b.h / 2;
    ctx.save(); ctx.translate(cx, cy); ctx.rotate(((hashSeed(it.label + 'r' + i) % 7) - 3) * 0.007); ctx.translate(-cx, -cy);
    ctx.save(); ctx.shadowColor = 'rgba(50,35,15,0.42)'; ctx.shadowBlur = 24 * U; ctx.shadowOffsetY = 10 * U; ctx.fillStyle = c.surface; ctx.fillRect(b.x, b.y, b.w, b.h); ctx.restore();
    pic({ x: b.x + m, y: b.y + m, w: b.w - 2 * m, h: b.h - 2 * m });
    ctx.save(); ctx.translate(b.x + b.w / 2, b.y); ctx.rotate(((hashSeed(it.label + i) % 9) - 4) * 0.02);
    ctx.fillStyle = 'rgba(235,224,186,0.86)'; ctx.fillRect(-46 * U, -15 * U, 92 * U, 30 * U); ctx.restore();
    ctx.restore();
  } else if (v.id === 'science') {
    ctx.fillStyle = c.surface; ctx.fillRect(b.x, b.y, b.w, b.h);
    pic(b);
    ctx.strokeStyle = c.ink; ctx.lineWidth = v.stroke.line * U; ctx.strokeRect(b.x, b.y, b.w, b.h);
  } else {
    const o = 13 * U;
    ctx.fillStyle = c.ink; ctx.fillRect(b.x + o, b.y + o, b.w, b.h);
    ctx.fillStyle = c.surface; ctx.fillRect(b.x, b.y, b.w, b.h);
    const m = v.stroke.line * U * 0.5; pic({ x: b.x + m, y: b.y + m, w: b.w - 2 * m, h: b.h - 2 * m });
    ctx.strokeStyle = c.ink; ctx.lineWidth = v.stroke.line * U; ctx.strokeRect(b.x, b.y, b.w, b.h);
  }
}

/** an element arriving: comes from its side, tilts as the system does, dims when another one has the light */
export function enter(S: Scene, i: number, cx: number, cy: number, draw: () => void, dir: [number, number] = [0, 1]) {
  const { ctx, U, v } = S, a = S.app(i), raw = S.raw(i);
  if (raw <= 0) return;
  ctx.save();
  ctx.globalAlpha *= clamp(raw * 3, 0, 1) * lerp(0.28, 1, S.focus[i] ?? 1);
  const k = (1 - a) * v.motion.travel * U;
  ctx.translate(cx + dir[0] * k, cy + dir[1] * k);
  const others = S.focus.some((f) => f < 0.99), s = others ? lerp(0.97, 1.04, S.focus[i] ?? 1) : 1;
  ctx.scale(s, s);
  ctx.translate(-cx, -cy);
  draw();
  ctx.restore();
}

/** name and detail under or beside a picture; returns its height */
export function label(S: Scene, it: DiagramItem, x: number, y: number, max: number, o: { align?: 'left' | 'center' | 'right'; size?: number; lines?: number; sub?: boolean; subText?: string; plate?: boolean } = {}): number {
  const { ctx, U, v } = S, c = v.color, align = o.align ?? 'left', size = o.size ?? v.type.name;
  const sub = o.subText ?? it.sub;
  let h = 0;
  if (it.label) {
    if (v.id === 'editorial' && o.plate !== false) {
      const p = 14 * U, m = measure(S, it.label, size, { font: 'title', max: max - 2 * p, lines: o.lines ?? 2 });
      const w = m.w + 2 * p, bx = align === 'center' ? x - w / 2 : align === 'right' ? x - w : x;
      ctx.fillStyle = c.accent; ctx.fillRect(bx, y, w, m.h + p); ctx.strokeStyle = c.ink; ctx.lineWidth = v.stroke.hair * 1.4 * U; ctx.strokeRect(bx, y, w, m.h + p);
      text(S, it.label, align === 'center' ? x : align === 'right' ? x - p : x + p, y + p / 2, size, { font: 'title', align, max: max - 2 * p, lines: o.lines ?? 2, color: c.onAccent, on: c.accent });
      h = m.h + p + 8 * U;
    } else h = text(S, it.label, x, y, size, { font: v.id === 'science' ? 'body' : 'title', weight: v.id === 'science' ? 700 : v.id === 'cinema' ? 500 : 600, align, max, lines: o.lines ?? 2 }).h;
  }
  if (o.sub !== false && sub) h += 4 * U + text(S, sub, x, y + h + 4 * U, v.type.body, { align, max, lines: 2, color: c.muted }).h;
  return h;
}
export function labelHeight(S: Scene, it: DiagramItem, max: number, o: { size?: number; lines?: number; sub?: boolean } = {}): number {
  const { U, v } = S, size = o.size ?? v.type.name, ed = v.id === 'editorial';
  let h = it.label ? measure(S, it.label, size, { font: v.id === 'science' ? 'body' : 'title', max: ed ? max - 28 * U : max, lines: o.lines ?? 2 }).h + (ed ? 22 * U : 0) : 0;
  if (o.sub !== false && it.sub) h += 4 * U + measure(S, it.sub, v.type.body, { max, lines: 2 }).h;
  return h;
}

/** picture with its name under it, inside a box */
export function card(S: Scene, i: number, b: Box, o: { dir?: [number, number]; sub?: boolean; zoom?: number; size?: number } = {}) {
  const it = S.d.items[i], lh = labelHeight(S, it, b.w, { sub: o.sub, size: o.size }), gap = lh ? 16 * S.U : 0;
  enter(S, i, b.x + b.w / 2, b.y + b.h / 2, () => {
    frame(S, it, { x: b.x, y: b.y, w: b.w, h: b.h - lh - gap }, i, (o.zoom ?? 1) * (1 + S.v.motion.push * S.local / Math.max(1, S.dur)));
    label(S, it, b.x + (S.v.id === 'editorial' ? 0 : 0), b.y + b.h - lh, b.w, { sub: o.sub, size: o.size });
  }, o.dir);
}

/** round portrait of a relation graph */
export function node(S: Scene, i: number, x: number, y: number, r: number) {
  const { ctx, U, v } = S, c = v.color, it = S.d.items[i];
  enter(S, i, x, y, () => {
    ctx.save();
    if (v.id === 'editorial') { ctx.fillStyle = c.ink; ctx.beginPath(); ctx.arc(x + 9 * U, y + 9 * U, r, 0, Math.PI * 2); ctx.fill(); }
    ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fillStyle = v.id === 'cinema' ? c.surface : v.id === 'editorial' ? [c.accent, c.accent2, c.bg2][i % 3] : c.surface; ctx.fill();
    ctx.clip();
    if (!(it.pageId && it.rect && S.picture(ctx, it, { x: x - r, y: y - r, w: 2 * r, h: 2 * r }, 1 + v.motion.push * S.local / Math.max(1, S.dur)))) {
      ctx.font = fontOf(S, r * 0.85, { font: 'title' }); ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillStyle = v.id === 'cinema' ? c.accent : v.id === 'editorial' && i % 3 ? '#ffffff' : c.ink;
      ctx.fillText(initials(it.label), x, y + r * 0.05);
    }
    ctx.restore();
    ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.strokeStyle = v.id === 'cinema' ? c.accent : v.id === 'documentaire' ? c.surface : c.ink;
    ctx.lineWidth = (v.id === 'documentaire' ? 12 : v.stroke.line) * U; ctx.stroke();
  });
}

/* ---------------------------------------------------------- connectors */

export const LINK_FR: Record<LinkKind, string> = { allie: 'Alliés', ennemi: 'Ennemis', famille: 'Famille', autre: 'Lien' };
export const CERTAINTY_FR: Record<Certainty, string> = { source: 'Fait sourcé', interpretation: 'Interprétation', hypothese: 'Hypothèse' };
export const linkColor = (S: Scene, k?: LinkKind) => { const c = S.v.color; return k === 'allie' ? c.good : k === 'ennemi' ? c.bad : k === 'famille' ? c.accent2 : S.v.id === 'documentaire' || S.v.id === 'cinema' ? c.accent : c.ink; };
const dash = (st: Certainty | undefined, w: number) => (st === 'hypothese' ? [w * 0.4, w * 3] : st === 'interpretation' ? [w * 5, w * 3] : []);

/** a connector that draws itself: thread, thin light, arrow or ink stroke */
export function link(S: Scene, a: [number, number], b: [number, number], p: number, o: { kind?: LinkKind; status?: Certainty; color?: string; arrow?: boolean; bend?: number; width?: number } = {}) {
  if (p <= 0) return;
  const { ctx, U, v } = S, col = o.color ?? linkColor(S, o.kind), w = (o.width ?? (v.id === 'editorial' ? v.stroke.bold : v.id === 'science' ? v.stroke.bold * 0.8 : v.stroke.line * 1.3)) * U;
  // a thread hangs a little; the others are straight unless asked
  const bend = o.bend ?? 0, sag = v.id === 'documentaire' ? Math.hypot(b[0] - a[0], b[1] - a[1]) * 0.05 : 0;
  const mx = (a[0] + b[0]) / 2 - (b[1] - a[1]) * bend, my = (a[1] + b[1]) / 2 + (b[0] - a[0]) * bend + sag;
  const at = (t: number): [number, number] => [(1 - t) ** 2 * a[0] + 2 * (1 - t) * t * mx + t * t * b[0], (1 - t) ** 2 * a[1] + 2 * (1 - t) * t * my + t * t * b[1]];
  const path = () => { ctx.beginPath(); for (let q = 0; q <= 40; q++) { const [x, y] = at((q / 40) * p); ctx[q ? 'lineTo' : 'moveTo'](x, y); } };
  ctx.save(); ctx.lineCap = o.status === 'hypothese' || v.id !== 'science' ? 'round' : 'butt'; ctx.lineJoin = 'round';
  if (v.id === 'editorial') { path(); ctx.strokeStyle = v.color.surface; ctx.lineWidth = w * 2; ctx.stroke(); }
  if (v.id === 'cinema') { path(); ctx.strokeStyle = alpha(col, 0.18); ctx.lineWidth = w * 5; ctx.stroke(); }
  if (v.id === 'documentaire') { ctx.save(); ctx.translate(3 * U, 6 * U); path(); ctx.strokeStyle = 'rgba(40,25,10,0.28)'; ctx.lineWidth = w; ctx.setLineDash(dash(o.status, w)); ctx.stroke(); ctx.restore(); }
  path(); ctx.strokeStyle = col; ctx.lineWidth = w; ctx.setLineDash(dash(o.status, w)); ctx.stroke();
  ctx.setLineDash([]);
  if (o.arrow && p > 0.05) {
    const [x, y] = at(p), [px, py] = at(p - 0.03), an = Math.atan2(y - py, x - px), s = Math.max(20 * U, w * 2.6);
    ctx.translate(x, y); ctx.rotate(an); ctx.fillStyle = col; ctx.beginPath(); ctx.moveTo(s * 0.3, 0); ctx.lineTo(-s, -s * 0.6); ctx.lineTo(-s, s * 0.6); ctx.fill();
  }
  ctx.restore();
}

/** words on a connector, on a patch of the background so the line never crosses them */
export function linkLabel(S: Scene, str: string, x: number, y: number, a: number, col: string, max: number) {
  if (!str || a <= 0) return;
  const { ctx, U, v } = S, p = 12 * U, m = measure(S, str, v.type.note, { max, lines: 2, weight: 700 }), on = v.id === 'cinema' ? v.color.bg : v.color.surface;
  ctx.save(); ctx.globalAlpha *= a;
  ctx.fillStyle = on; ctx.beginPath(); ctx.roundRect(x - m.w / 2 - p, y - m.h / 2 - p * 0.5, m.w + 2 * p, m.h + p, v.id === 'cinema' ? m.h : 3 * U); ctx.fill();
  if (v.id !== 'cinema') { ctx.strokeStyle = col; ctx.lineWidth = v.stroke.hair * U; ctx.stroke(); }
  const ink = contrast(col, on) >= 4.5 ? col : v.color.ink;
  text(S, str, x, y, v.type.note, { align: 'center', max, lines: 2, weight: 700, color: ink, on, baseline: 'middle' });
  ctx.restore();
}

/** only what the scene really uses is explained */
export function legend(S: Scene, entries: { color: string; text: string; status?: Certainty }[], x: number, y: number, max: number, a = 1) {
  const { ctx, U, v } = S; let cx = x, cy = y; const row = v.type.note * 1.7 * U;
  ctx.save(); ctx.globalAlpha *= a;
  for (const e of entries) {
    const w = measure(S, e.text, v.type.note, { lines: 1, max }).w + 84 * U;
    if (cx > x && cx + w > x + max) { cx = x; cy += row; }
    ctx.strokeStyle = e.color; ctx.lineWidth = v.stroke.bold * U; ctx.setLineDash(dash(e.status, v.stroke.bold * U)); ctx.lineCap = e.status === 'hypothese' ? 'round' : 'butt';
    ctx.beginPath(); ctx.moveTo(cx, cy + row / 2); ctx.lineTo(cx + 40 * U, cy + row / 2); ctx.stroke(); ctx.setLineDash([]);
    text(S, e.text, cx + 52 * U, cy + row / 2, v.type.note, { lines: 1, baseline: 'middle', color: v.color.ink });
    cx += w + 16 * U;
  }
  ctx.restore();
  return cy + row - y;
}

/** source of the information, at the foot of the scene */
export function sourceNote(S: Scene) {
  const s = S.d.source?.trim();
  if (!s) return;
  const { ctx, U, v, area: A } = S;
  ctx.save(); ctx.globalAlpha = clamp((S.local - 0.6) / 0.5, 0, 1);
  text(S, `Source : ${s}`, A.x, A.y + A.h + 12 * U, v.type.note, { max: A.w, lines: 1, color: v.color.muted, italic: v.id === 'documentaire' });
  ctx.restore();
}

/** boxes of n cards in an area, in the grid that leaves them largest */
export function gridBoxes(n: number, A: Box, ratio: number, gap: number): Box[] {
  let best: { s: number; c: number } = { s: 0, c: 1 };
  for (let c = 1; c <= n; c++) {
    const r = Math.ceil(n / c), w = Math.min((A.w - gap * (c - 1)) / c, ((A.h - gap * (r - 1)) / r) * ratio);
    if (w > best.s) best = { s: w, c };
  }
  const c = best.c, r = Math.ceil(n / c), w = (A.w - gap * (c - 1)) / c, h = (A.h - gap * (r - 1)) / r;
  return Array.from({ length: n }, (_, i) => {
    const row = Math.floor(i / c), inRow = row === r - 1 ? n - row * c : c, x0 = A.x + (A.w - (inRow * w + (inRow - 1) * gap)) / 2;
    return { x: x0 + (i % c) * (w + gap), y: A.y + row * (h + gap), w, h };
  });
}
