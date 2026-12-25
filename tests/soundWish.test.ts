import { describe, expect, it } from 'vitest';
import { COLOURS, planOf, wishFor } from '../src/engine/compose';
import { energyOf } from '../src/engine/energy';
import { NOISES, noiseFor, noiseFromWords, noisyShots } from '../src/engine/soundWish';
import { withStagedFinish } from '../src/engine/staging';
import { layoutShots } from '../src/engine/timeline';
import { clausesOf, trailerRanges } from '../src/engine/trailer';
import { edit } from './stagedEdit';

const x = withStagedFinish(edit(), 'cases'), s = x.shots[3];
describe('bruitage sur mesure', () => {
  it('reconnaît ce qu’on entend dans une case, ce qui est vu avant ce qui est seulement dit', () => {
    expect(noiseFor(x, { ...s, desc: 'a man standing in heavy rain' }, 'il marche vers eux')!.name).toBe('Pluie'); expect(noiseFor(x, { ...s, desc: undefined, text: undefined }, 'Tout EXPLOSE autour de lui !')!.name).toBe('Explosion');
    expect(noiseFor(x, { ...s, desc: undefined, text: undefined }, 'il pense à son ami')).toBeNull();
    for (const n of NOISES) { expect(n.text).toMatch(/^[A-Z][\w ,.:'-]+\.$/); expect(n.seconds).toBeLessThanOrEqual(6); expect(n.when.global).toBe(false); }
  });
  it('tes propres mots passent tels quels quand ils sont précis', () => {
    expect(noiseFromWords(s, 'pluie')!.text).toMatch(/rain/i); expect(noiseFromWords(s, 'An old wooden door creaking slowly in the wind')!.text).toBe('An old wooden door creaking slowly in the wind'); expect(noiseFromWords(s, '  ')).toBeNull();
  });
  it('quelques cases seulement, espacées, et jamais là où un bruitage est déjà posé', () => {
    const p = { ...x, shots: x.shots.map((q) => ({ ...q, desc: 'explosion, fire' })) }, list = noisyShots(p), at = list.map((w) => layoutShots(p).find((t) => t.shot.id === w.shot)!.start);
    expect(list.length).toBeGreaterThan(1); expect(list.length).toBeLessThanOrEqual(8); at.slice(1).forEach((t, i) => expect(t - at[i]).toBeGreaterThan(6));
    const full = { ...p, audio: [...p.audio, { id: 'sf', kind: 'sfx' as const, name: 'x', mediaId: 'm', start: 0, offset: 0, duration: 999, sourceDuration: 999, volume: 1, fadeIn: 0, fadeOut: 0 }] }; expect(noisyShots(full)).toEqual([]);
  });
});
describe('musique sur ton histoire', () => {
  it('le déroulé suit l’énergie du montage, et le moteur l’accepte', () => {
    const e = energyOf(x), rise = { ...e, v: e.v.map((_, i) => i / e.v.length) }, plan = planOf(rise, 'epique'); expect(plan.length).toBeGreaterThanOrEqual(3); expect(plan.length).toBeLessThanOrEqual(8);
    expect(plan.findIndex((t) => /climax/i.test(t))).toBeGreaterThan(plan.length / 2 - 1); expect(planOf(rise, 'epique')).toEqual(plan);
    for (const m of Object.keys(COLOURS) as (keyof typeof COLOURS)[]) expect(wishFor(m, 0, 40, 0, planOf(e, m)).wish.plan.replace(/\[[\w -]+\]/g, '').trim()).toBe('');
  });
});
describe('bande-annonce', () => {
  it('des phrases entières, dans l’ordre, quinze secondes au plus, qui commence au premier mot', () => {
    const r = trailerRanges(x); expect(r.length).toBeGreaterThanOrEqual(3); expect(r.reduce((t, q) => t + q.e - q.s, 0)).toBeLessThanOrEqual(15.5); expect(r[0].s).toBeLessThan(1); expect(r[0].why).toBe('accroche');
    r.slice(1, -1).forEach((q, i) => expect(q.s).toBeGreaterThanOrEqual(r[i].e - 0.21)); expect(r.at(-1)!.why).toMatch(/question|juste avant/);
    for (const a of x.audio) if (a.kind === 'voice') for (const w of a.words!.filter((v) => v.s >= a.offset && v.e <= a.offset + a.duration)) { const t = a.start + w.s - a.offset, e = a.start + w.e - a.offset; for (const q of r) { expect(t < q.s - 0.001 && e > q.s + 0.07, w.w).toBe(false); expect(t < q.e - 0.15 && e > q.e + 0.001, w.w).toBe(false); } }
  });
  it('une vidéo trop courte n’en a pas', () => { expect(trailerRanges({ ...x, audio: [] })).toEqual([]); expect(clausesOf([])).toEqual([]); });
});
