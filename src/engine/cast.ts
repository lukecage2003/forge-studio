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

/* ------------------------------------------------ on the heads (when the page's faces are known) */

/** a head with its hair, its mask and its collar: what tells one character from another */
export function headBox(f: Rect, W: number, H: number): Rect {
  const x = Math.max(0, f.x - f.w * 0.35), y = Math.max(0, f.y - f.h * 0.4);
  return { x, y, w: Math.min(W, f.x + f.w * 1.35) - x, h: Math.min(H, f.y + f.h * 1.6) - y };
}
/** the heads drawn in a panel, biggest first; tiny ones show nobody */
export function headsIn(r: Rect, faces: Rect[] | undefined, max = 4): Rect[] {
  return (faces ?? []).filter((f) => { const x = f.x + f.w / 2, y = f.y + f.h / 2; return Math.min(f.w, f.h) >= 36 && x > r.x && x < r.x + r.w && y > r.y && y < r.y + r.h; })
    .sort((a, b) => b.w * b.h - a.w * a.h).slice(0, max);
}
/** one average per character over the panels the user named (each picture weighs the same) */
export function castAverage(vectors: { name: string; v: ArrayLike<number> }[]): { name: string; v: number[]; n: number }[] {
  const by = new Map<string, { v: number[]; n: number }>();
  for (const { name, v } of vectors) {
    const c = by.get(name) ?? { v: new Array<number>(v.length).fill(0), n: 0 };
    for (let i = 0; i < v.length; i++) c.v[i] += v[i];
    c.n++; by.set(name, c);
  }
  return [...by].map(([name, c]) => { const l = Math.hypot(...c.v) || 1; return { name, n: c.n, v: c.v.map((x) => x / l) }; });
}
/**
 * One head → one name, or none. After Re:Cognize (Baranwal, Kataria, Rawat, Vyas, MIT, https://github.com/eternal-f1ame/Re-Cognize),
 * whose « Vouch » rule is: one running average per character, that grows only with panels something OTHER than the
 * likeness vouches for. Here the user's own naming does: what Forge recognises never feeds the gallery. Measured on
 * 85 heads of a Marvel issue: letting it grow by itself lowers the right answers (54 → 51 %), a second, third and
 * fourth panel named by hand raise them (53 → 65 → 69 → 72 %). One panel named: only near-certain heads are taken.
 */
export function headMatch(sims: number[], named: number[]): number {
  const order = sims.map((v, k) => [v, k] as const).sort((a, b) => b[0] - a[0]), [best, k] = order[0] ?? [0, -1];
  if (k < 0) return -1;
  const alone = named[k] < 2;
  return best >= (alone ? 0.88 : 0.84) && best - (order[1]?.[0] ?? 0.8) >= (alone ? 0.03 : 0.04) ? k : -1;
}

/** the names to add: on the heads where they are known, else on square windows of the panel */
export async function recognizeCast(p: Project, step?: (i: number, n: number) => Promise<void>): Promise<CastMatch[]> {
  const refs = p.cast ?? [];
  if (!refs.length) return [];
  const { embedImages, dot } = await import('./clip');
  const pageOf = (id: string) => p.pages.find((x) => x.id === id);
  const cut = (pageId: string, rs: Rect[]) => Promise.all(rs.map((r) => { const pg = pageOf(pageId), a = pg && getImage(pg.mediaId); return a ? crop(a.img, r) : null; })).then((l) => l.filter(Boolean) as Blob[]);
  const see = async (b: Blob[]) => (b.length ? await embedImages(b) as unknown as number[][] : []);
  const heads = (pageId: string, r: Rect, max?: number) => { const pg = pageOf(pageId); return pg ? headsIn(r, pg.faces, max).map((f) => headBox(f, pg.width, pg.height)) : []; };
  // the biggest head of a named panel is the character
  const known: { name: string; v: number[] }[] = [];
  for (const c of refs) for (const v of await see(await cut(c.pageId, heads(c.pageId, c.rect, 1)))) known.push({ name: c.name, v });
  const cast = castAverage(known), wins: (number[][] | null)[] = refs.map(() => null);
  const shots = p.shots.filter((s) => s.pageId && !s.diagram && !refs.some((c) => c.pageId === s.pageId && Math.abs(c.rect.x - s.rect.x) < 4 && Math.abs(c.rect.y - s.rect.y) < 4));
  const out: CastMatch[] = [], rest: typeof shots = [], sims: number[][] = [];
  // on heads only when every character has one on file: a masked hero without any must not be read as another
  const byHead = cast.length === new Set(refs.map((c) => c.name)).size;
  for (let i = 0; i < shots.length; i++) {
    const s = shots[i], own = byHead ? heads(s.pageId!, s.rect) : [];
    if (own.length) {
      for (const v of await see(await cut(s.pageId!, own))) {
        const row = cast.map((c) => dot(c.v, v)), k = headMatch(row, cast.map((c) => c.n));
        if (k < 0 || s.chars?.some((c) => c.toLowerCase() === cast[k].name.toLowerCase()) || out.some((o) => o.shotId === s.id && o.name === cast[k].name)) continue;
        out.push({ shotId: s.id, name: cast[k].name, sim: +row[k].toFixed(3) });
      }
    } else {
      for (const [k, c] of refs.entries()) wins[k] ??= await see(await cut(c.pageId, squaresOf(c.rect)));
      const v = await see(await cut(s.pageId!, squaresOf(s.rect)));
      rest.push(s);
      sims.push(wins.map((rw) => { let m = 0; for (const x of rw!) for (const y of v) m = Math.max(m, dot(x, y)); return m; }));
    }
    if (i % 4 === 3) await step?.(i + 1, shots.length);
  }
  return [...out, ...castMatches(sims, refs.map((c) => c.name), rest.map((s) => s.id), rest.map((s) => s.chars ?? []))];
}
