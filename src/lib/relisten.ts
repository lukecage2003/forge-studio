/** the finished file listened to again, word by word, against the voice alone (engine/relisten) */
import { getAudio } from '../engine/media';
import { coveredWords, cutEnds, wordsOf, type Lost } from '../engine/relisten';
import type { Project } from '../types';
import { readerOf } from './soundFinish';

const SR = 16000;
/** longer than this, the whole sound would not fit in memory at once */
export const LONGEST = 1200;

const dbAt = (x: Float32Array, sr: number, t: number) => { const a = Math.max(0, Math.round((t - 0.012) * sr)), b = Math.min(x.length, Math.round((t + 0.012) * sr)); let e = 0; for (let i = a; i < b; i++) e += x[i] * x[i]; return 10 * Math.log10(e / Math.max(1, b - a) + 1e-12); };
/** null: nothing to listen to, or too long for this way of doing it */
export async function relisten(p: Project, file: Blob): Promise<{ lost: Lost[]; words: number } | null> {
  const words = wordsOf(p); if (!words.length) return null;
  const length = words.reduce((n, w) => Math.max(n, w.e), 0) + 1; if (length > LONGEST) return null;
  // the voice when it speaks, and its silence: a cut is heard where the voice is well above the one and not far under the other
  const known = new Map<string, number>(), least = (id: string) => {
    const had = known.get(id); if (had !== undefined) return had;
    const b = getAudio(id); if (!b) return 0; const x = b.getChannelData(0), l: number[] = []; for (let t = 0.05; t < b.duration - 0.05; t += 0.1) l.push(dbAt(x, b.sampleRate, t)); l.sort((q, r) => q - r);
    const f = Math.max((l[Math.floor(l.length * 0.1)] ?? 0) + 22, (l[Math.floor(l.length * 0.8)] ?? 0) - 14); known.set(id, f); return f;
  };
  const cut = cutEnds(p, (id, t) => { const b = getAudio(id); return b ? dbAt(b.getChannelData(0), b.sampleRate, t) : -120; }, least);
  const ctx = new OfflineAudioContext(1, 1, SR), sound = await ctx.decodeAudioData(await file.arrayBuffer()), pcm = sound.getChannelData(0).slice();
  if (sound.numberOfChannels > 1) { const r = sound.getChannelData(1); for (let i = 0; i < pcm.length; i++) pcm[i] = (pcm[i] + r[i]) / 2; }
  const voice = readerOf(p)('voice', 0, length), covered = coveredWords(words, voice, pcm, SR).filter((x) => !cut.some((c) => Math.abs(c.t - x.t) < 0.05));
  return { lost: [...cut, ...covered].sort((a, b) => a.t - b.t), words: words.length };
}
