import { describe, expect, it } from 'vitest';
import { limit, Limiter, measureLoudness, Meter, normalize } from '../src/engine/loudness';
import { gainTo, inPieces, levelTake, takeCuts } from '../src/engine/longTake';
import { packVoice, unpackVoice, voiceOfKey } from '../src/engine/keptVoice';
import { pageBudget, toSleep } from '../src/engine/pageMemory';
import { flashes, glance } from '../src/engine/pictureCheck';
import { rng } from '../src/engine/rng';
import { removeSpan } from '../src/engine/tighten';
import { newProject } from '../src/store';

const SR = 48000;
/** something like a voice over a music: bursts, silences, peaks over the ceiling */
function sound(sec: number, seed: number): Float32Array {
  const r = rng(seed), x = new Float32Array(Math.round(sec * SR));
  for (let i = 0; i < x.length; i++) { const t = i / SR, talk = Math.sin(t * 1.7) > -0.3 ? 1 : 0.02; x[i] = talk * (0.35 * Math.sin(2 * Math.PI * 180 * t) + 0.25 * Math.sin(2 * Math.PI * 2100 * t + Math.sin(t * 9))) + (r() - 0.5) * 0.2 * talk + (i % 31000 < 40 ? 0.5 : 0); }
  return x;
}
const cut = (ch: Float32Array[], sizes: number[]) => { const out: Float32Array[][] = []; let a = 0, k = 0; while (a < ch[0].length) { const n = sizes[k++ % sizes.length]; out.push(ch.map((c) => c.subarray(a, a + n))); a += n; } return out; };
const join = (parts: Float32Array[][]) => parts[0].map((_, c) => { const n = parts.reduce((s, p) => s + p[c].length, 0), o = new Float32Array(n); let a = 0; for (const p of parts) { o.set(p[c], a); a += p[c].length; } return o; });

describe('the sound of a long film, in pieces', () => {
  const ch = [sound(14, 3), sound(14, 8)];
  it('measures the same loudness as the whole sound', () => {
    const whole = measureLoudness(ch, SR), m = new Meter(SR); for (const p of cut(ch, [SR * 2.5, 7777, SR * 3 + 1])) m.feed(p);
    const r = m.result();
    expect(r.integrated).toBeCloseTo(whole.integrated, 3); expect(r.peak).toBe(whole.peak); expect(Math.abs(r.lra - whole.lra)).toBeLessThan(0.1);
  });
  it('limits the peaks exactly as on the whole sound, whatever the pieces', () => {
    const whole = limit(ch, SR, 9, -1.5), L = new Limiter(SR, 9, -1.5), own = (p: Float32Array[]) => p.map((c) => c.slice()), got = join([...cut(ch, [50000, 100, 239, 120001]).map((p) => own(L.push(p))), own(L.end())]);
    expect(got[0].length).toBe(ch[0].length);
    let worst = 0; for (let c = 0; c < 2; c++) for (let i = 0; i < got[c].length; i++) worst = Math.max(worst, Math.abs(got[c][i] - whole[c][i]));
    expect(worst).toBeLessThan(1e-5);
    expect(got[0].every((v) => Math.abs(v) <= 10 ** (-1.5 / 20) + 1e-6)).toBe(true);
  });
});

describe('the level of an hour', () => {
  it('is found in few readings, even when the limiter eats much of it', async () => {
    // a voice with sharp peaks, far too quiet: the limiter takes back a good part of each decibel given
    const sr = 8000, x = new Float32Array(sr * 90).map((_, i) => (0.02 + (i % 1600 < 60 ? 0.22 : 0)) * Math.sin(i * 0.31)); let read = 0;
    const m = new Meter(sr); m.feed([x]);
    const { gain, after } = await gainTo(async function* () { read++; for (let a = 0; a < x.length; a += sr * 20) yield [x.subarray(a, a + sr * 20)]; }, sr, -14, -1.5, m.result());
    expect(Math.abs(after.integrated + 14)).toBeLessThan(0.3); expect(read).toBeLessThanOrEqual(5); expect(gain).toBeGreaterThan(0);
    // the short way arrives at the same place
    expect(Math.abs(normalize([x], sr, -14, -1.5).after.integrated + 14)).toBeLessThan(0.3);
  });
});

describe('a voice of an hour, a few minutes at a time', () => {
  const sr = 8000, x = new Float32Array(sr * 60).map((_, i) => { const t = i / sr; return (t % 5 < 4.4 ? 0.3 : 0.0005) * Math.sin(2 * Math.PI * 170 * t); });
  it('is cut in the silences', () => {
    const cuts = takeCuts(x, sr, 12, 3);
    expect(cuts.length).toBe(4);
    for (const c of cuts) { const u = (c / sr) % 5; expect(u).toBeGreaterThan(4.4); expect(u).toBeLessThan(5); }
  });
  it('comes back whole: same length, same instants, no seam', async () => {
    let n = 0; const got = await inPieces([x], sr, async (p) => { n++; return p.map((c) => c.map((v) => v * 0.5)); }, undefined, takeCuts(x, sr, 12, 3));
    expect(n).toBe(5); let worst = 0; for (let i = 0; i < x.length; i++) worst = Math.max(worst, Math.abs(got[0][i] - x[i] * 0.5));
    expect(worst).toBeLessThan(1e-6);
  });
  it('reaches its loudness without a copy of the whole', async () => {
    const y = [sound(40, 5)]; await levelTake(y, SR, -16, -1.5);
    const l = measureLoudness(y, SR); expect(Math.abs(l.integrated + 16)).toBeLessThan(0.3); expect(l.peakDb).toBeLessThan(-1.49);
  });
});

it('a finished voice is kept on the disk and comes back the same', async () => {
  const x = sound(3, 9).map((v) => v * 0.6), b = packVoice({ ch: [x], sr: SR, about: { report: null, note: 'été' } }), v = (await unpackVoice<{ note: string }>(b))!;
  expect(v.sr).toBe(SR); expect(v.about.note).toBe('été'); expect(v.ch[0].length).toBe(x.length);
  let worst = 0; for (let i = 0; i < x.length; i++) worst = Math.max(worst, Math.abs(v.ch[0][i] - x[i]));
  expect(worst).toBeLessThan(1 / 60000); expect(await unpackVoice(b.slice(0, b.size - 100))).toBeNull(); expect(voiceOfKey('voix:m_1|1|m_1:auto')).toBe('m_1'); expect(voiceOfKey('m_1')).toBeNull();
});

describe('the pages of a long film', () => {
  const page = (id: string, used: number) => ({ id, used, bytes: 24e6 });
  it('sends to sleep the ones nobody looked at for the longest, never the ones about to be filmed', () => {
    const all = [page('a', 1), page('b', 9), page('c', 3), page('d', 5)];
    expect(toSleep(all, 50e6)).toEqual(['a', 'c']);
    expect(toSleep(all, 50e6, new Set(['a']))).toEqual(['c', 'd']);
    expect(toSleep(all, 200e6)).toEqual([]);
  });
  it('a usual video never sleeps: two issues fit in the memory of any recent computer', () => {
    expect(toSleep(Array.from({ length: 44 }, (_, i) => page('p' + i, i)), pageBudget(8))).toEqual([]);
    expect(pageBudget(4)).toBeLessThan(pageBudget(8)); expect(pageBudget(null)).toBe(pageBudget(8));
  });
});

it('flashes are found the same from what is kept of each image', () => {
  const px = (v: number) => { const a = new Uint8ClampedArray(32 * 56 * 4); for (let i = 0; i < a.length; i += 4) { a[i] = a[i + 1] = a[i + 2] = v; a[i + 3] = 255; } return a; };
  const film = Array.from({ length: 60 }, (_, i) => ({ t: i / 30, px: px(i % 4 < 2 ? 20 : 230) }));
  const a = flashes(film), b = flashes(film.map((f) => ({ t: f.t, ...glance(f.px) })));
  expect(a.at.length).toBeGreaterThan(0); expect(b).toEqual(a);
});

describe('a take of an hour, cut hundreds of times', () => {
  const words = Array.from({ length: 10000 }, (_, i) => ({ w: 'mot' + i, s: i * 0.36, e: i * 0.36 + 0.3 }));
  const clip = (n: number) => ({ id: 'a', kind: 'voice' as const, name: 'voix', mediaId: 'm', start: 0, offset: 0, duration: n * 0.36, sourceDuration: n * 0.36, volume: 1, fadeIn: 0, fadeOut: 0, words: words.slice(0, n) });
  const cut = (n: number, times: number) => { let p = { ...newProject(), audio: [clip(n)] }; for (let i = 0; i < times; i++) p = removeSpan(p, 5 + i * 8, 0.3) as typeof p; return p.audio; };
  it('each piece carries the words around it, not the whole take: the project stays light', () => {
    const pieces = cut(10000, 300);
    expect(pieces).toHaveLength(301);
    expect(pieces.reduce((n, a) => n + a.words!.length, 0)).toBeLessThan(150_000); // three millions before
    // every word said in a piece is there, and half a minute on both sides
    for (const a of pieces) {
      const heard = words.filter((w) => w.s >= a.offset + 0.31 && w.e <= a.offset + a.duration - 0.31);
      const has = new Set(a.words!.map((w) => w.w)); expect(heard.every((w) => has.has(w.w))).toBe(true);
    }
    const mid = pieces[150]; expect(mid.words![0].s).toBeLessThan(mid.offset - 25); expect(mid.words!.at(-1)!.e).toBeGreaterThan(mid.offset + mid.duration + 25);
  });
  it('a usual video keeps every word in every piece, as before', () => {
    expect(cut(600, 10).every((a) => a.words!.length === 600)).toBe(true);
  });
});
