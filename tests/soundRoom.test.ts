import { describe, expect, it } from 'vitest';
import type { AudioClip, Diagram, Project, Word } from '../src/types';
import { AIR_DB, airSound, airSpans } from '../src/engine/roomTone';
import { coveredWords, cutEnds, stillThere, THERE, wordsOf } from '../src/engine/relisten';
import { BANDS, bandsOf, roomFor, withRoom } from '../src/engine/voiceRoom';
import { rng } from '../src/engine/rng';
import { skyOf, skySounds } from '../src/engine/skySounds';
import { instantOf } from '../src/engine/viz/instant';

const SR = 48000;
const clip = (kind: 'voice' | 'music', start: number, duration: number, more: Partial<AudioClip> = {}) => ({ id: kind + start, kind, name: kind, mediaId: kind, start, offset: 0, duration, volume: 1, fadeIn: 0, fadeOut: 0, ...more }) as AudioClip;
const db = (x: Float32Array, a = 0, b = x.length) => { let e = 0; for (let i = a; i < b; i++) e += x[i] * x[i]; return 10 * Math.log10(e / (b - a) + 1e-14); };
const words = (...l: [string, number, number][]): Word[] => l.map(([w, s, e]) => ({ w, s, e }));

describe('L’air de la pièce', () => {
  const mix = { voiceClean: true, target: -14, rich: true, air: true } as Project['mix'];
  it('d’un bout à l’autre de la voix, jamais sous une musique, jamais sans être demandé', () => {
    const v = [clip('voice', 0, 4), clip('voice', 4.4, 6)];
    expect(airSpans({ audio: v, mix })).toEqual([{ s: 0, e: 10.9 }]);
    expect(airSpans({ audio: v, mix: { ...mix!, air: undefined } })).toEqual([]);
    expect(airSpans({ audio: v, mix: { ...mix!, rich: false } })).toEqual([]);
    expect(airSpans({ audio: [...v, clip('music', 0, 11)], mix })).toEqual([]);
    expect(airSpans({ audio: [...v, clip('music', 4, 3), clip('music', 7.05, 2)], mix })).toEqual([{ s: 0, e: 4 }, { s: 9.05, e: 10.9 }]);
  });
  it('très bas, constant, et la boucle ne claque pas', () => {
    const x = airSound(0, SR); expect(db(x)).toBeCloseTo(AIR_DB, 1);
    const l = Array.from({ length: 14 }, (_, k) => db(x, k * SR * 0.5, (k + 1) * SR * 0.5)); expect(Math.max(...l) - Math.min(...l)).toBeLessThan(2.5);
    let step = 0; for (let i = 1; i < x.length; i++) step = Math.max(step, Math.abs(x[i] - x[i - 1])); expect(Math.abs(x[0] - x[x.length - 1])).toBeLessThanOrEqual(step);
  });
});

describe('La vidéo finie réécoutée', () => {
  it('une prise qui s’arrête pendant que la voix sonne encore', () => {
    const src = { words: words(['Le', 0.2, 0.3], ['phare', 0.4, 0.9], ['tombe', 2, 2.5]), sourceDuration: 5 }, level = (_: string, t: number) => (t > 0.2 && t < 0.95) || (t > 2 && t < 2.55) ? -20 : -70, loud = () => -40;
    const p = (end: number) => ({ audio: [clip('voice', 0, end, src), clip('voice', end, 3, { ...src, offset: 1.9, words: src.words })] });
    expect(cutEnds(p(0.7), level, loud)).toEqual([{ t: 0.4, word: 'phare', why: 'coupé' }]);
    expect(cutEnds(p(1.1), level, loud)).toEqual([]);
    // the take only split in two, and going on: nothing is cut
    expect(cutEnds({ audio: [clip('voice', 0, 0.7, src), clip('voice', 0.7, 3, { ...src, offset: 0.7 })] }, level, loud)).toEqual([]);
    // the beginning of a word said again in the next take is not a word of this one
    expect(cutEnds(p(0.5), level, loud)).toEqual([]);
  });
  it('le mot est encore là quand la voix domine, même en retard ; plus là sans sa fin, ou couvert', () => {
    const sr = 16000, r = rng(5), v = Float32Array.from({ length: sr * 3 }, (_, i) => 0.2 * Math.sin(i * 0.05 + 3 * Math.sin(i * 0.0011)) + 0.1 * Math.sin(i * 0.31 + 1)), late = new Float32Array(sr * 3); late.set(v.subarray(0, sr * 3 - 300), 300);
    const w = words(['Le', 0.3, 0.5], ['phare', 0.6, 1], ['est', 1.1, 1.3], ['« tombé ».', 1.5, 2]), hurt = (from: number, to: number, f: (x: number) => number) => late.map((x, i) => (i > from * sr && i < to * sr ? f(x) : x));
    expect(stillThere(v, late, sr, 0.6, 1).k).toBeGreaterThan(0.95); expect(stillThere(v, late, sr, 0.6, 1).lag).toBe(300);
    expect(coveredWords(w, v, late, sr)).toEqual([]); expect(coveredWords(w, v, late.map((x) => x * 0.4 + 0.03 * (r() - 0.5)), sr)).toEqual([]);
    expect(coveredWords(w, v, hurt(0.8, 1.05, () => 0), sr)).toEqual([{ t: 0.6, word: 'phare', why: 'couvert' }]);
    expect(coveredWords(w, v, hurt(1.45, 2.1, (x) => x * 0.2 + (r() - 0.5)), sr)).toEqual([{ t: 1.5, word: 'tombé', why: 'couvert' }]); expect(THERE).toBeLessThan(0.57);
    // the silence of the voice is not a word lost
    expect(coveredWords(w, new Float32Array(sr * 3), late, sr)).toEqual([]);
  });
  it('les mots du montage, à leur place dans la vidéo', () => {
    expect(wordsOf({ audio: [clip('voice', 10, 1, { offset: 2, words: words(['avant', 1, 1.5], ['ici', 2.2, 2.6], ['après', 3.4, 3.8]) })] })).toEqual([{ w: 'ici', s: 10.2, e: 10.6 }]);
  });
});

describe('La place de la voix dans la musique', () => {
  const tone = (f: number, a: number, n = SR * 4) => Float32Array.from({ length: n }, (_, i) => a * Math.sin((2 * Math.PI * f * i) / SR));
  it('seulement les notes où la musique couvre les mots, et rien d’autre', () => {
    const voice = tone(200, 0.1).map((x, i) => x + [400, 800, 1500, 3000].reduce((n, f) => n + 0.06 * Math.sin((2 * Math.PI * f * i) / SR), 0)), over = tone(1400, 0.05), aside = tone(60, 0.02);
    const read = (m: Float32Array) => (kind: string, s: number, e: number) => (kind === 'music' ? m : voice).slice(Math.round(s * SR), Math.round(e * SR));
    const ph = [{ s: 0, e: 1.2 }, { s: 1.4, e: 2.6 }, { s: 2.8, e: 4 }], cut = roomFor(ph, read(over) as never, SR);
    expect(cut.some((r) => r.f === 1400 && r.db < -1.5)).toBe(true); expect(cut.every((r) => BANDS.includes(r.f as never) && r.db < 0 && r.db > -9)).toBe(true);
    expect(roomFor(ph, read(aside) as never, SR)).toEqual([]);
    const at = BANDS.indexOf(1400 as never), after = bandsOf(withRoom(over, SR, cut), SR); expect(after[at]).toBeLessThan(bandsOf(over, SR)[at] - 1);
    expect(db(withRoom(aside, SR, cut))).toBeCloseTo(db(aside), 0);
  });
});

describe('Un son pour chaque scène filmée', () => {
  const scene = (comp: string, at?: number) => ({ kind: 'stars', comp, visual: 'cinema', title: '', nodes: [], states: at == null ? [] : [{ at }] }) as unknown as Diagram;
  it('le coup s’entend quand il se voit, et rien ne dépasse la scène', () => {
    for (const c of ['trounoir', 'soleil', 'lune', 'portail', 'ville', 'collision']) for (const dur of [2, 5, 9]) {
      const l = skySounds(scene(c), dur); expect(l.length, c).toBeGreaterThan(0);
      for (const x of l) { expect(x.t, c).toBeGreaterThanOrEqual(0); expect(x.t, c).toBeLessThan(dur); expect(skyOf(x.kind)).toBeTruthy(); }
    }
    expect(skySounds(scene('soleil', 3), 6).find((x) => x.kind === 'eclat')!.t).toBe(instantOf(scene('soleil', 3), 6));
    expect(instantOf(scene('soleil', 3), 6)).toBe(3);
  });
  it('un schéma ordinaire reste muet', () => {
    expect(skySounds({ ...scene('soleil'), kind: 'bars' } as unknown as Diagram, 5)).toEqual([]); expect(skySounds(scene('orbites'), 5)).toEqual([]); expect(skyOf('rien')).toBeNull();
  });
  it('les sons : ni saturés, ni coupés net, les mêmes à chaque fois', () => {
    for (const k of ['gronde', 'mondes', 'eclat', 'fend', 'passage', 'gouffre', 'relais', 'courant']) {
      const { sec, fill } = skyOf(k)!, n = Math.round(sec * 24000), make = () => { const l = new Float32Array(n), r = new Float32Array(n); fill(l, r, 24000); return l; }, x = make();
      expect(x.every(Number.isFinite), k).toBe(true); expect(Math.max(...x.map(Math.abs)), k).toBeLessThan(0.95); expect(Math.abs(x[n - 1]), k).toBeLessThan(0.01); expect(make()).toEqual(x);
    }
  });
});
