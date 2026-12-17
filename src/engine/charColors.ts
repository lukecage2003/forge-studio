import type { Project } from '../types';
import { keyToken } from './scriptIntel';

/**
 * CHARACTER COLOURS — in the comics videos on TikTok, a character's name takes
 * that character's colour in the subtitles (Hulk in green). Forge knows the
 * signature colour of a few characters; the user adds, changes or switches off
 * any of them (Project.charColors: name → colour, '' = default colour).
 */

/** colours that read on any picture with the black outline of the subtitles (no neon, no black) */
export const COLOR_WORDS: [RegExp, string, string][] = [
  [/^vert(e|s|es)?$/, '#3CC23C', 'vert'],
  [/^rouge(s)?$/, '#E8322B', 'rouge'],
  [/^bleu(e|s|es)?$/, '#2F7BF0', 'bleu'],
  [/^jaune(s)?$/, '#FFD400', 'jaune'],
  [/^orange(s)?$/, '#FF7A1A', 'orange'],
  [/^violet(te|s|tes)?$/, '#9B5CF0', 'violet'],
  [/^rose(s)?$/, '#FF5CA8', 'rose'],
  [/^(argent|argenté|argentée|gris|grise)$/, '#C9D1D9', 'argent'],
  [/^(or|doré|dorée)$/, '#E6B422', 'doré'],
  [/^blanc(he|s|hes)?$/, '#FFFFFF', 'blanc'],
];

/** signature colours Forge applies on its own (the user can change or switch off each one) */
export const DEFAULT_CHAR_COLORS: Record<string, string> = {
  'Hulk': '#3CC23C',
  'She-Hulk': '#3CC23C',
  'Green Lantern': '#3CC23C',
  'Thanos': '#9B5CF0',
  'Silver Surfer': '#C9D1D9',
  'Wolverine': '#FFD400',
};

export interface CharColors { names: { tokens: string[]; color: string }[] }

const tokensOf = (name: string) => name.split(/\s+/).map(keyToken).filter(Boolean);

const cache = new WeakMap<object, CharColors>();
const NONE: Record<string, string> = {};

/** the colours in force: Forge's defaults, then the user's (which win; '' switches a name off) */
export function charColorsOf(p: Pick<Project, 'charColors'>): CharColors {
  const own: Record<string, string> = p.charColors ?? NONE;
  let c = cache.get(own);
  if (c) return c;
  const merged = new Map<string, { name: string; color: string }>();
  for (const [n, col] of Object.entries(DEFAULT_CHAR_COLORS)) merged.set(n.toLowerCase(), { name: n, color: col });
  for (const [n, col] of Object.entries(own)) merged.set(n.trim().toLowerCase(), { name: n.trim(), color: col });
  const names: CharColors['names'] = [];
  for (const { name, color } of merged.values()) {
    if (!color || !name) continue;
    // « Spider-Man » is said and written either way: one word or two
    const variants = new Set([name, name.replace(/-/g, ' '), name.replace(/\s+/g, '-')]);
    for (const v of variants) { const tokens = tokensOf(v); if (tokens.length) names.push({ tokens, color }); }
  }
  // the longest name first: « She-Hulk » before « Hulk »
  names.sort((a, b) => b.tokens.length - a.tokens.length || b.tokens.join(' ').length - a.tokens.join(' ').length);
  c = { names };
  cache.set(own, c);
  return c;
}

/** a word as it is compared with the names: « Hulk's », « d'Hulk », « HULK! » → « hulk » */
const wordToken = (w: string) => keyToken(w).replace(/'s$/, '').replace(/^-+|-+$/g, '');

/** the colour of each word of a line: the colour of the character whose name it belongs to, else undefined */
export function nameColors(words: string[], cc: CharColors): (string | undefined)[] {
  const out: (string | undefined)[] = new Array(words.length).fill(undefined);
  if (!cc.names.length) return out;
  const tok = words.map(wordToken);
  for (let i = 0; i < tok.length; i++) {
    if (out[i] || !tok[i]) continue;
    for (const n of cc.names) {
      if (i + n.tokens.length > tok.length) continue;
      if (n.tokens.every((t, k) => tok[i + k] === t)) { for (let k = 0; k < n.tokens.length; k++) out[i + k] = n.color; break; }
    }
  }
  return out;
}

/** « Hulk en vert », « mets Thanos en violet », « le nom de Wanda en rouge », « Hulk sans couleur » */
export function parseCharColor(command: string): { name: string; color: string; label: string } | null {
  const m = command.trim().match(/^(?:mets?\s+|colore\s+)?(?:le nom\s+(?:de\s+|d['’]))?(.{2,40}?)\s+(?:en\s+(\S+?)|sans couleur)\s*[.!]?$/i);
  if (!m) return null;
  const name = m[1].trim().replace(/^["«“]\s*|\s*["»”]$/g, '');
  if (/^(les?\s+)?(plans?|cases?|sous-?titres?|musique|transition|titres?|la vidéo|tout|texte)\b/i.test(name) || name.split(/\s+/).length > 3) return null;
  if (!m[2]) return { name, color: '', label: 'sans couleur' };
  const c = COLOR_WORDS.find(([re]) => re.test(m[2].toLowerCase()));
  return c ? { name, color: c[1], label: c[2] } : null;
}

/** does one of these lines say this name? (to list Forge's defaults only when the video uses them) */
export function saysName(texts: string[], name: string): boolean {
  const cc: CharColors = { names: [...new Set([name, name.replace(/-/g, ' '), name.replace(/\s+/g, '-')])].map((v) => ({ tokens: tokensOf(v), color: '#000' })).filter((n) => n.tokens.length) };
  return texts.some((t) => nameColors(t.split(/\s+/), cc).some(Boolean));
}
