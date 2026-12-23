import { describe, expect, it } from 'vitest';
import type { Diagram, DiagramKind, Project } from '../src/types';
import { DIAGRAM_VIZ } from '../src/types';
import { COMPOSITIONS, chooseComposition, drawsVisual, findPlace, VISUAL_IDS, VISUALS, visualFor } from '../src/engine/viz';
import { compositionsOf, dataIssues, textIssues } from '../src/engine/viz/check';
import { contrast, parseValue, rankAt, resolveVisual, stateAt } from '../src/engine/viz/tokens';
import { timesFromVoice } from '../src/engine/viz/voice';
import { boltPath, CINE, envelope } from '../src/engine/cine';

const dia = (kind: DiagramKind, names: string[], more: Partial<Diagram> = {}): Diagram => ({ kind, title: 'T', links: [], visual: 'cinema', items: names.map((n, i) => ({ id: 'i' + i, label: n.split('|')[0], sub: n.split('|')[1] })), ...more });

describe('systèmes visuels', () => {
  it('quatre styles, dont les textes et les accents se lisent sur leur fond', () => {
    expect(VISUAL_IDS).toHaveLength(4);
    for (const id of VISUAL_IDS) {
      const c = VISUALS[id].color;
      expect(contrast(c.ink, c.bg), id).toBeGreaterThan(7);
      expect(contrast(c.onAccent, c.accent), id).toBeGreaterThan(4.5);
    }
  });
  it('un fond choisi trop proche du texte garde un texte lisible', () => {
    for (const id of VISUAL_IDS) for (const bg of ['#ffffff', '#000000', '#7a7a7a']) { const v = resolveVisual(id, { bg }); expect(contrast(v.color.ink, v.color.bg), `${id} ${bg}`).toBeGreaterThan(4); }
  });
  it('chaque schéma a au moins deux compositions ; une seule est choisie, avec sa raison', () => {
    for (const k of DIAGRAM_VIZ) {
      expect(COMPOSITIONS[k]!.length, k).toBeGreaterThanOrEqual(2);
      const d = dia(k, ['A|1', 'B|2', 'C|3']), c = chooseComposition(d, true);
      expect(compositionsOf(d).map((x) => x.id)).toContain(c.id); expect(c.why.length).toBeGreaterThan(5);
    }
  });
  it('un schéma d’avant garde son dessin d’avant', () => {
    expect(drawsVisual(dia('timeline', ['A'], { visual: undefined }))).toBe(false);
    expect(drawsVisual(dia('timeline', ['A']))).toBe(true);
    expect(VISUAL_IDS).toContain(visualFor({ art: undefined, shots: [] } as unknown as Project));
  });
});

describe('données', () => {
  it('lit les nombres écrits en français', () => {
    expect(parseValue('1 250,5 t')).toBe(1250.5); expect(parseValue('45 %')).toBe(45); expect(parseValue('douze')).toBeNull();
  });
  it('signale une valeur manquante au lieu d’en inventer une', () => {
    expect(dataIssues(dia('chart', ['2010|5', '2011|', '2012|9'])).some((i) => i.level !== 'ok')).toBe(true);
    expect(dataIssues(dia('scale', ['A|5', 'B|8'], { source: 'x' })).filter((i) => i.level === 'bad')).toEqual([]);
  });
  it('un moment fait glisser les valeurs et les rangs, sans saut', () => {
    const d = dia('ranking', ['A|10', 'B|20'], { states: [{ at: 2, values: [30, 20] }] });
    expect(stateAt(d, 1).values).toEqual([10, 20]); expect(stateAt(d, 5).values).toEqual([30, 20]);
    let last = stateAt(d, 1.9).values[0]!; for (let t = 1.95; t < 4; t += 0.05) { const v = stateAt(d, t).values[0]!; expect(v).toBeGreaterThanOrEqual(last - 1e-9); expect(v - last).toBeLessThan(6); last = v; }
    expect(rankAt(d, 1)[0]).toBeGreaterThan(rankAt(d, 5)[0]);
  });
  it('trouve les vrais lieux, et rien pour un lieu inventé', () => {
    const p = findPlace('Paris')!; expect(p.lat).toBeCloseTo(48.9, 0); expect(p.lon).toBeCloseTo(2.3, 0);
    expect(findPlace('48.85, 2.35')).toEqual({ lat: 48.85, lon: 2.35 }); expect(findPlace('Birnin Zana')).toBeNull();
  });
  it('deux textes l’un sur l’autre sont signalés', () => {
    const box = (str: string, x: number) => ({ text: str, size: 40, min: 26, ratio: 12, cut: false, box: { x, y: 300, w: 200, h: 40 } });
    const bad = (a: ReturnType<typeof box>[]) => textIssues(a, 1080, 1920).filter((i) => i.level === 'bad').length;
    expect(bad([box('un', 200), box('deux', 250)])).toBeGreaterThan(0); expect(bad([box('un', 100), box('deux', 500)])).toBe(0);
  });
});

describe('calé sur la voix', () => {
  const words = 'Voici Namor puis Tony Stark et enfin les Illuminati réunis'.split(' ').map((w, i) => ({ w, s: 10 + i * 0.5 }));
  it('chaque élément arrive quand la voix le nomme', () => {
    const r = timesFromVoice(dia('network', ['Namor', 'Tony Stark']), words, 10, 8);
    expect(r.heard).toBe(2); expect(r.at[0]).toBeCloseTo(0.38, 1); expect(r.at[1]).toBeCloseTo(1.38, 1);
  });
  it('compte ceux que la voix ne nomme pas, et garde l’ordre', () => {
    const r = timesFromVoice(dia('network', ['Namor', 'Hulk', 'Tony Stark']), words, 10, 8);
    expect(r.heard).toBe(2); expect([...r.at].sort((a, b) => a - b)).toEqual(r.at);
  });
});

describe('effets cinéma', () => {
  it('un éclair est toujours le même pour la même graine et relie ses deux bouts', () => {
    const a = boltPath(5, 0, 0, 100, 400); expect(boltPath(5, 0, 0, 100, 400)).toEqual(a); expect(boltPath(6, 0, 0, 100, 400)).not.toEqual(a);
    expect(a[0]).toEqual([0, 0]); expect(a[a.length - 1]).toEqual([100, 400]);
  });
  it('commence et finit à zéro', () => { for (const c of CINE) { expect(envelope(0, c.dur)).toBe(0); expect(envelope(c.dur, c.dur)).toBe(0); expect(envelope(c.dur / 2, c.dur)).toBe(1); } });
});
