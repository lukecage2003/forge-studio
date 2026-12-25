import { describe, expect, it } from 'vitest';
import { polishVoice, speechSpread } from '../src/engine/voicepro';
import { rng } from '../src/engine/rng';

const sr = 48000;
/** a synthetic voice: phrases alternately loud and quiet, voiced harmonics, some « s », and 40 Hz rumble */
function take(secs = 12) {
  const r = rng(3);
  return Float32Array.from({ length: sr * secs }, (_, i) => {
    const t = i / sr, phrase = Math.floor(t / 2), inP = t % 2;
    if (inP > 1.6) return 0.002 * Math.sin(2 * Math.PI * 40 * t);
    const lvl = phrase % 2 ? 0.08 : 0.4; // 14 dB apart
    const syl = (t % 0.25) < 0.17 ? Math.sin(Math.PI * ((t % 0.25) / 0.17)) : 0;
    const voiced = Math.sin(2 * Math.PI * 140 * t) + 0.6 * Math.sin(2 * Math.PI * 280 * t) + 0.3 * Math.sin(2 * Math.PI * 1100 * t);
    const s = (t % 1) > 0.9 ? (r() * 2 - 1) * 1.5 : 0; // « s » bursts
    return lvl * (syl * voiced * 0.5 + s * 0.3) + 0.02 * Math.sin(2 * Math.PI * 40 * t);
  });
}

describe('voix radio', () => {
  it('rapproche les phrases fortes et faibles, coupe le grondement et les sifflantes', () => {
    const x = take();
    const r = polishVoice([x], sr, 'radio');
    expect(r.report.levelSpreadAfter).toBeLessThan(r.report.levelSpreadBefore - 4);
    expect(r.report.rumbleCutDb).toBeGreaterThan(10);
    expect(r.report.sibilanceCutDb).toBeGreaterThan(0.5);
    let peak = 0; for (const v of r.channels[0]) peak = Math.max(peak, Math.abs(v));
    expect(20 * Math.log10(peak)).toBeLessThanOrEqual(-0.99);
  });
  it('« naturel » et « aucun » ne touchent pas au signal', () => {
    const x = take(4);
    expect(polishVoice([x], sr, 'natural').channels[0]).toBe(x);
    expect(speechSpread(x, sr)).toBeGreaterThan(8);
  });
});

import { bedGain, musicClips, pickTrack, type Track } from '../src/engine/library';
describe('bibliothèque musicale et mixage', () => {
  const T = (o: Partial<Track>): Track => ({ id: 't', name: 'Morceau', mediaId: 'm', duration: 30, lufs: -12, bpm: 120, energy: 0.3, dynamics: 6, mood: 'calme', tags: [], added: '2026', ...o });
  it('niveau calé sur la mesure réelle : un morceau fort est baissé, un faible remonté', () => {
    expect(20 * Math.log10(bedGain(-12))).toBeCloseTo(-9, 1);
    expect(20 * Math.log10(bedGain(-27))).toBeCloseTo(6, 1);
  });
  it('un morceau trop court boucle sur des mesures entières, avec fondus croisés, jusqu’à la fin exacte', () => {
    const clips = musicClips(T({ duration: 30, bpm: 120 }), 75);
    const bar = 2; // 4 beats at 120 BPM
    for (const c of clips.slice(0, -1)) expect(((c.duration - 2) / bar) % 1).toBeCloseTo(0, 5);
    const last = clips.at(-1)!;
    expect(last.start + last.duration).toBeCloseTo(75, 2);
    for (let i = 1; i < clips.length; i++) expect(clips[i].start).toBeCloseTo(clips[i - 1].start + clips[i - 1].duration - 2, 3);
    expect(clips[0].fadeIn).toBeCloseTo(0.6);
    expect(last.fadeOut).toBeGreaterThanOrEqual(2);
  });
  it('choisit la musique selon le profil', () => {
    const tracks = [T({ id: 'a', mood: 'calme' }), T({ id: 'b', mood: 'energique' }), T({ id: 'c', mood: 'epique' })];
    expect(pickTrack(tracks, 'action', 40)!.id).toBe('b');
    expect(pickTrack(tracks, 'cosmic', 40)!.id).toBe('c');
    expect(pickTrack(tracks, 'premium', 40)!.id).toBe('a');
  });
});

describe('transcription par fenêtres', () => {
  it('recolle les fenêtres de 30 s qui se chevauchent, sans perte ni doublon', async () => {
    const { mergeWindows } = await import('../src/engine/whisper');
    const w = (t: string, s: number) => ({ text: ` ${t}`, timestamp: [s, s + 0.4] as [number, number] });
    const words = mergeWindows([
      { offset: 0, length: 30, chunks: [w('un', 0.5), w('deux', 12), w('trois', 27), w('quatre', 28.5)] },
      // the overlap 26–30 s is heard twice: « trois » (27 s) once on each side, « quatre » too
      { offset: 26, length: 30, chunks: [w('trois', 1), w('quatre', 2.5), w('cinq', 20), w('six', 29)] },
      { offset: 52, length: 10, chunks: [w('six', 3), w('sept', 8)] },
    ]);
    expect(words.map((x) => x.w)).toEqual(['un', 'deux', 'trois', 'quatre', 'cinq', 'six', 'sept']);
    expect(words.map((x) => x.s)).toEqual([0.5, 12, 27, 28.5, 46, 55, 60]);
  });
  it('n’écrit pas deux fois les mots dont l’heure diffère entre deux fenêtres', async () => {
    const { mergeWindows } = await import('../src/engine/whisper');
    const say = (t: string, from: number, step = 0.4) => t.split(' ').map((x, i) => ({ text: ` ${x}`, timestamp: [from + i * step, from + i * step + 0.3] as [number, number] }));
    // the second window puts the same words 0.8 s later: cut by time alone, « ce n’est pas » came twice
    const joined = mergeWindows([{ offset: 0, length: 25, chunks: say('alors que ce n’est pas notre maison', 21) }, { offset: 21, length: 25, chunks: say('alors que ce n’est pas notre maison du tout', 0.8) }]);
    expect(joined.map((x) => x.w).join(' ')).toBe('alors que ce n’est pas notre maison du tout');
    expect(joined.every((x, i) => !i || x.s >= joined[i - 1].s)).toBe(true);
    // a word really said twice, heard twice by both windows, stays said twice (the cleaning decides)
    const twice = mergeWindows([{ offset: 0, length: 25, chunks: say('une autre une autre porte rouge', 21.5) }, { offset: 21, length: 25, chunks: say('une autre une autre porte rouge tombe', 0.5) }]);
    expect(twice.map((x) => x.w).join(' ')).toBe('une autre une autre porte rouge tombe');
    // words at the end of a window that the next one did not hear at all: they stay
    const missed = mergeWindows([{ offset: 0, length: 25, chunks: say('le vent souffle sur la mer', 22.6) }, { offset: 21, length: 25, chunks: say('puis tout se calme', 5) }]);
    expect(missed.map((x) => x.w).join(' ')).toBe('le vent souffle sur la mer puis tout se calme');
  });
});

describe('parole que la transcription n’a pas écrite', () => {
  // a voice (tone) between silences: said at 1-2.4 s, again at 3-4.4 s
  const pcm = new Float32Array(16000 * 6).map((_, i) => { const t = i / 16000; return (t > 1 && t < 2.4) || (t > 3 && t < 4.4) ? 0.3 * Math.sin(i / 8) : 0.0003 * Math.sin(i / 3); });
  const say = (t: string, from: number) => t.split(' ').map((w, k) => ({ w, s: +(from + k * 0.35).toFixed(3), e: +(from + k * 0.35 + 0.3).toFixed(3) }));
  it('le morceau sans mot est retrouvé, réécouté seul, et ses mots prennent leur place', async () => {
    const { unheardSpeech, withUnheard } = await import('../src/engine/whisper');
    const words = say('garde la porte fermée', 1), left = unheardSpeech(pcm, words);
    expect(left).toHaveLength(1); expect(left[0].s).toBeCloseTo(3, 1); expect(left[0].e).toBeCloseTo(4.4, 1);
    const all = withUnheard(words, say('garde la porte fermée', 3), left[0], pcm);
    expect(all.map((w) => w.w).join(' ')).toBe('garde la porte fermée garde la porte fermée');
    expect(unheardSpeech(pcm, all)).toEqual([]);
  });
  it('des mots déjà écrits, mais posés sur un silence, sont remis à leur heure ; une invention est refusée', async () => {
    const { withUnheard } = await import('../src/engine/whisper');
    const g = { s: 3, e: 4.4 };
    expect(withUnheard(say('garde la porte fermée', 4.6), say('garde la porte fermée', 3), g, pcm).map((w) => w.s)).toEqual([3, 3.35, 3.7, 4.05]);
    const words = say('garde la porte fermée', 1);
    expect(withUnheard(words, say('sous-titres réalisés par la communauté des amis de la forêt', 3), g, pcm)).toBe(words);
  });
  it('des temps exacts montrent chaque trou : la phrase redite, écrite une fois, est réécoutée et retrouvée', async () => {
    const { holes, withHeard } = await import('../src/engine/whisper');
    // « garde la porte » said at 1 s, then again at 3 s and followed by « fermée »; only the end of the second one was written
    const words = [...say('garde la porte', 1), { w: 'porte', s: 3.7, e: 3.95 }, { w: 'fermée', s: 4.05, e: 4.3 }], left = holes(pcm, words);
    expect(left).toHaveLength(1); expect(left[0].s).toBeCloseTo(3, 1);
    const all = withHeard(words, say('garde la porte fermée', 3), left[0], pcm);
    expect(all.map((w) => w.w).join(' ')).toBe('garde la porte garde la porte fermée'); expect(holes(pcm, all)).toEqual([]);
    // nothing more heard, or more letters than a mouth can say: what was written stays
    expect(withHeard(words, words.slice(3), left[0], pcm)).toBe(words); expect(withHeard(words, say('sous-titres réalisés par la communauté des amis de la forêt', 3), left[0], pcm)).toBe(words);
  });
  it('une reprise cachée sous un mot étiré est retrouvée, sinon rien ne bouge', async () => {
    const { hiddenStarts, withRestart } = await import('../src/engine/whisper');
    // « il garde » said at 1 s, then again at 3 s with « la porte »: written once, « la » drawn out over the second start
    const words = [{ w: 'il', s: 1, e: 1.3 }, { w: 'garde', s: 1.35, e: 1.65 }, { w: 'la', s: 1.7, e: 3.9 }, { w: 'porte', s: 4, e: 4.3 }], [g] = hiddenStarts(pcm, words);
    expect(g.at).toBe(1.7); expect(g.s).toBeCloseTo(2.92, 1);
    const all = withRestart(words, [{ w: 'Il', s: 3, e: 3.3 }, { w: 'garde', s: 3.35, e: 3.6 }, { w: 'la', s: 3.7, e: 3.9 }, { w: 'porte', s: 4, e: 4.3 }], g);
    expect(all.map((w) => w.w).join(' ')).toBe('il garde il garde la porte'); expect(all[4].s).toBe(3.7);
    expect(withRestart(words, ['Il', 'garde', 'la'].map((w) => ({ w, s: 9, e: 9.1 })), g).slice(2, 5).every((w, k, l) => w.s >= 2.9 && w.s < 3.9 && (!k || w.s > l[k - 1].s))).toBe(true);
    expect(withRestart(words, [{ w: 'Mais', s: 3, e: 3.3 }, { w: 'la', s: 3.7, e: 3.9 }], g)).toBe(words);
    expect(hiddenStarts(pcm, say('garde la porte fermée', 1))).toEqual([]);
  });
  it('un fond sonore continu ne dit rien', async () => {
    const { unheardSpeech } = await import('../src/engine/whisper');
    expect(unheardSpeech(new Float32Array(16000 * 6).map((_, i) => 0.2 * Math.sin(i / 5)), [])).toEqual([]);
  });
});

describe('voix off et script', () => {
  it('les sous-titres d’une voix off prennent le texte exact du script, au rythme de la voix', async () => {
    const { narrationWords } = await import('../src/engine/narration');
    const { newProject } = await import('../src/store');
    const heard = [['citation', 0], ['de', 0.5], ['horrestre', 0.8], ['la', 1.6], ['sortie', 1.9], ['du', 2.4], ['collège', 2.6]].map(([w, s]) => ({ w: String(w), s: Number(s), e: Number(s) + 0.3 }));
    const p = { ...newProject(), script: 'Citation d’Horace, la sortie du collège.', audio: [{ id: 'v', kind: 'voice', name: 'v', mediaId: 'm', start: 10, offset: 0, duration: 5, sourceDuration: 5, volume: 1, fadeIn: 0, fadeOut: 0, words: heard }] as never };
    const ws = narrationWords(p);
    expect(ws.map((w) => w.w).join(' ')).toBe('Citation d’Horace, la sortie du collège.');
    expect(ws[0].s).toBeCloseTo(10, 1);
    expect(ws.at(-1)!.s).toBeCloseTo(12.6, 1);
  });
});
