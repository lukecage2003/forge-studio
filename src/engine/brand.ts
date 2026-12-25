import type { Project } from '../types';
import { clamp, easeOutBack, easeOutCubic, lerp } from '../lib/util';
import { notifyMedia } from './media';
import type { GroundLook } from './ground';
import { BLUE } from './shades';

/**
 * Channel identity: blue on night blue (engine/shades), giant spaced condensed titles, the
 * channel logo bottom-left — used for the intro, chapter cards, end screen
 * and thumbnails, so every video looks like the same channel.
 */
export interface Brand { bg: string; ink: string; /** the user's own picture; empty: none, the name is written instead */ logo: string; name: string; intro: boolean; outro: boolean }
const DEFAULT_BRAND: Brand = { bg: BLUE.bright, ink: BLUE.dark, logo: '', name: '', intro: false, outro: false };
/** the logo Forge used to put on every channel by default: nobody's, never drawn again */
const NOT_THEIRS = 'channel-logo.svg';
export const brandOf = (p: Project): Brand => {
  const b = { ...DEFAULT_BRAND, ...(p.brand ?? {}) };
  return b.logo === NOT_THEIRS ? { ...b, logo: '' } : b;
};

/** of the channel's two colours, the one that is a colour (the other is its black or its white) */
const vivid = (hex: string) => { const n = parseInt(hex.replace('#', ''), 16) || 0, c = [n >> 16, (n >> 8) & 255, n & 255]; return Math.max(...c) - Math.min(...c); };
/** the set behind the panels: the account's name, in the channel's colour unless another was chosen */
export const groundOf = (p: Project): GroundLook => {
  const b = brandOf(p);
  return { id: p.brand?.ground ?? 'noms', name: b.name || p.watermark.replace(/^@/, ''), tint: p.brand?.tint ?? (vivid(b.ink) > vivid(b.bg) ? b.ink : b.bg), ...(p.brand?.shades ? { shades: true } : {}) };
};

const logos = new Map<string, HTMLImageElement>();
function logoImage(src: string): HTMLImageElement | null {
  if (!src) return null;
  let im = logos.get(src);
  if (!im) {
    im = new Image();
    im.onload = () => notifyMedia();
    im.src = src;
    logos.set(src, im);
  }
  return im.complete && im.naturalWidth ? im : null;
}

const TITLE_FONT = '"Anton", Impact, sans-serif';

/** big spaced title, fitted to a width, letters rising in one after another */
function spacedTitle(ctx: CanvasRenderingContext2D, text: string, cx: number, cy: number, maxW: number, maxH: number, ink: string, local = 99) {
  const t = text.toUpperCase();
  let size = maxH;
  const spacing = () => size * 0.16;
  const width = () => {
    ctx.font = `${size}px ${TITLE_FONT}`;
    let w = 0;
    for (const ch of t) w += ctx.measureText(ch).width + spacing();
    return w - spacing();
  };
  while (size > 10 && width() > maxW) size *= 0.95;
  ctx.font = `${size}px ${TITLE_FONT}`;
  ctx.fillStyle = ink;
  ctx.textBaseline = 'middle';
  let x = cx - width() / 2;
  [...t].forEach((ch, i) => {
    const a = easeOutCubic(clamp((local - i * 0.035) / 0.35, 0, 1));
    ctx.save();
    ctx.globalAlpha = a;
    ctx.fillText(ch, x, cy + (1 - a) * size * 0.35);
    ctx.restore();
    x += ctx.measureText(ch).width + spacing();
  });
}

function drawLogo(ctx: CanvasRenderingContext2D, b: Brand, x: number, y: number, s: number) {
  const im = logoImage(b.logo);
  if (im) ctx.drawImage(im, x, y, s, s);
}

/** intro sting: the logo punches in on the brand colour; without one, the name */
export function drawIntro(ctx: CanvasRenderingContext2D, W: number, H: number, b: Brand, local: number) {
  ctx.fillStyle = b.bg;
  ctx.fillRect(0, 0, W, H);
  if (!b.logo) { if (b.name) spacedTitle(ctx, b.name, W / 2, H / 2, W * 0.86, Math.min(W, H) * 0.2, b.ink, local); return; }
  const s = Math.min(W, H) * 0.34 * lerp(0.4, 1, easeOutBack(clamp(local / 0.45, 0, 1)));
  ctx.save();
  ctx.globalAlpha = clamp(local / 0.15, 0, 1);
  drawLogo(ctx, b, W / 2 - s / 2, H / 2 - s / 2, s);
  ctx.restore();
}

/** chapter card: brand colour, giant spaced title, logo bottom-left */
export function drawChapter(ctx: CanvasRenderingContext2D, W: number, H: number, b: Brand, title: string, local: number) {
  ctx.fillStyle = b.bg;
  ctx.fillRect(0, 0, W, H);
  spacedTitle(ctx, title, W / 2, H * 0.46, W * 0.88, Math.min(W, H) * (W > H ? 0.26 : 0.16), b.ink, local);
  const ls = Math.min(W, H) * 0.12;
  drawLogo(ctx, b, Math.min(W, H) * 0.04, H - ls - Math.min(W, H) * 0.04, ls);
}

/** end screen (YouTube): call to action + two empty slots for YouTube's end-screen elements */
export function drawEndScreen(ctx: CanvasRenderingContext2D, W: number, H: number, b: Brand, local: number, subscribe = 'Abonne-toi') {
  ctx.fillStyle = b.bg;
  ctx.fillRect(0, 0, W, H);
  spacedTitle(ctx, subscribe, W / 2, H * 0.16, W * 0.7, Math.min(W, H) * 0.14, b.ink, local);
  const sw = W * 0.36, sh = sw * 9 / 16, y = H * 0.36;
  ctx.save();
  ctx.strokeStyle = b.ink;
  ctx.lineWidth = Math.max(3, W * 0.003);
  ctx.setLineDash([W * 0.012, W * 0.008]);
  ctx.strokeRect(W * 0.08, y, sw, sh);
  ctx.strokeRect(W - W * 0.08 - sw, y, sw, sh);
  ctx.restore();
  const ls = Math.min(W, H) * 0.2;
  drawLogo(ctx, b, W / 2 - ls / 2, y + sh / 2 - ls / 2, ls);
}

/* ------------------------------------------------------------ thumbnails */

/** crop a cut-out to its visible pixels (and drop tiny specks) */
export function trimAlpha(c: HTMLCanvasElement): HTMLCanvasElement {
  const x = c.getContext('2d', { willReadFrequently: true })!;
  const d = x.getImageData(0, 0, c.width, c.height).data;
  let x0 = c.width, y0 = c.height, x1 = 0, y1 = 0;
  for (let y = 0; y < c.height; y += 2) for (let xx = 0; xx < c.width; xx += 2) {
    if (d[(y * c.width + xx) * 4 + 3] > 128) { if (xx < x0) x0 = xx; if (xx > x1) x1 = xx; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  }
  if (x1 <= x0 || y1 <= y0) return c;
  const o = document.createElement('canvas');
  o.width = x1 - x0 + 2; o.height = y1 - y0 + 2;
  o.getContext('2d')!.drawImage(c, x0, y0, o.width, o.height, 0, 0, o.width, o.height);
  return o;
}

/** white sticker outline + soft shadow around a cut-out */
export function sticker(cut: HTMLCanvasElement, outline: number): HTMLCanvasElement {
  const pad = Math.ceil(outline * 2);
  const c = document.createElement('canvas');
  c.width = cut.width + pad * 2; c.height = cut.height + pad * 2;
  const x = c.getContext('2d')!;
  const sil = document.createElement('canvas');
  sil.width = c.width; sil.height = c.height;
  const sx = sil.getContext('2d')!;
  for (let a = 0; a < 24; a++) {
    const ang = (a / 24) * Math.PI * 2;
    sx.drawImage(cut, pad + Math.cos(ang) * outline, pad + Math.sin(ang) * outline);
  }
  sx.globalCompositeOperation = 'source-in';
  sx.fillStyle = '#fff';
  sx.fillRect(0, 0, sil.width, sil.height);
  x.shadowColor = 'rgba(0,0,0,0.35)';
  x.shadowBlur = outline * 2.5;
  x.shadowOffsetY = outline;
  x.drawImage(sil, 0, 0);
  x.shadowColor = 'transparent';
  x.drawImage(cut, pad, pad);
  return c;
}

export type ThumbLayout = 'duo' | 'solo' | 'face' | 'right';

/** the channel's colours: blue on night (default) or night on blue; the yellow ones stay for the older videos */
export const THUMB_PALETTES = { 'nuit-bleu': { bg: BLUE.bg, ink: BLUE.accent, label: 'Bleu sur nuit' }, 'bleu-nuit': { bg: BLUE.bright, ink: BLUE.dark, label: 'Nuit sur bleu' }, 'nuit-glace': { bg: BLUE.bg, ink: '#CDEBFF', label: 'Glace sur nuit' }, 'noir-jaune': { bg: '#0B0B0B', ink: '#FFD400', label: 'Jaune sur noir' }, 'jaune-noir': { bg: '#FFD400', ink: '#111111', label: 'Noir sur jaune' } } as const;
export type ThumbPalette = keyof typeof THUMB_PALETTES;

/**
 * thumbnail in the channel style: 1280×720 for YouTube, or 1080×1920 for a TikTok
 * cover (title in the upper third, below the app's top bar; characters large and low,
 * clear of the caption and buttons at the bottom). No logo unless asked.
 */
export function drawThumbnail(b: Brand, title: string, layout: ThumbLayout, a: HTMLCanvasElement | null, c2: HTMLCanvasElement | null, opts: { vertical?: boolean; logo?: boolean } = {}): HTMLCanvasElement {
  if (opts.vertical) return drawVerticalThumb(b, title, layout, a, c2, !!opts.logo);
  const W = 1280, H = 720;
  const cv = document.createElement('canvas');
  cv.width = W; cv.height = H;
  const x = cv.getContext('2d')!;
  x.fillStyle = b.bg;
  x.fillRect(0, 0, W, H);
  spacedTitle(x, title, W / 2, 135, W * 0.86, 190, b.ink);
  const place = (s: HTMLCanvasElement, cx: number, bottom: number, h: number) => {
    const k = h / s.height;
    const w = s.width * k;
    x.drawImage(s, cx - w / 2, bottom - h, w, h);
  };
  // characters big and low, overlapping the bottom edge, like a poster
  if (layout === 'solo' && a) place(a, W / 2, H + 40, H * 0.8);
  else if (layout === 'right' && a) place(a, W * 0.68, H + 40, H * 0.86);
  else if (a && c2) { place(a, W * 0.25, H + 30, H * 0.72); place(c2, W * 0.7, H + 40, H * 0.86); }
  else if (a) place(a, W * 0.62, H + 30, H * 0.74);
  if (opts.logo) drawLogo(x, b, 28, H - 148, 120);
  return cv;
}

function drawVerticalThumb(b: Brand, title: string, layout: ThumbLayout, a: HTMLCanvasElement | null, c2: HTMLCanvasElement | null, logo: boolean): HTMLCanvasElement {
  const W = 1080, H = 1920;
  const cv = document.createElement('canvas');
  cv.width = W; cv.height = H;
  const x = cv.getContext('2d')!;
  x.fillStyle = b.bg;
  x.fillRect(0, 0, W, H);
  // the title in the upper third: below TikTok's top bar, readable in the grid of the profile
  spacedTitle(x, title, W / 2, H * 0.24, W * 0.9, 240, b.ink);
  const place = (s: HTMLCanvasElement, cx: number, bottom: number, h: number) => { const k = Math.min(h / s.height, (W * 0.95) / s.width); x.drawImage(s, cx - (s.width * k) / 2, bottom - s.height * k, s.width * k, s.height * k); };
  // characters big, bottom at 88 % (the caption and the buttons cover the last part of the screen)
  // two cut-out characters side by side, facing the title, overlapping a little in the middle
  const fit = (s: HTMLCanvasElement, cx: number, bottom: number, h: number) => { const k = Math.min(h / s.height, (W * 0.76) / s.width); x.drawImage(s, cx - (s.width * k) / 2, bottom - s.height * k, s.width * k, s.height * k); };
  if (a && c2 && layout !== 'solo') { fit(c2, W * 0.66, H * 0.88, H * 0.6); fit(a, W * 0.34, H * 0.92, H * 0.64); }
  else if (a) place(a, W / 2, H * 0.86, H * 0.58);
  if (logo) drawLogo(x, b, 40, H * 0.06, 140);
  return cv;
}
