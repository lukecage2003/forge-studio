/**
 * A PIECE THAT CAN BE HEARD UNDER A VOICE. The music model likes a contrast: a « quiet » part can come forty decibels
 * under the others, which leaves a video with holes and then a wall of sound. The quiet parts are brought up, never the
 * strong ones down, so the piece still rises and falls with the story; what is silent at both ends is cut off.
 * Pure: the same piece always gives the same one.
 */
const HOP = 0.25;
/** how far under the strong passages a quiet one may stay (dB), what is left of the distance beyond that, and the most a passage is raised */
export const EVEN = { room: 8, keep: 0.25, most: 20 };

/** the level of each quarter of a second, heard over a second (dB) */
export function levels(ch: Float32Array[], sr: number): number[] {
  const n = ch[0]?.length ?? 0, hop = Math.round(HOP * sr), cells = Math.ceil(n / hop), e = new Float64Array(cells);
  for (const c of ch) for (let k = 0; k < cells; k++) { let s = 0; const b = Math.min(n, (k + 1) * hop); for (let i = k * hop; i < b; i++) s += c[i] * c[i]; e[k] += s / Math.max(1, b - k * hop) / ch.length; }
  return Array.from({ length: cells }, (_, k) => { let s = 0, m = 0; for (let j = Math.max(0, k - 1); j <= Math.min(cells - 1, k + 2); j++) { s += e[j]; m++; } return 10 * Math.log10(s / m + 1e-10); });
}
const strongOf = (L: number[]) => [...L].sort((a, b) => a - b)[Math.floor((L.length - 1) * 0.85)];

export interface EvenBed { channels: Float32Array[]; /** seconds of silence cut at the start and at the end */ cut: [number, number]; /** the most a passage was raised (dB) */ raised: number; /** seconds that stay almost silent inside the piece: nothing was played there */ holes: number }
export function evenBed(ch: Float32Array[], sr: number): EvenBed {
  const n = ch[0]?.length ?? 0, hop = Math.round(HOP * sr), L = levels(ch, sr), strong = L.length ? strongOf(L) : -Infinity;
  if (n < sr * 4 || !Number.isFinite(strong) || strong < -60) return { channels: ch, cut: [0, 0], raised: 0, holes: n / sr };
  // silent ends: more than thirty decibels under the piece, for at least a second
  let a = 0, b = L.length - 1;
  while (a < b && L[a] < strong - 30) a++;
  while (b > a && L[b] < strong - 30) b--;
  if (a * HOP < 1) a = 0;
  if ((L.length - 1 - b) * HOP < 1) b = L.length - 1;
  const floor = strong - EVEN.room, want = L.map((l) => (l >= floor ? 0 : Math.min(EVEN.most, (floor - l) * (1 - EVEN.keep))));
  // back down before the strong passage comes, and no faster than the ear forgives
  const w = Math.round(1 / HOP), low = want.map((_, k) => Math.min(...want.slice(Math.max(a, k - w), Math.min(b, k + w) + 1))), g = low.map((_, k) => { let s = 0, m = 0; for (let j = Math.max(a, k - w); j <= Math.min(b, k + w); j++) { s += low[j]; m++; } return m ? s / m : 0; });
  const from = a * hop, to = Math.min(n, (b + 1) * hop), len = to - from, fi = a ? Math.round(sr * 0.03) : 0, fo = b < L.length - 1 ? Math.round(sr * 0.4) : 0;
  const channels = ch.map((c) => {
    const o = new Float32Array(len);
    for (let i = 0; i < len; i++) {
      const x = (from + i) / hop - 0.5, k = Math.max(a, Math.min(b, Math.floor(x))), k2 = Math.min(b, k + 1), f = Math.max(0, Math.min(1, x - k));
      let v = c[from + i] * Math.pow(10, (g[k] + (g[k2] - g[k]) * f) / 20);
      if (i < fi) v *= i / fi;
      if (len - i <= fo) v *= (len - i) / fo;
      o[i] = v;
    }
    return o;
  });
  // a peak in a quiet passage that was raised: the whole piece gives way, nothing is squashed
  let peak = 0; for (const o of channels) for (let i = 0; i < o.length; i++) { const v = Math.abs(o[i]); if (v > peak) peak = v; }
  if (peak > 0.97) for (const o of channels) for (let i = 0; i < o.length; i++) o[i] *= 0.97 / peak;
  const after = levels(channels, sr), top = strongOf(after);
  return { channels, cut: [from / sr, (n - to) / sr], raised: Math.max(0, ...g), holes: after.filter((l) => l < top - 26).length * HOP };
}
