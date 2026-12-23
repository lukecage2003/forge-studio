/**
 * GRAND MOMENTS — a shock wave, sparks or light on the two or three strongest instants of a video, no more: an
 * effect seen every ten seconds is not seen any more. Placed on the word that calls for it (« explose »,
 * « détruite », « brûle », « apparaît »), where the eye already is in the panel. Nothing without such a word.
 */
import { FORMATS, type FxItem, type Project } from '../types';
import { narration } from './narration';
import { layoutShots } from './timeline';
import { fullView } from './render';

type Rule = { re: RegExp; effect: NonNullable<FxItem['effect']>; dur: number; size: number; color?: string; weight: number };
// a ball of fire or a column of smoke laid by itself hides the one the artist drew: those two stay in the effects menu
const PLAN: Rule[] = [
  { re: /^(explo\w*|detona\w*|percut\w*|destroy\w*|aneanti\w*|annihil\w*|pulveris\w*)$/, effect: 'shock', dur: 0.9, size: 0.9, weight: 3 },
  { re: /^(detrui\w*|detruit\w*|effondr\w*|ecras\w*|crash\w*|collapse\w*|ravag\w*)$/, effect: 'debris', dur: 1.6, size: 0.9, weight: 2.2 },
  { re: /^(brul\w*|incendi\w*|flamme\w*|enfer|burn\w*|fire|flames?)$/, effect: 'sparks', dur: 2.6, size: 1, color: '#ff8a3c', weight: 1.8 },
  { re: /^(eclair\w*|foudre|tonnerre|lightning|thunder)$/, effect: 'bolt', dur: 0.6, size: 1, weight: 1.6 },
  // small matter, only for the word itself: « des étincelles », « dans la brume », « les débris »
  { re: /^(etincelle\w*|braises?|sparks?|embers?)$/, effect: 'sparks', dur: 2.6, size: 0.9, weight: 1.5 },
  { re: /^(debris|decombres|gravats|rubble|wreckage|shattered)$/, effect: 'debris', dur: 1.6, size: 0.9, weight: 1.5 },
  { re: /^(brume\w*|brouillard|mist|fog)$/, effect: 'mist', dur: 3.5, size: 0.9, weight: 1.2 },
  { re: /^(univers|galaxie\w*|cosmos|multivers|universe|galaxy|cosmic)$/, effect: 'stardust', dur: 3.5, size: 0.9, weight: 1 },
  { re: /^(dieu|dieux|divin\w*|lumiere|god|gods|light)$/, effect: 'rays', dur: 2.4, size: 0.9, weight: 0.9 },
];
/** « une onde de choc » : the three words, never « un choc » alone */
const WAVE: Rule = { re: /^shockwave$/, effect: 'shock', dur: 0.9, size: 0.8, weight: 2 };
const bare = (w: string) => w.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/^(l|d|qu|j|n|s|c)[’']/, '').replace(/[^a-z0-9]/g, '');

/** `most` at most, one per forty seconds, twelve seconds apart, never two the same in a row */
export function epicMoments(p: Project, most = 3): FxItem[] {
  if (!most) return [];
  const timed = layoutShots(p), total = timed[timed.length - 1]?.end ?? 0, max = Math.min(most, Math.max(1, Math.round(total / 40)));
  const found: (FxItem & { weight: number })[] = [];
  const words = narration(p).sentences.flatMap((s) => s.words), K = words.map((w) => bare(w.w));
  for (const [i, w] of words.entries()) {
    const k = K[i], m = PLAN.find((q) => q.re.test(k)) ?? (WAVE.re.test(k) || (k === 'choc' && K[i - 1] === 'de' && K[i - 2] === 'onde') ? WAVE : undefined), t = timed.find((q) => w.s >= q.start - 0.05 && w.s < q.end);
    // on a drawing only: a diagram, a title or a stack of panels has its own animation
    if (!m || !t?.shot.pageId || t.shot.diagram || t.shot.titleBg || t.shot.cutout) continue;
    const pg = p.pages.find((x) => x.id === t.shot.pageId), f = FORMATS[p.format], r = t.shot.stage?.aim ?? t.shot.rect;
    let x = 0.5, y = 0.48;
    if (pg && t.shot.path?.length) {
      const v = fullView(p, t.shot, Math.min(1, Math.max(0, (w.s - t.start) / t.shot.duration)), f.w / f.h), h = (v.vw * f.h) / f.w;
      x = Math.min(0.85, Math.max(0.15, (r.x + r.w * 0.5 - v.cx) / v.vw + 0.5)); y = Math.min(0.75, Math.max(0.25, (r.y + r.h * 0.5 - v.cy) / h + 0.5));
    }
    found.push({ id: `epic_${Math.round(w.s * 100)}`, kind: 'cine', effect: m.effect, start: +w.s.toFixed(3), duration: +Math.min(m.dur, total - w.s).toFixed(3), x: +x.toFixed(3), y: +y.toFixed(3), size: m.size, ...(m.color ? { color: m.color } : {}), weight: m.weight } as FxItem & { weight: number });
  }
  const out: (FxItem & { weight: number })[] = [];
  for (const m of found.sort((a, b) => b.weight - a.weight || a.start - b.start)) if (out.length < max && m.duration > 0.5 && out.every((o) => Math.abs(o.start - m.start) >= 12)) out.push(m);
  return out.sort((a, b) => a.start - b.start).filter((m, i, a) => !i || m.effect !== a[i - 1].effect).map(({ weight: _w, ...f }) => f);
}
