import type { Project, Rect, Shot } from '../types';
import { ensureMedia, getImage } from './media';
import { tag } from './eye';

/** The pictures given to the AI that chooses the panels (engine/eye): pages with the name of each panel on it, panels alone for the second look. */
async function picture(p: Project, pageId: string) {
  const id = p.pages.find((g) => g.id === pageId)?.mediaId;
  if (!id) throw new Error('page introuvable');
  if (!getImage(id)) await ensureMedia(id, 'image');
  const a = getImage(id);
  if (!a) throw new Error('image de la page illisible');
  return a.img;
}
function canvas(img: CanvasImageSource, r: Rect, size: number) {
  const k = Math.min(1, size / Math.max(r.w, r.h)), c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(r.w * k)); c.height = Math.max(1, Math.round(r.h * k));
  const x = c.getContext('2d')!;
  x.imageSmoothingQuality = 'high';
  x.drawImage(img, r.x, r.y, r.w, r.h, 0, 0, c.width, c.height);
  return { c, x, k };
}
function label(x: CanvasRenderingContext2D, name: string, at: { x: number; y: number }, h: number) {
  x.font = `700 ${h}px sans-serif`; x.textBaseline = 'middle'; x.textAlign = 'left';
  const w = x.measureText(name).width + h * 0.6;
  x.fillStyle = '#000'; x.fillRect(at.x, at.y, w + 4, h * 1.35 + 4);
  x.fillStyle = '#ffe100'; x.fillRect(at.x + 2, at.y + 2, w, h * 1.35);
  x.fillStyle = '#000'; x.fillText(name, at.x + 2 + h * 0.3, at.y + 2 + h * 0.7);
}

/** a whole page; with many pages in one request each is a little smaller (the balloons stay readable) */
export async function drawnPage(p: Project, pageId: string, panels: { rect: Rect; i: number; /** another name than P1, P2… */ name?: string }[], pages: number, o: { size?: number; quality?: number } = {}): Promise<string> {
  const img = await picture(p, pageId), g = p.pages.find((q) => q.id === pageId)!;
  const { c, x, k } = canvas(img, { x: 0, y: 0, w: g.width, h: g.height }, o.size ?? (pages > 24 ? 1100 : 1280)), h = Math.max(14, c.height * 0.02);
  x.lineWidth = 3; x.strokeStyle = '#ffe100';
  // two panels that start at the same corner would hide each other's name
  const taken: { x: number; y: number }[] = [];
  for (const { rect: r } of panels) x.strokeRect(r.x * k + 1, r.y * k + 1, r.w * k - 2, r.h * k - 2);
  for (const { rect: r, i, name } of panels) {
    const at = { x: Math.max(0, r.x * k), y: Math.max(0, r.y * k) };
    while (taken.some((t) => Math.abs(t.x - at.x) < h * (name ? 3.4 : 2.6) && Math.abs(t.y - at.y) < h * 1.4)) at.y += h * 1.5;
    taken.push(at); label(x, name ?? tag(i), at, name ? h * 0.75 : h);
  }
  return c.toDataURL('image/jpeg', o.quality ?? 0.76);
}
export async function drawnPanel(p: Project, s: Pick<Shot, 'pageId' | 'rect'>, i: number, o: { name?: string; size?: number; quality?: number } = {}): Promise<string> {
  const { c, x } = canvas(await picture(p, s.pageId!), s.rect, o.size ?? 900);
  label(x, o.name ?? tag(i), { x: 0, y: 0 }, Math.max(16, c.height * 0.035));
  return c.toDataURL('image/jpeg', o.quality ?? 0.82);
}
