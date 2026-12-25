/**
 * The voice goes on and the picture must too: a page held for long gives way to another one, on a sentence whose
 * match is not sure. The longer the page has stayed, the surer a sentence must be to stay on it. Pure and deterministic.
 */
import type { Assignment } from './understand';

/** seconds the picture may stay on one page before an unsure sentence turns it */
export const PAGE_STAY = 7;
export const outstayed = (stay: number, conf: number) => (stay > PAGE_STAY && conf < 0.6) || (stay > PAGE_STAY * 1.5 && conf < 0.8);

/**
 * the panel that takes over from `now` for sentence `i`: a panel of the story not seen yet, between this page and the
 * next sure one; else the matcher's other choices on another page (unseen first); null when there is none
 */
export function nextPage(i: number, now: string, alts: string[], assign: Assignment[], order: string[], pageOf: (id: string) => string | null | undefined, used: Set<string>): string | null {
  const page = pageOf(now), elsewhere = (id: string) => pageOf(id) != null && pageOf(id) !== page;
  const planned = new Set(assign.filter((x) => x.sentence > i).map((x) => x.shotId));
  const fresh = (id: string) => elsewhere(id) && !used.has(id) && !planned.has(id);
  const sure = assign.filter((x) => x.sentence > i && x.shotId && x.conf >= 0.6 && elsewhere(x.shotId)).sort((a, b) => a.sentence - b.sentence)[0];
  const here = order.indexOf(now), to = sure ? order.indexOf(sure.shotId!) : -1;
  // never a page from further on in the story: it would tell what comes next
  const told = alts.filter((id) => to < 0 || order.indexOf(id) < to);
  return (to > here ? order.slice(here + 1, to).find(fresh) : undefined) ?? told.find(fresh) ?? told.find(elsewhere) ?? null;
}
