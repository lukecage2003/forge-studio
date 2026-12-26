/**
 * A TAKE OF AN HOUR is worked on a few minutes at a time: its spectrum alone would weigh two gigabytes. It is cut where
 * nobody speaks, each piece is prepared with a little of its neighbours, and the seams fall in the silence.
 */
import { Limiter, Meter, nextGain, type Loudness } from './loudness';

/** from this length on (seconds) */
export const LONG_TAKE = 600;
const PIECE = 120, REACH = 25, ROOM = 1.5, SEAM = 0.03;

/** where to cut: the quietest third of a second around each two minutes */
export function takeCuts(x: Float32Array, sr: number, piece = PIECE, reach = REACH): number[] {
  const out: number[] = [], hop = Math.round(sr * 0.05), w = 7;
  for (let at = piece; at * sr < x.length - piece * sr * 0.5; at += piece) {
    const from = Math.round((at - reach) * sr), n = Math.floor((2 * reach * sr) / hop), e = new Float64Array(n);
    for (let k = 0; k < n; k++) { let s = 0; const a = from + k * hop; for (let i = a; i < a + hop; i += 2) s += (x[i] ?? 0) ** 2; e[k] = s; }
    let best = Math.floor(n / 2), low = Infinity;
    for (let k = 0; k + w <= n; k++) { let s = 0; for (let j = k; j < k + w; j++) s += e[j]; if (s < low) { low = s; best = k; } }
    out.push(from + Math.round((best + w / 2) * hop));
  }
  return out;
}

/** `work` on each piece, the results laid back at their place (every step keeps the length and the times) */
export async function inPieces(ch: Float32Array[], sr: number, work: (piece: Float32Array[], k: number) => Promise<Float32Array[]>, rest: () => Promise<void> = async () => {}, cuts = takeCuts(ch[0], sr), tell: (k: number) => void = () => {}): Promise<Float32Array[]> {
  const n = ch[0].length, out = ch.map(() => new Float32Array(n)), room = Math.round(ROOM * sr), half = Math.round((SEAM * sr) / 2), at = [0, ...cuts, n];
  for (let k = 0; k + 1 < at.length; k++) {
    tell(k / (at.length - 1));
    const a = at[k], b = at[k + 1], from = Math.max(0, a - room), to = Math.min(n, b + room), got = await work(ch.map((c) => c.slice(from, to)), k);
    out.forEach((o, c) => {
      const g = got[c] ?? got[0];
      for (let i = Math.max(0, a - (k ? half : 0)); i < Math.min(n, b + (b < n ? half : 0)); i++) {
        const into = k ? Math.min(1, (i - (a - half)) / (2 * half)) : 1, away = b < n ? Math.min(1, (b + half - i) / (2 * half)) : 1;
        o[i] += g[i - from] * Math.max(0, into) * Math.max(0, away);
      }
    });
    await rest();
  }
  return out;
}

/** the gain that brings a sound read in pieces to a loudness, its peaks held (`loudness.normalize`, without holding the sound) */
export async function gainTo(read: () => AsyncIterable<Float32Array[]>, sr: number, target: number, ceil: number, before: Loudness, tell: (k: number) => void = () => {}): Promise<{ gain: number; after: Loudness }> {
  let gain = Math.max(-30, Math.min(30, target - before.integrated)), after = before;
  const tries: { gain: number; got: number }[] = [];
  for (let pass = 0; pass < 6; pass++) {
    const L = new Limiter(sr, gain, ceil), m = new Meter(sr);
    for await (const p of read()) m.feed(L.push(p));
    m.feed(L.end()); after = m.result(); tell((pass + 1) / 6);
    if (Math.abs(target - after.integrated) < 0.3 || pass === 5) break;
    tries.push({ gain, got: after.integrated }); gain = nextGain(tries, target);
  }
  return { gain, after };
}

/** the whole take at a loudness, in place */
export async function levelTake(ch: Float32Array[], sr: number, target: number, ceil: number, rest: () => Promise<void> = async () => {}): Promise<void> {
  const step = sr * 30, read = async function* () { for (let a = 0; a < ch[0].length; a += step) { yield ch.map((c) => c.subarray(a, a + step)); await rest(); } };
  const m = new Meter(sr); for await (const p of read()) m.feed(p);
  const before = m.result(); if (!Number.isFinite(before.integrated)) return;
  const { gain } = await gainTo(read, sr, target, ceil, before), L = new Limiter(sr, gain, ceil); let at = 0;
  const put = (p: Float32Array[]) => { p.forEach((c, i) => ch[i].set(c, at)); at += p[0]?.length ?? 0; };
  // what comes out is always behind what is read: it can take its place
  for await (const p of read()) put(L.push(p));
  put(L.end());
}
