import { describe, expect, it } from 'vitest';
import { getState, newShot } from '../src/store';
import { directedPlan, panelsBack, panelsOf, styledShots, timesSaid, withDirected, type Directed } from '../src/engine/directed';
import { atLeast, ideas, withDirectedStyles, withPanel, withStagedFinish } from '../src/engine/staging';
import { planStory } from '../src/engine/story';
import { storySentences } from '../src/engine/narration';
import { overlap } from '../src/engine/corrections';
import type { Project } from '../src/types';
import { edit, mixed, say, STORY, strips } from './stagedEdit';

const at = (page: number, k: number) => ({ pageId: 'pg' + page, rect: edit().pages[page].panels![k] });
const choice = (i: number, spots: [number, number][], more: Partial<Directed> = {}, list = STORY): Directed => ({ said: list[i], spots: spots.map(([a, b]) => at(a, b)), sure: 0.9, ...more });
const where = (p: Project, sentence: string) => p.shots.filter((s) => s.match?.sentence === sentence).map((s) => { const n = p.pages.findIndex((g) => g.id === s.pageId); return `${n}.${p.pages[n].panels!.findIndex((r) => overlap(r, s.stage?.aim ?? s.rect) > 0.6)}`; });

/** the ideas of the story, as Claude reads them: ten for these eight sentences */
const SAID = storySentences(edit()).map((s) => s.text);

describe('ce que Claude a choisi', () => {
  it('une phrase est retrouvée après une nouvelle transcription, une phrase dite deux fois garde ses deux choix', () => {
    const panels = edit().pages.flatMap((g) => g.panels!.map((rect) => ({ pageId: g.id, rect })));
    const again = [...STORY]; again[3] = 'Soudain une planète géante apparait au dessus de la ville';
    expect([...directedPlan([choice(3, [[1, 0]])], again, panels)].map(([i, d]) => [i, d.panels])).toEqual([[3, [4]]]);
    const twice = ['Il attend.', 'Elle part.', 'Il attend.'];
    expect(timesSaid(twice)).toEqual([0, 0, 1]);
    const said = (n: number, spot: [number, number]): Directed => ({ said: 'Il attend.', ...(n ? { n } : {}), spots: [at(...spot)], sure: 1 });
    expect([...directedPlan([said(0, [0, 0]), said(1, [0, 2])], twice, panels)].map(([i, d]) => [i, d.panels[0]])).toEqual([[0, 0], [2, 2]]);
  });
  it('un nouveau choix remplace l’ancien, les autres restent', () => {
    let p = withDirected(edit(), [choice(0, [[0, 0]]), choice(1, [[0, 1]])]);
    p = withDirected(p, [choice(1, [[2, 0]])]);
    expect(p.directed!.map((d) => d.spots[0].pageId)).toEqual(['pg0', 'pg2']);
  });
  it('toutes les phrases décidées : aucun modèle demandé, les cases dans l’ordre voulu', async () => {
    const p = withDirected(edit(), SAID.map((_, i) => choice(i, i === 1 ? [[0, 0], [2, 1]] : [[(i * 3) % 4, 1]], i === 4 ? { move: 'push', quote: true, why: 'deux villes' } : {}, SAID)));
    const panels = p.pages.flatMap((g) => g.panels!.map((rect, k) => newShot(p, { id: `${g.id}k${k}`, pageId: g.id, rect })));
    const plan = await planStory(p, panels, storySentences(p), 'auto');
    expect(plan.assign.map((a) => a.shotId)).toEqual(SAID.map((_, i) => (i === 1 ? 'pg0k0' : `pg${(i * 3) % 4}k1`)));
    expect(plan.assign[1].more).toEqual(['pg2k1']);
    expect(plan.assign[4]).toMatchObject({ exact: true, quote: true, seen: { by: 'Claude', why: 'deux villes', move: 'push' } });
    expect(plan.directed).toBe(SAID.length);
  });
  it('ce que la personne a corrigé à la main passe avant', async () => {
    const p = { ...withDirected(edit(), SAID.map((_, i) => choice(i, [[0, 0]], {}, SAID))), fixes: [{ said: SAID[2], ...at(3, 2) }] } as Project;
    const panels = p.pages.flatMap((g) => g.panels!.map((rect, k) => newShot(p, { id: `${g.id}k${k}`, pageId: g.id, rect })));
    const plan = await planStory(p, panels, storySentences(p), 'auto');
    expect(plan.assign[2].shotId).toBe('pg3k2'); expect(plan.assign[2]).not.toHaveProperty('seen'); expect(plan.directed).toBe(SAID.length - 1);
  });
});

describe('le montage suit les choix', () => {
  /** the second sentence on two panels, as the edit lays them before the staging */
  const two = () => { const p = edit(); p.shots = p.shots.flatMap((s, i) => (i === 1 ? [0, 2].map((k, j) => ({ ...s, id: `s1${j}`, pageId: 'pg1', rect: mixed[k], duration: +(s.duration / 2).toFixed(3), match: { ...s.match!, by: 'Claude' } })) : [s])); return p; };
  it('deux cases choisies pour une phrase : les deux sont montrées', () => {
    expect([...new Set(where(withStagedFinish(two(), 'cases'), STORY[1]))]).toEqual(['1.0', '1.2']);
  });
  it('une phrase coupée en autant de parties qu’il faut, jamais en miettes', () => {
    const ws = say('Il refuse de parler à qui que ce soit ce soir.'), one = ideas(ws, 5, 9);
    expect(one).toHaveLength(1);
    const cut = atLeast(one, 3);
    expect(cut).toHaveLength(3); expect(cut.flatMap((q) => q.words)).toEqual(ws);
    expect(atLeast(ideas(say('Il part.'), 1, 4), 4)).toHaveLength(1);
  });
  it('le style demandé est posé, et « seule » l’enlève', () => {
    const p = withStagedFinish(edit(), 'cases'), ask = (x: Project, style: Directed['style']) => withDirected(x, [choice(1, [[1, 1]], { style })]), i = p.shots.findIndex((s) => s.id === styledShots(ask(p, 'plein'))[0].id);
    expect(p.shots.findIndex((s) => s.match?.sentence === STORY[1])).toBe(i);
    const x = withDirectedStyles(ask(p, 'plein'));
    expect(x.shots[i].stage?.mix?.kind).toBe('plein');
    expect(withDirectedStyles(ask(x, 'seule')).shots[i].stage?.mix).toBeUndefined();
  });
  it('un plan change de case : la caméra est recalculée, la durée et les voisins ne bougent pas', () => {
    const p = withStagedFinish(edit(), 'cases'), i = p.shots.findIndex((s) => s.match?.sentence === STORY[2]), x = withPanel(p, p.shots[i].id, 'pg3', mixed[2], { auto: true });
    expect(overlap(x.shots[i].stage!.aim, mixed[2])).toBeGreaterThan(0.9);
    expect(x.shots[i].duration).toBe(p.shots[i].duration); expect(x.shots[i].path).not.toEqual(p.shots[i].path);
    expect(x.shots.filter((s, k) => k !== i && JSON.stringify(s) !== JSON.stringify(p.shots[k])).length).toBeLessThanOrEqual(1);
  });
});

describe('un montage refait', () => {
  it('repart de toutes les cases des pages, avec ce qui y a été lu', () => {
    const p = withStagedFinish(edit(), 'cases'); p.shots = p.shots.slice(0, 3).map((s, i) => (i ? s : { ...s, text: 'BONJOUR' }));
    const back = panelsBack(p), first = p.shots[0];
    expect(back.shots).toHaveLength(p.pages.reduce((n, g) => n + g.panels!.length, 0));
    expect(back.shots.find((s) => s.pageId === first.pageId && overlap(s.rect, first.stage!.aim) > 0.7)?.text).toBe('BONJOUR');
    expect(panelsOf(p, 'pg0')).toEqual(strips);
  });
  it('un projet jamais monté est rendu tel quel', () => { const p = getState().project; expect(panelsBack(p)).toBe(p); });
});
