import { expect, it, vi } from 'vitest';

vi.mock('../src/engine/media', () => ({ audioCtx: () => null, ensureClean: async () => null, getAudio: () => ({ duration: 60 }), voiceBuffer: () => ({ duration: 60 }), voiceReady: () => true, onMediaChange: () => () => {}, notifyMedia: () => {} }));
import { schedule, takenUp } from '../src/engine/audio';
import { newProject } from '../src/store';

/** an audio context that keeps what it is asked, and refuses what a browser refuses */
function ears() {
  const played: { at: number; from: number; long: number }[] = [];
  const param = () => ({ value: 1, setValueAtTime() {}, linearRampToValueAtTime() {}, exponentialRampToValueAtTime() {} });
  const node = () => ({ gain: param(), frequency: param(), Q: param(), threshold: param(), knee: param(), ratio: param(), attack: param(), release: param(), connect() {}, disconnect() {}, playbackRate: param(), type: '', buffer: null, start(at: number, from = 0, long = 0) { if (at < 0 || from < 0 || long < 0) throw new RangeError(`start(${at}, ${from}, ${long})`); played.push({ at, from, long }); } });
  return { played, ctx: { sampleRate: 48000, createGain: node, createBufferSource: node, createBiquadFilter: node, createDynamicsCompressor: node } as unknown as BaseAudioContext };
}

it('a sound laid after the end of the passage is left out, it does not stop the export', () => {
  const clip = (id: string, start: number, duration: number) => ({ id, kind: 'music' as const, name: id, mediaId: 'm', start, offset: 0, duration, sourceDuration: 60, volume: 1, fadeIn: 0, fadeOut: 0 });
  const p = { ...newProject(), ducking: false, audio: [clip('a', 0, 12), clip('b', 10.4, 5)] }, e = ears();
  schedule(e.ctx, {} as AudioNode, p, 0, 0, 10);
  expect(e.played).toEqual([{ at: 0, from: 0, long: 10 }]);
  const f = ears(); schedule(f.ctx, {} as AudioNode, p, 8, 0, 20);
  expect(f.played.map((x) => [x.at, x.from, x.long].map((v) => +v.toFixed(3)))).toEqual([[0, 8, 4], [2.4, 0, 5]]);
});

it('a sound taken up in the middle falls where it would have been, whatever the rate of its file', () => {
  for (const [file, mix] of [[44100, 48000], [48000, 48000], [22050, 48000], [48000, 44100]]) for (const [begin, t0] of [[0, 50], [3.25, 110], [12.0625, 170.4]]) {
    const at = takenUp(begin, t0, file, mix), into = at - begin;
    expect(at).toBeGreaterThanOrEqual(t0 - 1e-9); expect(at - t0).toBeLessThan(0.007);
    for (const r of [file, mix]) expect(Math.abs(into * r - Math.round(into * r))).toBeLessThan(1e-4);
  }
  expect(takenUp(8, 2, 44100, 48000)).toBe(8);
});
