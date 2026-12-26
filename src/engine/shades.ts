/**
 * THE SHADES OF ONE COLOUR — a channel has one colour; its videos play on it: night behind the panels, deep and light
 * in the names of the ground and the edges of the panels, ice where it must be read. Pure and tested.
 */
import type { Project } from '../types';

export interface Shades { /** almost black */ night: string; deep: string; base: string; light: string; /** almost white */ ice: string; /** printed paper, and a card laid on it */ paper: string; card: string }

/** the channel's colours: blue (it was yellow until December 2026) */
export const BLUE = { accent: '#2FA8FF', bg: '#061226', bright: '#1E8BFF', dark: '#04070F' } as const;
/** the yellow Forge gave every video before: only these exact ones are replaced, a yellow chosen by hand stays */
const WAS = ['#ffd400', '#ffe500'];
export const wasYellow = (hex?: string) => !!hex && WAS.includes(hex.toLowerCase());

const rgb = (hex: string) => { const h = hex.replace('#', ''), n = parseInt((h.length === 3 ? [...h].map((c) => c + c).join('') : h).padEnd(6, '0').slice(0, 6), 16) || 0; return [n >> 16, (n >> 8) & 255, n & 255]; };
const hex2 = (c: number[]) => '#' + c.map((v) => Math.round(Math.min(255, Math.max(0, v))).toString(16).padStart(2, '0')).join('');
/** hue 0..360, saturation and lightness 0..1 */
export function hsl(hex: string): [number, number, number] {
  const [r, g, b] = rgb(hex).map((v) => v / 255), mx = Math.max(r, g, b), mn = Math.min(r, g, b), d = mx - mn, l = (mx + mn) / 2;
  if (!d) return [0, 0, l];
  const h = mx === r ? ((g - b) / d + 6) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return [h * 60, d / (1 - Math.abs(2 * l - 1)), l];
}
export function fromHsl(h: number, s: number, l: number): string {
  const a = Math.min(1, Math.max(0, s)) * Math.min(l, 1 - l), f = (n: number) => { const k = (n + (((h % 360) + 360) % 360) / 30) % 12; return 255 * (l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1))); };
  return hex2([f(0), f(8), f(4)]);
}
/** a colour between two others */
export const mixed = (a: string, b: string, k: number) => { const x = rgb(a), y = rgb(b); return hex2(x.map((v, i) => v + (y[i] - v) * k)); };

const memo = new Map<string, Shades>();
/** the shades of a colour: towards violet when it darkens and towards green when it lightens for a blue, as the eye expects of light */
export function shadesOf(hex: string): Shades {
  const had = memo.get(hex);
  if (had) return had;
  const [h, s, l] = hsl(hex), cold = h > 150 && h < 280, t = cold ? 1 : h > 60 && h <= 150 ? 0.5 : -0.6;
  const out: Shades = { night: fromHsl(h + 12 * t, Math.min(0.72, s), 0.062), deep: fromHsl(h + 16 * t, s * 0.92, Math.min(l, 0.47)), base: hex, light: fromHsl(h - 10 * t, s, Math.max(l, 0.72)), ice: fromHsl(h - 6 * t, s, 0.9), paper: mixed(fromHsl(h - 6 * t, s, 0.9), '#eceff2', 0.55), card: mixed(fromHsl(h - 6 * t, s, 0.9), '#ffffff', 0.78) };
  if (memo.size > 60) memo.clear();
  memo.set(hex, out);
  return out;
}
/** 0 the quietest (deep) … 0.5 the colour itself … 1 the strongest (light) */
export function shadeAt(s: Shades, k: number): string { const v = Math.min(1, Math.max(0, k)) * 2; return v < 1 ? mixed(s.deep, s.base, v) : mixed(s.base, s.light, v - 1); }

/** a project of the yellow years brought to the channel's blue; every colour chosen by hand stays as it is */
export function toBlue(p: Project): Project {
  const b = p.brand;
  if (![p.accent, b?.ink, b?.bg, b?.tint].some(wasYellow)) return p;
  const brand = b ? { ...b, ...(wasYellow(b.ink) ? { ink: BLUE.accent, ...(b.bg?.toLowerCase() === '#0b0b0b' ? { bg: BLUE.bg } : {}) } : {}), ...(wasYellow(b.bg) ? { bg: BLUE.bright } : {}), ...(wasYellow(b.tint) ? { tint: BLUE.accent } : {}), shades: b.shades ?? true, pulse: b.pulse ?? true } : { shades: true, pulse: true };
  return { ...p, brand, ...(wasYellow(p.accent) ? { accent: BLUE.accent } : {}) };
}
