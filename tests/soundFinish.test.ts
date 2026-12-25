import { describe, expect, it, vi } from 'vitest';
import { newProject } from '../src/store';
import type { AudioClip, Project } from '../src/types';

const SR = 16000, tone = (hz: number, gain: number, sec = 12) => ({ sampleRate: SR, numberOfChannels: 1, duration: sec, getChannelData: () => Float32Array.from({ length: SR * sec }, (_, i) => gain * Math.sin((2 * Math.PI * hz * i) / SR)) }) as unknown as AudioBuffer;

describe('le son est fini sur la voix qu’on entendra', () => {
  it('la voix est préparée avant la mesure : la musique n’est pas baissée pour une voix brute trop faible', async () => {
    let ready = false;
    const raw = tone(700, 0.01), clean = tone(700, 0.5), music = tone(900, 0.06);
    vi.doMock('../src/engine/media', async (real) => ({ ...(await real<object>()), getAudio: () => music, voiceBuffer: () => (ready ? clean : raw) }));
    vi.doMock('../src/engine/audio', async (real) => ({ ...(await real<object>()), prepareVoices: async () => { ready = true; return []; } }));
    vi.doMock('../src/engine/library', () => ({ listTracks: async () => [] }));
    const { soundFinish } = await import('../src/lib/soundFinish');
    const clip = (id: string, kind: AudioClip['kind']) => ({ id, kind, name: id, mediaId: id, start: 0, offset: 0, duration: 12, volume: 1, fadeIn: 0, fadeOut: 0, words: kind === 'voice' ? [{ w: 'Une', s: 1, e: 1.6 }, { w: 'phrase.', s: 1.7, e: 2.6 }] : undefined }) as AudioClip;
    const p: Project = { ...newProject(), ducking: false, audio: [clip('v', 'voice'), clip('m', 'music')] };
    const r = await soundFinish(p);
    expect(ready).toBe(true); expect(r.gaps).toHaveLength(1); expect(r.gaps[0].gap).toBeGreaterThan(15); expect(r.notes).toEqual([]); expect(r.project.musicCurve).toEqual(p.musicCurve);
    vi.doUnmock('../src/engine/media'); vi.doUnmock('../src/engine/audio'); vi.doUnmock('../src/engine/library');
  });
});
