/**
 * WHEN THE CAMERA TRAVELS OVER THE PAGE — « Case seule » alternated with the page, by the story.
 *
 * The rule is the panel alone (engine/alone). The page appears only where it tells something:
 *  - 'travel': one action, thought or exchange going on in the next panel → the camera slides to it;
 *  - 'reveal': a new place or a new part of the story → the whole page, then the dive into the panel.
 * A strong moment (revelation, shock word, impact, quoted balloon) is always the panel alone. The moments are
 * scored from the narration and the editorial sequences, the best ones win, with room between them: a page move
 * is worth something because the shots around it are still. Deterministic; every choice says why.
 */
import type { Project, Rect, Shot } from '../types';
import { layoutShots } from './timeline';
import { withPanelsAlone } from './alone';
import { DARK, untouched, withPageReveal } from './pro';

const plain = (t: string) => ` ${t.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/œ/g, 'oe').replace(/[’']/g, ' ').replace(/[^a-z0-9 ]+/g, ' ').replace(/\s+/g, ' ')} `;
/** the sentence carries on what was just seen */
const LINK = / (puis|ensuite|alors|soudain|aussitot|pendant que|en meme temps|juste apres|face a|repond|replique|contre|poursuit|then|next|suddenly|meanwhile|while|right after|against|answers|replies|chases) /;
/** something moves: a gesture, a fight, a flight */
const ACTION = / (attaqu|frapp|recul|avanc|bondi|saut|fonc|fui|enfui|cour[tsi]|lanc|tire |explos|detrui|affront|combat|poursui|tomb|surgi|charge|attack|str(ike|uck)|hits? |runs? |jump|throw|fight|fought|falls? |fell |chas(e|ing)|escap|rush)/;
/** the voice points at a picture: the camera goes there */
const LOOK = / (regarde|regardez|observe|observez|remarque bien|cette case|la case|ici on voit|look|watch|notice|this panel|see here) /;
/** a feeling, or a question to the viewer: the face alone, nothing moves around it */
const STILL = / (peur|terreur|larmes?|pleure|hurle|seul au monde|afraid|fear|tears?|cries|screams?) /;
/** the sentence sets a place, a time, a scale */
const PLACE = / (pendant ce temps|ailleurs|au debut|tout commence|tout le monde|partout|monde|ville|planete|terre|univers|galaxie|royaume|bataille|guerre|armee|arrive|annees|jour|nuit|everywhere|elsewhere|at first|it all starts|everyone|world|city|planet|earth|universe|galaxy|kingdom|battle|war|army|arrives|years|day|night) /;
/** the story moves elsewhere: said in so many words */
const ELSEWHERE = / (pendant ce temps|ailleurs|au meme moment|tout commence|meanwhile|elsewhere|at the same time|it all starts) /;
const TRAVEL: Record<string, number> = { confrontation: 3, comparaison: 3, demonstration: 2, explication: 2, contexte: 2, personnage: 1, introduction: 1, conclusion: 1 };
const REVEAL: Record<string, number> = { contexte: 3, introduction: 2, confrontation: 1, explication: 1, demonstration: 1, personnage: 1, conclusion: 1, comparaison: 0 };
/** below this, the page would be shown for nothing */
const WORTH = 3;
/** after this long without one, a page move only needs a fair reason: the eye wants air */
const LONG_STILL = 12, FAIR = 2;
/** seconds between two page moves, and between two whole pages */
export const APART = 5, REVEAL_APART = 15;

const why = (s: Shot, w: string) => (s.why?.includes(w) ? s.why : `${s.why ? s.why + ' · ' : ''}${w}`);
const same = (a: Rect, b: Rect) => Math.abs(a.x - b.x) < 6 && Math.abs(a.y - b.y) < 6 && Math.abs(a.w - b.w) < 6 && Math.abs(a.h - b.h) < 6;
const typeAt = (p: Project, t: number) => (p.direction?.sequences ?? []).filter((q) => q.start <= t + 0.05).at(-1)?.type ?? 'explication';

/** side by side, or one under the other, further on in the reading: the eye would go there by itself */
export function followsOnPage(a: Rect, b: Rect, page: { width: number; height: number }, rtl = false): boolean {
  if (same(a, b)) return false;
  const ox = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x), oy = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y);
  // one inside the other (a close-up): no trip to make
  if (ox > 0 && oy > 0 && ox * oy > 0.3 * Math.min(a.w * a.h, b.w * b.h)) return false;
  const side = oy > 0.3 * Math.min(a.h, b.h) && -ox < page.width * 0.08 && (rtl ? b.x < a.x : b.x > a.x);
  const below = ox > 0.2 * Math.min(a.w, b.w) && -oy < page.height * 0.06 && b.y > a.y;
  return side || below;
}

/** the moments that hold the panel alone, whatever the story around */
function strong(p: Project, s: Shot, a: number, b: number, type: string): boolean {
  const text = s.match?.sentence ?? '';
  return type === 'revelation' || s.sfx === 'impact' || s.shake >= 0.6 || DARK.test(text) || STILL.test(plain(text)) || /\?\s*$/.test(text)
    || (p.fx ?? []).some((f) => ['punch', 'duo', 'spot'].includes(f.kind) && f.start < b && f.start + f.duration > a);
}
const free = (s: Shot | undefined): s is Shot => !!s?.pageId && !s.diagram && !s.cutout && s.layout === 'full' && untouched(s);

/** the whole page, then the dive: on a page seen for the first time, when the sentence sets a scene */
export function withStoryReveals(p: Project): Project {
  const seen = new Set<string>(), picks: { id: string; at: number; score: number }[] = [];
  for (const [i, ts] of layoutShots(p).entries()) {
    const s = ts.shot, fresh = !!s.pageId && !seen.has(s.pageId);
    if (s.pageId) seen.add(s.pageId);
    if (!fresh || i === 0 || !free(s) || s.inPage) continue;
    const type = typeAt(p, ts.start);
    const text = plain(s.match?.sentence ?? ''), elsewhere = ELSEWHERE.test(text);
    if (!elsewhere && strong(p, s, ts.start, ts.end, type)) continue;
    const score = (REVEAL[type] ?? 1) + (PLACE.test(text) ? 2 : 0) + (elsewhere ? 3 : 0);
    if (score >= WORTH) picks.push({ id: s.id, at: ts.start, score });
  }
  const kept: typeof picks = [];
  for (const q of picks.sort((a, b) => b.score - a.score || a.at - b.at)) if (kept.every((k) => Math.abs(k.at - q.at) >= REVEAL_APART)) kept.push(q);
  return kept.length ? withPageReveal(p, 0, new Set(kept.map((q) => q.id))) : p;
}

/** no automatic panel pasted over a page move: the page already shows the other place (the user's own overlays stay) */
function clearMoves(p: Project): Project {
  const moves = layoutShots(p).filter((t) => t.shot.inPage);
  const kept = (p.overlays ?? []).filter((o) => !(o.auto && moves.some((t) => t.start < o.start + o.duration && o.start < t.end)));
  return kept.length === (p.overlays ?? []).length ? p : { ...p, overlays: kept };
}

/** the camera slides over the page to the next panel, where the story goes on in it */
export function withStoryTravels(p: Project): Project {
  const timed = layoutShots(p), taken = timed.filter((t) => t.shot.inPage).map((t) => t.start);
  const picks: { i: number; at: number; score: number; reason: string }[] = [];
  for (let i = 1; i < timed.length; i++) {
    const ts = timed[i], s = ts.shot, pv = timed[i - 1].shot;
    if (!free(s) || !free(pv) || s.inPage || pv.inPage || s.pageId !== pv.pageId || ts.start < 2.5 || s.duration < 1.4) continue;
    const pg = p.pages.find((x) => x.id === s.pageId);
    if (!pg || pg.hide?.length || !followsOnPage(pv.rect, s.rect, pg, p.readingOrder === 'rtl')) continue;
    const type = typeAt(p, ts.start);
    if (strong(p, s, ts.start, ts.end, type)) continue;
    const text = s.match?.sentence ?? '', oneSentence = !!text && text === pv.match?.sentence, w = plain(text), link = LINK.test(w), act = ACTION.test(w), look = LOOK.test(w);
    const score = (TRAVEL[type] ?? 1) + (oneSentence ? 2 : 0) + (link ? 2 : 0) + (look ? 2 : 0) + (act ? 1 : 0);
    if (score < FAIR) continue;
    const reason = type === 'confrontation' ? 'la caméra passe d’un adversaire à l’autre' : type === 'comparaison' ? 'la caméra va d’une case à l’autre pour comparer' : look ? 'la voix montre cette case : la caméra y va' : oneSentence ? 'la même phrase continue dans la case suivante : la caméra y glisse' : link || act ? 'la suite de l’action est dans la case d’à côté : la caméra y glisse' : 'le récit suit la page : la caméra y glisse, après plusieurs cases seules';
    picks.push({ i, at: ts.start, score, reason });
  }
  const chosen = new Map<string, string>();
  for (const q of picks.sort((a, b) => b.score - a.score || a.at - b.at)) {
    if (taken.some((t) => Math.abs(t - q.at) < (q.score >= WORTH ? APART : LONG_STILL))) continue;
    taken.push(q.at); chosen.set(timed[q.i].shot.id, q.reason);
  }
  if (!chosen.size) return clearMoves(p);
  return clearMoves({ ...p, shots: p.shots.map((s) => (chosen.has(s.id) ? { ...s, inPage: 'travel' as const, shared: true, path: undefined, transition: 'glide' as const, transitionDur: +Math.min(1, Math.max(0.6, s.duration * 0.4)).toFixed(2), why: why(s, chosen.get(s.id)!) } : s)) });
}

export type FramingMode = 'story' | 'alone' | 'page';
export const framingMode = (p: Project): FramingMode => (!p.alone ? 'page' : p.alone === 'always' ? 'alone' : 'story');
/** change how an edit already made is framed */
export function withFramingMode(p: Project, m: FramingMode): Project {
  if (m === 'page') return { ...p, alone: false };
  const base = withPanelsAlone(p);
  return m === 'alone' ? { ...base, alone: 'always' } : withStoryTravels(withStoryReveals({ ...base, alone: true }));
}
