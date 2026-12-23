/**
 * THE ANGLE OF A VIDEO (« Parti pris ») — what makes two edits different without hurting either.
 *
 * The staging (engine/staging) already picks a treatment for each idea from its meaning. On its own it has one
 * taste, so two stories told in the same words end up looking alike. The angle leans that taste one way for the
 * whole video: which camera moves it prefers, how it enters a new part, how long it holds an image. The meaning
 * of a sentence always weighs more than the angle. It is chosen from the story, and never the one of the
 * previous video. Pure and deterministic; a project without an angle is staged exactly as before.
 */
import type { Transition } from '../types';
import type { Treat } from './staging';

export type AngleId = 'voyage' | 'intime' | 'revelation' | 'duel' | 'chronique' | 'tempete';
export type Theme = 'shock' | 'reveal' | 'oppose' | 'move' | 'place' | 'look';
interface Angle {
  label: string; hint: string;
  /** added to the taste of the staging */
  likes: Partial<Record<Treat, number>>;
  /** entrances of a new part, in turn */
  enter: Transition[];
  /** how long images are held, and how far the camera goes, against the staging's own */
  pace: number; push: number;
  /** the share of sentences about each theme that calls for this angle */
  story: Partial<Record<Theme, number>>;
}
export const ANGLES: Record<AngleId, Angle> = {
  voyage: { label: 'Voyage', hint: 'La caméra glisse d’une case à l’autre, peu de coupures', likes: { travel: 0.7, push: -0.3 }, enter: ['slide', 'fade', 'crosszoom'], pace: 1.05, push: 1, story: { place: 1.2, move: 0.6 } },
  intime: { label: 'Intime', hint: 'Près des visages, lentes avancées, plans tenus', likes: { push: 0.9, card: 0.4, travel: -0.4, page: -0.8, stack: -0.5 }, enter: ['fade', 'defocus', 'dip'], pace: 1.25, push: 0.8, story: { look: 1.6 } },
  revelation: { label: 'Révélation', hint: 'Part d’un détail et ouvre sur l’ensemble', likes: { open: 0.9, tilt: 0.6, page: -0.3 }, enter: ['defocus', 'iris', 'fade'], pace: 1.1, push: 1, story: { reveal: 1.4 } },
  duel: { label: 'Duel', hint: 'Deux camps face à face, d’un côté puis de l’autre', likes: { split: 0.9, push: 0.3, page: -0.3 }, enter: ['wipe', 'slide', 'fade'], pace: 0.95, push: 1.1, story: { oppose: 0.9 } },
  chronique: { label: 'Chronique', hint: 'La page d’abord, puis la case : comme un dossier qu’on feuillette', likes: { page: 0.9, card: 0.9, open: 0.4, push: -0.6, travel: -0.2 }, enter: ['fade', 'slide', 'dip'], pace: 1.15, push: 0.85, story: { place: 0.9, look: 0.5 } },
  tempete: { label: 'Tempête', hint: 'Plans plus courts, le dessin balayé, la caméra qui fonce', likes: { tilt: 0.7, travel: 0.4, card: -0.6 }, enter: ['crosszoom', 'slide', 'zoom'], pace: 0.8, push: 1.35, story: { shock: 1.2, move: 1 } },
};
export const ANGLE_IDS = Object.keys(ANGLES) as AngleId[];
export const isAngleId = (v: unknown): v is AngleId => typeof v === 'string' && Object.prototype.hasOwnProperty.call(ANGLES, v);

/** how much the angle weighs: enough to win between two fitting moves, less than a sentence that clearly calls for one */
const WEIGHT = 1.6;
/** a staging leaning towards an angle; the very same staging without one */
export function leaning<V extends { likes: Partial<Record<Treat, number>>; enter: Transition[]; min: number; max: number; push: number }>(v: V, id?: string): V {
  if (!isAngleId(id)) return v;
  const a = ANGLES[id], likes = { ...v.likes };
  for (const [t, n] of Object.entries(a.likes) as [Treat, number][]) likes[t] = (likes[t] ?? 0) + n * WEIGHT;
  return { ...v, likes, enter: a.enter, min: v.min * a.pace, max: v.max * a.pace, push: v.push * a.push };
}

/** what using an angle again costs, from the previous video back: never one of the last two */
const WORN = [9, 9, 0.7, 0.35];
/** the angles from the one that suits this story best to the least, the recent ones (latest first) set back; `bias`: what the kind of video calls for (engine/subject) */
export function rankAngles(themes: Record<Theme, number>, recent: AngleId[] = [], bias: Partial<Record<AngleId, number>> = {}): AngleId[] {
  const score = (id: AngleId) => (Object.entries(ANGLES[id].story) as [Theme, number][]).reduce((n, [t, k]) => n + k * (themes[t] ?? 0), bias[id] ?? 0)
    - WORN.reduce((n, w, i) => n + (recent[i] === id ? w : 0), 0);
  const s = new Map(ANGLE_IDS.map((id) => [id, score(id)]));
  return [...ANGLE_IDS].sort((a, b) => s.get(b)! - s.get(a)! || ANGLE_IDS.indexOf(a) - ANGLE_IDS.indexOf(b));
}
