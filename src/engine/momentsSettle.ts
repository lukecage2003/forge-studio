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
import { closePauses, openPause, pauseOf } from './pauses';
import { withMoments } from './staging';
import { layoutShots } from './timeline';
import { analyseVoices, voiceLevel } from './voiceClean';

/** the whole word between the two sides of the frame, not some of its letters */
export const wordShown = (cx: number, w: number, view: { x: number; w: number }): boolean => cx - w / 2 >= view.x - view.w * 0.02 && cx + w / 2 <= view.x + view.w * 1.02;

/** would the moment of this shot be seen? its layers are ready */
export function playable(p: Project, s: Shot): boolean {
  const m = s.stage?.moment, L = m?.kind && s.relief ? layersFor(p, s) : null, f = L && figureIn(L);
  if (!m || !f || !s.relief) return false;
  const { w: W, h: H } = FORMATS[p.format], r = s.relief.rect, d = Math.max(0.1, s.duration), at = (t: number) => cardAt(p, s, Math.min(1, Math.max(0, t / d)), W, H);
  const kept = keptBy(p.pages.find((g) => g.id === s.pageId), f, r);
  if (m.kind === 'sort') return [(m.at ?? 0) + 0.45, d - 0.1].every((t) => { const { view, card } = at(t); return leapOf(card, r, view, f, kept).out >= LEAP_OUT; });
  // a shape that is recognised, and light left around it; a figure that stands on the ground of its panel
  if (m.kind === 'ombre') return f.box.h > 0.34 && f.box.w > 0.14 && f.box.w < 0.86;
  if (m.kind === 'popup') return f.box.y + f.box.h > 0.93 && f.box.h > 0.36 && f.box.w < 0.82;
  if (m.kind === 'trainee') return f.box.w < 0.72 && f.box.h > 0.3;
  // the whole word, not one letter of it
  if (m.kind === 'bruit') return f.box.w > 0.6 && f.box.h > 0.4;
  const x = document.createElement('canvas').getContext('2d')!, solid = m.kind === 'mot3d', { view, card } = at((m.at ?? 0) + 0.4), text = (m.text ?? '').toUpperCase(), box = wordBox(x, text, view, solid);
  const y = wordPlace(f, r, card, box.w, box.h, kept, solid ? 0 : 0.03, text.length, view.y + box.h * 0.12);
  if (y === null) return false;
  // the camera that goes down would leave it above the frame before the end, the one that travels would cut its letters
  const cx = card.x + card.w / 2;
  return y >= at(d - 0.15).view.y && [m.at ?? 0, d - 0.15].every((t) => wordShown(cx, box.w, at(t).view));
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

/**
 * The silences opened for « Tu l'as vu ? » and « Qui gagne ? » are placed from the words, whose times are right to a
 * tenth of a second. Here the voice itself is listened to: each silence goes to its quietest instant around, so that no
 * end of a word is cut; where the voice never really stops, an automatic one is closed and its shot goes back to its panel.
 */
export async function settlePauses(p: Project): Promise<Project> {
  const ids = p.shots.filter((s) => pauseOf(s)).map((s) => s.id);
  if (!ids.length) return p;
  await analyseVoices(p);
  let x = p;
  for (const id of ids) {
    const was = x.shots.find((s) => s.id === id)!, q = pauseOf(was)!, own = !!(was.stage?.moment?.pause ? was.stage.moment.own : was.stage?.mix?.own), flat = closePauses(x, (s) => s.id === id), ts = layoutShots(flat).find((t) => t.shot.id === id)!, level = voiceLevel(flat);
    const t = quietAt(level, ts.start + q.at, ts.start + 0.25, ts.end - 0.001);
    if (t === undefined) continue; // no sound to listen to
    if (t === null && !own) { const { calm } = await import('./moments'), { alone } = await import('./mix'); x = { ...flat, shots: flat.shots.map((s) => (s.id === id ? (s.stage?.mix ? alone(s) : calm(s)) : s)) }; continue; }
    // asked for by hand: the detail is shown all the same, while the voice goes on
    if (t === null) { x = flat; continue; }
    if (Math.abs(t - ts.start - q.at) < 0.006) continue;
    const at = +(t - ts.start).toFixed(3); x = openPause(flat, id, at, q.d);
    x = { ...x, shots: x.shots.map((s) => (s.id === id && s.stage?.moment?.kind === 'loupe' ? { ...s, stage: { ...s.stage, moment: { ...s.stage.moment, at } } } : s)) };
  }
  return x;
}
/** the quietest instant around `t`, in seconds; null when the voice goes on there, undefined when it was never measured */
export function quietAt(level: (t: number) => number, t: number, from: number, to: number): number | null | undefined {
  // what the voice is worth here: the louder half of the two seconds around
  const around: number[] = []; for (let k = -100; k <= 100; k++) around.push(level(t + k / 100));
  const heard = around.filter((v) => v > -90).sort((a, b) => b - a);
  if (heard.length < 20) return undefined;
  const voice = heard[heard.length >> 2];
  let best: number | null = null, low = Infinity;
  for (let k = -20; k <= 20; k++) {
    const u = t + k / 100; if (u < from || u > to) continue;
    // three hundredths of a second in a row, not the closing of a « p »
    const v = Math.max(level(u - 0.01), level(u), level(u + 0.01)) + Math.abs(k) * 0.3;
    if (v < low) { low = v; best = u; }
  }
  return best !== null && low < voice - 18 ? +Math.min(best, to).toFixed(3) : null;
}
/** is there somebody to cut out in this panel? the figure is made ready on the way */
export async function cutOut(p: Project, id: string): Promise<boolean> {
  const s = p.shots.find((q) => q.id === id), pg = p.pages.find((g) => g.id === s?.pageId); if (!s || !pg) return true;
  await ensureMedia(pg.mediaId, 'image').catch(() => null); await ensureLayers(p, s);
  const L = layersFor(p, s); return !!L && !!figureIn(L);
}
