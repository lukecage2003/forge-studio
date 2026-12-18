import { describe, expect, it } from 'vitest';
import { projectSettings } from '../src/lib/encyclopedie';

describe('Encyclopédie: project settings of a series part', () => {
  it('keeps the known settings with valid values, drops the rest', () => {
    const p = projectSettings({ name: 'Partie 1 — Tout meurt', episode: 1, sourceTag: true, progressBar: true, loopEnd: true, accent: '#8E6CFF',
      subtitleStyle: { keywords: true }, autoSfx: { on: true, volume: 3 }, mix: { voiceClean: true, target: -14 }, hack: 'x' });
    expect(p.name).toBe('Partie 1 — Tout meurt');
    expect(p.episode).toBe(1);
    expect(p.sourceTag && p.progressBar && p.loopEnd).toBe(true);
    expect(p.accent).toBe('#8E6CFF');
    expect(p.subtitleStyle?.keywords).toBe(true);
    expect(p.autoSfx).toMatchObject({ on: true, volume: 1 });
    expect(p.mix).toMatchObject({ voiceClean: true, target: -14 });
    expect('hack' in p).toBe(false);
    expect(projectSettings({ accent: 'red', episode: -2, progressBar: 'oui', mix: { voiceClean: true, target: 40 } })).toEqual({ mix: expect.objectContaining({ target: null }) });
    expect(projectSettings(null)).toEqual({});
  });
});

import { isLavalier } from '../src/engine/voicepro';
describe('DJI Mic 2 recognised by the names Windows gives its receiver', () => {
  it('knows the receiver', () => {
    for (const n of ['Microphone (DJI MIC 2)', 'Wireless Microphone RX', 'Micro (2- Wireless Microphone RX)', 'DJI Mic 2 RX']) expect(isLavalier(n)).toBe(true);
    expect(isLavalier('Microphone (Realtek(R) Audio)')).toBe(false);
  });
});

import { bareSubtitles, bareWord } from '../src/engine/render';
describe('TikTok subtitles without punctuation', () => {
  it('strips punctuation, keeps apostrophes inside words, drops empty words', () => {
    expect(bareWord('MEURT.')).toBe('MEURT');
    expect(bareWord('«')).toBe('');
    expect(bareWord("T'Challa,")).toBe("T'Challa");
    expect(bareWord('elle-même…')).toBe('elle-même');
    const [s] = bareSubtitles([{ s: 0, e: 2, text: '« Tout meurt. »', words: [{ w: '«', s: 0, e: 0.1 }, { w: 'Tout', s: 0.1, e: 0.5 }, { w: 'meurt.', s: 0.5, e: 1 }, { w: '»', s: 1, e: 1.1 }] }]);
    expect(s.text).toBe('Tout meurt');
    expect(s.words.map((w) => w.w)).toEqual(['Tout', 'meurt']);
    expect(projectSettings({ subtitleStyle: { noPunct: true } }).subtitleStyle?.noPunct).toBe(true);
  });
});
