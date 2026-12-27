/**
 * ROOM FOR THE VOICE — the music leaves the voice the notes it needs, and only those. Lowering the whole music under a
 * voice takes its life away; what covers a word is only the part of the music that sounds where the voice sounds. The
 * voice and the music are compared band by band; where the music is too close, that band alone goes down while the voice
 * speaks, and comes back in the breaths. Kept in the project as a few numbers (`mix.room`): the preview and the export
 * build the same filters. Pure functions, except the last one, which builds them.
 */
import type { Project } from '../types';

export interface Room { /** centre of the band, Hz */ f: number; /** how far it goes down while the voice speaks, dB (negative) */ db: number }
/** five bands of an octave or so: the chest of a low voice, its body, its vowels, its consonants, its edge */
export const BANDS = [160, 320, 640, 1400, 3000] as const;
export const WIDE = 0.9;
/** the voice stands this far above the music in a band: nothing to do there. The words live in the last three */
const CLEAR = [8, 11, 13, 14, 14], MOST = [5, 6, 7, 8, 8];

/** energy of a sound around each band, dB (two poles, the same shape as the filter that will cut) */
export function bandsOf(x: Float32Array, sr: number): number[] {
  return BANDS.map((f) => {
    const w = (2 * Math.PI * Math.min(f, sr * 0.45)) / sr, al = Math.sin(w) / (2 * WIDE), a0 = 1 + al, b0 = al / a0, a1 = (-2 * Math.cos(w)) / a0, a2 = (1 - al) / a0;
    let x1 = 0, x2 = 0, y1 = 0, y2 = 0, e = 0;
    for (let i = 0; i < x.length; i++) { let y = b0 * (x[i] - x2) - a1 * y1 - a2 * y2; if (y < 1e-30 && y > -1e-30) y = 0; x2 = x1; x1 = x[i]; y2 = y1; y1 = y; e += y * y; }
    return 10 * Math.log10(e / Math.max(1, x.length) + 1e-12);
  });
}
/** what each band must give up, from the phrases of the video: most of them must be clear, not only the average one */
export function roomFor(phrases: { s: number; e: number }[], read: (kind: 'voice' | 'music', s: number, e: number) => Float32Array, sr: number): Room[] {
  const gaps: number[][] = BANDS.map(() => []), some = phrases.filter((f) => f.e - f.s >= 0.4), step = Math.max(1, Math.floor(some.length / 60));
  for (let i = 0; i < some.length; i += step) {
    const f = some[i], m = bandsOf(read('music', f.s, f.e), sr); if (Math.max(...m) < -90) continue;
    const v = bandsOf(read('voice', f.s, f.e), sr); v.forEach((d, k) => gaps[k].push(d - m[k]));
  }
  return BANDS.flatMap((f, k): Room[] => {
    const g = gaps[k].sort((a, b) => a - b); if (g.length < 3) return [];
    const need = CLEAR[k] - g[Math.floor(g.length * 0.3)], db = -Math.min(MOST[k], need);
    return db > -1 ? [] : [{ f, db: +db.toFixed(1) }];
  });
}
/** the same filters on numbers: what the music is under a phrase once the room is made */
export function withRoom(x: Float32Array, sr: number, room: Room[]): Float32Array {
  let y = x;
  for (const { f, db } of room) {
    const A = 10 ** (db / 40), w = (2 * Math.PI * Math.min(f, sr * 0.45)) / sr, al = Math.sin(w) / (2 * WIDE), c = -2 * Math.cos(w), a0 = 1 + al / A, b0 = (1 + al * A) / a0, b1 = c / a0, b2 = (1 - al * A) / a0, a2 = (1 - al / A) / a0, out = new Float32Array(y.length);
    let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
    for (let i = 0; i < y.length; i++) { let v = b0 * y[i] + b1 * x1 + b2 * x2 - b1 * y1 - a2 * y2; if (v < 1e-30 && v > -1e-30) v = 0; x2 = x1; x1 = y[i]; y2 = y1; y1 = v; out[i] = v; }
    y = out;
  }
  return y;
}
/** when the voice speaks, to the breath: the room opens just before a word and closes just after the last one */
export function speaking(p: Pick<Project, 'audio'>): [number, number][] {
  const w: [number, number][] = [];
  for (const a of p.audio) if (a.kind === 'voice') {
    if (!a.words?.length) { w.push([a.start, a.start + a.duration]); continue; }
    for (const x of a.words) if (x.s >= a.offset - 0.01 && x.e <= a.offset + a.duration + 0.01) w.push([a.start + x.s - a.offset, a.start + x.e - a.offset]);
  }
  const out: [number, number][] = [];
  for (const x of w.sort((a, b) => a[0] - b[0])) { const l = out[out.length - 1]; if (l && x[0] - l[1] < 0.45) l[1] = Math.max(l[1], x[1]); else out.push([...x]); }
  return out;
}
const IN = 0.09, OUT = 0.3;
export const roomKfs = (spans: [number, number][], db: number): [number, number][] => [[0, spans[0]?.[0] <= IN ? db : 0], ...spans.flatMap(([a, b]): [number, number][] => [[Math.max(0, a - IN), a <= IN ? db : 0], [a, db], [b, db], [b + OUT, 0]])];
/** the filters of the room, in a row, moved by `move`; answers the node to go on from */
export function roomNodes(ctx: BaseAudioContext, from: AudioNode, p: Project, move: (g: AudioParam, kfs: [number, number][]) => void): AudioNode {
  const room = p.mix?.room; if (!room?.length || !p.ducking) return from;
  const spans = speaking(p); if (!spans.length) return from;
  let tail = from;
  for (const { f, db } of room) { const n = ctx.createBiquadFilter(); n.type = 'peaking'; n.frequency.value = f; n.Q.value = WIDE; move(n.gain, roomKfs(spans, db)); tail.connect(n); tail = n; }
  return tail;
}
