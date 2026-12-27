/** the pictures of the carousel (engine/carousel), drawn on the ground of the video with the panels of the project */
import { carouselOf, SLIDE_SIZES, slideBoxes, type Slide } from '../engine/carousel';
import { ensureMedia } from '../engine/media';
import { pinnedComments } from '../engine/pinned';
import { buildPost, postText } from '../engine/publish';
import { drawStill, loadFonts } from '../engine/render';
import type { Project } from '../types';
import { bigZip } from './bigZip';
import { rest } from './rest';

const HEAD = '"Space Grotesk Variable", "Space Grotesk", system-ui, sans-serif', FONT = '"Inter Variable", Inter, system-ui, sans-serif';
function wrap(c: CanvasRenderingContext2D, text: string, max: number): string[] { const out: string[] = []; let cur = ''; for (const w of text.split(' ')) { const t = cur ? `${cur} ${w}` : w; if (cur && c.measureText(t).width > max) { out.push(cur); cur = w; } else cur = t; } if (cur) out.push(cur); return out; }
/** no last line of one short word */
function balanced(c: CanvasRenderingContext2D, text: string, max: number): string[] { const l = wrap(c, text, max); if (l.length < 2) return l; let lo = max * 0.5, hi = max; for (let k = 0; k < 8; k++) { const m = (lo + hi) / 2; if (wrap(c, text, m).length > l.length) lo = m; else hi = m; } return wrap(c, text, hi); }

export function drawSlide(c: CanvasRenderingContext2D, p: Project, s: Slide, W: number, H: number): void {
  const title = s.role !== 'histoire', max = W * 0.84; let size = W * (title ? 0.092 : 0.06), lines: string[] = [];
  const text = s.text, font = () => { c.font = title ? `800 ${size}px ${HEAD}` : `700 ${size}px ${FONT}`; };
  for (let k = 0; k < 8; k++) { font(); lines = balanced(c, text, max); if (lines.length <= (title ? 3 : 4) && lines.every((l) => c.measureText(l).width <= max)) break; size *= 0.92; }
  const lead = size * (title ? 1.08 : 1.24), box = slideBoxes(s.rect.w / s.rect.h, W, H, lines.length * lead, s.role);
  drawStill(c, W, H, p, { pageId: s.pageId, rect: s.rect, shape: s.shape }, box.panel);
  // light or dark ink, whichever is read on this ground
  const y0 = Math.min(H - 2, Math.max(0, Math.floor(box.text))), d = c.getImageData(Math.floor(W * 0.08), y0, Math.floor(W * 0.84), Math.max(1, Math.min(H - y0, Math.ceil(lines.length * lead)))).data; let l = 0, n = 0; for (let i = 0; i < d.length; i += 4 * 97) { l += 0.2126 * d[i] + 0.7152 * d[i + 1] + 0.0722 * d[i + 2]; n++; }
  const dark = l / Math.max(1, n) < 140; font(); c.textAlign = 'center'; c.textBaseline = 'alphabetic'; c.lineJoin = 'round'; c.strokeStyle = dark ? 'rgba(6,10,20,0.85)' : 'rgba(255,255,255,0.8)'; c.lineWidth = size * 0.14;
  lines.forEach((t, i) => { const y = box.text + size * 0.86 + i * lead; c.strokeText(t, W / 2, y); c.fillStyle = title && i === lines.length - 1 && lines.length > 1 ? (dark ? p.brand?.ink ?? p.accent : p.accent) : dark ? '#ffffff' : '#101218'; c.fillText(t, W / 2, y); });
}
export interface Carousel { slides: Slide[]; /** small pictures to look at */ look: string[]; zip: Blob; name: string }
export async function makeCarousel(p: Project, n = 8, on: (k: number) => void = () => {}): Promise<Carousel> {
  const slides = carouselOf(p, n); if (slides.length < 3) throw new Error('il faut une vidéo montée, avec au moins trois cases et sa voix (ou son script)');
  await loadFonts(); await Promise.all([...new Set(slides.map((s) => s.pageId))].map((id) => ensureMedia(p.pages.find((g) => g.id === id)!.mediaId, 'image').catch(() => null)));
  const files: Record<string, Blob | string> = {}, look: string[] = []; let k = 0;
  for (const [where, z] of Object.entries(SLIDE_SIZES)) for (const [i, s] of slides.entries()) {
    const c = document.createElement('canvas'); c.width = z.w; c.height = z.h; const x = c.getContext('2d', { willReadFrequently: true })!; x.imageSmoothingQuality = 'high'; drawSlide(x, p, s, z.w, z.h);
    const b = await new Promise<Blob | null>((ok) => c.toBlob(ok, 'image/jpeg', 0.93)); if (!b) throw new Error('image illisible');
    files[`${where}/${String(i + 1).padStart(2, '0')}.jpg`] = b;
    if (where === 'tiktok') { const m = document.createElement('canvas'); m.width = 162; m.height = 288; const q = m.getContext('2d')!; q.imageSmoothingQuality = 'high'; q.drawImage(c, 0, 0, 162, 288); look.push(m.toDataURL('image/jpeg', 0.85)); }
    on(++k / (slides.length * 2)); await rest();
  }
  files['textes.txt'] = `${postText(buildPost(p, 'tiktok'))}\nCOMMENTAIRE À ÉPINGLER\n${pinnedComments(p)[0]?.text ?? ''}\n`;
  return { slides, look, zip: await bigZip(files), name: `${(p.name || 'carrousel').replace(/[\\/:*?"<>|]/g, '_')}-carrousel.zip` };
}
