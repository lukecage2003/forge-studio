/**
 * Broadcast voice ("voix radio"): the processing chain of a radio or YouTube
 * voice, computed once on the take (offline, deterministic) so the preview
 * and the export sound identical.
 *   1. high-pass 80 Hz (24 dB/oct): rumble, desk knocks, plosive thumps
 *   2. EQ (toneEq): studio mic −3 dB at 250 Hz (mud), +3 dB at 3.5 kHz (presence), +2 dB shelf (air);
 *      lavalier: body +2 dB at 120 Hz, chest −2 / −2.5 dB at 400 / 800 Hz, presence +4 dB at 4.5 kHz, air +3 dB
 *   3. de-esser: the 5–9 kHz band is pulled down only while an « s » dominates
 *   4. leveler: slow automatic gain that brings loud and quiet sentences together
 *   5. compressor 3:1 (fast), then a soft limiter at −1 dBFS
 * Each stage is measured in the report (no claim without a number).
 */
import { faint } from './loudness';
export type VoicePreset = 'off' | 'natural' | 'radio';
/** the kind of mic: a studio mic in front of the mouth, or a lavalier on the chest (DJI Mic, Rode Wireless…) */
export type MicKind = 'studio' | 'lav';

/**
 * the tone stage of the chain. A lavalier sits on the chest, below and off the mouth's axis: it hears the
 * chest's boxy resonance (~400 and ~800 Hz) and misses the presence a mic in front of the mouth gets (4–5 kHz)
 * and the body (proximity) of a radio mic. Its EQ puts those back; the studio one only tidies.
 */
export function toneEq(sr: number, mic: MicKind = 'studio'): Bq[] {
  const hp = [rbj('hp', 80, sr, 0.54), rbj('hp', 80, sr, 1.31)];
  if (mic === 'lav') return [...hp, rbj('lshelf', 120, sr, 0.707, 2), rbj('peak', 400, sr, 1, -2), rbj('peak', 800, sr, 1.4, -2.5), rbj('peak', 4500, sr, 0.9, 4), rbj('hshelf', 10000, sr, 0.707, 3)];
  return [...hp, rbj('peak', 250, sr, 1, -3), rbj('peak', 3500, sr, 0.9, 3), rbj('hshelf', 12000, sr, 0.707, 2)];
}

/** lavalier transmitters and receivers, by the name the computer gives them */
export function isLavalier(label: string): boolean {
  // the DJI Mic 2 receiver often shows on Windows as « Wireless Microphone RX » or « DJI MIC 2 »
  return /\b(dji|wireless\s*(go|pro|me|mic(rophone)?)|rode\s*wireless|hollyland|lark|saramonic|boya\s*link|mic\s*2\b|lav|rx\b)/i.test(label);
}

export interface Bq { b0: number; b1: number; b2: number; a1: number; a2: number }
export function rbj(type: 'hp' | 'lp' | 'peak' | 'hshelf' | 'lshelf', f: number, sr: number, q = 0.707, gainDb = 0): Bq {
  const A = Math.pow(10, gainDb / 40), w = (2 * Math.PI * f) / sr, cs = Math.cos(w), sn = Math.sin(w), al = sn / (2 * q);
  let b0 = 0, b1 = 0, b2 = 0, a0 = 1, a1 = 0, a2 = 0;
  if (type === 'hp') { b0 = (1 + cs) / 2; b1 = -(1 + cs); b2 = (1 + cs) / 2; a0 = 1 + al; a1 = -2 * cs; a2 = 1 - al; }
  else if (type === 'lp') { b0 = (1 - cs) / 2; b1 = 1 - cs; b2 = (1 - cs) / 2; a0 = 1 + al; a1 = -2 * cs; a2 = 1 - al; }
  else if (type === 'peak') { b0 = 1 + al * A; b1 = -2 * cs; b2 = 1 - al * A; a0 = 1 + al / A; a1 = -2 * cs; a2 = 1 - al / A; }
  else if (type === 'lshelf') { const s2 = 2 * Math.sqrt(A) * al; b0 = A * ((A + 1) - (A - 1) * cs + s2); b1 = 2 * A * ((A - 1) - (A + 1) * cs); b2 = A * ((A + 1) - (A - 1) * cs - s2); a0 = (A + 1) + (A - 1) * cs + s2; a1 = -2 * ((A - 1) + (A + 1) * cs); a2 = (A + 1) + (A - 1) * cs - s2; }
  else { const s2 = 2 * Math.sqrt(A) * al; b0 = A * ((A + 1) + (A - 1) * cs + s2); b1 = -2 * A * ((A - 1) + (A + 1) * cs); b2 = A * ((A + 1) + (A - 1) * cs - s2); a0 = (A + 1) - (A - 1) * cs + s2; a1 = 2 * ((A - 1) - (A + 1) * cs); a2 = (A + 1) - (A - 1) * cs - s2; }
  return { b0: b0 / a0, b1: b1 / a0, b2: b2 / a0, a1: a1 / a0, a2: a2 / a0 };
}
export function filter(x: Float32Array, f: Bq): Float32Array {
  const y = new Float32Array(x.length);
  let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
  for (let i = 0; i < x.length; i++) {
    const v = faint(f.b0 * x[i] + f.b1 * x1 + f.b2 * x2 - f.a1 * y1 - f.a2 * y2);
    x2 = x1; x1 = x[i]; y2 = y1; y1 = v; y[i] = v;
  }
  return y;
}
const db = (v: number) => 20 * Math.log10(Math.max(v, 1e-9));
const lin = (d: number) => Math.pow(10, d / 20);

/** RMS level (dB) in windows of `win` seconds */
function levels(x: Float32Array, sr: number, win = 0.05): number[] {
  const n = Math.round(sr * win), out: number[] = [];
  for (let s = 0; s + n <= x.length; s += n) { let e = 0; for (let i = s; i < s + n; i++) e += x[i] * x[i]; out.push(db(Math.sqrt(e / n))); }
  return out;
}

export interface VoiceReport { preset: VoicePreset; levelSpreadBefore: number; levelSpreadAfter: number; sibilanceCutDb: number; rumbleCutDb: number; gainDb: number }

/** spread (dB) between loud and quiet speech: 90th − 20th percentile of the voiced 400 ms levels */
export function speechSpread(x: Float32Array, sr: number): number {
  const all = levels(x, sr, 0.4).sort((a, b) => a - b);
  if (all.length < 5) return 0;
  // speech only: windows within 25 dB of the loudest ones (pauses and room noise left out)
  const top = all[Math.floor(all.length * 0.95)];
  const lv = all.filter((v) => v > top - 25);
  if (lv.length < 5) return 0;
  return lv[Math.floor(lv.length * 0.9)] - lv[Math.floor(lv.length * 0.2)];
}
const bandDb = (x: Float32Array, f: Bq[]) => { let y = x; for (const q of f) y = filter(y, q); let e = 0; for (let i = 0; i < y.length; i++) e += y[i] * y[i]; return db(Math.sqrt(e / Math.max(1, y.length))); };

export function polishVoice(ch: Float32Array[], sr: number, preset: VoicePreset, mic: MicKind = 'studio', ownEq?: Bq[]): { channels: Float32Array[]; report: VoiceReport } {
  const mono = ch[0];
  const RUMBLE = () => [rbj('lp', 55, sr), rbj('lp', 55, sr), rbj('lp', 55, sr)]; // 36 dB/oct: below the voice only
  const rumbleBefore = bandDb(mono, RUMBLE());
  const spreadBefore = speechSpread(mono, sr);
  if (preset !== 'radio') return { channels: ch, report: { preset, levelSpreadBefore: spreadBefore, levelSpreadAfter: spreadBefore, sibilanceCutDb: 0, rumbleCutDb: 0, gainDb: 0 } };
  const deEss: number[] = [];
  // 0. input gain: a quiet take (a chest mic set low, 30 to 40 dB under full scale) is first brought to a
  // normal speaking level, so the leveler only has to even it out (it moves at most +9 dB)
  const lv0 = levels(mono, sr, 0.05).filter((v) => v > -90).sort((a, b) => a - b);
  const speech0 = lv0.length ? lv0[Math.floor(lv0.length * 0.9)] : -20;
  const pre = Math.max(0, Math.min(30, -20 - speech0));
  const out = ch.map((xIn) => {
    const x0 = pre > 0.5 ? xIn.map((v) => v * lin(pre)) : xIn;
    // 1–2. EQ
    let x = x0;
    // the speaker's measured correction (engine/voiceMatch) replaces the generic tone of the mic kind
    for (const f of ownEq?.length ? ownEq : toneEq(sr, mic)) x = filter(x, f);
    // 3. de-esser: subtract part of the 5–9 kHz band while it dominates the voice
    const band = filter(filter(x, rbj('hp', 5000, sr)), rbj('lp', 9000, sr));
    // the body of the voice (vowels): an « s » is when the high band dominates it
    const body = filter(filter(x, rbj('hp', 200, sr)), rbj('lp', 2000, sr));
    const atk = Math.exp(-1 / (sr * 0.002)), rel = Math.exp(-1 / (sr * 0.06));
    let eb = 0, ef = 0, sb = 0, sa = 0;
    const y = new Float32Array(x.length);
    for (let i = 0; i < x.length; i++) {
      const ab = Math.abs(band[i]), af = Math.abs(body[i]);
      eb = ab > eb ? atk * eb + (1 - atk) * ab : rel * eb + (1 - rel) * ab;
      ef = af > ef ? atk * ef + (1 - atk) * af : rel * ef + (1 - rel) * af;
      const ratio = eb / Math.max(ef, 1e-6); // high band against the body of the voice
      const cut = ratio > 0.8 ? Math.min(0.6, (ratio - 0.8) * 1.2) : 0; // up to −8 dB on the band only
      y[i] = x[i] - cut * band[i];
      sb += band[i] * band[i]; sa += (band[i] * (1 - cut)) ** 2;
    }
    deEss.push(10 * Math.log10(Math.max(sb, 1e-12) / Math.max(sa, 1e-12)));
    // 4. leveler: slow gain towards −20 dBFS RMS on speech, held during pauses
    const win = Math.round(sr * 0.05), target = -20;
    const lv = levels(y, sr, 0.05);
    const floor = [...lv].sort((a, b) => a - b)[Math.floor(lv.length * 0.15)] ?? -80;
    const gains: number[] = [];
    let g = 0;
    for (const l of lv) {
      if (l > floor + 8 && l > -55) { const want = Math.max(-6, Math.min(9, target - l)); g += (want - g) * (want < g ? 0.3 : 0.12); } // ~0.15 s down, ~0.4 s up
      gains.push(g);
    }
    const z = new Float32Array(y.length);
    for (let i = 0; i < y.length; i++) {
      const k = Math.min(gains.length - 1, Math.floor(i / win)), k2 = Math.min(gains.length - 1, k + 1), u = (i % win) / win;
      z[i] = y[i] * lin(gains[k] * (1 - u) + gains[k2] * u);
    }
    // 5. compressor 3:1 above −18 dBFS (5 ms / 80 ms), then soft limit at −1 dBFS
    const ca = Math.exp(-1 / (sr * 0.005)), cr = Math.exp(-1 / (sr * 0.08));
    let env = 0;
    const w = new Float32Array(z.length);
    const ceil = lin(-1);
    for (let i = 0; i < z.length; i++) {
      const a = Math.abs(z[i]);
      env = a > env ? ca * env + (1 - ca) * a : cr * env + (1 - cr) * a;
      const over = db(env) + 18;
      const gr = over > 0 ? -over * (1 - 1 / 3) : 0;
      let v = z[i] * lin(gr + 3); // +3 dB make-up
      v = Math.tanh(v / ceil) * ceil;
      w[i] = v;
    }
    return w;
  });
  const o = out[0];
  return {
    channels: out,
    report: {
      preset,
      levelSpreadBefore: spreadBefore,
      levelSpreadAfter: speechSpread(o, sr),
      sibilanceCutDb: deEss[0] ?? 0,
      rumbleCutDb: (rumbleBefore - bandDb(mono, [])) - (bandDb(o, RUMBLE()) - bandDb(o, [])),
      gainDb: bandDb(o, []) - bandDb(mono, []),
    },
  };
}


/* ---------------------------------------------------------------- mains hum */
/** level (dB) of one frequency in a signal (Goertzel) */
function tone(x: Float32Array, sr: number, f: number): number {
  const k = 2 * Math.cos((2 * Math.PI * f) / sr);
  let s1 = 0, s2 = 0;
  const step = Math.max(1, Math.floor(x.length / (sr * 20))); // at most ~20 s read
  for (let i = 0; i < x.length; i += step) { const s0 = x[i] + k * s1 - s2; s2 = s1; s1 = s0; }
  const n = Math.ceil(x.length / step);
  return 20 * Math.log10(Math.sqrt(Math.max(0, s1 * s1 + s2 * s2 - k * s1 * s2)) / n + 1e-12);
}
/**
 * mains hum (50 Hz in Europe, 60 Hz in America) and its first harmonics, found by comparing each
 * with the frequencies next to it; returns the base frequency or null when there is none
 */
export function findHum(x: Float32Array, sr: number): 50 | 60 | null {
  // listened for in the pauses only (the voice's own low notes are not hum), and it must be really there
  const fr = Math.round(sr * 0.02), rms: number[] = [];
  for (let i = 0; i + fr <= x.length; i += fr) { let e = 0; for (let k = i; k < i + fr; k++) e += x[k] * x[k]; rms.push(10 * Math.log10(e / fr + 1e-12)); }
  const sorted = [...rms].sort((a, b) => a - b), loud = sorted[Math.floor(sorted.length * 0.9)] ?? -120;
  const quietIdx = rms.map((v, i) => [v, i] as const).filter(([v]) => v < loud - 20 && v > -100).map(([, i]) => i).slice(0, Math.round(10 / 0.02));
  if (quietIdx.length * 0.02 < 0.5) return null;
  const q = new Float32Array(quietIdx.length * fr);
  quietIdx.forEach((i, k) => q.set(x.subarray(i * fr, i * fr + fr), k * fr));
  // the clearest of the base and its first harmonics above the frequencies next to it (an absent harmonic does not cancel the others)
  const score = (f: number) => Math.max(...[1, 2, 3].map((h) => tone(q, sr, f * h) - (tone(q, sr, f * h - 7) + tone(q, sr, f * h + 7)) / 2));
  const s50 = score(50), s60 = score(60);
  const best = s50 >= s60 ? 50 : 60;
  return Math.max(s50, s60) > 8 && Math.max(...[1, 2, 3].map((h) => tone(q, sr, best * h))) > -85 ? best : null;
}
/** narrow notches on the hum and its 2 first harmonics (Q 30; higher ones would brush the voice's own harmonics) */
export function removeHum(x: Float32Array, sr: number): { x: Float32Array; hz: 50 | 60 | null } {
  const hz = findHum(x, sr);
  if (!hz) return { x, hz };
  let y = x;
  for (let h = 1; h <= 3; h++) {
    const f = hz * h, w = (2 * Math.PI * f) / sr, q = 30, al = Math.sin(w) / (2 * q), a0 = 1 + al;
    y = filter(y, { b0: 1 / a0, b1: (-2 * Math.cos(w)) / a0, b2: 1 / a0, a1: (-2 * Math.cos(w)) / a0, a2: (1 - al) / a0 });
  }
  return { x: y, hz };
}

/* ---------------------------------------------------------------- gentle expander */
/**
 * the room between words, brought down (never gated to silence): below the noise floor + 8 dB the
 * level falls 2:1, at most 12 dB, with a fast opening (5 ms) and a slow closing (120 ms) so words
 * are never clipped; the compression of the voice had raised that room
 */
export function expandPauses(x: Float32Array, sr: number, noiseDb: number): Float32Array {
  const thr = noiseDb + 8, win = Math.max(1, Math.round(sr * 0.01));
  const y = new Float32Array(x.length);
  const att = Math.exp(-1 / (sr * 0.005)), rel = Math.exp(-1 / (sr * 0.12));
  // the level as energy over ~10 ms (the noise floor is measured that way too, not on peaks)
  let pw = 0, g = 1;
  const k = 1 / win;
  for (let i = 0; i < x.length; i++) {
    pw += (x[i] * x[i] - pw) * k;
    const lvl = 10 * Math.log10(pw + 1e-12);
    const target = lvl >= thr ? 1 : Math.pow(10, Math.max(-12, (lvl - thr) * 1) / 20);
    g = target > g ? target + (g - target) * att : target + (g - target) * rel;
    y[i] = x[i] * g;
  }
  return y;
}
