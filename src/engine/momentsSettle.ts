/**
 * The moments made of a figure are chosen before anything is cut out: here each one is really cut (SAM 2.1, on this
 * computer), measured on the panel, and replaced when it would not be seen: no clear figure, a head too far from the
 * edge to come out, a word that would be hidden. What was set by hand stays as it is.
 */
import { FORMATS } from '../types';
import type { Project, Shot } from '../types';
import { ensureLayers, layersFor } from './layers';
import { ensureMedia } from './media';
import { FIGURE, keptBy, LEAP_OUT, leapOf, wordPlace } from './moments';
import { figureIn, wordBox } from './momentsDraw';
import { cardAt } from './render';
import { withMoments } from './staging';

/** would the moment of this shot be seen? its layers are ready */
export function playable(p: Project, s: Shot): boolean {
  const m = s.stage?.moment, L = m?.kind && s.relief ? layersFor(p, s) : null, f = L && figureIn(L);
  if (!m || !f || !s.relief) return false;
  const { w: W, h: H } = FORMATS[p.format], r = s.relief.rect, d = Math.max(0.1, s.duration), at = (t: number) => cardAt(p, s, Math.min(1, Math.max(0, t / d)), W, H);
  const kept = keptBy(p.pages.find((g) => g.id === s.pageId), f, r);
  if (m.kind === 'sort') return [(m.at ?? 0) + 0.45, d - 0.1].every((t) => { const { view, card } = at(t); return leapOf(card, r, view, f, kept).out >= LEAP_OUT; });
  if (m.kind === 'trainee') return f.box.w < 0.72 && f.box.h > 0.3;
  // the whole word, not one letter of it
  if (m.kind === 'bruit') return f.box.w > 0.6 && f.box.h > 0.4;
  const x = document.createElement('canvas').getContext('2d')!, solid = m.kind === 'mot3d', { view, card } = at((m.at ?? 0) + 0.4), text = (m.text ?? '').toUpperCase(), box = wordBox(x, text, view, solid);
  const y = wordPlace(f, r, card, box.w, box.h, kept, solid ? 0 : 0.03, text.length, view.y + box.h * 0.12);
  // the camera going down would leave it above the frame before the end
  return y !== null && y >= at(d - 0.15).view.y;
}

/** the same project once every automatic moment made of a figure can really be drawn; the one given when nothing changes */
export async function settleMoments(p: Project, step?: (i: number, n: number) => Promise<void>): Promise<Project> {
  const flat = new Set<string>();
  let x = p;
  for (let round = 0; round < 8; round++) {
    const todo = x.shots.filter((s) => s.stage?.moment?.kind && !s.stage.moment.own && FIGURE.has(s.stage.moment.kind) && !flat.has(s.id));
    let lost = 0;
    for (const [i, s] of todo.entries()) {
      await step?.(i, todo.length);
      const pg = x.pages.find((g) => g.id === s.pageId);
      if (pg) await ensureMedia(pg.mediaId, 'image').catch(() => null);
      await ensureLayers(x, s);
      if (!playable(x, s)) { flat.add(s.id); lost++; }
    }
    if (!lost) break;
    x = withMoments(x, flat);
  }
  return x;
}
