import type { Diagram, Project, VisualId, VisualStyle } from '../../types';
import { hsl, shadesOf } from '../shades';
import type { StyleId } from '../styles';
import { cubicBezier } from '../motion';
import { easeOutCubic } from '../../lib/util';

/**
 * DESIGN SYSTEM — the one place that says how a drawn scene looks.
 * Four visual systems, each a complete set: colours, type, spacing, strokes,
 * texture and motion. The drawing kit (kit.ts) and the compositions
 * (scenes.ts) read these values and never carry a colour or a size of their own.
 * Sizes are in px of a frame whose small side is 1080.
 */
export interface Visual {
  id: VisualId; label: string; desc: string;
  color: { bg: string; bg2: string; surface: string; ink: string; muted: string; line: string; accent: string; accent2: string; good: string; bad: string; onAccent: string };
  font: { title: string; body: string; figure: string };
  weight: { title: number; body: number };
  upper: boolean;
  /** letter spacing of titles and labels, in em */
  track: { title: number; label: number };
  type: { title: number; figure: number; name: number; body: number; note: number };
  space: { xs: number; s: number; m: number; l: number };
  stroke: { hair: number; line: number; bold: number };
  motion: { ease: (t: number) => number; dur: number; /** how far things travel when they arrive */ travel: number; /** slow camera push over the scene */ push: number };
}

const SERIF = '"Newsreader Variable", Newsreader, Georgia, serif';
const MONO = '"IBM Plex Mono", ui-monospace, monospace';
const INTER = '"Inter Variable", Inter, system-ui, sans-serif';
const GROTESK = '"Space Grotesk Variable", "Space Grotesk", system-ui, sans-serif';
const ANTON = '"Anton", Impact, sans-serif';

const space = { xs: 10, s: 20, m: 36, l: 64 };

export const VISUALS: Record<VisualId, Visual> = {
  cinema: {
    id: 'cinema', label: 'Cinéma', desc: 'Sombre, une seule lumière, grand titre à empattements, presque rien d’autre.',
    color: { bg: '#08090c', bg2: '#1b2029', surface: '#12151b', ink: '#f3efe6', muted: '#a39f96', line: '#4a4c52', accent: '#e3b565', accent2: '#7fa6c9', good: '#8fc0a2', bad: '#df6a55', onAccent: '#0a0a0c' },
    font: { title: SERIF, body: INTER, figure: SERIF }, weight: { title: 400, body: 500 }, upper: false, track: { title: -0.015, label: 0.01 },
    type: { title: 92, figure: 150, name: 50, body: 36, note: 28 }, space, stroke: { hair: 1.5, line: 2.5, bold: 5 },
    motion: { ease: cubicBezier(0.16, 1, 0.3, 1), dur: 1.0, travel: 26, push: 0.05 },
  },
  documentaire: {
    id: 'documentaire', label: 'Archives', desc: 'Table d’archives : tirages photo, cartes, fil rouge et notes tapées à la machine.',
    color: { bg: '#d9cdb4', bg2: '#c3b493', surface: '#fbf8f0', ink: '#241f19', muted: '#5f5344', line: '#8d7e66', accent: '#a3271c', accent2: '#1f4e5f', good: '#2f6242', bad: '#a3271c', onAccent: '#fbf8f0' },
    font: { title: SERIF, body: MONO, figure: SERIF }, weight: { title: 600, body: 500 }, upper: false, track: { title: -0.01, label: -0.01 },
    type: { title: 80, figure: 128, name: 40, body: 32, note: 27 }, space, stroke: { hair: 1.5, line: 4, bold: 7 },
    motion: { ease: cubicBezier(0.2, 0.85, 0.25, 1), dur: 0.7, travel: 60, push: 0.03 },
  },
  science: {
    id: 'science', label: 'Science', desc: 'Planche technique claire : grille, traits fins, repères, chiffres alignés.',
    color: { bg: '#eef1f3', bg2: '#d3dbe0', surface: '#ffffff', ink: '#10212e', muted: '#4c616f', line: '#7f939f', accent: '#0b5fd0', accent2: '#c2410c', good: '#11734b', bad: '#c0262d', onAccent: '#ffffff' },
    font: { title: GROTESK, body: INTER, figure: MONO }, weight: { title: 600, body: 500 }, upper: false, track: { title: -0.02, label: 0 },
    type: { title: 72, figure: 108, name: 40, body: 32, note: 27 }, space, stroke: { hair: 1.5, line: 3, bold: 6 },
    motion: { ease: easeOutCubic, dur: 0.55, travel: 18, push: 0 },
  },
  editorial: {
    id: 'editorial', label: 'Comics', desc: 'La maison d’édition : aplats francs, trame, capitales étroites, cadres à l’encre.',
    color: { bg: '#f2e6c9', bg2: '#e8432e', surface: '#ffffff', ink: '#14110f', muted: '#4b4138', line: '#14110f', accent: '#ffd02b', accent2: '#1769b5', good: '#127a4c', bad: '#cf2a1b', onAccent: '#14110f' },
    font: { title: ANTON, body: '"Comic Neue", "Comic Sans MS", cursive', figure: ANTON }, weight: { title: 400, body: 700 }, upper: true, track: { title: 0.005, label: 0.01 },
    type: { title: 112, figure: 160, name: 52, body: 36, note: 29 }, space, stroke: { hair: 3, line: 7, bold: 11 },
    motion: { ease: cubicBezier(0.2, 1.25, 0.35, 1), dur: 0.4, travel: 90, push: 0.02 },
  },
};
export const VISUAL_IDS = Object.keys(VISUALS) as VisualId[];

/** the visual system that goes with each art direction of the edit (engine/styles) */
export const VISUAL_OF: Record<StyleId, VisualId> = {
  cinematic: 'cinema', cosmic: 'cinema', editorial: 'editorial', comic: 'editorial', news: 'documentaire', historical: 'documentaire', tactical: 'science', minimal: 'science',
};

export function visualFor(p: Pick<Project, 'art' | 'diagramStyle' | 'shots'>): VisualId {
  // one system for the whole video: the one already on screen, else the one of the art direction
  const used = p.shots.find((s) => s.diagram?.visual)?.diagram?.visual;
  if (used) return used;
  // lit like a film unless the art direction chosen by hand asks for something else: what Forge draws must look real beside the art
  return (p.art && VISUAL_OF[p.art.base as StyleId]) || 'cinema';
}

/* -------------------------------------------------------------- colour */

export function rgb(hex: string): [number, number, number] {
  const m = /^#?([\da-f]{2})([\da-f]{2})([\da-f]{2})/i.exec(hex);
  return m ? [parseInt(m[1], 16), parseInt(m[2], 16), parseInt(m[3], 16)] : [0, 0, 0];
}
export const alpha = (hex: string, a: number) => { const [r, g, b] = rgb(hex); return `rgba(${r},${g},${b},${a})`; };
export function mix(a: string, b: string, t: number) {
  const x = rgb(a), y = rgb(b);
  return '#' + x.map((v, i) => Math.round(v + (y[i] - v) * t).toString(16).padStart(2, '0')).join('');
}
export function luminance(hex: string) {
  const [r, g, b] = rgb(hex).map((v) => { const c = v / 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
/** WCAG contrast, 1..21 */
export function contrast(a: string, b: string) {
  const x = luminance(a), y = luminance(b);
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
}

const alike = (a: string, b: string) => { const x = hsl(a), y = hsl(b), d = Math.abs(x[0] - y[0]); return Math.min(d, 360 - d) < 28 && y[1] > 0.12; };

/** the colour, carried towards the dark or the light end of its shades until it reads on this ground */
function legible(hex: string, end: string, bg: string, min = 4.5): string {
  let out = hex;
  for (let k = 0.1; contrast(out, bg) < min && k <= 1.01; k += 0.1) out = mix(hex, end, Math.min(1, k));
  return out;
}
/** a whole system in the shades of the channel's colour: its golds, its reds and its sepia go; the red of an enemy and the green of an ally stay, they mean something */
function inShades(id: VisualId, c: Visual['color'], hex: string): Visual['color'] {
  const s = shadesOf(hex), on = (a: string, dark: string, pale: string) => (contrast(a, dark) >= contrast(a, pale) ? dark : pale), far = mix(s.deep, s.night, 0.72);
  if (id === 'cinema') { const accent = legible(hex, s.ice, c.bg); return { ...c, accent, accent2: s.ice, onAccent: on(accent, '#0a0a0c', '#ffffff') }; }
  if (id === 'editorial') return { ...c, bg: mix(s.ice, '#ffffff', 0.45), bg2: s.deep, accent: hex, accent2: mix(s.deep, s.night, 0.5), onAccent: on(hex, c.ink, '#ffffff') };
  const paper = id === 'science' ? c : { ...c, bg: mix(s.ice, '#c6ccd2', 0.5), surface: '#f8fafc', ink: '#141c26', muted: '#46535f' };
  const accent = legible(s.deep, s.night, paper.bg), out = { ...paper, accent, accent2: far, onAccent: on(accent, '#0a0a0c', '#f8fafc') };
  return id === 'science' ? out : { ...out, bg2: mix(paper.bg, s.deep, 0.22), line: mix(paper.bg, s.night, 0.42) };
}

/** the system of a scene with its own changes; a chosen colour keeps readable text on it */
export function resolveVisual(id: VisualId, st: VisualStyle = {}): Visual {
  const v = VISUALS[id];
  if (!st.accent && !st.bg && !st.size && !st.tones) return v;
  const color = st.tones ? inShades(id, v.color, st.tones) : { ...v.color };
  if (st.accent) { color.accent = st.accent; color.onAccent = contrast(st.accent, '#ffffff') > contrast(st.accent, '#101010') ? '#ffffff' : '#101010';
    // two colours that tell two camps apart must not look alike
    if (alike(st.accent, color.accent2)) color.accent2 = contrast(color.bg, '#ffffff') > 7 ? shadesOf(st.accent).ice : color.bg2;
  }
  if (st.bg) {
    const dark = contrast(st.bg, '#ffffff') > contrast(st.bg, '#101010');
    color.bg = st.bg;
    if (id !== 'editorial') color.bg2 = mix(st.bg, dark ? '#ffffff' : '#000000', 0.12);
    if (contrast(color.ink, st.bg) < 7) color.ink = dark ? '#f6f4ef' : '#12110f';
    if (contrast(color.muted, st.bg) < 4.5) color.muted = mix(color.ink, st.bg, 0.2);
  }
  const k = st.size ?? 1;
  return { ...v, color, type: { title: v.type.title * k, figure: v.type.figure * k, name: v.type.name * k, body: v.type.body * k, note: v.type.note * k } };
}

/* -------------------------------------------------- data of a scene */

/** « 1 200 000 », « 3,5 », « 12 % » → number; null when there is no figure (never guessed) */
export function parseValue(s: string | undefined): number | null {
  if (!s) return null;
  const m = /-?\d[\d\s\u00a0\u202f]*(?:[.,]\d+)?/.exec(s);
  if (!m) return null;
  const n = Number(m[0].replace(/[\s\u00a0\u202f]/g, '').replace(',', '.'));
  if (!Number.isFinite(n)) return null;
  const rest = s.slice(m.index + m[0].length).trim().toLowerCase();
  return /^(md|milliard)/.test(rest) ? n * 1e9 : /^(m\b|million)/.test(rest) ? n * 1e6 : /^(k\b|mille)/.test(rest) ? n * 1e3 : n;
}

const smooth = (t: number) => t * t * (3 - 2 * t);
export const STATE_DUR = 0.9;
/** values and focus of a scene at a moment: between two states everything slides, nothing jumps */
export function stateAt(d: Diagram, local: number): { values: (number | null)[]; focus: number[] } {
  const base = d.items.map((it) => parseValue(it.sub));
  let values = base, focus = d.items.map(() => 1);
  for (const st of [...(d.states ?? [])].sort((a, b) => a.at - b.at)) {
    if (local <= st.at) break;
    const k = smooth(Math.min(1, (local - st.at) / STATE_DUR));
    const nv = d.items.map((_, i) => (st.values?.[i] != null && Number.isFinite(st.values[i]) ? st.values[i] : values[i]));
    const nf = d.items.map((_, i) => (st.focus == null || st.focus < 0 || st.focus === i ? 1 : 0));
    values = values.map((v, i) => { const b = nv[i]; return v == null || b == null ? b : v + (b - v) * k; });
    focus = focus.map((f, i) => f + (nf[i] - f) * k);
  }
  return { values, focus };
}

/** place of each item in the order of the values (0 = highest), sliding while two of them trade places */
export function rankAt(d: Diagram, local: number): number[] {
  const order = (vals: (number | null)[]) => {
    const has = vals.some((v) => v != null);
    const idx = vals.map((_, i) => i).sort((a, b) => (has ? (vals[b] ?? -Infinity) - (vals[a] ?? -Infinity) : 0) || a - b);
    const pos: number[] = []; idx.forEach((i, k) => { pos[i] = k; });
    return pos;
  };
  const states = [...(d.states ?? [])].sort((a, b) => a.at - b.at);
  let vals = d.items.map((it) => parseValue(it.sub));
  let pos: number[] = order(vals);
  for (const st of states) {
    if (local <= st.at) break;
    vals = vals.map((v, i) => st.values?.[i] ?? v);
    const next = order(vals), k = smooth(Math.min(1, (local - st.at) / STATE_DUR));
    pos = pos.map((p, i) => p + (next[i] - p) * k);
  }
  return pos;
}

/** `like`: the value it is counting towards, so the number of decimals never flickers */
export function fmtFigure(v: number, unit = '', like = v): string {
  const a = Math.abs(v), f = (x: number, d: number) => x.toFixed(d).replace(/\.0+$/, '').replace('.', ',');
  const n = a >= 1e9 ? f(v / 1e9, a >= 1e10 ? 0 : 1) + ' Md' : a >= 1e6 ? f(v / 1e6, a >= 1e7 ? 0 : 1) + ' M' : a >= 1000 ? Math.round(v).toString().replace(/\B(?=(\d{3})+(?!\d))/g, '\u202f') : f(v, a >= 100 || Number.isInteger(like) ? 0 : 1);
  return unit ? `${n}\u00a0${unit}` : n;
}
