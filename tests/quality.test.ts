import { describe, expect, it } from 'vitest';
import type { AudioClip, Project } from '../src/types';
import { mergeBalloons, type Box } from '../src/engine/panelAI';
import { analyse, defaultRoughCut, HOP, proposeCuts, SR, voiceHeard, voiceMask, withVoice } from '../src/engine/speech';
import { clampSpeed, voiceSources, voiceSpeedOf, withVoiceSpeed } from '../src/engine/voiceSpeed';
import { parsePrecise, splitRequest } from '../src/engine/precise';
import { advise, whisperFor, type Hardware } from '../src/engine/hardware';
import { idleMs } from '../src/engine/jobs';
import { mediaRefs } from '../src/lib/projectFile';

const box = (x: number, y: number, w: number, h: number, s = 0.9): Box => ({ x, y, w, h, s });

describe('bulles : deux détecteurs', () => {
  const f = (k: number, b: Box) => ({ ...b, k });
  it('garde le meilleur des deux, sans doublon', () => {
    const r = mergeBalloons([box(10, 10, 100, 60), box(500, 500, 80, 40, 0.5)], [f(0, box(15, 14, 90, 50)), f(0, box(300, 20, 90, 50)), f(1, box(20, 18, 70, 40))], 1000, 1000);
    expect(r.bubbles.length).toBe(3); // the two of the new network + the one only the first saw
    expect(r.texts).toEqual([]);
  });
  it('range à part les récitatifs, jamais dans une bulle', () => {
    const r = mergeBalloons([], [f(0, box(0, 0, 200, 100)), f(2, box(20, 20, 60, 30)), f(2, box(400, 0, 200, 40))], 1000, 1000);
    expect(r.texts).toHaveLength(1);
    expect(r.texts[0].x).toBe(400);
  });
  it('écarte les bulles douteuses (publicités, couvertures) et coupe au bord de la page', () => {
    const r = mergeBalloons([], [f(0, box(0, 0, 200, 100, 0.45)), f(0, box(950, 0, 200, 100))], 1000, 1000);
    expect(r.bubbles).toHaveLength(1);
    expect(r.bubbles[0].w).toBe(50);
  });
});

describe('voix ou bruit', () => {
  // 1 s voice, 1 s blank with a knock in it, 1 s voice, 1 s of quiet voice
  const pcm = new Float32Array(SR * 4);
  for (let i = 0; i < pcm.length; i++) {
    const t = i / SR, tone = Math.sin(2 * Math.PI * 160 * t);
    pcm[i] = 0.0004 * Math.sin(i * 1.7) + (t < 1 || (t >= 2 && t < 3) ? 0.2 * tone : t >= 1.4 && t < 1.6 ? 0.3 * tone : t >= 3.3 && t < 4 ? 0.0012 * tone : 0);
  }
  const probs = Float32Array.from({ length: Math.ceil(pcm.length / 512) }, (_, i) => { const t = ((i + 0.5) * 512) / SR; return t < 1 || (t >= 2 && t < 3) || t >= 3.3 ? 0.95 : 0.02; });
  const a = analyse(pcm), v = withVoice(a, probs);
  const at = (m: Uint8Array, t: number) => m[Math.round(t / HOP)];
  it('un choc dans un blanc n’est plus pris pour de la voix', () => {
    expect(at(voiceMask(a, 10).mask, 1.5)).toBe(1);
    expect(at(voiceMask(v, 10).mask, 1.5)).toBe(0);
    expect(at(voiceMask(v, 10).mask, 0.5)).toBe(1);
  });
  it('une voix trop basse pour le niveau est gardée', () => {
    expect(at(voiceMask(v, 10).mask, 3.6)).toBe(1);
  });
  it('un détecteur qui n’entend rien n’est pas cru : la prise n’est jamais coupée en entier', () => {
    expect(voiceHeard(a, probs)).toBe(true);
    expect(voiceHeard(a, new Float32Array(probs.length).fill(0.03))).toBe(false);
  });
  it('un mot transcrit n’est jamais coupé, même si le détecteur doute', () => {
    const word = [{ w: 'Non.', s: 1.42, e: 1.58 }];
    expect(at(voiceMask(v, 10, word).mask, 1.5)).toBe(1);
    expect(proposeCuts(v, word, defaultRoughCut()).some((c) => c.on && c.s < 1.45 && c.e > 1.55)).toBe(false);
    expect(proposeCuts(v, [], defaultRoughCut()).some((c) => c.on && c.s < 1.45 && c.e > 1.55)).toBe(true);
  });
});

const voice = (o: Partial<AudioClip> = {}): AudioClip => ({ id: 'v', kind: 'voice', name: 'v', mediaId: 'orig', start: 1.1, offset: 2.2, duration: 11, sourceDuration: 22, volume: 1, fadeIn: 0.01, fadeOut: 0.02, words: [{ w: 'Batman', s: 3.3, e: 4.4 }], ...o });
const project = (o: Partial<Project> = {}) => ({
  id: 'p', aroll: null, pages: [], fx: [{ id: 'f', kind: 'callout', start: 2.2, duration: 1.1 }],
  audio: [voice(), { ...voice(), id: 'm', kind: 'music', mediaId: 'mus', words: undefined, start: 0, offset: 0, duration: 22, sourceDuration: 25 }, { ...voice(), id: 's', kind: 'sfx', mediaId: 'boum', words: undefined, start: 5.5, offset: 0, duration: 0.8, sourceDuration: 0.8 }],
  shots: [{ id: 'a', pageId: null, duration: 5.5, transitionDur: 0.4, auto: { duration: 5.5 } }, { id: 'b', pageId: null, duration: 0.55, transitionDur: 0.24 }],
  subtitles: [{ s: 2.2, e: 3.3, text: 'Batman', words: [{ w: 'Batman', s: 2.2, e: 3.3 }] }],
  subtitleStyle: { stress: { 2200: 1 } }, emphasis: [2.2], musicCurve: [[0, 1], [11, 0.5]], ...o,
}) as unknown as Project;

describe('vitesse de la voix', () => {
  const made = new Map([['orig', 'vite']]);
  const fast = withVoiceSpeed(project(), 1.1, made);
  it('tout le montage suit la voix', () => {
    expect(fast.audio[0]).toMatchObject({ mediaId: 'vite', spedFrom: 'orig', speed: 1.1, start: 1, offset: 2, duration: 10, sourceDuration: 20, words: [{ s: 3, e: 4 }] });
    expect(fast.shots.map((s) => s.duration)).toEqual([5, 0.5]);
    expect(fast.shots[1].transitionDur).toBeLessThanOrEqual(0.225);
    expect(fast.subtitles[0]).toMatchObject({ s: 2, e: 3, words: [{ s: 2, e: 3 }] });
    expect(fast.fx[0]).toMatchObject({ start: 2, duration: 1 });
    expect(fast.emphasis).toEqual([2]);
    expect(fast.musicCurve).toEqual([[0, 1], [10, 0.5]]);
    expect(fast.subtitleStyle.stress).toEqual({ 2000: 1 });
  });
  it('la musique et les bruitages gardent leur vitesse', () => {
    expect(fast.audio[1]).toMatchObject({ mediaId: 'mus', offset: 0, duration: 20, sourceDuration: 25 });
    expect(fast.audio[2]).toMatchObject({ start: 5, duration: 0.8 });
  });
  it('repart toujours de la prise d’origine, et ×1 la rend', () => {
    expect(voiceSources(fast)).toEqual(['orig']);
    const again = withVoiceSpeed(fast, 1.2, new Map([['orig', 'encore']]));
    expect(again.audio[0]).toMatchObject({ mediaId: 'encore', spedFrom: 'orig', speed: 1.2 });
    const back = withVoiceSpeed(again, 1, new Map());
    expect(back.audio[0].mediaId).toBe('orig');
    expect(back.audio[0].speed).toBeUndefined();
    expect(back.audio[0].spedFrom).toBeUndefined();
    expect(back.audio[0].duration).toBeCloseTo(11, 2);
    expect(back.shots[0].duration).toBeCloseTo(5.5, 2);
    expect(back.subtitles[0].s).toBeCloseTo(2.2, 2);
  });
  it('garde la réparation de la prise et tous les fichiers utiles', () => {
    const p = project(); p.audio[0].repairedFrom = 'brute';
    const s = withVoiceSpeed(p, 1.1, made);
    expect(s.audio[0].repairedFrom).toBeUndefined();
    expect(mediaRefs(s).map((m) => m.id)).toEqual(expect.arrayContaining(['vite', 'orig', 'brute']));
    expect(withVoiceSpeed(s, 1, new Map()).audio[0].repairedFrom).toBe('brute');
  });
  it('ne change rien quand une prise manque ou sur un rush filmé', () => {
    expect(() => withVoiceSpeed(project(), 1.1, new Map())).toThrow();
    const r = project({ aroll: {} as Project['aroll'] });
    expect(withVoiceSpeed(r, 1.1, made)).toBe(r);
  });
  it('se demande en français', () => {
    const p = project(), sp = (t: string) => parsePrecise(t, p)?.[0];
    expect(sp('accélère la voix de 15 %')).toMatchObject({ type: 'voice.speed', speed: 1.15 });
    expect(sp('ralentis ma voix')).toMatchObject({ speed: 0.9 });
    expect(sp('mets la voix à vitesse normale')).toMatchObject({ speed: 1 });
    expect(sp('voix plus rapide de 80 %')).toMatchObject({ speed: 1.3 });
    expect(parsePrecise('accélère la voix de 10 % puis sous-titres plus gros', p)?.map((x) => x.type)).toEqual(['voice.speed', 'subs.size']);
    expect(splitRequest('remplace « a, b » par « c et d », puis exporte')).toHaveLength(2);
    expect(clampSpeed(5)).toBe(1.3);
    expect(voiceSpeedOf(fast)).toBe(1.1);
  });
});

describe('adaptation à la machine', () => {
  const pc = (o: Partial<Hardware>): Hardware => ({ cores: 4, memoryGb: 8, webgpu: false, gpu: '', f16: false, maxBufferMb: 0, tier: 'low', ...o });
  it('une petite machine attend plus, elle ne reçoit pas une transcription moins bonne', () => {
    expect(whisperFor(pc({ cores: 2 }))).toBe('turbo');
    expect(whisperFor(pc({ memoryGb: null }))).toBe('turbo');
    expect(whisperFor(pc({ memoryGb: 4 }))).toBe('small');
    expect(whisperFor(pc({ memoryGb: 2 }))).toBe('base');
    expect(advise(pc({})).text.join(' ')).toMatch(/aussi exact/);
  });
  it('rend la mémoire plus vite quand il y en a peu', () => {
    expect(idleMs(4)).toBeLessThan(idleMs(8));
    expect(idleMs(undefined)).toBe(idleMs(8));
  });
});
