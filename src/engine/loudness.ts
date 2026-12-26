/**
 * Loudness as the platforms measure it (ITU-R BS.1770-4 / EBU R128):
 * K-weighting, 400 ms blocks with 75 % overlap, absolute gate at -70 LUFS and
 * relative gate at -10 LU. Then a gain to the target (YouTube, TikTok and
 * Spotify play around -14 LUFS) and a peak limiter so nothing clips.
 * Pure functions on Float32Array channels: testable and the same everywhere.
 */

/** biquad coefficients of the K-weighting pre-filter + RLB high-pass, for any sample rate */
function kFilters(sr: number) {
  // pre-filter (high shelf, +4 dB above ~1.5 kHz)
  let f0 = 1681.974450955533, G = 3.999843853973347, Q = 0.7071752369554196;
  let K = Math.tan(Math.PI * f0 / sr);
  const Vh = Math.pow(10, G / 20), Vb = Math.pow(Vh, 0.4996667741545416);
  let a0 = 1 + K / Q + K * K;
  const shelf = {
    b: [(Vh + Vb * K / Q + K * K) / a0, 2 * (K * K - Vh) / a0, (Vh - Vb * K / Q + K * K) / a0],
    a: [2 * (K * K - 1) / a0, (1 - K / Q + K * K) / a0],
  };
  // RLB high-pass (~38 Hz)
  f0 = 38.13547087602444; Q = 0.5003270373238773;
  K = Math.tan(Math.PI * f0 / sr);
  a0 = 1 + K / Q + K * K;
  const hp = { b: [1, -2, 1], a: [2 * (K * K - 1) / a0, (1 - K / Q + K * K) / a0] };
  return [shelf, hp];
}

function biquad(x: Float32Array, f: { b: number[]; a: number[] }): Float32Array {
  const y = new Float32Array(x.length);
  let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
  const [b0, b1, b2] = f.b, [a1, a2] = f.a;
  for (let i = 0; i < x.length; i++) {
    const v = b0 * x[i] + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2;
    x2 = x1; x1 = x[i]; y2 = y1; y1 = v;
    y[i] = v;
  }
  return y;
}

export interface Loudness { integrated: number; peak: number; peakDb: number; lra: number }

/** integrated loudness (LUFS), sample peak and loudness range of a stereo/mono signal */
export function measureLoudness(channels: Float32Array[], sr: number): Loudness {
  const [shelf, hp] = kFilters(sr);
  const w = channels.map((c) => biquad(biquad(c, shelf), hp));
  const block = Math.round(sr * 0.4), hop = Math.round(sr * 0.1);
  const n = channels[0]?.length ?? 0;
  const blocks: number[] = [];
  for (let s = 0; s + block <= n; s += hop) {
    let z = 0;
    for (const c of w) { let acc = 0; for (let i = s; i < s + block; i++) acc += c[i] * c[i]; z += acc / block; }
    blocks.push(z);
  }
  const lk = (z: number) => -0.691 + 10 * Math.log10(z);
  const abs = blocks.filter((z) => z > 0 && lk(z) > -70);
  let integrated = -Infinity;
  if (abs.length) {
    const rel = lk(abs.reduce((a, b) => a + b, 0) / abs.length) - 10;
    const gated = abs.filter((z) => lk(z) > rel);
    if (gated.length) integrated = lk(gated.reduce((a, b) => a + b, 0) / gated.length);
  }
  // loudness range: 10th to 95th percentile of short-term (3 s) loudness, gated at -20 LU
  const st: number[] = [];
  const sb = Math.round(sr * 3);
  for (let s = 0; s + sb <= n; s += sr) {
    let z = 0;
    for (const c of w) { let acc = 0; for (let i = s; i < s + sb; i += 2) acc += c[i] * c[i]; z += acc / (sb / 2); }
    if (z > 0 && lk(z) > -70) st.push(lk(z));
  }
  let lra = 0;
  if (st.length > 2 && Number.isFinite(integrated)) {
    const g = st.filter((v) => v > integrated - 20).sort((a, b) => a - b);
    if (g.length > 2) lra = g[Math.floor(g.length * 0.95) - 1] - g[Math.floor(g.length * 0.1)];
  }
  let peak = 0;
  for (const c of channels) for (let i = 0; i < c.length; i++) { const a = Math.abs(c[i]); if (a > peak) peak = a; }
  return { integrated, peak, peakDb: 20 * Math.log10(peak || 1e-9), lra };
}

/**
 * Bring a mix to `target` LUFS without clipping: one gain, then a look-ahead
 * limiter at `ceilingDb` (dBFS, sample peak, -1.5 leaves room for codec overshoot).
 * Returns new channels; the input is untouched.
 */
export function normalize(channels: Float32Array[], sr: number, target = -14, ceilingDb = -1.5): { channels: Float32Array[]; gainDb: number; before: Loudness; after: Loudness } {
  const before = measureLoudness(channels, sr);
  if (!Number.isFinite(before.integrated)) return { channels, gainDb: 0, before, after: before };
  // the limiter takes energy off the peaks: correct and try again (3 passes at most)
  let gainDb = target - before.integrated;
  let best = { channels, gainDb: 0, after: before };
  // up to 6 passes: a loud take whose peaks the limiter keeps flattening still reaches the target
  for (let pass = 0; pass < 6; pass++) {
    gainDb = Math.max(-30, Math.min(30, gainDb));
    const out = limit(channels, sr, gainDb, ceilingDb);
    const after = measureLoudness(out, sr);
    best = { channels: out, gainDb, after };
    const miss = target - after.integrated;
    if (Math.abs(miss) < 0.3) break;
    gainDb += miss;
  }
  return { ...best, before };
}

/** gain then look-ahead peak limiter (5 ms ahead, 80 ms release) and a hard safety clip */
export function limit(channels: Float32Array[], sr: number, gainDb: number, ceilingDb: number): Float32Array[] {
  const g = Math.pow(10, gainDb / 20);
  const ceil = Math.pow(10, ceilingDb / 20);
  const n = channels[0].length;
  const look = Math.round(sr * 0.005), rel = Math.exp(-1 / (sr * 0.08));
  const need = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    let p = 0;
    for (const c of channels) p = Math.max(p, Math.abs(c[i] * g));
    need[i] = p > ceil ? ceil / p : 1;
  }
  const env = new Float32Array(n);
  const dq: number[] = [];
  let head = 0;
  for (let i = 0; i < n + look; i++) {
    if (i < n) { while (dq.length > head && need[dq[dq.length - 1]] >= need[i]) dq.pop(); dq.push(i); }
    const j = i - look;
    if (j >= 0) { while (dq[head] < j) head++; env[j] = need[dq[head]]; }
  }
  let cur = 1;
  for (let i = 0; i < n; i++) { const tgt = env[i]; cur = tgt < cur ? tgt : tgt - (tgt - cur) * rel; env[i] = cur; }
  return channels.map((c) => {
    const o = new Float32Array(n);
    for (let i = 0; i < n; i++) { let v = c[i] * g * env[i]; if (v > ceil) v = ceil; else if (v < -ceil) v = -ceil; o[i] = v; }
    return o;
  });
}

/* ---------------------------------------------- the same measures on a sound that comes in pieces (an hour never fits whole) */

/** `measureLoudness` fed a piece at a time: same filters, same gates. The loudness range is read every second, as there. */
export class Meter {
  private f: { b: number[]; a: number[] }[]; private z: number[][] = []; private hop: number; private at = 0; private acc = 0; private hops: number[] = []; private peak = 0;
  constructor(sr: number) { this.f = kFilters(sr); this.hop = Math.round(sr * 0.1); }
  feed(ch: Float32Array[]) {
    const n = ch[0]?.length ?? 0, [s, h] = this.f, z = this.z;
    while (z.length < ch.length) z.push([0, 0, 0, 0, 0, 0]);
    // channel by channel, hop by hop: the energy of a tenth of a second is all that is kept
    for (let i = 0; i < n;) {
      const m = Math.min(n - i, this.hop - this.at);
      for (let c = 0; c < ch.length; c++) {
        const x = ch[c], q = z[c]; let [x1, x2, y1, y2, w1, w2] = q, acc = 0, peak = this.peak;
        for (let j = i; j < i + m; j++) {
          const v = x[j], a = v < 0 ? -v : v; if (a > peak) peak = a;
          const y = s.b[0] * v + s.b[1] * x1 + s.b[2] * x2 - s.a[0] * y1 - s.a[1] * y2, w = y * h.b[0] + h.b[1] * y1 + h.b[2] * y2 - h.a[0] * w1 - h.a[1] * w2;
          x2 = x1; x1 = v; y2 = y1; y1 = y; w2 = w1; w1 = w; acc += w * w;
        }
        q[0] = x1; q[1] = x2; q[2] = y1; q[3] = y2; q[4] = w1; q[5] = w2; this.acc += acc; this.peak = peak;
      }
      this.at += m; i += m;
      if (this.at === this.hop) { this.hops.push(this.acc); this.acc = 0; this.at = 0; }
    }
  }
  result(): Loudness {
    const lk = (z: number) => -0.691 + 10 * Math.log10(z), h = this.hops, over = (k: number, step: number) => { const out: number[] = []; for (let i = 0; i + k <= h.length; i += step) { let s = 0; for (let j = i; j < i + k; j++) s += h[j]; out.push(s / (k * this.hop)); } return out; };
    const abs = over(4, 1).filter((z) => z > 0 && lk(z) > -70), mean = (l: number[]) => l.reduce((a, b) => a + b, 0) / l.length;
    let integrated = -Infinity, lra = 0;
    if (abs.length) { const rel = lk(mean(abs)) - 10, gated = abs.filter((z) => lk(z) > rel); if (gated.length) integrated = lk(mean(gated)); }
    const st = over(30, 10).filter((z) => z > 0 && lk(z) > -70).map(lk);
    if (st.length > 2 && Number.isFinite(integrated)) { const g = st.filter((v) => v > integrated - 20).sort((a, b) => a - b); if (g.length > 2) lra = g[Math.floor(g.length * 0.95) - 1] - g[Math.floor(g.length * 0.1)]; }
    return { integrated, peak: this.peak, peakDb: 20 * Math.log10(this.peak || 1e-9), lra };
  }
}

/** `limit` fed a piece at a time: what comes out is five milliseconds late, `end()` gives the rest */
export class Limiter {
  private g: number; private ceil: number; private look: number; private rel: number; private cur = 1; private tail: Float32Array[] = [];
  constructor(sr: number, gainDb: number, ceilingDb = -1.5) { this.g = Math.pow(10, gainDb / 20); this.ceil = Math.pow(10, ceilingDb / 20); this.look = Math.round(sr * 0.005); this.rel = Math.exp(-1 / (sr * 0.08)); }
  push(ch: Float32Array[]): Float32Array[] { return this.run(ch, false); }
  end(): Float32Array[] { return this.run(this.tail.map(() => new Float32Array(0)), true); }
  private run(ch: Float32Array[], last: boolean): Float32Array[] {
    const all = ch.map((c, i) => { const t = this.tail[i]; if (!t?.length) return c; const o = new Float32Array(t.length + c.length); o.set(t); o.set(c, t.length); return o; });
    const n = all[0]?.length ?? 0, out = last ? n : Math.max(0, n - this.look), { g, ceil, look, rel } = this, need = new Float32Array(n);
    for (let i = 0; i < n; i++) { let p = 0; for (const c of all) p = Math.max(p, Math.abs(c[i] * g)); need[i] = p > ceil ? ceil / p : 1; }
    // the lowest need of the five milliseconds to come
    const dq = new Int32Array(n); let head = 0, end = 0, cur = this.cur, fed = 0; const env = new Float32Array(out);
    for (let j = 0; j < out; j++) {
      for (; fed < n && fed <= j + look; fed++) { while (end > head && need[dq[end - 1]] >= need[fed]) end--; dq[end++] = fed; }
      while (dq[head] < j) head++;
      const tgt = need[dq[head]]; cur = tgt < cur ? tgt : tgt - (tgt - cur) * rel; env[j] = cur;
    }
    this.cur = cur; this.tail = all.map((c) => c.slice(out));
    return all.map((c) => { const o = new Float32Array(out); for (let i = 0; i < out; i++) { const v = c[i] * g * env[i]; o[i] = v > ceil ? ceil : v < -ceil ? -ceil : v; } return o; });
  }
}
