import { describe, expect, it } from 'vitest';
import { energyAt, energyOf, softSpots, weightOf } from '../src/engine/energy';
import { calm, cameraTime, dropAt, isBreaking, MOMENT_GAP, momentsFor, shards, strongWord, wordPlace, withMoment, withTouch, type Figure } from '../src/engine/moments';
import { narration } from '../src/engine/narration';
import { rng } from '../src/engine/rng';
import { soundPlan, withoutDrums } from '../src/engine/soundMoments';
import { withMoments, withStagedFinish } from '../src/engine/staging';
import { layoutShots } from '../src/engine/timeline';
import type { Project, Shot } from '../src/types';
import { edit } from './stagedEdit';

const base = withStagedFinish({ ...edit(), moments: 0, effects: 'riches' }, 'cases'), kindOf = (s: Shot) => s.stage?.moment?.kind ?? (isBreaking(s.transition) ? s.transition : undefined);
const say = (p: Project, i: number, text: string): Project => {
  const t = layoutShots(p)[i], a = p.audio.find((x) => x.kind === 'voice')!, kept = a.words!.filter((w) => a.start + w.e - a.offset < t.start || a.start + w.s - a.offset > t.end), list = text.split(' '), step = (t.end - t.start - 0.3) / list.length;
  const words = [...kept, ...list.map((w, k) => ({ w, s: a.offset + t.start - a.start + 0.1 + k * step, e: a.offset + t.start - a.start + 0.05 + (k + 1) * step }))].sort((x, y) => x.s - y.s);
  return { ...p, audio: p.audio.map((x) => (x === a ? { ...a, words } : x)) };
};

describe('moments forts : le choix', () => {
  it('peu nombreux et espacés, davantage dans une longue vidéo, aucun au niveau zéro', () => {
    expect([momentsFor(60, 0), momentsFor(60, 1), momentsFor(60, 2)]).toEqual([0, 3, 5]);
    expect(momentsFor(3600, 1)).toBeGreaterThan(90); expect(momentsFor(3600, 1)).toBeLessThan(130);
    expect(base.shots.some((s) => s.stage?.moment)).toBe(false);
    const x = withMoments({ ...base, moments: 2 }), at = layoutShots(x).filter((t) => kindOf(t.shot)).map((t) => t.start);
    expect(at.length).toBeGreaterThan(0); expect(at.length).toBeLessThanOrEqual(momentsFor(40, 2)); at.slice(1).forEach((t, i) => expect(t - at[i]).toBeGreaterThanOrEqual(MOMENT_GAP[2] - 0.01));
  });
  it('le même montage donne toujours les mêmes moments, et chacun dit pourquoi', () => {
    const a = withMoments({ ...base, moments: 2 }), b = withMoments({ ...base, moments: 2 }); expect(b.shots).toEqual(a.shots);
    for (const s of a.shots) if (kindOf(s)) expect(s.why).toMatch(/·|:/);
  });
  it('retirer un moment rend la case telle qu’elle était ; relancer n’en empile jamais deux', () => {
    const a = withMoments({ ...base, moments: 2 }), again = withMoments(a), none = withMoments({ ...a, moments: 0 });
    expect(again.shots).toEqual(a.shots);
    // a silence opened before a blow stays: only the pictures come back
    none.shots.forEach((s, i) => { expect(s.transition).toBe(base.shots[i].transition); expect(s.relief).toEqual(base.shots[i].relief); expect(s.sfx).toBe(base.shots[i].sfx); });
  });
  it('ce que tu choisis toi-même reste, avec ce qui entoure la case', () => {
    const id = base.shots[4].id, a = withTouch(withMoment(base, id, 'eclats')!, id, { edge: 'casse', hush: true }), b = withMoment(a, id, 'tombe')!, s = b.shots[4];
    expect(s.transition).toBe('tombe'); expect(s.stage!.moment).toMatchObject({ edge: 'casse', hush: true, own: true }); expect(s.stage!.moment!.was!.transition).toBe(base.shots[4].transition);
    const c = withMoments({ ...b, moments: 2 }); expect(c.shots[4].transition).toBe('tombe'); expect(withMoments({ ...b, moments: 0 }).shots[4].transition).toBe('tombe');
    expect(calm(s).transition).toBe(base.shots[4].transition); expect(calm(s).stage!.moment).toBeUndefined();
    expect(withTouch(b, id, { edge: null }).shots[4].stage!.moment!.edge).toBeUndefined();
    // the first panel follows nothing: it cannot break the one before it
    expect(withMoment(base, base.shots[0].id, 'eclats')).toBeNull(); expect(withMoment(base, id, 'bruit')).toBeNull();
  });
  it('l’histoire commande : ça casse, ça tombe, on change d’époque', () => {
    const words = (p: Project) => narration(p).sentences.flatMap((s) => s.words).length;
    for (const [i, text, want] of [[5, 'tout explose et vole en éclats', 'eclats'], [5, 'il tombe dans le vide', 'tombe']] as const) {
      const x = withMoments({ ...say(base, i, text), moments: 2 }); expect(words(x)).toBeGreaterThan(10);
      expect(x.shots.map((s) => s.transition), text).toContain(want);
    }
  });
});

describe('moments forts : le mouvement', () => {
  it('la caméra part d’un coup sur le mot fort, sans changer ni son départ ni son arrivée', () => {
    const s = { ...base.shots[2], duration: 3, stage: { ...base.shots[2].stage!, moment: { ramp: 1.5 } } };
    expect(cameraTime(s, 0)).toBeCloseTo(0, 3); expect(cameraTime(s, 1)).toBeCloseTo(1, 3);
    const v = (p: number) => cameraTime(s, p + 0.02) - cameraTime(s, p); expect(v(0.5)).toBeGreaterThan(3 * v(0.1)); expect(v(0.5)).toBeGreaterThan(3 * v(0.85));
    for (let p = 0; p < 0.98; p += 0.02) expect(v(p)).toBeGreaterThanOrEqual(-1e-9);
    const still = { ...s, stage: { ...s.stage, moment: { still: 0.6 } } }; expect(cameraTime(still, 0.85)).toBeCloseTo(cameraTime(still, 0.99), 6);
  });
  it('les éclats couvrent toute la case, sans trou ni recouvrement', () => {
    const area = (q: { x: number; y: number }[]) => Math.abs(q.reduce((n, a, i) => { const b = q[(i + 1) % q.length]; return n + a.x * b.y - b.x * a.y; }, 0) / 2);
    for (const hit of [{ x: 300, y: 200 }, { x: 20, y: 390 }]) { const all = shards(600, 400, hit, 26, rng(7)); expect(all.length).toBeGreaterThan(12); expect(all.reduce((n, p) => n + area(p.poly), 0) / (600 * 400)).toBeCloseTo(1, 2); }
  });
  it('la case qui tombe arrive à sa place et y reste', () => { expect(dropAt(0)).toBeCloseTo(0, 3); expect(dropAt(1)).toBeCloseTo(1, 3); expect(Math.max(...Array.from({ length: 50 }, (_, i) => dropAt(i / 50)))).toBeLessThan(1.05); });
  it('le mot fort n’est jamais un petit mot', () => {
    const w = (l: string) => l.split(' ').map((x, i) => ({ w: x, s: i * 0.3, e: i * 0.3 + 0.25 }));
    expect(['trahi', 'frère']).toContain(strongWord(w('et il a trahi son frère'))!.text.toLowerCase()); expect(strongWord(w('et il a de la'))).toBeNull();
  });
  it('un mot placé derrière quelqu’un reste lisible, ou n’est pas mis', () => {
    const n = 16, fig = (f: (x: number, y: number) => boolean): Figure => ({ box: { x: 0, y: 0, w: 1, h: 1 }, touch: { l: false, t: false, r: false, b: true }, n, grid: Float32Array.from({ length: n * n }, (_, i) => +f((i % n) / n, Math.floor(i / n) / n)) });
    const card = { x: 0, y: 0, w: 1080, h: 900 }, panel = { x: 0, y: 0, w: 1080, h: 900 };
    expect(wordPlace(fig((x, y) => y > 0.35 && x > 0.35 && x < 0.65), panel, card, 900, 150)).not.toBeNull(); expect(wordPlace(fig(() => true), panel, card, 900, 150)).toBeNull();
    // a body down the middle hides under a third of the word, but three letters of nine: « PER…ENT » is not a word any more
    const body = fig((x) => x > 0.36 && x < 0.64); expect(wordPlace(body, panel, card, 1000, 150)).not.toBeNull(); expect(wordPlace(body, panel, card, 1000, 150, [], 0, 9, 20)).toBeNull();
    // never cut by the top of the frame
    const tall = fig((x) => x > 0.4 && x < 0.6); expect(wordPlace(tall, panel, card, 900, 150)!).toBeLessThan(0); expect(wordPlace(tall, panel, card, 900, 150, [], 0, 0, 20)!).toBeGreaterThanOrEqual(20);
    // one letter of a long word may go, none of a short one
    const arm = fig((x) => x > 0.49 && x < 0.55); expect(wordPlace(arm, panel, card, 1000, 150, [], 0, 9, 20)).not.toBeNull();
    const half = fig((x) => x > 0.2 && x < 0.5); expect(wordPlace(half, panel, card, 1000, 150, [], 0, 4, 20)).toBeNull();
  });
});

describe('courbe d’énergie', () => {
  it('suit le montage, entre 0 et 1, et coûte peu pour une heure de vidéo', () => {
    const e = energyOf(base); expect(e.v).toHaveLength(base.shots.length); for (const v of e.v) { expect(v).toBeGreaterThanOrEqual(0); expect(v).toBeLessThanOrEqual(1); }
    expect(weightOf({ ...base.shots[3], duration: 1, sfx: 'impact' })).toBeGreaterThan(weightOf({ ...base.shots[3], duration: 6 }));
    expect(energyAt(e, -5)).toBe(e.v[0]); expect(energyAt(e, 1e5)).toBe(e.v.at(-1));
    const long = { ...base, shots: Array.from({ length: 1500 }, (_, i) => ({ ...base.shots[i % base.shots.length], id: `l${i}` })) }, t = performance.now(); energyOf(long); expect(performance.now() - t).toBeLessThan(400);
  });
  it('montre un long passage où il ne se passe rien, et seulement lui', () => {
    const lively = { ...base.shots[3], duration: 1.1, sfx: 'impact' as const }, slow = { ...base.shots[3], duration: 6, sfx: 'none' as const, transition: 'cut' as const, stage: { plain: true } as Shot['stage'] };
    const p = { ...base, subtitles: [], shots: [...Array(14).fill(lively), slow, slow, slow, ...Array(14).fill(lively)].map((s, i) => ({ ...s, id: `q${i}` })) }, soft = softSpots(p);
    expect(soft).toHaveLength(1); expect(soft[0].from).toBeGreaterThan(14); expect(soft[0].to).toBeLessThan(35); expect(softSpots({ ...p, shots: p.shots.filter((s) => s.duration < 2) })).toEqual([]);
  });
});

describe('le son des moments', () => {
  it('la musique s’étouffe sur la case voulue, la batterie s’arrête avant et revient dessus', () => {
    const id = base.shots[6].id, t = layoutShots(base)[6], x = withTouch(base, id, { hush: true, drums: true }), plan = soundPlan(x);
    expect(plan.hush).toHaveLength(1); expect(plan.hush[0][0]).toBeCloseTo(t.start, 1); expect(plan.drums).toHaveLength(1); expect(plan.drums[0][1]).toBeCloseTo(t.start, 2); expect(plan.drums[0][0]).toBeLessThan(t.start - 1);
    expect(soundPlan(base)).toEqual({ hush: [], echo: [], drums: [] });
  });
  it('un écho ne couvre jamais le mot suivant', () => {
    const all = withTouch(base, base.shots[5].id, { echo: true }), next = narration(all).sentences.flatMap((s) => s.words);
    for (const e of soundPlan(all).echo) { const n = next.find((w) => w.s > e.e + 0.01); expect(e.until).toBeLessThanOrEqual((n?.s ?? 1e9) + 0.01); }
  });
  it('sans la batterie : les coups s’effacent, la note tenue reste', () => {
    const sr = 22050, n = sr * 2, r = rng(3), tone = Float32Array.from({ length: n }, (_, i) => 0.3 * Math.sin((2 * Math.PI * 220 * i) / sr)), hits = new Float32Array(n);
    for (let b = 0; b < 4; b++) for (let i = 0; i < 900; i++) hits[b * 11000 + 3000 + i] = (r() * 2 - 1) * 0.8 * Math.exp(-i / 180);
    const [out] = withoutDrums([tone.map((v, i) => v + hits[i])], sr), rms = (x: Float32Array, a: number, l: number) => Math.sqrt(x.slice(a, a + l).reduce((s, v) => s + v * v, 0) / l);
    // around a hit: far less of it; between two hits: the note as it was
    const left = Float32Array.from(out, (v, i) => v - tone[i]); expect(rms(left, 14000, 700)).toBeLessThan(rms(hits, 14000, 700) * 0.45); expect(rms(out, 19000, 3000) / rms(tone, 19000, 3000)).toBeGreaterThan(0.85);
  });
});
