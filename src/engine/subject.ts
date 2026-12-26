/**
 * WHAT KIND OF VIDEO IT IS — a story told, a hard idea explained, a theory argued, a character's portrait.
 *
 * The same staging does not suit them all: a story may rush and strike, an explanation needs the picture to stay
 * while the idea is understood. Read in the voice (or the script), never asked. It leans the staging (pace, moves,
 * strong moments), and whether the figures and dates said become diagrams. Pure and
 * deterministic; the user's own choice (`project.subject`) always wins.
 */
import type { Project } from '../types';
import type { AngleId } from './angle';
import type { Treat } from './staging';
import { narration } from './narration';

export type SubjectId = 'recit' | 'explication' | 'theorie' | 'portrait';
export interface Subject {
  label: string; hint: string;
  /** against the staging's own: time on each idea, distance of the camera, time between two strong moments, shake */
  hold: number; push: number; calm: number; shake: number;
  likes: Partial<Record<Treat, number>>;
  /** angles it calls for (+) or refuses (-) */
  angles: Partial<Record<AngleId, number>>;
  /** what the voice says that becomes a diagram in the direct edit (engine/scriptIntel): dates in a timeline, figures as bars */
  visuals: ('chronologie' | 'echelle')[];
}
export const SUBJECTS: Record<SubjectId, Subject> = {
  recit: { label: 'Histoire racontée', hint: 'Suspense, action, chocs : la caméra suit l’intrigue', hold: 1, push: 1, calm: 1, shake: 1, likes: {}, angles: {}, visuals: [] },
  explication: { label: 'Concept expliqué', hint: 'L’image reste le temps de comprendre, dates et chiffres en schémas', hold: 1.3, push: 0.75, calm: 1.8, shake: 0.4, likes: { page: 0.5, card: 0.5, open: 0.4, stack: 0.3 }, angles: { chronique: 0.5, revelation: 0.35, tempete: -2, duel: -0.2 }, visuals: ['chronologie', 'echelle'] },
  theorie: { label: 'Théorie, débat', hint: 'Preuves face à face, puis la conclusion en grand', hold: 1.1, push: 0.9, calm: 1.3, shake: 0.6, likes: { split: 0.5, open: 0.4, page: 0.2 }, angles: { duel: 0.35, revelation: 0.3, tempete: -0.6 }, visuals: ['echelle'] },
  portrait: { label: 'Portrait de personnage', hint: 'Près des visages, gestes et regards tenus', hold: 1.15, push: 0.9, calm: 1.4, shake: 0.6, likes: { push: 0.4, tilt: 0.3, card: 0.2 }, angles: { intime: 0.5, chronique: 0.2, tempete: -0.5 }, visuals: ['chronologie'] },
};
export const SUBJECT_IDS = Object.keys(SUBJECTS) as SubjectId[];
export const isSubjectId = (v: unknown): v is SubjectId => typeof v === 'string' && Object.prototype.hasOwnProperty.call(SUBJECTS, v);

const plain = (t: string) => ` ${t.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/œ/g, 'oe').replace(/[’']/g, ' ').replace(/[^a-z0-9 ]+/g, ' ').replace(/\s+/g, ' ')} `;
/* French first, English for the copies in the other language; each sentence counts once per kind */
const SAYS: Record<Exclude<SubjectId, 'recit'>, RegExp> = {
  explication: / (c est a dire|autrement dit|signifie\w*|definition|concept\w*|principe\w*|fonctionn\w*|comment (ca|cela)|en gros|concretement|par exemple|pour comprendre|comprendre|compren\w*|explique\w*|expliqu\w*|theoreme|dimension\w*|notion\w*|mecanisme\w*|loi (de|du|des)|physique|quantique\w*|scientifique\w*|equivaut|correspond\w*|resulte\w*|consequence\w*|imagine[zs]? (un|une|que|deux)|prend(s|re|ons|ez) l exemple|means?|works?|concept|principle|for example|in other words|explain\w*|understand|dimensions?) /,
  theorie: / (theorie\w*|hypothese\w*|preuve\w*|prouve\w*|indice\w*|et si|selon moi|a mon avis|je pense que|probablement|peut etre|argument\w*|en realite|contrairement|au contraire|d un cote|de l autre|plus fort que|plus puissant|qui gagne\w*|coherent\w*|theory|theories|evidence|proof|clues?|what if|i think|probably|stronger than|who wins) /,
  portrait: / (il est ne|elle est nee|enfance|orphelin\w*|son pere|sa mere|sa famille|son fils|sa fille|personnalite|caractere|il devient|elle devient|il s appelle|elle s appelle|de son vrai nom|ses pouvoirs|son pouvoir|ses origines|son origine|sa vie|il a grandi|elle a grandi|was born|his father|her father|his mother|her mother|childhood|his powers?|her powers?|origins?|grew up|real name) /,
};
const ACTION = / (soudain|alors|puis|explos\w*|attaqu\w*|meur\w*|tue\w*|detrui\w*|surgi\w*|appara\w*|decouvr\w*|suddenly|then|attack\w*|dies?|kills?|destroy\w*|appears?) /;

/** share of the sentences that speak each way */
export function subjectScores(p: Project): Record<SubjectId, number> {
  const list = narration(p).sentences.map((s) => plain(s.words.map((w) => w.w).join(' '))), n = Math.max(1, list.length);
  const share = (r: RegExp) => list.filter((t) => r.test(t)).length / n;
  return { recit: 0.16 + 0.5 * share(ACTION), explication: share(SAYS.explication), theorie: share(SAYS.theorie), portrait: share(SAYS.portrait) };
}
/** what this video is, the user's choice first; a story when nothing says otherwise */
export function subjectOf(p: Project): SubjectId {
  if (isSubjectId(p.subject)) return p.subject;
  const s = subjectScores(p);
  return SUBJECT_IDS.reduce((a, k) => (s[k] > s[a] + 1e-9 ? k : a), 'recit' as SubjectId);
}
interface Staged { likes: Partial<Record<Treat, number>>; min: number; max: number; push: number; hitEvery: number; shake: number; dark: boolean; epic: number }
/** a staging leaning towards its subject; untouched for a story */
export function suited<V extends Staged>(v: V, id: SubjectId): V {
  if (id === 'recit') return v;
  const s = SUBJECTS[id], likes = { ...v.likes };
  for (const [t, n] of Object.entries(s.likes) as [Treat, number][]) likes[t] = (likes[t] ?? 0) + n;
  return { ...v, likes, min: v.min * s.hold, max: v.max * s.hold, push: v.push * s.push, hitEvery: v.hitEvery * s.calm, shake: v.shake * s.shake, dark: v.dark && id !== 'explication', epic: id === 'explication' ? Math.min(1, v.epic) : v.epic };
}
