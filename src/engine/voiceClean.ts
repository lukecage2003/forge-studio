/**
 * What to take out of a voice-over, heard in the sound itself (not only in the transcription, which
 * smooths a voice: it writes no « euh », often merges a restart, and stretches its words over the
 * blanks). The face-cam rough cut (engine/speech `proposeCuts`) already finds real silences, held
 * « euuuh », filler words and false starts; here it runs on each voice-over take. The result is a list
 * of timeline spans for engine/tighten.
 */
import type { AudioClip, Cut, Project } from '../types';
import { analyseVoice, defaultRoughCut, HOP, isFiller, proposeCuts, toMono16k, type Analysis } from './speech';
import { ensureMedia, getAudio } from './media';
import { LONG_TAKE } from './longTake';

export interface VoiceCut { s: number; e: number; reason: Cut['reason']; label?: string }

const cache = new Map<string, Analysis>();

/** measure every voice take once (kept for the session) */
export async function analyseVoices(p: Project): Promise<void> {
  for (const id of [...new Set(p.audio.filter((a) => a.kind === 'voice').map((a) => a.repairedFrom ?? a.mediaId))]) {
    if (cache.has(id)) continue;
    await ensureMedia(id, 'audio').catch(() => undefined);
    const buf = getAudio(id);
    if (buf) cache.set(id, await analyseVoice(await toMono16k(buf)));
  }
}

/** loudness of the voice (dB) at a moment of the timeline, from the takes already measured; silence outside them */
export function voiceLevel(p: Project): (t: number) => number {
  const takes = p.audio.flatMap((c) => { const a = c.kind === 'voice' ? cache.get(c.repairedFrom ?? c.mediaId) : undefined; return a ? [{ c, a }] : []; });
  return (t) => { const k = takes.find(({ c }) => t >= c.start && t < c.start + c.duration); return k ? k.a.db[Math.round((t - k.c.start + k.c.offset) / HOP)] ?? -90 : -90; };
}

/** the spans to take out, on the timeline, from the takes already measured (none until analyseVoices ran) */
export function voiceCuts(p: Project): VoiceCut[] {
  if (p.aroll) return [];
  const st = { ...defaultRoughCut(), minSilence: 0.55, padding: 0.09 };
  const out: VoiceCut[] = [];
  // a take of an hour in hundreds of pieces is searched once, with what is said in all of them (seconds of frozen screen otherwise)
  const whole = new Map<Analysis, Cut[]>();
  const found = (a: Analysis, c: AudioClip): Cut[] => {
    if (a.duration < LONG_TAKE) return proposeCuts(a, c.words ?? [], st);
    let k = whole.get(a);
    if (!k) {
      const own = p.audio.filter((x) => x.kind === 'voice' && cache.get(x.repairedFrom ?? x.mediaId) === a);
      const said = own.flatMap((x) => (x.words ?? []).filter((w) => (w.s + w.e) / 2 >= x.offset && (w.s + w.e) / 2 < x.offset + x.duration)).sort((x, y) => x.s - y.s);
      whole.set(a, (k = proposeCuts(a, said, st)));
    }
    return k;
  };
  for (const c of p.audio) {
    if (c.kind !== 'voice') continue;
    const a = cache.get(c.repairedFrom ?? c.mediaId);
    if (!a) continue;
    const a0 = c.offset, a1 = c.offset + c.duration;
    for (const k of found(a, c)) {
      // only what lies whole inside this piece of the take: a span cut through by an earlier cleaning was
      // already handled (the piece boundary is that cut), so a second pass changes nothing
      if (!k.on || k.s < a0 - 0.01 || k.e > a1 + 0.01) continue;
      if (k.e - k.s < 0.08) continue;
      // a restart is an unfinished start: a first take that is a whole sentence (« …vient d'être effacée. »)
      // followed by « Une autre terre… » is the speaker insisting, it stays; and a restart is short
      if (k.reason === 'retake') {
        const inside = (c.words ?? []).filter((w) => (w.s + w.e) / 2 > k.s && (w.s + w.e) / 2 < k.e);
        if (k.e - k.s > 3.5 || inside.some((w) => /[.!?]["”’)]?$/.test(w.w.trim()))) continue;
      }
      // a held sound where the transcription heard a real word is that word (« Non. »), never an « euh »
      if (k.reason === 'hesitation' && (c.words ?? []).some((w) => !w.filler && !isFiller(w.w) && (w.s + w.e) / 2 > k.s && (w.s + w.e) / 2 < k.e)) continue;
      out.push({ s: c.start + k.s - a0, e: c.start + k.e - a0, reason: k.reason, label: k.label });
    }
  }
  return out.sort((x, y) => x.s - y.s);
}

export const voicesMeasured = (p: Project) => p.audio.some((a) => a.kind === 'voice' && cache.has(a.repairedFrom ?? a.mediaId));
