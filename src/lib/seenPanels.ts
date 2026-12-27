/** the panels of the videos already exported, on this computer (`forge.panels`): prints only, no picture (engine/seenPanels) */
import { getImage } from '../engine/media';
import { printOf, repeats, type PastPanels, type PrintOf, type Repeat } from '../engine/seenPanels';
import type { Project, Rect } from '../types';

const KEY = 'forge.panels';
export function pastPanels(): PastPanels[] { try { const a = JSON.parse(localStorage.getItem(KEY) || '[]'); return Array.isArray(a) ? a.filter((v) => v && typeof v.p === 'string' && Array.isArray(v.h)) : []; } catch { return []; } }
const known = new Map<string, string | null>();
let pad: CanvasRenderingContext2D | null = null;
const printsOf = (p: Project): PrintOf => (pageId: string, r: Rect) => {
  const g = p.pages.find((q) => q.id === pageId), a = g && getImage(g.mediaId); if (!g || !a) return null;
  const k = `${g.mediaId}:${[r.x, r.y, r.w, r.h].map(Math.round)}`; if (known.has(k)) return known.get(k)!;
  // reduced in two steps: one pixel in fifty would be read otherwise
  if (!pad) { const c = document.createElement('canvas'); c.width = 72; c.height = 80; pad = c.getContext('2d', { willReadFrequently: true })!; }
  pad.imageSmoothingQuality = 'high'; pad.drawImage(a.img, r.x, r.y, r.w, r.h, 0, 0, 72, 64); const d = pad.getImageData(0, 0, 72, 64).data, grey = new Float32Array(72);
  for (let y = 0; y < 64; y++) for (let x = 0; x < 72; x++) { const i = (y * 72 + x) * 4; grey[(y >> 3) * 9 + (x >> 3)] += (d[i] * 0.3 + d[i + 1] * 0.59 + d[i + 2] * 0.11) / 64; }
  const h = printOf(grey, r.w / Math.max(1, r.h)); known.set(k, h); return h;
};
/** an exported video: what it has shown is remembered, the latest forty videos */
export function notePanels(p: Project) {
  const print = printsOf(p), h = [...new Set(p.shots.flatMap((s) => (s.pageId && !s.diagram ? [print(s.pageId, s.rect)] : [])).filter((x): x is string => !!x))].slice(0, 400); if (h.length < 3) return;
  try { localStorage.setItem(KEY, JSON.stringify([{ p: p.id, name: p.name, at: new Date().toISOString(), h }, ...pastPanels().filter((v) => v.p !== p.id)].slice(0, 40))); } catch { /* storage off or full */ }
}
export function seenBefore(p: Project): Repeat[] { const past = pastPanels(); return past.length ? repeats(p, printsOf(p), past) : []; }
export const forgetPanels = () => { try { localStorage.removeItem(KEY); } catch { /* storage off */ } };
