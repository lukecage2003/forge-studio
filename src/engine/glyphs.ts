/**
 * EVERY LETTER IN ITS FONT — a name with a rare accent would be drawn in another font, or for a few frames only while
 * the right part of the font arrives. Idea of fontkit (Devon Govett, MIT: ask a font which characters it holds),
 * done here with the browser's own fonts: the parts needed are loaded first, then what is missing is told.
 */
import type { Project, Subtitle } from '../types';

/** the words Forge draws: subtitles, texts on the shots, titles over the picture */
export function drawnText(p: Project): string {
  return [(p.brand?.name ?? '').toLocaleUpperCase('fr'), ...p.subtitles.map((s) => s.text), ...p.shots.flatMap((s) => [s.caption.text, s.diagram ? JSON.stringify(s.diagram) : '']), JSON.stringify(p.overlays ?? []), JSON.stringify(p.fx ?? [])].join(' ');
}
/** characters beyond plain French and English (emoji come from the system, on purpose) */
export const rareLetters = (t: string): string[] => [...new Set(t.normalize('NFC'))].filter((c) => c.codePointAt(0)! > 0xff && !'œŒŸ'.includes(c) && !/[\p{Extended_Pictographic}\p{M}\p{Z}\p{C}‘’“”„…–—•‹›€™]/u.test(c)).slice(0, 200);

export async function loadLetters(p: Project, fonts: string[]): Promise<void> {
  const rare = rareLetters(drawnText(p)).join('');
  if (rare) await Promise.all(fonts.map((f) => document.fonts.load(f, rare).catch(() => [])));
}
let pen: CanvasRenderingContext2D | null = null;
const known = new Map<string, boolean>();
/** is this character in this font? two different fallbacks give two widths when it is not */
function holds(family: string, ch: string): boolean {
  const key = family + ch, had = known.get(key);
  if (had !== undefined) return had;
  pen ??= document.createElement('canvas').getContext('2d')!;
  const width = (font: string) => { pen!.font = `80px ${font}`; return pen!.measureText(ch).width; }, same = (a: number, b: number) => Math.abs(a - b) < 0.01;
  const a = width(`${family}, monospace`), b = width(`${family}, serif`), ok = same(a, b) && !(same(a, width('monospace')) && same(b, width('serif')));
  known.set(key, ok);
  return ok;
}
/** letters of the subtitles their font does not have; [] while it cannot be known yet */
export function lostLetters(p: Project, family: string): string[] {
  if (typeof document === 'undefined' || !document.fonts) return [];
  const rare = rareLetters(p.subtitles.map((s) => s.text).join(' '));
  if (!rare.length) return [];
  if (!document.fonts.check(`80px ${family}`, rare.join(''))) { void document.fonts.load(`80px ${family}`, rare.join('')).catch(() => {}); return []; }
  return rare.filter((c) => !holds(family, c));
}
/** the same letter without the accent the font lacks: « ō » becomes « o »; null when there is none */
export const plainLetter = (c: string): string | null => { const b = c.normalize('NFD').replace(/\p{M}/gu, ''); return b && b !== c ? b : ({ ł: 'l', Ł: 'L', đ: 'd', Đ: 'D', ı: 'i' } as Record<string, string>)[c] ?? null; };
/** the subtitles with some letters replaced, in the words that are drawn as in the text that is exported */
export function relettered(subs: Subtitle[], to: Map<string, string>): Subtitle[] {
  const set = (t: string) => [...t.normalize('NFC')].map((c) => to.get(c) ?? c).join('');
  return subs.map((x) => ({ ...x, text: set(x.text), words: x.words.map((w) => ({ ...w, w: set(w.w) })) }));
}
