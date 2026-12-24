/**
 * Another voice from the same one, to stay anonymous: deeper or with another timbre, every word at its
 * place. Pitch-synchronous overlap-add (TD-PSOLA, a published method written here, no dependency): the
 * voice is cut period by period, and each period is laid back wider or narrower (the timbre: the size of
 * the throat) and farther apart (the pitch). Working on single periods keeps the attacks sharp, where a
 * spectral stretch smears them. Hissed sounds (« s », « ch », « t ») are shifted far less: they carry the
 * clarity of speech, not the speaker. Same length as the take, same result on every machine.
 */
export type Disguise = 'naturelle' | 'masquee' | 'grave';

/** `pitch` in semitones, `timbre` = ratio of the formants (< 1 = larger throat), `low` = warmth added under 160 Hz, `clear` = presence given back over 2.5 kHz, in dB */
export const DISGUISES: Record<Disguise, { label: string; desc: string; pitch: number; timbre: number; low: number; clear: number }> = {
  naturelle: { label: 'Proche', desc: 'à peine plus basse, un autre timbre', pitch: -1.5, timbre: 1.1, low: 0, clear: 1 },
  masquee: { label: 'Éloignée', desc: 'le timbre le plus éloigné du tien', pitch: -1, timbre: 1.14, low: 0, clear: 1 },
  grave: { label: 'Grave', desc: 'plus basse et plus chaude, consonnes nettes', pitch: -2.6, timbre: 0.85, low: 2, clear: 3 },
};

const FMIN = 65, FMAX = 340, HOP = 0.01;

/**
 * Pitch every 10 ms (0 = no voice), on the take brought down to about 8 kHz. Every frame proposes a few pitches and
 * the whole phrase chooses (Viterbi): a frame decided alone falls to the wrong octave or lets go on the weak end of
 * a word, and that instant, left at the real pitch, is heard as a crack.
 */
export function pitchTrack(x: Float32Array, sr: number): Float32Array {
  const q = Math.max(1, Math.round(sr / 8000)), r = sr / q, n = Math.floor(x.length / q), y = new Float32Array(n);
  for (let i = 0; i < n; i++) { let s = 0; for (let k = 0; k < q; k++) s += x[i * q + k]; y[i] = s / q; }
  // only the band of the voice's own pulse and first harmonics: hiss and rumble hide the period
  for (let pass = 0; pass < 2; pass++) { const a = Math.exp((-2 * Math.PI * 1000) / r); let z = 0; for (let i = 0; i < n; i++) { z = (1 - a) * y[i] + a * z; y[i] = z; } }
  { const a = Math.exp((-2 * Math.PI * 50) / r); let z = 0; for (let i = 0; i < n; i++) { z = (1 - a) * y[i] + a * z; y[i] -= z; } }
  const lo = Math.floor(r / FMAX), hi = Math.ceil(r / FMIN), win = Math.round(r * 0.03), frames = Math.floor(x.length / sr / HOP), f0 = new Float32Array(frames), level = new Float32Array(frames);
  for (let f = 0; f < frames; f++) { const a = Math.max(0, Math.round(f * HOP * r) - (win >> 1)); let e = 0; for (let i = a; i < Math.min(n, a + win); i++) e += y[i] * y[i]; level[f] = Math.sqrt(e / win); }
  const top = Float32Array.from(level).sort()[Math.floor(frames * 0.95)] ?? 0;
  if (!(top > 1e-6)) return f0;
  type Cand = { p: number; cost: number };
  const all: Cand[][] = [], c = new Float32Array(hi + 2);
  for (let f = 0; f < frames; f++) {
    const db = 20 * Math.log10(level[f] / top + 1e-9), mid = Math.round(f * HOP * r), list: Cand[] = [];
    // no voice: dear where it is loud, free where it is silent
    list.push({ p: 0, cost: db < -45 ? 0 : 0.5 + 0.006 * Math.max(0, db + 30) });
    if (db > -45) {
      for (let l = lo - 1; l <= hi + 1; l++) {
        // the two compared pieces stand on each side of the instant, whatever the period
        const a = mid - ((win + l) >> 1); let s = 0, e0 = 1e-12, e1 = 1e-12;
        if (a >= 0 && a + win + l < n) for (let i = a; i < a + win; i++) { const u = y[i], v = y[i + l]; s += u * v; e0 += u * u; e1 += v * v; }
        c[l] = s / Math.sqrt(e0 * e1);
      }
      const peaks: Cand[] = [];
      for (let l = lo; l <= hi; l++) if (c[l] > 0.25 && c[l] > c[l - 1] && c[l] >= c[l + 1]) {
        const d = c[l - 1] - 2 * c[l] + c[l + 1], p = l + (d < 0 ? (0.5 * (c[l - 1] - c[l + 1])) / d : 0);
        // a double period fits as well: the short one is preferred
        peaks.push({ p: r / p, cost: 1 - c[l] + 0.05 * Math.log2(l / lo) });
      }
      list.push(...peaks.sort((a, b) => a.cost - b.cost).slice(0, 8));
    }
    all.push(list);
  }
  let cost = all[0]?.map((k) => k.cost) ?? []; const back: Int16Array[] = [];
  for (let f = 1; f < frames; f++) {
    const from = new Int16Array(all[f].length), next = all[f].map((k, i) => {
      let best = Infinity;
      all[f - 1].forEach((o, j) => { const v = cost[j] + (!k.p && !o.p ? 0 : !k.p || !o.p ? 0.22 : 1.4 * Math.abs(Math.log2(k.p / o.p))); if (v < best) { best = v; from[i] = j; } });
      return best + k.cost;
    });
    back.push(from); cost = next;
  }
  let at = cost.indexOf(Math.min(...cost));
  for (let f = frames - 1; f >= 0; f--) { f0[f] = all[f][at]?.p ?? 0; if (f) at = back[f - 1][at]; }
  return f0;
}

interface Mark { t: number; p: number; v: boolean }

/** one mark per period where there is a voice, every 5 ms elsewhere */
function marksOf(x: Float32Array, sr: number, f0: Float32Array): Mark[] {
  const at = (t: number) => {
    const u = Math.min(f0.length - 1, Math.max(0, t / sr / HOP)), i = Math.floor(u), a = f0[i] ?? 0, b = f0[Math.min(f0.length - 1, i + 1)] ?? 0;
    return a && b ? a + (b - a) * (u - i) : u - i < 0.5 ? a : b;
  }, out: Mark[] = [], quiet = Math.round(sr * 0.005);
  let t = 0;
  while (t < x.length) {
    const f = at(t);
    if (!f) { out.push({ t, p: quiet, v: false }); t += quiet; continue; }
    const prev = out[out.length - 1], T = sr / f;
    let best = t;
    if (!prev?.v) { let m = -1; for (let i = t; i < Math.min(x.length, t + T); i++) if (Math.abs(x[i]) > m) { m = Math.abs(x[i]); best = i; } } else {
      // the next period is the place that looks most like this one
      const half = Math.round(T / 2), step = Math.max(1, Math.round(sr / 16000)), from = Math.round(prev.t + T * 0.85), to = Math.round(prev.t + T * 1.18);
      let m = -Infinity; best = Math.round(prev.t + T);
      for (let i = from; i <= to; i++) {
        if (i + half >= x.length) break;
        let s = 0, e = 1e-9;
        for (let k = -half; k < half; k += step) { const b = x[i + k] ?? 0; s += (x[prev.t + k] ?? 0) * b; e += b * b; }
        const v = s / Math.sqrt(e); if (v > m) { m = v; best = i; }
      }
    }
    out.push({ t: best, p: T, v: true });
    t = Math.round(best + T);
  }
  return out;
}

/** the sample at a place between two samples (4 points), 0 outside */
function read(x: Float32Array, t: number): number {
  const i = Math.floor(t), f = t - i;
  if (i < 1 || i + 2 >= x.length) return x[i] ?? 0;
  const a = x[i - 1], b = x[i], c = x[i + 1], d = x[i + 2];
  return b + 0.5 * f * (c - a + f * (2 * a - 5 * b + 4 * c - d + f * (3 * (b - c) + d - a)));
}

/** what is under `f` Hz, without delay (one pole, there and back, twice): the rest is the take minus this */
function under(x: Float32Array, sr: number, f: number): Float32Array {
  const y = Float32Array.from(x), a = Math.exp((-2 * Math.PI * f) / sr);
  for (let k = 0; k < 2; k++) {
    let z = 0; for (let i = 0; i < y.length; i++) { z = (1 - a) * y[i] + a * z; y[i] = z; }
    z = 0; for (let i = y.length - 1; i >= 0; i--) { z = (1 - a) * y[i] + a * z; y[i] = z; }
  }
  return y;
}

/** the take in another voice: same length, same words at the same times */
export function disguise(ch: Float32Array[], sr: number, kind: Disguise): Float32Array[] {
  const { pitch, timbre } = DISGUISES[kind], n = ch[0]?.length ?? 0;
  if (n < sr * 0.1) return ch.map((c) => c.slice());
  const mono = ch.length === 1 ? ch[0] : Float32Array.from(ch[0], (_, i) => ch.reduce((s, c) => s + c[i], 0) / ch.length);
  const marks = marksOf(mono, sr, pitchTrack(mono, sr)), up = 2 ** (pitch / 12), hiss = timbre ** 0.3;
  // the vowels live under 4.5 kHz: they take the new timbre; the air and the edge of the consonants above keep theirs
  const bands = ch.map((c) => { const body = under(c, sr, 4500); return { body, air: c.map((v, i) => v - body[i]) }; });
  const out = ch.map(() => new Float32Array(n)), sum = new Float32Array(n);
  let t = 0, k = 0;
  while (t < n) {
    while (k + 1 < marks.length && Math.abs(marks[k + 1].t - t) <= Math.abs(marks[k].t - t)) k++;
    const m = marks[k], f = m.v ? timbre : hiss, hop = m.v ? m.p / up : m.p, half = m.v ? Math.max(hop, m.p / Math.max(1, f)) : m.p * 2, c = Math.round(t);
    // a voiceless piece is read where it stands, a period where its peak is
    const src = m.v ? m.t : c;
    for (let i = Math.max(0, Math.ceil(t - half)); i < Math.min(n, t + half); i++) {
      const d = i - (m.v ? t : c), w = 0.5 + 0.5 * Math.cos((Math.PI * d) / half);
      sum[i] += w;
      for (let q = 0; q < ch.length; q++) out[q][i] += w * (read(bands[q].body, src + d * f) + read(bands[q].air, src + d * hiss));
    }
    t += hop;
  }
  out.forEach((o, q) => {
    let e0 = 0, e1 = 0;
    for (let i = 0; i < n; i++) { o[i] /= Math.max(0.5, sum[i]); e0 += ch[q][i] ** 2; e1 += o[i] ** 2; }
    // the same loudness as the take
    const v = e1 > 0 ? Math.sqrt(e0 / e1) : 1; let peak = 0;
    for (let i = 0; i < n; i++) { o[i] *= v; peak = Math.max(peak, Math.abs(o[i])); }
    if (peak > 0.99) for (let i = 0; i < n; i++) o[i] *= 0.99 / peak;
  });
  return out;
}

/** warmth and presence of the chosen voice, after the radio chain (which brings every tone back to its own average) */
export function disguiseTone(ch: Float32Array[], sr: number, kind: Disguise): Float32Array[] {
  const { low, clear } = DISGUISES[kind];
  const a = Math.exp((-2 * Math.PI * 160) / sr), g = 10 ** (low / 20) - 1, h = Math.exp((-2 * Math.PI * 2500) / sr), top = 10 ** (clear / 20) - 1;
  return ch.map((x) => {
    let y = 0, z = 0;
    return x.map((d) => { y = (1 - a) * d + a * y; z = (1 - h) * d + h * z; return d + g * y + top * (d - z); });
  });
}
