import { describe, expect, it } from 'vitest';
import { allSeen, drawnBetween, jumpedPage, nextPage, outstayed, sameMoment } from '../src/engine/pageStay';
import { hearNames, hearPeoples } from '../src/engine/lexicon';
import { tightPoints } from '../src/engine/tighten';
import { newProject } from '../src/store';
import { withStaging } from '../src/engine/staging';
import { edit, say } from './stagedEdit';

const order = ['a1', 'a2', 'b1', 'c1', 'd1'], pageOf = (id: string) => id[0];
const as = (sentence: number, shotId: string, conf: number) => ({ sentence, shotId, conf, alts: [] });

describe('une page ne dure pas trop', () => {
  it('plus la page dure, plus la phrase doit être sûre pour y rester', () => {
    expect([outstayed(5, 0.3), outstayed(8, 0.35), outstayed(8, 0.7), outstayed(11, 0.7), outstayed(11, 0.9)]).toEqual([false, true, false, true, false]);
  });
  it('case par case, la page n’est jamais à l’écran : c’est la même case qui ne doit pas durer', () => {
    expect([outstayed(8, 0.35, 0), outstayed(19, 0.35, 0), outstayed(21, 0.35, 0), outstayed(21, 0.9, 0)]).toEqual([false, false, true, false]);
    expect([outstayed(8, 0.35, 8), outstayed(10, 0.35, 10), outstayed(10, 0.9, 10)]).toEqual([false, true, false]);
  });
  it('l’histoire avance sur une page pas encore vue, sans prendre la case d’une phrase à venir', () => {
    expect(nextPage(1, 'a2', [], [as(0, 'a1', 0.9), as(1, 'a2', 0.3), as(2, 'd1', 0.8)], order, pageOf, new Set(['a1', 'a2']))).toBe('b1');
    expect(nextPage(1, 'a2', [], [as(1, 'a2', 0.3), as(2, 'b1', 0.4), as(3, 'd1', 0.8)], order, pageOf, new Set(['a1']))).toBe('c1');
  });
  it('à la fin de l’histoire, un autre choix de l’association ; jamais la même page', () => {
    expect(nextPage(4, 'd1', ['d1', 'a1', 'b1'], [as(4, 'd1', 0.35)], order, pageOf, new Set(['a1', 'd1']))).toBe('b1');
    expect(nextPage(4, 'd1', ['d1'], [as(4, 'd1', 0.35)], order, pageOf, new Set())).toBeNull();
    // back to an earlier page only where it shows clearly better what is said
    const fit = (b1: number) => ({ ids: order, all: order.map(() => Float64Array.from(order.map((id) => (id === 'b1' ? b1 : 0)))), drawn: null }), back = (b1: number) => nextPage(4, 'd1', ['b1'], [as(4, 'd1', 0.35)], order, pageOf, new Set(['d1']), fit(b1));
    expect([back(0.6), back(1.4)]).toEqual([null, 'b1']);
  });
  it('une page de la suite de l’histoire n’est jamais montrée d’avance', () => {
    expect(nextPage(1, 'a2', ['d1'], [as(1, 'a2', 0.3), as(2, 'b1', 0.8)], order, pageOf, new Set(['a1', 'a2']))).toBeNull();
  });
});

describe('la page que le récit saute', () => {
  const big = (id: string) => ({ b1: 1, b2: 9, c1: 3 })[id] ?? 2, o = ['a1', 'a2', 'b1', 'b2', 'c1', 'd1'];
  const go = (over: { stays?: number; conf?: number; used?: string[]; next?: ReturnType<typeof as>[]; before?: string | null; now?: string } = {}) =>
    jumpedPage(1, over.now ?? 'c1', over.before === undefined ? 'a2' : over.before, over.stays ?? 9, over.conf ?? 0.35, [as(0, 'a2', 0.9), as(1, 'c1', 0.35), ...(over.next ?? [as(2, 'c1', 0.4)])], o, pageOf, big, new Set(over.used ?? ['a2']));
  it('prend la première idée quand la voix s’attarde sur la page suivante : sa plus grande case', () => { expect(go()).toBe('b2'); });
  it('mais pas une idée sûre, ni une page déjà vue ou attendue plus tard, ni quand la page ne dure pas', () => {
    expect([go({ conf: 0.7 }), go({ stays: 5 }), go({ used: ['a2', 'b1'] }), go({ next: [as(2, 'b1', 0.5)] }), go({ before: null })]).toEqual([null, null, null, null, null]);
  });
  it('jamais en revenant en arrière dans l’histoire', () => { expect(go({ before: 'd1' })).toBeNull(); expect(go({ now: 'b1' })).toBeNull(); });
});

describe('l’image suit ce qui est dit, pas la place dans la page', () => {
  const o = ['a1', 'a2', 'a3', 'a4', 'b1', 'b2', 'c1'];
  const fit = (all: number[], drawn: number[] | null = all) => ({ ids: o, all: [Float64Array.from(all)], drawn: drawn && [Float64Array.from(drawn)] });
  it('une page qui a encore une case à montrer n’est pas quittée', () => {
    expect([allSeen('a1', o, pageOf, new Set(['a1', 'a2'])), allSeen('a1', o, pageOf, new Set(['a2', 'a3', 'a4'])), allSeen('c1', o, pageOf, new Set())]).toEqual([false, true, true]);
  });
  it('une case déjà vue laisse la place à celle de la même page qui répond le mieux', () => {
    const free = (id: string) => id !== 'a2';
    expect(sameMoment(0, 'a2', o, pageOf, free, fit([0.2, 3, 0.1, 2.6, 9, 9, 9]))).toBe('a4');
    // as good within a hair: the nearest one, the eye does not cross the page for nothing
    expect(sameMoment(0, 'a2', o, pageOf, free, fit([0, 3, 2.7, 2.8, 0, 0, 0]))).toBe('a3');
    // no model could be loaded: the nearest, forward first
    expect(sameMoment(0, 'a2', o, pageOf, free)).toBe('a3');
    expect(sameMoment(0, 'a2', o, pageOf, (id) => id === 'a1')).toBe('a1');
    expect(sameMoment(0, 'c1', o, pageOf, () => true, fit([1, 1, 1, 1, 1, 1, 1]))).toBeNull();
  });
  it('la bonne case remontrée vaut mieux qu’une nouvelle à côté du sujet, mais elle ne traîne pas', () => {
    const o = ['a1', 'a2', 'a3', 'a4', 'b1', 'b2', 'c1'], none = () => false, all = () => true;
    // nothing new answers nearly as well: the panel comes back
    expect(sameMoment(0, 'a2', o, pageOf, all, fit([0, 3, 1, 1.1, 0, 0, 0]))).toBeNull();
    // on screen for 6 s in a row: a seen panel of the page takes over, never one of the last two shots
    const row = { secs: 6, last: ['a3', 'a2'] };
    expect(sameMoment(0, 'a2', o, pageOf, none, fit([0.5, 3, 2.9, 1.1, 0, 0, 0]), row)).toBe('a4');
    expect(sameMoment(0, 'a2', o, pageOf, none, fit([0.5, 3, 2.9, 1.1, 0, 0, 0]), { ...row, secs: 4 })).toBeNull();
    expect(sameMoment(0, 'a2', o, pageOf, none, fit([-2, 3, 2.9, -1, 0, 0, 0]), row)).toBeNull();
  });
  it('le récit saute une page dont un dessin montre mieux la phrase : elle la prend', () => {
    const go = (over: { conf?: number; drawn?: number[] | null; used?: string[]; next?: ReturnType<typeof as>[]; before?: string | null; now?: string } = {}) =>
      drawnBetween(0, over.now ?? 'c1', over.before === undefined ? 'a4' : over.before, over.conf ?? 0.5, [as(0, 'c1', 0.5), ...(over.next ?? [])], o, pageOf, new Set(over.used ?? ['a4']), fit([0, 0, 0, 0, 0, 0, 0], over.drawn === undefined ? [5, 5, 5, 5, 1.2, 2.4, 0.3] : over.drawn));
    expect(go()).toBe('b2');
    // a sure idea, a page already shown or asked for later, a drawing hardly better, no picture model, or going back
    expect([go({ conf: 0.7 }), go({ used: ['a4', 'b1'] }), go({ next: [as(1, 'b1', 0.4)] }), go({ drawn: [0, 0, 0, 0, 1.2, 2.4, 2.1] }), go({ drawn: [0, 0, 0, 0, 0.4, 0.8, -2] }), go({ drawn: null }), go({ before: null }), go({ before: 'c1', now: 'b1' })])
      .toEqual([null, null, null, null, null, null, null, null]);
  });
});

describe('ce que Forge entend', () => {
  it('un peuple nommé par les bulles remplace le mot courant qui sonne pareil, pas un mot français voisin', () => {
    const t = (r: { words: { w: string }[] }) => r.words.map((w) => w.w).join(' ');
    expect(t(hearPeoples(say('une ville arcadienne. Un arcadien et le gardien.'), ['AN ARKADIAN!', 'THE GUARDIAN']))).toBe('une ville arcadienne. Un arkadien et le gardien.');
    expect(hearPeoples(say('un musicien arrive'), ['MUSIC!']).fixed).toBe(0);
    expect(t(hearPeoples(say('Les Zorandai, le Zorandai et des essai.'), []))).toBe('Les Zorandais, le Zorandai et des essai.');
  });
  it('un nom en trois sons est retrouvé', () => {
    expect(hearNames(say('avec Todoran et une mono'), ["T'Doran", "N'Mono"]).words.map((w) => w.w).join(' ')).toBe("avec T'Doran et N'Mono");
  });
  it('la fin d’une phrase redite après un blanc est une reprise ; une phrase répétée exprès reste', () => {
    const kinds = (w: ReturnType<typeof say>) => { const p = newProject(), T = w[w.length - 1].e + 0.5; return tightPoints({ ...p, audio: [{ id: 'v', kind: 'voice', name: 'v', mediaId: 'm', start: 0, offset: 0, duration: T, sourceDuration: T, volume: 1, fadeIn: 0, fadeOut: 0, words: w }] }).filter((q) => q.kind === 'répétition').length; };
    const a = say('On dirait une très vieille langue.'), again = say('une très vieille langue. Puis elle parle.', a[a.length - 1].e + 2.4);
    expect(kinds([...a, ...again])).toBe(1);
    const b = say('Le mur tombe.'); expect(kinds([...b, ...say('Le mur tombe. Puis elle parle.', b[b.length - 1].e + 2.4)])).toBe(0);
  });
});

describe('la caméra arrive avant la fin de la phrase', () => {
  it('un long trajet dans la page est fini aux trois quarts de l’idée au plus tard, puis la caméra avance doucement', () => {
    const p = edit(), one = { ...p, shots: p.shots.map((x) => ({ ...x, pageId: 'pg0' })) };
    const paths = withStaging(one, 'cinema').shots.filter((x) => x.stage?.treat === 'travel' && x.path?.length === 3);
    expect(paths.length).toBeGreaterThan(0);
    for (const x of paths) { expect(x.path![1].t).toBeLessThanOrEqual(0.75); expect(x.path![2].vw).toBeLessThanOrEqual(x.path![1].vw); }
  });
});
