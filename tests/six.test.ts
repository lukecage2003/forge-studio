import { describe, expect, it } from 'vitest';
import { cleanTake, deepFilter, erbWidths, netLimit, removedDb, resample, type Infer } from '../src/engine/deepfilter';
import { castAverage, headBox, headMatch, headsIn } from '../src/engine/cast';
import { agreed, netSize, readBoxes } from '../src/engine/drawnFaces';
import { aside, cleanGuideline, learn, MIN_CASES, points, type LessonWork } from '../src/engine/lessons';
import { lanes, pagesToEnlarge, tilesOf, zoomOf } from '../src/engine/upscale';
import { heightIn } from '../src/lib/panes';
import { mediaRefs } from '../src/lib/projectFile';
import type { Page, Project, Shot } from '../src/types';
import { saidNumber } from '../src/engine/numbers';
import { ALIGN_MODELS, spell } from '../src/engine/wordAlign';

/** a network that lets everything through: the signal must come back as it went in */
const through: Infer = async (_e, _s, T) => {
  const coefs = new Float32Array(5 * T * 96 * 2);
  for (let t = 0; t < T; t++) for (let k = 0; k < 96; k++) coefs[((2 * T + t) * 96 + k) * 2] = 1;
  return { mask: new Float32Array(T * 32).fill(1), coefs };
};
const voice = (s: number, sr = 48000) => Float32Array.from({ length: Math.round(s * sr) }, (_, i) => (Math.sin((2 * Math.PI * 180 * i) / sr) + 0.4 * Math.sin((2 * Math.PI * 2300 * i) / sr)) * 0.2 * (Math.floor(i / sr / 0.4) % 2 ? 0.0005 : 1));

describe('DeepFilterNet', () => {
  it('the 32 hearing bands cover the 481 frequencies', () => { const w = erbWidths(); expect(w).toHaveLength(32); expect(w.reduce((a, b) => a + b, 0)).toBe(481); expect(Math.min(...w)).toBeGreaterThanOrEqual(2); });
  it('gives the sound back untouched, in place, when nothing is to be removed, across pieces too', async () => {
    const x = voice(17), y = await deepFilter(x, through);
    let worst = 0;
    for (let i = 0; i < x.length; i++) worst = Math.max(worst, Math.abs(x[i] - y[i]));
    expect(y.length).toBe(x.length); expect(worst).toBeLessThan(1e-4);
  });
  it('the limit keeps part of the room', async () => {
    const x = voice(1), mute: Infer = async (_e, _s, T) => ({ mask: new Float32Array(T * 32), coefs: new Float32Array(5 * T * 96 * 2) });
    const y = await deepFilter(x, mute, 20);
    expect(Math.max(...y) / Math.max(...x)).toBeCloseTo(0.1, 2);
  });
  it('changes rate without changing the length', () => { const x = voice(0.5, 44100), y = resample(resample(x, 44100, 48000), 48000, 44100, x.length); expect(y.length).toBe(x.length); expect(removedDb(x, y)).toBeLessThan(-40); });
  it('a clean take is left alone; a stray noise is found; without the network the classic filter works', async () => {
    const x = voice(8), same = await cleanTake([x], 48000, 'auto', async (c) => c);
    expect(same.channels[0]).toBe(x); expect(same.report.applied).toBe(false);
    const half = await cleanTake([x], 48000, 'auto', async (c) => c.map((d) => d.map((v) => v * 0.5)));
    expect(half.report).toMatchObject({ applied: true, by: 'DeepFilterNet', reductionDb: 12 });
    const old = await cleanTake([x.map((v, i) => v + Math.sin(i * i) * 0.02)], 48000, 'strong', async () => null);
    expect(old.report.applied).toBe(true); expect(old.report.by).toBeUndefined();
    expect(netLimit('light', 6)).toBe(6);
  });
});

describe('numbers as they are said', () => {
  it.each([['1941', 'mille neuf cent quarante et un'], ['80', 'quatre vingts'], ['91', 'quatre vingt onze'], ['71', 'soixante et onze'], ['200', 'deux cents'], ['1er', 'premier'], ['2e', 'deuxième'], ['9ème', 'neuvième'], ['10 000', 'dix mille'], ['2,5', 'deux virgule cinq'], ['50%', 'cinquante pour cent'], ['#1', 'numéro un'], ['007', 'zéro zéro sept'], ["l'an", null], ['616,', 'six cent seize'], ['12/05/2013', null], ['v2', null], ["d'1", "d'un"]])('fr %s', (w, said) => { expect(saidNumber(w, 'fr')).toBe(said); });
  it.each([['1941', 'nineteen forty one'], ['1905', 'nineteen oh five'], ['2013', 'two thousand thirteen'], ['21st', 'twenty first'], ['20th', 'twentieth'], ['90s', 'nineties'], ['$5', 'five dollars'], ['1,000', 'one thousand']])('en %s', (w, said) => { expect(saidNumber(w, 'en')).toBe(said); });
  it('gives the aligner letters where it had none', () => { const L = ALIGN_MODELS.fr.letters; expect(spell('10', L)).toEqual([-1]); expect(spell('10', L, 'fr')).toEqual([10, 15, 30]); expect(spell('21', L, 'fr')).toEqual([28, 15, 20, 13, 26, 4, 11, 26, 4, 27, 20]); });
});

describe('faces drawn on a page', () => {
  it('the page keeps its shape, in steps the network accepts', () => { const s = netSize(1988, 3056, 1280); expect(s.w % 32).toBe(0); expect(s.h).toBe(1280); expect(Math.abs(s.w / s.h - 1988 / 3056)).toBeLessThan(0.02); });
  it('boxes come back in page pixels, the same face once, the weak ones left out', () => {
    const rows = [[100, 100, 40, 40, 0.9], [102, 101, 40, 40, 0.6], [300, 200, 20, 30, 0.5], [400, 400, 20, 20, 0.1]], n = rows.length;
    const f = readBoxes(Array.from({ length: 5 }, (_, k) => rows.map((r) => r[k])).flat(), n, 2, 2);
    expect(f.map((x) => [x.x, x.y, x.w, x.h])).toEqual([[160, 160, 80, 80], [580, 370, 40, 60]]);
  });
});

describe('gallery on the heads', () => {
  it('a head with its hair and collar, never out of the page', () => { const b = headBox({ x: 10, y: 10, w: 100, h: 100 }, 130, 500); expect(b.x).toBe(0); expect(b.y).toBe(0); expect(b.x + b.w).toBe(130); expect(b.h).toBe(170); });
  it('the heads of this panel only, biggest first, tiny ones ignored', () => {
    const R = (x: number, w: number) => ({ x, y: 0, w, h: w });
    expect(headsIn({ x: 0, y: 0, w: 500, h: 500 }, [R(0, 40), R(100, 90), R(200, 20), R(800, 90)]).map((f) => f.w)).toEqual([90, 40]);
  });
  it('one average per name', () => { const [a, b] = castAverage([{ name: 'A', v: [1, 0] }, { name: 'B', v: [0, 1] }, { name: 'A', v: [0, 1] }]); expect(a.n).toBe(2); expect(a.v[0]).toBeCloseTo(Math.SQRT1_2); expect(b.n).toBe(1); });
  it('one panel named: only a near-certain head; two: a clear one; two characters close to each other: nobody', () => {
    expect(headMatch([0.86, 0.8], [1, 1])).toBe(-1); expect(headMatch([0.9, 0.8], [1, 1])).toBe(0);
    expect(headMatch([0.86, 0.8], [2, 1])).toBe(0); expect(headMatch([0.86, 0.85], [2, 2])).toBe(-1); expect(headMatch([], [])).toBe(-1);
  });
});

describe('pages enlarged', () => {
  const pg = (id: string, width: number, o: Partial<Page> = {}) => ({ id, name: id, mediaId: `m-${id}`, width, height: width * 1.5, ...o }) as Page;
  const sh = (pageId: string, w: number, o: Partial<Shot> = {}) => ({ id: pageId + w, pageId, rect: { x: 0, y: 0, w, h: w }, duration: 2, ...o }) as Shot;
  const p = { pages: [pg('a', 900), pg('b', 900), pg('c', 2400), pg('d', 900, { fine: 'x' }), pg('e', 900, { skip: true }), pg('f', 1000)], shots: [sh('a', 700), sh('b', 300), sh('c', 200), sh('d', 200), sh('e', 200), sh('f', 1000)], audio: [], overlays: [] } as unknown as Project;
  it('the pieces cover the page exactly once', () => { const t = tilesOf(500, 300); expect(t.reduce((a, x) => a + x.w * x.h, 0)).toBe(150000); expect(Math.max(...t.map((x) => x.x + x.w))).toBe(500); });
  it('only small pages the camera comes close to, the closest first; none twice, none left out of the edit', () => {
    expect(zoomOf(p, 'b')).toBeCloseTo(3.6); expect(pagesToEnlarge(p).map((x) => x.id)).toEqual(['b', 'a']);
  });
  it('work shared out by cores and memory', () => { expect(lanes(8, 8)).toBe(4); expect(lanes(2, 8)).toBe(1); expect(lanes(16, 4)).toBe(2); expect(lanes(16, 8, true)).toBe(1); });
  it('the copy travels with the project and is never cleaned', () => { expect(mediaRefs(p).map((m) => m.id)).toContain('x'); });
});

describe('a guideline from corrections', () => {
  const cases = Array.from({ length: 9 }, (_, i) => ({ sentence: i, panel: i }));
  /** an AI wrong on `wrong`, except with a guideline that works */
  const ai = (wrong: number[], good: (g: string) => number[], notes = ['Préfère la case où l’action se voit, plutôt qu’un visage.']): LessonWork & { asked: string[]; told: number[][] } => {
    const asked: string[] = [], told: number[][] = [];
    return { asked, told, cases, same: (a, b) => a === b, answer: async (g) => { asked.push(g); const w = g ? good(g) : wrong; return cases.map((c) => ({ sentence: c.sentence, panels: [w.includes(c.sentence) ? 99 : c.panel] })); }, reflect: async (w) => { told.push(w.map((x) => x.sentence)); return notes.shift() ?? ''; } };
  };
  it('kept when it does better, and never written from the sentences kept aside', async () => {
    const w = ai([0, 1, 2], () => [2]), r = await learn(w);
    expect(r).toMatchObject({ kept: true, before: 6, after: 8, n: 9 }); expect(w.told).toEqual([[0, 1]]); expect(aside(2)).toBe(true);
  });
  it('refused when it breaks a sentence it had not seen, or changes nothing; two tries at most', async () => {
    const w = ai([0, 1, 3], () => [5], ['Une consigne qui casse une phrase mise de côté.', 'Une autre consigne, pas meilleure que la première.', 'x']), r = await learn(w);
    expect(r.kept).toBe(false); expect(w.asked).toHaveLength(3);
    expect((await learn(ai([0, 1], () => [0, 1]))).kept).toBe(false);
  });
  it('a new one has to beat the one in place', async () => { const w = ai([], (g) => (g === 'en place' ? [0] : [1])); expect((await learn(w, 'en place')).kept).toBe(false); expect(w.asked[0]).toBe('en place'); });
  it('nothing to learn, too few corrections, a silent service', async () => {
    expect((await learn(ai([], () => []))).kept).toBe(false);
    expect((await learn({ ...ai([], () => []), cases: cases.slice(0, MIN_CASES - 1) })).kept).toBe(false);
    await expect(learn({ ...ai([], () => []), answer: async () => [] })).rejects.toThrow();
  });
  it('half a point when the right panel is among the others; a guideline naming panels is refused', () => {
    expect(points({ sentence: 0, panels: [4, 7] }, 7, (a, b) => a === b)).toBe(0.5); expect(points(undefined, 7, (a, b) => a === b)).toBe(0);
    expect(cleanGuideline('Choisis toujours P12 pour le méchant de l’histoire.')).toBe(''); expect(cleanGuideline('Phrase utile. '.repeat(80)).length).toBeLessThanOrEqual(600);
  });
});

describe('height of the timeline', () => {
  it('never too thin, never leaving no room for the picture, even in a small window', () => {
    expect(heightIn(300, 900)).toBe(300); expect(heightIn(20, 900)).toBe(130); expect(heightIn(2000, 900)).toBe(558); expect(heightIn(500, 150)).toBe(130);
  });
});

describe('héros masqués : ce que plusieurs regards confirment', () => {
  const f = (x: number, w: number, h: number, s: number) => ({ n: 1, x, y: 10, w, h, s }), part = { x: 0, y: 0, w: 400, h: 400 };
  it('gardé quand plusieurs regards le voient, jamais sur un seul', () => {
    expect(agreed([[f(50, 60, 70, 0.3)], [f(52, 60, 70, 0.35)], [f(49, 62, 70, 0.3)]], [], part)).toHaveLength(1);
    expect(agreed([[f(50, 60, 70, 0.95)]], [], part)).toEqual([]);
    expect(agreed([[f(50, 60, 70, 0.3)], [f(200, 60, 70, 0.3)], []], [], part)).toEqual([]);
  });
  it('ni un éclair, ni un visage déjà connu, ni un point minuscule', () => {
    const twice = (q: ReturnType<typeof f>) => [[q], [q], [q], [q]];
    expect(agreed(twice(f(50, 20, 90, 0.3)), [], part)).toEqual([]);
    expect(agreed(twice(f(50, 60, 70, 0.4)), [f(52, 60, 70, 0.9)], part)).toEqual([]);
    expect(agreed(twice(f(50, 10, 10, 0.4)), [], part)).toEqual([]);
  });
});
