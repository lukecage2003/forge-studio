import type { Project, Rect } from '../types';
import { getImage } from './media';

/**
 * CHARACTER GALLERY — the user names a character once on a panel; the picture model
 * (CLIP, local) compares that panel with every other one and finds the character
 * again. The result only adds names to panels (`shot.chars`: banners, cover, zoom,
 * panel choice use them); nothing visual changes, everything is marked « à vérifier ».
 */
export interface CastMatch { shotId: string; name: string; sim: number }

/**
 * pure: from the similarities of each panel to each reference, the names to add —
 * close enough, and clearly closer to one character than to another
 */
export function castMatches(sims: number[][], names: string[], shotIds: string[], already: string[][], threshold = 0.9, margin = 0.02, above = 0.06): CastMatch[] {
  const out: CastMatch[] = [];
  // comic panels all look alike to the model (same artist, same colours: ~0.84–0.88 measured on
  // Watchmen): a match must stand clearly above that background, not just pass a number
  const median = names.map((_, k) => { const col = sims.map((r) => r[k]).sort((a, b) => a - b); return col[Math.floor(col.length / 2)] ?? 0; });
  sims.forEach((row, i) => {
    const order = row.map((v, k) => [v, k] as const).sort((a, b) => b[0] - a[0]);
    const [best, k] = order[0] ?? [0, -1];
    if (k < 0 || best < threshold || best - median[k] < above) return;
    const other = order.find(([, j]) => names[j] !== names[k]);
    if (other && best - other[0] < margin) return;
    if (already[i]?.some((c) => c.toLowerCase() === names[k].toLowerCase())) return;
    out.push({ shotId: shotIds[i], name: names[k], sim: +best.toFixed(3) });
  });
  return out;
}

async function crop(img: CanvasImageSource, r: Rect): Promise<Blob> {
  const k = Math.min(1, 336 / Math.max(r.w, r.h));
  const c = document.createElement('canvas'); c.width = Math.max(8, Math.round(r.w * k)); c.height = Math.max(8, Math.round(r.h * k));
  c.getContext('2d')!.drawImage(img, r.x, r.y, r.w, r.h, 0, 0, c.width, c.height);
  return new Promise((res) => c.toBlob((b) => res(b!), 'image/jpeg', 0.9));
}

/** square windows along the long side of a panel (the panel's shape no longer weighs, the figures do) */
export function squaresOf(r: Rect, max = 4): Rect[] {
  const side = Math.min(r.w, r.h), long = Math.max(r.w, r.h);
  const n = Math.min(max, Math.max(1, Math.ceil((long / side) * 2 - 1)));
  return Array.from({ length: n }, (_, i) => {
    const off = n === 1 ? (long - side) / 2 : (i * (long - side)) / (n - 1);
    return r.w >= r.h ? { x: r.x + off, y: r.y, w: side, h: side } : { x: r.x, y: r.y + off, w: side, h: side };
  });
}

/** similarity of each panel to each reference: best pair of square windows */
export async function castSims(p: Project, step?: (i: number, n: number) => Promise<void>) {
  const refs = p.cast ?? [];
  const { embedImages, dot } = await import('./clip');
  const blobOf = async (pageId: string, r: Rect) => { const pg = p.pages.find((x) => x.id === pageId); const a = pg && getImage(pg.mediaId); return a ? crop(a.img, r) : null; };
  const refWins: number[][][] = [];
  for (const c of refs) { const b = (await Promise.all(squaresOf(c.rect).map((w) => blobOf(c.pageId, w)))).filter(Boolean) as Blob[]; refWins.push(await embedImages(b) as unknown as number[][]); }
  const shots = p.shots.filter((s) => s.pageId && !s.diagram && !refs.some((c) => c.pageId === s.pageId && Math.abs(c.rect.x - s.rect.x) < 4 && Math.abs(c.rect.y - s.rect.y) < 4));
  const sims: number[][] = [];
  for (let i = 0; i < shots.length; i++) {
    const b = (await Promise.all(squaresOf(shots[i].rect).map((w) => blobOf(shots[i].pageId!, w)))).filter(Boolean) as Blob[];
    const v = b.length ? await embedImages(b) : [];
    sims.push(refWins.map((rw) => { let m = 0; for (const x of rw) for (const y of v) m = Math.max(m, dot(x, y)); return m; }));
    if (i % 4 === 3) await step?.(i + 1, shots.length);
  }
  return { shots, sims };
}

export async function recognizeCast(p: Project, step?: (i: number, n: number) => Promise<void>): Promise<CastMatch[]> {
  if (!(p.cast ?? []).length) return [];
  const { shots, sims } = await castSims(p, step);
  return castMatches(sims, (p.cast ?? []).map((c) => c.name), shots.map((s) => s.id), shots.map((s) => s.chars ?? []));
}
