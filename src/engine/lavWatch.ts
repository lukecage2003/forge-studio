/**
 * LAV WATCH — what goes wrong with a chest mic (DJI Mic 2…) while the speaker reads, heard live on the
 * raw signal, one block at a time (no network, no model): clipping, a plosive thump (« p », « b » blowing
 * on the capsule), clothes rubbing the transmitter, the voice getting further away (mic slipped, head
 * turned). Each alert is said once, then kept quiet a few seconds. Pure: the caller feeds the samples.
 */
export type LavAlert = 'saturation' | 'plosive' | 'frottement' | 'distance';

export const LAV_TEXT: Record<LavAlert, string> = {
  saturation: 'Saturation : baisse le gain de l’émetteur ou parle un peu moins fort.',
  plosive: 'Plosive : souffle sur le micro (« p », « b »). Tourne un peu l’émetteur ou descends-le de 2 cm.',
  frottement: 'Frottement : un vêtement touche l’émetteur. Fixe-le sur un tissu qui ne bouge pas.',
  distance: 'Voix plus lointaine qu’au début : le micro a glissé ou ta tête s’est tournée.',
};

const QUIET = 5;          // seconds between two alerts of the same kind
const DB = (e: number) => 10 * Math.log10(e + 1e-12);

export class LavWatch {
  private lp1 = 0; private lp2 = 0; private hp = 0; private hpX = 0; private mid = 0;
  private floor = -60; private ref: number | null; private recent: number | null = null;
  private voiced: number[] = []; private farFor = 0; private rub = 0; private lastDb = -90; private last2Db = -90;
  private last: Partial<Record<LavAlert, number>> = {};
  private aLow: number; private aMid: number; private aHi: number; private sr: number;
  constructor(sr: number, ref?: number) {
    this.sr = sr; this.ref = ref ?? null;
    this.aLow = 1 - Math.exp((-2 * Math.PI * 100) / sr);
    this.aMid = 1 - Math.exp((-2 * Math.PI * 1000) / sr);
    const rc = 1 / (2 * Math.PI * 4000); this.aHi = rc / (rc + 1 / sr);
  }

  /** one block of the raw mic; t = its time in the take. The alert to show now, or null */
  feed(x: Float32Array, t: number): LavAlert | null {
    let e = 0, eLow = 0, eHi = 0, eMid = 0, clip = 0;
    for (let i = 0; i < x.length; i++) {
      const v = x[i];
      if (Math.abs(v) >= 0.98) clip++;
      this.lp1 += this.aLow * (v - this.lp1); this.lp2 += this.aLow * (this.lp1 - this.lp2);
      this.mid += this.aMid * (v - this.mid);
      this.hp = this.aHi * (this.hp + v - this.hpX); this.hpX = v;
      e += v * v; eLow += this.lp2 * this.lp2; eMid += this.mid * this.mid; eHi += this.hp * this.hp;
    }
    const n = Math.max(1, x.length), db = DB(e / n);
    const low = eLow / Math.max(1e-12, e), below1k = eMid / Math.max(1e-12, e), hi = eHi / Math.max(1e-12, e);
    // the room, followed slowly (as the recorder does)
    this.floor = db < this.floor + 3 ? this.floor * 0.95 + db * 0.05 : this.floor + 0.02;
    const loud = db > this.floor + 15 && db > -45;
    const per = loud ? periodicity(x, this.sr) : 0;
    // the rise against the two blocks before (a burst can straddle two blocks)
    const jump = db - Math.min(this.lastDb, this.last2Db); this.last2Db = this.lastDb; this.lastDb = db;
    const dt = x.length / this.sr;

    let alert: LavAlert | null = null;
    if (clip >= 3) alert = 'saturation';
    // a thump: most of a sudden loud block under 100 Hz (a voice's fundamental never holds that much)
    else if (loud && low > 0.55 && jump > 6) alert = 'plosive';
    else {
      // rubbing: loud, no pitch (not a vowel), spread down to the lows (not an « s », not a « ch »), held over 5 blocks
      this.rub = loud && per < 0.35 && hi < 0.6 && below1k > 0.3 && low < 0.7 ? this.rub + 1 : 0;
      // held over ~0.2 s: longer than a « ch » or an « f » between two vowels
      if (this.rub >= 5) { alert = 'frottement'; this.rub = 0; }
    }
    // the voice level on voiced blocks: its start is the reference (or the mic check's)
    if (loud && per > 0.5) {
      if (this.ref == null) { this.voiced.push(db); if (this.voiced.length >= 40) this.ref = median(this.voiced); }
      else {
        this.recent = this.recent == null ? db : this.recent * 0.96 + db * 0.04;
        this.farFor = this.recent < this.ref - 8 ? this.farFor + dt : 0;
        if (!alert && this.farFor > 3) { alert = 'distance'; this.farFor = 0; this.recent = null; }
      }
    }
    if (!alert) return null;
    if (t - (this.last[alert] ?? -Infinity) < QUIET) return null;
    this.last[alert] = t;
    return alert;
  }
}

const median = (a: number[]) => { const s = [...a].sort((x, y) => x - y); return s[s.length >> 1]; };

/** how much the block repeats itself at a voice's pitch (70–400 Hz): near 1 on a vowel, low on noise */
export function periodicity(x: Float32Array, sr: number): number {
  const step = Math.max(1, Math.round(sr / 12000)), n = Math.floor(x.length / step);
  if (n < 64) return 0;
  const d = new Float32Array(n);
  for (let i = 0; i < n; i++) d[i] = x[i * step];
  const r = sr / step, lo = Math.floor(r / 400), hi = Math.min(n >> 1, Math.ceil(r / 70));
  let best = 0;
  for (let lag = lo; lag <= hi; lag++) {
    let ab = 0, aa = 0, bb = 0;
    for (let i = 0; i + lag < n; i++) { const a = d[i], b = d[i + lag]; ab += a * b; aa += a * a; bb += b * b; }
    const c = ab / Math.sqrt(aa * bb + 1e-12);
    if (c > best) best = c;
  }
  return best;
}

/** the speech level of a piece of a take (dB, loud 50 ms frames): what the listener hears as « how loud » */
export function speechLevel(x: Float32Array, sr: number, s = 0, e = x.length / sr): number | null {
  const f = Math.max(1, Math.round(sr * 0.05)), a = Math.max(0, Math.floor(s * sr)), b = Math.min(x.length, Math.floor(e * sr));
  const out: number[] = [];
  for (let i = a; i + f <= b; i += f) { let q = 0; for (let k = i; k < i + f; k++) q += x[k] * x[k]; out.push(DB(q / f)); }
  if (out.length < 4) return null;
  out.sort((p, q) => p - q);
  const v = out[Math.floor(out.length * 0.9)];
  return v < -60 ? null : v;
}

/** the gain that puts a new take at the level of the sentences around it (±6 dB; null when within 1 dB) */
export function levelMatch(take: number | null, around: (number | null)[]): number | null {
  const ref = around.filter((v): v is number => v != null);
  if (take == null || !ref.length) return null;
  const d = ref.reduce((a, b) => a + b, 0) / ref.length - take;
  if (Math.abs(d) < 1) return null;
  return +Math.pow(10, Math.max(-6, Math.min(6, d)) / 20).toFixed(3);
}

/* ---------------------------------------------------------------- repair */
export interface Repair { s: number; e: number; kind: LavAlert }

/** where the watch heard a plosive or rubbing in a take: the blocks to repair (seconds in the take) */
export function findRepairs(x0: Float32Array, sr: number, block = 2048): Repair[] {
  // a quiet take (chest mic set low) is heard at a normal speaking level, as the radio chain will make it
  const sp = speechLevel(x0, sr), g = sp == null ? 1 : Math.pow(10, Math.max(0, Math.min(30, -20 - sp)) / 20);
  const x = g > 1.05 ? x0.map((v) => v * g) : x0;
  const w = new LavWatch(sr), out: Repair[] = [];
  // the watch keeps quiet 5 s after an alert: a fresh watch per 6 s window finds every one
  for (let a = 0; a < x.length; a += sr * 6) {
    const ww = a === 0 ? w : new LavWatch(sr);
    for (let i = Math.max(0, a - sr); i + block <= Math.min(x.length, a + sr * 6); i += block) {
      const t = i / sr, k = ww.feed(x.subarray(i, i + block), t);
      if ((k === 'plosive' || k === 'frottement') && t >= a / sr) out.push({ s: Math.max(0, t - (k === 'frottement' ? 0.15 : 0.03)), e: t + block / sr + 0.06, kind: k });
    }
  }
  return out.filter((r, i) => !out.slice(0, i).some((q) => q.kind === r.kind && Math.abs(q.s - r.s) < 0.1));
}

/**
 * A copy of the take with those moments repaired (the original stays as it was):
 * a plosive loses its thump (everything under 120 Hz, the voice above is kept), rubbing is lowered
 * by 12 dB; each repair fades in and out over 15 ms so no click is heard.
 */
export function repairTake(x: Float32Array, sr: number, repairs: Repair[]): Float32Array {
  const y = new Float32Array(x);
  const fade = Math.round(sr * 0.015);
  for (const r of repairs) {
    const a = Math.max(0, Math.floor(r.s * sr) - fade), b = Math.min(x.length, Math.ceil(r.e * sr) + fade);
    // the fixed signal over the region
    const seg = x.subarray(a, b), fixed = new Float32Array(seg.length);
    if (r.kind === 'plosive') {
      // 4th-order high-pass at 120 Hz (two cascaded 2nd-order), run forward then backward: no phase smear
      const hp = (v: Float32Array) => {
        const w0 = (2 * Math.PI * 120) / sr, al = Math.sin(w0) / (2 * Math.SQRT1_2), c = Math.cos(w0), a0 = 1 + al;
        const b0 = (1 + c) / 2 / a0, b1 = -(1 + c) / a0, b2 = (1 + c) / 2 / a0, a1 = (-2 * c) / a0, a2 = (1 - al) / a0;
        const o = new Float32Array(v.length); let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
        for (let i = 0; i < v.length; i++) { const yy = b0 * v[i] + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2; x2 = x1; x1 = v[i]; y2 = y1; y1 = yy; o[i] = yy; }
        return o;
      };
      let f = hp(hp(seg));
      f = hp(hp(f.reverse())).reverse();
      fixed.set(f);
    } else for (let i = 0; i < seg.length; i++) fixed[i] = seg[i] * 0.25;
    for (let i = 0; i < seg.length; i++) {
      const u = Math.min(1, i / fade, (seg.length - 1 - i) / fade);
      y[a + i] = seg[i] * (1 - u) + fixed[i] * u;
    }
  }
  return y;
}
