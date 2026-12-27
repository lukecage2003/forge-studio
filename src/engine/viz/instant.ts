import type { Diagram } from '../../types';
import { clamp } from '../../lib/util';

/**
 * THE INSTANT of a filmed scene — when the worlds touch, the sun bursts, the passage opens. Numbers only (no canvas):
 * the drawing (./space) and its sound (engine/soundStage) read the same one, so the blow is heard when it is seen.
 */
export type SkyEvent = 'trounoir' | 'soleil' | 'lune' | 'portail' | 'ville' | 'collision';
/** where it falls in the scene when the voice gave no moment: late enough for what comes before to be seen */
const SHARE: Partial<Record<SkyEvent, number>> = { soleil: 0.55, lune: 0.4, portail: 0.22, ville: 0.35 };

export function instantOf(d: Pick<Diagram, 'states' | 'comp'>, dur: number): number {
  const states = d.states ?? [];
  if (d.comp === 'collision') {
    // a world lit on its own: the other one burns away then. Otherwise the two touch
    const lit = states.find((s) => s.focus != null), said = states.find((s) => s.focus == null)?.at;
    return lit ? lit.at : said != null ? clamp(said, 0.5, Math.max(0.5, dur - 0.4)) : Math.max(0.7, dur - Math.min(1.3, dur * 0.34));
  }
  const said = states.find((s) => s.at > 0)?.at, share = SHARE[d.comp as SkyEvent];
  return share == null ? 0 : said != null ? clamp(said, 0.2, Math.max(0.2, dur - 0.6)) : dur * share;
}
/** how long the town takes to go dark, quarter after quarter */
export const darkFor = (dur: number, at: number) => Math.max(1.2, Math.min(3.2, dur - at - 0.4));
/** the event a scene films, or null. Two worlds are only filmed in the « cinema » look, the others in every look */
export const skyEvent = (d: Diagram | undefined): SkyEvent | null => {
  if (d?.kind !== 'stars' || !d.visual) return null;
  return d.comp === 'collision' ? (d.visual === 'cinema' ? 'collision' : null) : d.comp === 'trounoir' || (d.comp ?? '') in SHARE ? (d.comp as SkyEvent) : null;
};
