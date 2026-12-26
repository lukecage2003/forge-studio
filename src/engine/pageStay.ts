/**
 * The voice goes on and the picture must too: a page held for long gives way to another one, on a sentence whose
 * match is not sure. The longer the page has stayed, the surer a sentence must be to stay on it. Pure and deterministic.
 *
 * But a page that still has a panel to show is not left: the picture moves on inside it, and stays on what is told.
 * Measured on what four narrations finally show (197 ideas, two comics, answers written by hand): 141 right when a long
 * page was always left, 155 with this, the panel chosen by what it answers, and the pages jumped over. Better on each of the four.
 */
import type { Fit } from './storyMatch';
import type { Assignment } from './understand';

type PageOf = (id: string) => string | null | undefined;

/** seconds the picture may stay on one page before an unsure sentence turns it */
export const PAGE_STAY = 7;
/**
 * `panel`: each panel is shown alone, the page itself is never on screen (« Case par case »): what must not last is the
 * same panel, `panel` seconds of it so far in a row. Measured on five narrations: 187 right of 239 when a page is left as
 * usual, 192 with this, none of the five worse. (Never leaving gives 193, but one picture then stays up to 17 s.)
 */
export const CUT_OUT_STAY = 20, CUT_OUT_PANEL = 9;
export const outstayed = (stay: number, conf: number, panel?: number) => (panel !== undefined && panel > CUT_OUT_PANEL && conf < 0.8)
  || ((panel === undefined || stay > CUT_OUT_STAY) && ((stay > PAGE_STAY && conf < 0.6) || (stay > PAGE_STAY * 1.5 && conf < 0.8)));
/** nothing new left on this page: every other panel of it was already on screen */
export const allSeen = (now: string, order: string[], pageOf: PageOf, used: Set<string>) => !order.some((id) => id !== now && !used.has(id) && pageOf(id) === pageOf(now));

/** how much less a panel not seen yet may answer and still take the place of the one already shown (on the scale of the match) */
export const NEW_FOR = 0.5;
/** seconds one panel may stay in a row before another one of its page is wanted, even seen, and how much less that one may answer */
export const IN_A_ROW = 5, SEEN_FOR = 3;

/**
 * the panel asked for was already shown: another one of the same page, not seen yet, the one that answers the sentence
 * best (a panel far away on the page a little less), as long as it answers nearly as well: shown again after a while, the
 * right picture is worth more than a new one beside the point (eleven minutes of voice over 25 pages: 135 ideas right of
 * 225 when it always gave way, 145 with this). Just on screen and too long already, it gives way to a seen one too.
 * Without the models, the nearest, forward first.
 */
export function sameMoment(i: number, now: string, order: string[], pageOf: PageOf, free: (id: string) => boolean, fit?: Fit, row?: { secs: number; last: string[] }): string | null {
  const at = order.indexOf(now), rates = fit?.all[i], of = (id: string) => rates![fit!.ids.indexOf(id)];
  const rate = (id: string) => { const k = order.indexOf(id), far = Math.abs(k - at); return rates ? of(id) - 0.2 * far : -far + (k > at ? 0.5 : 0); };
  const best = (ok: (id: string) => boolean) => order.reduce<string | null>((b, id) => (id !== now && pageOf(id) === pageOf(now) && ok(id) && (b === null || rate(id) > rate(b)) ? id : b), null);
  return best((id) => free(id) && (!rates || of(id) >= of(now) - NEW_FOR))
    ?? (rates && row && row.secs > IN_A_ROW ? best((id) => !row.last.includes(id) && of(id) >= of(now) - SEEN_FOR) : null);
}

/**
 * the panel that takes over from `now` for sentence `i`: a panel of the story not seen yet, between this page and the
 * next sure one; else the matcher's other choices on another page (unseen first, an earlier page only on clear evidence);
 * null when there is none
 */
export function nextPage(i: number, now: string, alts: string[], assign: Assignment[], order: string[], pageOf: PageOf, used: Set<string>, fit?: Fit): string | null {
  const page = pageOf(now), elsewhere = (id: string) => pageOf(id) != null && pageOf(id) !== page;
  const planned = new Set(assign.filter((x) => x.sentence > i).map((x) => x.shotId));
  const fresh = (id: string) => elsewhere(id) && !used.has(id) && !planned.has(id);
  const sure = assign.filter((x) => x.sentence > i && x.shotId && x.conf >= 0.6 && elsewhere(x.shotId)).sort((a, b) => a.sentence - b.sentence)[0];
  const here = order.indexOf(now), to = sure ? order.indexOf(sure.shotId!) : -1;
  // never a page from further on in the story: it would tell what comes next
  const told = alts.filter((id) => to < 0 || order.indexOf(id) < to);
  const best = (to > here ? order.slice(here + 1, to).find(fresh) : undefined) ?? told.find(fresh) ?? told.find(elsewhere) ?? null;
  const row = fit?.all[i];
  // a story goes forward: back to an earlier page only where it shows clearly better what is said
  return best && row && order.indexOf(best) < here && row[fit.ids.indexOf(best)] < row[fit.ids.indexOf(now)] + 1 ? null : best;
}

/** the panels of the pages between `before` and `now` that were never shown and that no later sentence asks for */
function between(i: number, now: string, before: string | null, assign: Assignment[], order: string[], pageOf: PageOf, used: Set<string>): string[] {
  const from = before ? order.indexOf(before) : -1, to = order.indexOf(now), a = before && pageOf(before), b = pageOf(now);
  if (from < 0 || to <= from || a == null || a === b) return [];
  const planned = new Set(assign.filter((x) => x.sentence > i && x.shotId).map((x) => pageOf(x.shotId!))), shown = new Set([...used].map(pageOf));
  return order.slice(from + 1, to).filter((id) => { const p = pageOf(id); return p != null && p !== a && p !== b && !planned.has(p) && !shown.has(p); });
}

/**
 * THE PAGE JUMPED OVER, SEEN IN ITS DRAWINGS — an unsure idea goes from one page to a later one, and a panel of the pages
 * between the two, never shown, draws what is said clearly better than the panel chosen: it takes the idea.
 */
export function drawnBetween(i: number, now: string, before: string | null, conf: number, assign: Assignment[], order: string[], pageOf: PageOf, used: Set<string>, fit?: Fit): string | null {
  const row = fit?.drawn?.[i];
  if (!row || conf >= 0.6) return null;
  const rate = (id: string) => row[fit!.ids.indexOf(id)];
  const best = between(i, now, before, assign, order, pageOf, used).reduce<string | null>((b, id) => (b === null || rate(id) > rate(b) ? id : b), null);
  return best && rate(best) >= 1 && rate(best) - rate(now) >= 0.5 ? best : null;
}

/**
 * THE PAGE JUMPED OVER — the story goes from one page to a later one and settles there, but a page between the two was
 * never shown: the first idea, when its match is not sure, belongs to it (what it draws happens between what was told and
 * what comes). `stays`: seconds the next sentences spend on the new page. Measured on two narrations of one issue: it
 * changes one sentence in each, « the planet explodes », and gives it the page of the explosion.
 * Returns the biggest panel of the last such page.
 */
export function jumpedPage(i: number, now: string, before: string | null, stays: number, conf: number, assign: Assignment[], order: string[], pageOf: PageOf, size: (id: string) => number, used: Set<string>): string | null {
  if (!before || conf >= 0.6 || stays <= PAGE_STAY) return null;
  const jumped = between(i, now, before, assign, order, pageOf, used);
  const last = jumped.length ? pageOf(jumped[jumped.length - 1]) : null;
  return jumped.filter((id) => pageOf(id) === last).sort((x, y) => size(y) - size(x))[0] ?? null;
}
