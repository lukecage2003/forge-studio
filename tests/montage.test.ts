import { describe, expect, it } from 'vitest';
import { findRepairs, repairTake } from '../src/engine/lavWatch';
import { coverAt } from '../src/engine/grid';
import { paceIssues, splitHeld, LONG_HOLD } from '../src/engine/twin';
import { audioKindOf, isSpeech } from '../src/engine/audioCheck';
import { joinElisions } from '../src/engine/whisper';
import { newProject, newShot } from '../src/store';
import { videoDuration } from '../src/engine/timeline';
import { rng, hashSeed } from '../src/engine/rng';

const SR = 48000;
const vowel = (n: number, amp = 0.2, f0 = 120) => Float32Array.from({ length: n }, (_, i) => { let v = 0; for (let k = 1; k <= 25; k++) v += Math.sin((2 * Math.PI * f0 * k * i) / SR) / k; return amp * v / 2; });
const thump = () => Float32Array.from({ length: Math.round(SR * 0.09) }, (_, i) => 0.5 * Math.sin((2 * Math.PI * 30 * i) / SR) * Math.exp(-i / (SR * 0.04)));
const quiet = (s: number) => { const r = rng(hashSeed('q' + s)); return Float32Array.from({ length: Math.round(s * SR) }, () => (r() - 0.5) * 0.001); };
const cat = (...a: Float32Array[]) => { const o = new Float32Array(a.reduce((n, x) => n + x.length, 0)); let k = 0; for (const x of a) { o.set(x, k); k += x.length; } return o; };
const band = (x: Float32Array, a: number, b: number) => { let e = 0; for (let i = Math.floor(a * SR); i < Math.floor(b * SR); i++) e += x[i] * x[i]; return 10 * Math.log10(e + 1e-12); };

describe('Réparer plosives et frottements (copie, original intact)', () => {
  it('la plosive perd son coup sourd ; la voix autour ne bouge pas', () => {
    const x = cat(quiet(1), vowel(SR), thump(), vowel(SR));
    const r = findRepairs(x, SR);
    expect(r.map((q) => q.kind)).toContain('plosive');
    const y = repairTake(x, SR, r);
    const p = r.find((q) => q.kind === 'plosive')!;
    expect(band(x, p.s, p.e) - band(y, p.s, p.e)).toBeGreaterThan(10);
    // a second away from the repair: the voice is the same sample for sample
    expect(Array.from(y.subarray(SR * 1.2, SR * 1.3))).toEqual(Array.from(x.subarray(SR * 1.2, SR * 1.3)));
    expect(x[Math.round((p.s + p.e) / 2 * SR)]).not.toBe(y[Math.round((p.s + p.e) / 2 * SR)]);
  });
  it('un frottement est baissé de 12 dB', () => {
    const r0 = rng(hashSeed('cloth')); let lp = 0;
    const cloth = Float32Array.from({ length: SR * 0.4 }, () => { lp += 0.11 * ((r0() * 2 - 1) - lp); return lp * 0.15; });
    const x = cat(quiet(1), cloth, quiet(0.5));
    const r = findRepairs(x, SR);
    expect(r.map((q) => q.kind)).toEqual(['frottement']);
    const y = repairTake(x, SR, r), q = r[0];
    expect(band(x, q.s + 0.02, q.e - 0.02) - band(y, q.s + 0.02, q.e - 0.02)).toBeCloseTo(12, 0);
  });
  it('voix propre : rien à réparer', () => { expect(findRepairs(cat(quiet(1), vowel(SR * 3)), SR)).toEqual([]); });
});

describe('Voix déposée : reconnue comme voix, jamais rangée en musique', () => {
  it('les fichiers du DJI Mic, du téléphone… sont la voix ; « musique » reste de la musique', () => {
    expect(audioKindOf('DJI_28_20261218_195527.WAV', null, SR)).toBe('voice');
    expect(audioKindOf('Enregistrement 12.m4a', null, SR)).toBe('voice');
    expect(audioKindOf('musique epic.mp3', null, SR)).toBe('music');
  });
  it('sans indice dans le nom : la parole (avec ses pauses) est une voix, un son continu est de la musique', () => {
    const speech = cat(quiet(0.5), vowel(SR * 0.6), quiet(0.3), vowel(SR * 0.4), quiet(0.4), vowel(SR * 0.8), quiet(0.5), vowel(SR * 0.5), quiet(0.3));
    expect(isSpeech(speech, SR)).toBe(true);
    const music = Float32Array.from({ length: SR * 4 }, (_, i) => 0.2 * Math.sin((2 * Math.PI * 220 * i) / SR) * (0.8 + 0.2 * Math.sin((2 * Math.PI * 0.5 * i) / SR)));
    expect(isSpeech(music, SR)).toBe(false);
    expect(audioKindOf('fichier.wav', music, SR)).toBe('music');
  });
});

describe('Transcription : « c’est » jamais coupé', () => {
  it('« c » + « \'est » → « c\'est », « l » + « \'ombre » → « l\'ombre », mots normaux intacts', () => {
    const w = (x: string, s: number) => ({ w: x, s, e: s + 0.2 });
    expect(joinElisions([w('Tout', 0), w('meurt,', 0.3), w('c', 0.6), w("'est", 0.7), w('dans', 1), w('l', 1.3), w('’ombre', 1.4)]).map((x) => x.w)).toEqual(['Tout', 'meurt,', "c'est", 'dans', 'l’ombre']);
  });
});

describe('Couverture choisie automatiquement', () => {
  it('la case la plus forte (grande, personnages), au milieu de son plan', () => {
    const p = newProject(); p.format = '9:16';
    p.pages = [{ id: 'pg', name: 'p', kind: 'story', width: 2000, height: 3000 } as never];
    p.shots = [
      newShot(p, { pageId: 'pg', duration: 3, layout: 'full', rect: { x: 0, y: 0, w: 400, h: 400 } }),
      { ...newShot(p, { pageId: 'pg', duration: 4, layout: 'full', rect: { x: 0, y: 500, w: 1800, h: 1400 } }), chars: ['Galactus', 'Silver Surfer'] },
      newShot(p, { pageId: 'pg', duration: 3, layout: 'full', rect: { x: 0, y: 2000, w: 500, h: 500 } }),
    ];
    const c = coverAt(p);
    expect(c.t).toBeGreaterThan(3); expect(c.t).toBeLessThan(7);
    expect(c.why).toContain('case');
  });
});

describe('Rythme de la version dans l’autre langue', () => {
  it('une image tenue plus de 6 s : coupée en deux, la case suivante de la page prend la suite, même durée totale', () => {
    const p = newProject();
    p.pages = [{ id: 'pg', name: 'p', kind: 'story', width: 1000, height: 1500, panels: [{ x: 0, y: 0, w: 500, h: 500 }, { x: 500, y: 0, w: 500, h: 500 }] } as never];
    p.shots = [newShot(p, { pageId: 'pg', duration: 9, rect: { x: 0, y: 0, w: 500, h: 500 } }), newShot(p, { pageId: 'pg', duration: 3, rect: { x: 500, y: 0, w: 500, h: 500 } })];
    expect(paceIssues(p).map((s) => s.id)).toEqual([p.shots[0].id]);
    const q = splitHeld(p, p.shots[0].id);
    expect(q.shots).toHaveLength(3);
    expect(q.shots[1].rect).toEqual({ x: 500, y: 0, w: 500, h: 500 });
    expect(videoDuration(q)).toBeCloseTo(videoDuration(p), 3);
    expect(paceIssues(q)).toEqual([]);
    expect(Math.max(...q.shots.map((s) => s.duration))).toBeLessThanOrEqual(LONG_HOLD);
  });
});
