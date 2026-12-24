import { describe, expect, it } from 'vitest';
import type { Diagram, DiagramKind, Project } from '../src/types';
import { DIAGRAM_VIZ } from '../src/types';
import { COMPOSITIONS, chooseComposition, drawsVisual, findPlace, VISUAL_IDS, VISUALS, visualFor } from '../src/engine/viz';
import { compositionsOf, dataIssues, textIssues } from '../src/engine/viz/check';
import { contrast, parseValue, rankAt, resolveVisual, stateAt } from '../src/engine/viz/tokens';
import { stampsFromVoice, timesFromVoice } from '../src/engine/viz/voice';
import { planWall, timeWall, viewAt, WALL } from '../src/engine/viz/wall';
import { sfxEvents } from '../src/engine/sfx';
import { newProject } from '../src/store';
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

describe('tableau d’enquête', () => {
  const view = { w: 860, h: 1100 }, wide = { w: 1690, h: 700 };
  const wall = (n: number, more: Partial<Diagram> = {}): Diagram => { const d = dia('network', Array.from({ length: n }, (_, i) => `Nom ${i + 1}`), { comp: WALL, ...more }); return { ...d, items: d.items.map((it, i) => ({ ...it, pageId: 'p', rect: { x: 0, y: 0, w: [900, 300, 600][i % 3], h: [400, 700, 600][i % 3] } })) }; };
  it('les cases ne se touchent jamais, de une à douze, en haut comme en large', () => {
    for (let n = 1; n <= 12; n++) for (const [v, tall] of [[view, true], [wide, false]] as const) {
      const c = planWall(wall(n), v, tall).cards;
      expect(c).toHaveLength(n);
      for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) expect(Math.abs(c[i].x - c[j].x) >= (c[i].w + c[j].w) / 2 + 20 || Math.abs(c[i].y - c[j].y) >= (c[i].h + c[j].h) / 2 + 20, `${n} cases, ${i} et ${j}`).toBe(true);
    }
  });
  it('à la fin, toutes les cases sont dans l’image', () => {
    for (const n of [2, 5, 9, 12]) for (const [v, tall] of [[view, true], [wide, false]] as const) {
      const d = wall(n), p = planWall(d, v, tall), T = timeWall(d, 14), cam = viewAt(p, T, v, 14, 14);
      for (const c of p.cards) { expect(Math.abs(c.x - cam.x) * cam.z + (c.w * cam.z) / 2).toBeLessThanOrEqual(v.w / 2 + 1); expect(Math.abs(c.y - cam.y) * cam.z + (c.h * cam.z) / 2).toBeLessThanOrEqual(v.h / 2 + 1); }
    }
  });
  it('un fil contourne la case qui est sur son chemin au lieu de sembler s’y arrêter', () => {
    const p = planWall(wall(5, { links: [{ a: 0, b: 4 }] }), view, true), c = p.cards[2];
    for (let k = 0.05; k < 1; k += 0.05) { const [x, y] = p.threads[0](k); expect(Math.abs(x - c.x) < c.w / 2 && Math.abs(y - c.y) < c.h / 2).toBe(false); }
  });
  it('la caméra est sur chaque case à son moment, et ne saute jamais', () => {
    const d = wall(5), p = planWall(d, view, true), T = timeWall(d, 14);
    T.order.forEach((i) => { const v = viewAt(p, T, view, T.at[i] + 0.35, 14); expect(Math.hypot(v.x - p.cards[i].x, v.y - p.cards[i].y)).toBeLessThan(2); });
    let last = viewAt(p, T, view, 0, 14);
    for (let t = 1 / 30; t <= 14; t += 1 / 30) { const v = viewAt(p, T, view, t, 14); expect(Math.hypot(v.x - last.x, v.y - last.y)).toBeLessThan(260); expect(Math.abs(v.z / last.z - 1)).toBeLessThan(0.12); last = v; }
  });
  it('sur la voix, la case et son tampon tombent sur leurs mots', () => {
    const words = 'Namor est là puis Tony Stark est mort ce soir'.split(' ').map((w, i) => ({ w, s: 10 + i * 0.5 }));
    const d = dia('network', ['Namor', 'Tony Stark'], { comp: WALL, reveal: 'voix' }), items = d.items.map((it, i) => ({ ...it, stamp: i ? 'MORT' : undefined }));
    const at = timesFromVoice({ ...d, items }, words, 10, 8).at, st = stampsFromVoice({ ...d, items }, at, words, 10, 8);
    expect(st).toEqual([undefined, 3.5]);
    const T = timeWall({ ...d, items: items.map((it, i) => ({ ...it, at: at[i], stampAt: st[i] })) }, 8);
    expect(T.stamp).toEqual([null, 3.5]); expect(T.at[1]).toBeCloseTo(1.88, 2); expect(T.over).toBeGreaterThan(3.5);
  });
  it('un tampon s’entend quand il claque, et il se tait si le plan est muet', () => {
    const d = { ...wall(3), items: wall(3).items.map((it, i) => ({ ...it, stamp: i === 1 ? 'MORT' : undefined })) }, p0 = newProject();
    const shot = { id: 's', pageId: null, rect: { x: 0, y: 0, w: 1, h: 1 }, layout: 'full', duration: 9, transition: 'cut', transitionDur: 0, shake: 0, caption: p0.defaultCaption, diagram: d } as unknown as Project['shots'][number];
    const p = { ...p0, shots: [shot], autoSfx: { ...p0.autoSfx, on: true } } as Project, hit = sfxEvents(p).filter((e) => e.kind === 'impact');
    expect(hit).toHaveLength(1); expect(hit[0].t).toBeCloseTo(timeWall(d, 9).stamp[1]! + 0.1, 3);
    expect(sfxEvents({ ...p, shots: [{ ...shot, sfx: 'none' }] })).toHaveLength(0);
  });
});
