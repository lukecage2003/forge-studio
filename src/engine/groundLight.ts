/**
 * THE LIGHT OF THE GROUND at one instant: how strong the moment is, the panel being shown, the low end of the music.
 * Everything comes from the edit, the pages and the track themselves: the preview is the export.
 */
import type { AudioClip, Project, Rect } from '../types';
import { groundOf } from './brand';
import { energyAt, energyOf, lastBefore } from './energy';
import type { GroundLook } from './ground';
import { faint } from './loudness';
import { getAudio, getImage } from './media';
import { fromHsl, mixed } from './shades';
import { laidOut } from './timeline';

const clamp = (v: number) => Math.min(1, Math.max(0, v));

/* ---- the colour of a panel */
export interface PanelColour { /** 0 dark … 1 bright */ lum: number; /** its own colour, strong enough to light a ground; null for black and white */ hex: string | null }
const colours = new Map<string, PanelColour>();
/** the light and the main colour of RGBA pixels: each pixel counts for how coloured it is, white balloons and black ink for nothing */
export function colourOf(px: ArrayLike<number>): PanelColour {
  let lum = 0, x = 0, y = 0, w = 0, sat = 0;
  const n = px.length / 4;
  for (let i = 0; i < px.length; i += 4) {
    const r = px[i] / 255, g = px[i + 1] / 255, b = px[i + 2] / 255, mx = Math.max(r, g, b), d = mx - Math.min(r, g, b);
    lum += 0.2126 * r + 0.7152 * g + 0.0722 * b;
    if (d < 0.08) continue;
    const h = (mx === r ? ((g - b) / d + 6) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4) * (Math.PI / 3), q = d * d;
    x += Math.cos(h) * q; y += Math.sin(h) * q; w += q; sat += d;
  }
  const one = w ? Math.hypot(x, y) / w : 0;
  return { lum: lum / n, hex: sat / n < 0.045 || one < 0.2 ? null : fromHsl((Math.atan2(y, x) * 180) / Math.PI, 0.55 + 0.35 * one, 0.55) };
}
export function panelColour(mediaId: string, r: Rect): PanelColour | null {
  const key = `${mediaId}:${Math.round(r.x)},${Math.round(r.y)},${Math.round(r.w)},${Math.round(r.h)}`, had = colours.get(key);
  if (had) return had;
  const a = getImage(mediaId);
  if (!a) return null;
  const c = document.createElement('canvas'); c.width = 24; c.height = 24;
  const x = c.getContext('2d', { willReadFrequently: true })!; x.imageSmoothingQuality = 'high'; x.drawImage(a.img, r.x, r.y, r.w, r.h, 0, 0, 24, 24);
  const out = colourOf(x.getImageData(0, 0, 24, 24).data);
  if (colours.size > 4000) colours.delete(colours.keys().next().value!);
  colours.set(key, out);
  return out;
}

/* ---- the low end of the music */
const RATE = 50;
const lows = new WeakMap<AudioBuffer, Float32Array>();
/** the hits of the low end (under about 120 Hz), 0..1, fifty times a second: what rises above its own usual level */
export function lowHits(x: ArrayLike<number>, sr: number): Float32Array {
  const hop = Math.max(1, Math.round(sr / RATE)), n = Math.floor(x.length / hop), env = new Float32Array(n), a = 1 - Math.exp((-2 * Math.PI * 120) / sr), skip = Math.max(1, Math.floor(sr / 6000));
  let l1 = 0, l2 = 0, all = 0, seen = 0; const k = 1 - Math.pow(1 - a, skip);
  for (let i = 0; i < n; i++) { let e = 0, m = 0; for (let j = i * hop; j < (i + 1) * hop; j += skip) { l1 = faint(l1 + k * (x[j] - l1)); l2 = faint(l2 + k * (l1 - l2)); e += l2 * l2; all += x[j] * x[j]; m++; } seen += m; env[i] = Math.sqrt(e / m); }
  const top = [...env].sort((p, q) => p - q)[Math.floor(n * 0.97)] || 0, out = new Float32Array(n);
  if (top < 1e-4) return out;
  // a music without a low end does not shake anything: what leaks from the rest is not a hit
  const strength = clamp((top / Math.sqrt(all / Math.max(1, seen))) * 3);
  // a hit is louder than the second around it; it goes out in about a fifth of a second
  let slow = 0, h = 0;
  for (let i = 0; i < n; i++) { const v = env[i] / top; slow += (v - slow) * 0.04; h = Math.max(h * 0.86, clamp((v - slow * 0.85) * 1.5)); out[i] = h * strength; }
  return out;
}
function gainAt(p: Project, t: number): number { const c = p.musicCurve; if (!c?.length) return 1; let i = 0, j = c.length; while (i < j) { const m = (i + j) >> 1; if (c[m][0] <= t) i = m + 1; else j = m; } if (!i) return c[0][1]; if (i >= c.length) return c[c.length - 1][1]; const [a, u] = c[i - 1], [b, v] = c[i]; return u + ((v - u) * (t - a)) / Math.max(1e-6, b - a); }
/** the low end heard at one instant of the edit, 0..1 */
export function lowAt(p: Project, t: number): number {
  let best = 0;
  for (const c of p.audio as AudioClip[]) {
    if (c.kind !== 'music' || t < c.start || t >= c.start + c.duration) continue;
    const b = getAudio(c.mediaId);
    if (!b) continue;
    let v = lows.get(b);
    if (!v) lows.set(b, (v = lowHits(b.getChannelData(0), b.sampleRate)));
    best = Math.max(best, v[Math.min(v.length - 1, Math.floor((t - c.start + c.offset) * RATE))] ?? 0);
  }
  return best && best * clamp(gainAt(p, t) * 1.2);
}

/** the ground as it is lit at the instant `t` */
export function groundAt(p: Project, t: number): GroundLook {
  const g = groundOf(p), b = p.brand;
  if (!b?.shades && !b?.follow && !b?.pulse) return g;
  const out: GroundLook = { ...g };
  if (b.shades || b.follow) {
    const timed = laidOut(p), e = energyOf(p), i = Math.max(0, lastBefore(e.start, t)), look = (k: number) => { const s = timed[k]?.shot, pg = s?.pageId ? p.pages.find((q) => q.id === s.pageId) : undefined; return pg ? panelColour(pg.mediaId, s!.rect) : null; };
    // the light of a panel takes over from the one before in half a second
    const k = clamp((t - (e.start[i] ?? 0)) / 0.5), now = look(i), was = k < 1 && i ? look(i - 1) : now, lum = (was?.lum ?? 0.4) * (1 - k) + (now?.lum ?? 0.4) * k;
    out.mood = clamp(0.55 * energyAt(e, t) * 1.5 + 0.45 * clamp((lum - 0.12) / 0.5));
    if (b.follow) { const own = (c: PanelColour | null) => c?.hex ?? g.tint; out.glow = mixed(own(was), own(now), k); }
  }
  if (b.pulse) out.beat = lowAt(p, t);
  return out;
}
/** the edge of a panel: the channel's colour, deeper in quiet passages, lighter in strong ones */
export const edgeShade = (p: Project, t: number): number => energyAt(energyOf(p), t) * 1.5;
