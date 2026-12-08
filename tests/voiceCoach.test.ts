import { describe, expect, it } from 'vitest';
import { bestTake, breathRegions, hookAdvice, micAdvice, measureMic, missedWords, paceAdvice, paceWpm, prepSentence, takeScore } from '../src/engine/voiceCoach';
import type { Analysis } from '../src/engine/speech';

const W = (s: string, t0 = 0) => s.split(' ').map((w, i) => ({ w, s: t0 + i * 0.3, e: t0 + i * 0.3 + 0.25 }));

describe('coach de voix off', () => {
  it('prononciation : les mots du script que la transcription n’a pas compris', () => {
    expect(missedWords('Rorschach keeps fighting alone.', W('Rorschach keeps hiding alone.'))).toEqual(['fighting']);
    expect(missedWords('The Comedian is dead.', W('the comedian is dead'))).toEqual([]);
    expect(missedWords('Doctor Manhattan', W('doctor manhatan'))).toEqual([]); // close enough: heard
  });
  it('meilleure prise : la dernière, sauf si une précédente est nettement meilleure', () => {
    const s = 'Rorschach keeps fighting alone.';
    const good = takeScore(s, W('Rorschach keeps fighting alone'), []);
    const bad = takeScore(s, W('Rorschach keeps hiding'), [{ s: 0, e: 1, reason: 'filler', on: true }]);
    expect(good).toBeGreaterThan(bad);
    expect(bestTake([good, bad])).toBe(0);
    expect(bestTake([bad, good])).toBe(1);
    expect(bestTake([0.9, 0.85])).toBe(1);
  });
  it('rythme de lecture', () => {
    expect(paceWpm(30, 10)).toBe(180);
    expect(paceAdvice(120, 'en').state).toBe('slow');
    expect(paceAdvice(170, 'en').state).toBe('ok');
    expect(paceAdvice(230, 'en').state).toBe('fast');
  });
  it('respirations : sons doux et bruités entre les mots, pas dans les mots', () => {
    const n = 200, db = new Float32Array(n).fill(-70), zcr = new Float32Array(n).fill(0.05);
    for (let f = 20; f < 60; f++) { db[f] = -20; } // a word 0.2–0.6 s
    for (let f = 80; f < 110; f++) { db[f] = -45; zcr[f] = 0.4; } // a breath 0.8–1.1 s
    const a: Analysis = { db, zcr, floor: -70, speech: -20, duration: 2 };
    const r = breathRegions(a, [{ w: 'word', s: 0.2, e: 0.6 }]);
    expect(r).toHaveLength(1);
    expect(r[0].s).toBeCloseTo(0.8, 1);
  });
  it('test du micro : saturation, voix faible, pièce bruyante', () => {
    expect(micAdvice({ floor: -70, speech: -18, peak: -6 }).ok).toBe(true);
    expect(micAdvice({ floor: -70, speech: -18, peak: -0.2 }).tips[0]).toMatch(/sature/);
    expect(micAdvice({ floor: -44, speech: -20, peak: -6 }).tips.join()).toMatch(/bruyante/);
    const sr = 16000, pcm = new Float32Array(sr * 2);
    for (let i = 0; i < pcm.length; i++) pcm[i] = (i < sr ? 0.001 : 0.2) * Math.sin(i * 0.3);
    const m = measureMic(pcm, sr);
    expect(m.speech).toBeGreaterThan(m.floor + 30);
  });
  it('script préparé : phrase trop longue coupée à la virgule du milieu, mots difficiles repérés', () => {
    const p = prepSentence('When Doctor Manhattan appeared on live television in front of millions of viewers, everyone believed the government had finally won the cold war against everybody.');
    expect(p.long).toBe(true);
    expect(p.split?.[0]).toMatch(/viewers\.$/);
    expect(p.hard).toContain('Manhattan');
    expect(prepSentence('Rorschach keeps fighting alone.').long).toBe(false);
  });
  it('accroche : trop longue ou molle, une phrase plus forte proposée', () => {
    const h = hookAdvice(['Today we are going to talk about a very famous comic book from the eighties.', 'Rorschach keeps fighting alone.', 'Who killed the Comedian?']);
    expect(h.tips.join(' ')).toMatch(/3 s/);
    expect(h.tips.join(' ')).toMatch(/Today/);
    expect(h.better).toBe(2);
    expect(hookAdvice(['Who killed the Comedian?']).tips).toEqual([]);
  });
});
