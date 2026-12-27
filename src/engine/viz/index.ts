import { DIAGRAM_3D, type Diagram, type Shot } from '../../types';
import { background, finish, makeScene, sourceNote, title, type Box, type Ctx, type Picture, type TextLog } from './kit';
import { chooseComposition, COMPOSITIONS } from './scenes';
import { resolveVisual } from './tokens';
import { ensureGeo, geoNow } from './geo';
import { earthReady, loadEarth } from '../planet';

/** entry point of the visual systems: loading, drawing, and the check of a scene */
export { VISUALS, VISUAL_IDS, visualFor, resolveVisual } from './tokens';
export { COMPOSITIONS, chooseComposition } from './scenes';
export { findPlace } from './geo';
export { checkScene, type SceneCheck, type SceneIssue } from './check';

export const drawsVisual = (d: Diagram) => !!d.visual && !DIAGRAM_3D.includes(d.kind) && !!COMPOSITIONS[d.kind];

let fonts: Promise<void> | null = null;
let ready = false;
/** scenes that draw the real coastlines */
const needsGeo = (d: Diagram) => d.kind === 'world' || (d.kind === 'stars' && (d.comp === 'collision' || ['lune', 'portail'].includes(d.comp ?? '') || d.items.some((x) => /^(terre|earth)/i.test(x.label))));
export const vizReady = (d: Diagram) => ready && (!needsGeo(d) || (!!geoNow() && earthReady()));
/** fonts of the visual systems, and the geography when a scene needs it */
export async function ensureViz(shots: Shot[]): Promise<boolean> {
  const ds = shots.map((s) => s.diagram).filter((d): d is Diagram => !!d && drawsVisual(d));
  if (!ds.length) return false;
  fonts ??= (async () => {
    await import('./fonts');
    await Promise.all(['400 40px "Newsreader Variable"', '600 40px "Newsreader Variable"', 'italic 400 40px "Newsreader Variable"', '500 40px "IBM Plex Mono"', '700 40px "IBM Plex Mono"', '700 40px "Comic Neue"', '500 40px "Inter Variable"', '40px Anton'].map((f) => document.fonts.load(f, 'aéœ0'))).catch(() => {});
  })();
  const [, geo] = await Promise.all([fonts, ds.some(needsGeo) ? ensureGeo() : true, ds.some(needsGeo) ? loadEarth() : null]);
  ready = true;
  return !!geo;
}

export function drawVisual(ctx: Ctx, W: number, H: number, d: Diagram, local: number, dur: number, picture: Picture, opt: { subtitles?: boolean; log?: TextLog[] } = {}) {
  const v = resolveVisual(d.visual!, d.style), S = makeScene(ctx, W, H, v, d, local, dur, picture, opt), list = COMPOSITIONS[d.kind]!;
  const comp = list.find((c) => c.id === d.comp) ?? list.find((c) => c.id === chooseComposition(d, S.vertical).id) ?? list[0];
  ctx.save();
  background(S);
  ctx.save();
  const z = 1 + v.motion.push * 0.6 * (local / Math.max(0.1, dur));
  ctx.translate(W / 2, H / 2); ctx.scale(z, z); ctx.translate(-W / 2, -H / 2);
  let A: Box = S.area;
  if (!comp.full) A = title(S);
  if (d.items.length) comp.draw(S, A);
  ctx.restore();
  finish(S, !!comp.full && !(v.id === 'cinema' && comp.id === 'collision'));
  if (comp.full && d.kind !== 'quote') title(S, true);
  sourceNote(S);
  ctx.restore();
}

