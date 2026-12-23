/**
 * MUSIC MAP — what a track does over time (its bars, where it is quiet, where it takes off), and how to lay it
 * under a story: calm passages under calm chapters, and a passage that takes off exactly on a strong moment.
 * The track is only ever joined where the music has just been silent (engine/identity withBreaths), on the first
 * beat of a bar: no join is heard. Nothing is composed or stretched. Pure functions, no randomness.
 */
export interface Bar { t: number; /** loudness, dB */ level: number; /** loudness of the low end, dB */ low: number }
export interface MusicMap { bars: Bar[]; /** usual length of a bar, seconds */ bar: number; from: number; to: number }
export interface Segment { /** seconds of the video */ start: number; duration: number; /** seconds of the track */ offset: number; /** louder than the bars before it, dB */ lift: number }

const mean = (v: number[]) => (v.length ? v.reduce((a, b) => a + b, 0) / v.length : -90);
const db = (e: number) => 10 * Math.log10(e + 1e-10);

/**
 * The bars, from first beats heard by a model: it hears one twice a tenth of a second apart, or counts two where
 * there are four, or misses some. A steady grid is walked through them, each step set on what was heard near it;
 * the longest stretch where it holds is
 * kept (an ending played freely is left out); null when there is none.
 */
export function gridOfBars(d: number[]): { bars: number[]; bar: number } | null {
  if (d.length < 8) return null;
  const count = new Map<number, number>();
  for (let i = 1; i < d.length; i++) { const g = Math.round((d[i] - d[i - 1]) * 20) / 20; if (g > 0.8 && g < 6) count.set(g, (count.get(g) ?? 0) + 1); }
  const seen = (t: number, near: number) => { let lo = 0, hi = d.length - 1; while (lo < hi) { const m = (lo + hi) >> 1; if (d[m] < t) lo = m + 1; else hi = m; } const c = lo && t - d[lo - 1] < Math.abs(d[lo] - t) ? d[lo - 1] : d[lo]; return Math.abs(c - t) <= near ? c : null; };
  let best: { bars: number[]; bar: number; got: number } | null = null;
  for (const [g] of [...count].sort((a, b) => b[1] - a[1] || a[0] - b[0]).slice(0, 4)) {
    const same = d.slice(1).map((t, i) => t - d[i]).filter((x) => Math.abs(x - g) < 0.06), bar = same.reduce((x, y) => x + y, 0) / same.length;
    // from each first beat not walked through yet, as far as the grid holds: two bars out of the last six may be missed
    let past = -Infinity;
    for (const start of d) {
      if (start <= past) continue;
      const bars = [start], met = [true]; let t = start;
      while (t + bar <= d[d.length - 1] + bar * 0.1) {
        const h = seen(t + bar, bar * 0.06); t = h ?? t + bar; bars.push(t); met.push(h != null);
        if (met.slice(-6).filter((x) => !x).length > 2) break;
      }
      while (met.length && !met[met.length - 1]) { met.pop(); bars.pop(); }
      const got = met.filter(Boolean).length * bar;
      if (bars.length > 6) past = bars[bars.length - 1] - bar;
      if (bars.length >= 8 && got >= bars.length * bar * 0.7 && (!best || got > best.got + 1e-6)) best = { bars, bar, got };
    }
  }
  return best;
}

/** the loudness of each bar; null when the bars are not regular enough to be trusted */
export function mapMusic(x: ArrayLike<number>, sr: number, downs: number[], from = 0, to = x.length / sr): MusicMap | null {
  const g = gridOfBars(downs.filter((t) => t >= from - 0.02 && t < to).sort((a, b) => a - b));
  if (!g) return null;
  const { bars: d, bar } = g;
  // one-pole low-pass at 140 Hz: the kick and the bass, what makes a passage feel full
  const k = 1 - Math.exp((-2 * Math.PI * 140) / sr);
  const bars = d.map((t) => {
    let e = 0, l = 0, y = 0, n = 0;
    for (let i = Math.max(0, Math.round(t * sr)), end = Math.min(x.length, Math.round((t + bar) * sr)); i < end; i += 2) { const v = x[i]; y += 2 * k * (v - y); e += v * v; l += y * y; n++; }
    return { t, level: db(e / Math.max(1, n)), low: db(l / Math.max(1, n)) };
  });
  return { bars, bar, from, to: Math.min(to, d[d.length - 1] + bar) };
}

/** how much a bar takes off: the two bars from it against the two before it (whole sound and low end) */
export function liftAt(m: MusicMap, i: number): number {
  if (i < 2 || i > m.bars.length - 3) return 0;
  const a = m.bars.slice(i - 2, i), b = m.bars.slice(i, i + 2);
  return Math.max(-12, Math.min(12, mean(b.map((q) => q.level)) - mean(a.map((q) => q.level)))) * 0.5 + Math.max(-12, Math.min(12, mean(b.map((q) => q.low)) - mean(a.map((q) => q.low)))) * 0.5;
}

/**
 * The track laid under the video. `hits`: the strong moments the music has just been silent before (seconds, in
 * order). Up to the first one the calmest passage that lasts long enough; from each one, a bar that takes off, not heard yet when
 * there is one. Null when the track is too short or too even: it is then better left as it is.
 */
export function arrange(m: MusicMap, length: number, hits: number[]): Segment[] | null {
  const at = [0, ...hits.filter((t) => t > 4 && t < length - 3)], out: Segment[] = [];
  if (at.length < 2) return null;
  const lifts = m.bars.map((_, i) => liftAt(m, i)), levels = m.bars.map((b) => b.level), usual = [...levels].sort((a, b) => a - b)[levels.length >> 1];
  const used: [number, number][] = [];
  for (let k = 0; k < at.length; k++) {
    const need = (at[k + 1] ?? length) - at[k];
    let best = -1, top = -Infinity;
    m.bars.forEach((b, i) => {
      if (b.t + need > m.to + 0.01) return;
      const n = Math.max(1, Math.round(need / m.bar)), under = mean(levels.slice(i, i + n)), heard = used.reduce((s, [a, c]) => s + Math.max(0, Math.min(c, b.t + need) - Math.max(a, b.t)), 0) / need;
      // the first part leaves room to grow; the others arrive on a rise, and stay full; phrases are four bars long
      const score = (k ? lifts[i] * 1.2 + (under - usual) * 0.5 : -(under - usual) * 0.8 - Math.abs(Math.min(0, levels[i] - usual + 14))) - heard * 5 + (i % 4 ? 0 : 0.8);
      if (score > top + 1e-9) { top = score; best = i; }
    });
    if (best < 0) return null;
    const o = m.bars[best].t;
    out.push({ start: at[k], duration: need, offset: o, lift: lifts[best] });
    used.push([o, o + need]);
  }
  // nothing in this track takes off: cutting it would only break its flow
  return out.slice(1).some((s) => s.lift >= 1) ? out : null;
}
