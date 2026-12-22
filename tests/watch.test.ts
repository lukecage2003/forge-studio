import { describe, expect, it } from 'vitest';
import { cameraOf, cutsFrom, cutsOnBeat, advice, FH, FW, globalMove, onBeats, rhythmOf, simpleCuts, type WatchedVideo } from '../src/engine/watch';
import { closest, peaksOf, shotWorkers } from '../src/engine/mediaAI';
import { gridOf } from '../src/engine/beats';
import { choicesOf, featuresOf, learnTaste, withTaste, type Choice } from '../src/engine/taste';
import { verdictsJsonl } from '../src/lib/verdicts';
import { lowerScale } from '../src/components/Preview';
import { newProject, newShot } from '../src/store';
import type { Motion } from '../src/types';

const scene = (seed: number) => (x: number, y: number) => 120 + 50 * Math.sin(x * 0.31 + seed) + 40 * Math.cos(y * 0.42 + seed * 2) + 25 * Math.sin((x + y) * 0.17);
const grey = (f: (x: number, y: number) => number, zoom = 0, dx = 0) => Float32Array.from({ length: FW * FH }, (_, i) => { const x = (i % FW) - FW / 2, y = Math.floor(i / FW) - FH / 2; return f((x - dx) / (1 + zoom), y / (1 + zoom)); });

describe('analyste de vidéos', () => {
  it('coupes franches et fondus sont séparés, une seule coupe par transition', () => {
    const one = new Float32Array(120), many = new Float32Array(120);
    one[29] = 0.9; many[29] = 0.9; one[74] = 0.4; one[75] = 0.5; for (let i = 68; i < 83; i++) many[i] = 0.8;
    expect(cutsFrom(one, many)).toEqual([{ t: 1, soft: false }, { t: 2.517, soft: true }]);
  });
  it('sans le modèle, la mesure simple trouve les coupes franches et rien dans un plan qui bouge', () => {
    const f = new Uint8Array(60 * FW * FH * 3);
    for (let i = 0; i < 60; i++) { const g = grey(scene(i < 30 ? 1 : 4), 0, i * 0.3); g.forEach((v, k) => { f[(i * g.length + k) * 3] = v; f[(i * g.length + k) * 3 + 1] = i < 30 ? v : 255 - v; f[(i * g.length + k) * 3 + 2] = i < 30 ? 40 : 200; }); }
    expect(simpleCuts(f).map((c) => c.t)).toEqual([1]);
  });
  it('mouvement de caméra mesuré : avance, recule, glisse, fixe', () => {
    const f = scene(2), m = globalMove(grey(f), grey(f, 0.04, 1));
    expect(m.zoom).toBeCloseTo(0.04, 2); expect(m.dx * FW).toBeCloseTo(1, 0);
    const run = (z: number, d: number) => cameraOf((i) => grey(f, (z * i) / 30, (d * i) / 30), 0, 30);
    expect([run(0.15, 0), run(-0.12, 0), run(0, 5), run(0, 0)]).toEqual(['push', 'pull', 'pan', 'still']);
  });
  it('rythme et coupes sur le temps comparés au hasard', () => {
    expect(rhythmOf([2, 4, 5, 9], 12)).toEqual({ mid: 2, short: 1, long: 4, perMin: 25, open: 2, first: 2 });
    const beats = Array.from({ length: 40 }, (_, i) => i * 0.5);
    const on = onBeats([1, 2.5, 4, 6.02, 8], beats)!, off = onBeats([1.2, 2.75, 4.2, 6.3, 8.25], beats)!;
    expect(on.share).toBe(1); expect(on.chance).toBeCloseTo(0.29, 1);
    expect(cutsOnBeat({ onBeat: on })).toBe(true); expect(cutsOnBeat({ onBeat: off })).toBe(false);
  });
  it('le conseil dit le plus grand écart d’abord, et rien quand les rythmes se valent', () => {
    const r = { mid: 2, short: 1, long: 3, perMin: 30, open: 1, first: 1 }, w = { rhythm: r } as WatchedVideo;
    expect(advice(r, w)).toEqual([]);
    expect(advice({ ...r, mid: 5, open: 1.5 }, w)[0]).toContain('coupe plus souvent');
  });
});

describe('partage du travail', () => {
  it('le nombre de copies suit la machine : une sur un petit PC ou dans l’application, quatre au plus', () => {
    expect([shotWorkers(30, 2, 4, false), shotWorkers(30, 8, 2, false), shotWorkers(30, 8, 8, false), shotWorkers(300, 32, 8, false), shotWorkers(30, 16, 8, true), shotWorkers(2, 16, 8, false)]).toEqual([1, 1, 4, 4, 1, 1]);
  });
});

describe('écoute', () => {
  it('pics du modèle → grille régulière, même avec un temps manqué', () => {
    const l = new Float32Array(1000).fill(-5); for (let i = 10; i < 1000; i += 25) if (i !== 260) l[i] = 3;
    const g = gridOf(peaksOf(l).map((i) => i / 50))!;
    expect(g.bpm).toBeCloseTo(120, 0); expect(g.offset).toBeCloseTo(0.2, 2); expect(g.confidence).toBeGreaterThan(2);
    expect(gridOf([1, 2, 3])).toBeNull();
  });
  it('l’ambiance la plus proche gagne, quelle que soit la force du vecteur', () => {
    const b = (v: number[]) => btoa(String.fromCharCode(...new Uint8Array(new Int8Array(v).buffer)));
    expect(closest([0.1, 0.9, 0], { calme: b([127, 0, 0]), tension: b([5, 60, 0]) })).toBe('tension');
  });
});

describe('goût appris', () => {
  // a user who always wants wide panels in pan and tall ones in push; the auto edit says zoom-in everywhere
  const rows = (n: number, want: (x: number[], k: number) => Motion): Choice[] => Array.from({ length: n }, (_, i) => {
    const k = (i * 7919) % 101, x = [(k - 50) / 25, ((i * 31) % 17) / 17, 0.5, 0.3, i % 3, 0, (i % 10) / 9, 0, 0];
    return { p: 'v' + (i % 6), x, layout: 'full', layout0: 'full', motion: want(x, k), motion0: 'zoom-in' };
  });
  it('une habitude nette est apprise, vérifiée sur des vidéos jamais vues, puis appliquée aux plans non touchés', async () => {
    const t = await learnTaste(rows(150, (x) => (x[0] > 0 ? 'pan-right' : 'zoom-in')));
    expect(t.motion!.use).toBe(true); expect(t.motion!.right).toBeGreaterThan(0.9); expect(t.layout).toBeNull();
    const p = newProject(), a = { duration: 2, layout: 'full' as const, motion: 'zoom-in' as const, style: 'x' };
    p.pages = [{ id: 'p', mediaId: 'p', name: 'p', width: 1000, height: 1500, kind: 'story' } as never];
    const s = (id: string, motion: Motion) => newShot(p, { id, pageId: 'p', rect: { x: 0, y: 0, w: 900, h: 200 }, layout: 'full', motion, auto: a });
    p.shots = [s('a', 'zoom-in'), s('b', 'zoom-out')];
    const r = withTaste(p, t);
    expect(r.project.shots.map((q) => q.motion)).toEqual(['pan-right', 'zoom-out']);
    expect(r.project.shots[0].auto!.motion).toBe('pan-right');
    expect(choicesOf(p)[1]).toMatchObject({ motion: 'zoom-out', motion0: 'zoom-in' }); expect(featuresOf(p, p.shots[0], 0, 2)).toHaveLength(9);
  });
  it('des changements au hasard n’apprennent rien : le montage reste celui de Forge', async () => {
    const t = await learnTaste(rows(150, (_, k) => (['zoom-in', 'zoom-in', 'zoom-in', 'pan-right', 'zoom-out'] as Motion[])[(k * 37) % 5]));
    expect(t.motion!.use).toBe(false);
    const p = newProject(); expect(withTaste(p, t).project).toBe(p);
    expect((await learnTaste(rows(20, () => 'zoom-out'))).motion).toBeNull();
  });
  it('export des choix au format que TRL lit', () => {
    expect(JSON.parse(verdictsJsonl([{ prompt: 'a', completion: '{}', label: false, at: 'x' }]))).toEqual({ prompt: 'a', completion: '{}', label: false });
  });
});

describe('aperçu sur machine lente', () => {
  it('la définition baisse quand les images arrivent en retard, jamais sous 35 %, et reste entière sinon', () => {
    expect(lowerScale(Array(12).fill(16), 1)).toBe(1);
    expect(lowerScale(Array(12).fill(90), 1)).toBeLessThan(1);
    expect(lowerScale(Array(12).fill(90), 0.36)).toBeGreaterThanOrEqual(0.35);
  });
});
