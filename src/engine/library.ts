/**
 * Music library: the user's own tracks, kept across projects (IndexedDB),
 * each analysed once: real loudness (LUFS), tempo, energy and a mood.
 * Mixing rules used when a track goes into an edit:
 *   - level set from the measured loudness, not from a guess (bed at −21 LUFS,
 *     ~7 dB under a −14 LUFS voice, then −11 dB more while someone speaks)
 *   - a track shorter than the video loops on a bar line, with a 2 s crossfade
 *   - fade-in 0.6 s, fade-out over the last 2.5 s of the video
 */
import type { AudioClip, Project } from '../types';
import { uid } from '../lib/util';
import { detectBeats, gridOf } from './beats';
import { measureLoudness } from './loudness';

export type Mood = 'calme' | 'tension' | 'epique' | 'energique';
export const MOOD_FR: Record<Mood, string> = { calme: 'Calme', tension: 'Tension', epique: 'Épique', energique: 'Énergique' };
export interface Track { id: string; name: string; mediaId: string; duration: number; lufs: number; bpm: number | null; energy: number; dynamics: number; mood: Mood; /** where the music really starts and ends, seconds (silences and slow fades left out) */ from?: number; to?: number; tags: string[]; added: string }

/** the part worth hearing: from where the music is really there, to where it dies away */
export function usefulPart(x: Float32Array, sr: number): { from: number; to: number } {
  const n = Math.max(1, Math.round(sr / 4)), step = n / sr, L: number[] = [];
  for (let i = 0; i + n <= x.length; i += n) { let e = 0; for (let k = i; k < i + n; k += 2) e += x[k] * x[k]; L.push(10 * Math.log10(e / (n / 2) + 1e-12)); }
  const usual = [...L].sort((a, b) => a - b)[Math.floor(L.length / 2)] ?? -120;
  // half a second in a row, so that one stray note is not the start; a bed may start softer than its chorus
  const on = L.map((v, i) => v > usual - 9 && (L[i + 1] ?? v) > usual - 9), a = on.indexOf(true), b = on.lastIndexOf(true);
  const all = { from: 0, to: +(x.length / sr).toFixed(3) };
  if (a < 0 || (b - a + 1) * step < 8) return all;
  return { from: +Math.max(0, a * step - 0.05).toFixed(3), to: +Math.min(all.to, (b + 2) * step).toFixed(3) };
}

/** loudness, tempo, energy and dynamics of a track → its mood (the user can change it) */
export function analyseTrack(buf: AudioBuffer): Omit<Track, 'id' | 'name' | 'mediaId' | 'tags' | 'added'> {
  const ch = Array.from({ length: Math.min(2, buf.numberOfChannels) }, (_, i) => buf.getChannelData(i));
  const L = measureLoudness(ch, buf.sampleRate);
  const grid = detectBeats(buf, 0, Math.min(buf.duration, 90));
  const bpm = grid && grid.confidence > 1.15 ? Math.round(grid.bpm) : null;
  // energy = share of high-frequency movement (zero-crossing rate), dynamics = loudness range
  const x = ch[0];
  let zc = 0;
  for (let i = 1; i < x.length; i += 4) if ((x[i] >= 0) !== (x[i - 4] >= 0)) zc++;
  const energy = Math.min(1, (zc / (x.length / 4)) * 6);
  const dynamics = L.lra;
  const fast = (bpm ?? 90) >= 115;
  const mood: Mood = fast && energy > 0.35 ? 'energique' : dynamics > 9 && (bpm ?? 0) < 115 ? 'epique' : energy > 0.3 ? 'tension' : 'calme';
  return { duration: buf.duration, lufs: Number.isFinite(L.integrated) ? L.integrated : -30, bpm, energy, dynamics, mood, ...usefulPart(x, buf.sampleRate) };
}

/** the same, with the tempo and the mood heard by the local models; what a model can't give keeps its measure */
export async function listenTrack(buf: AudioBuffer): Promise<ReturnType<typeof analyseTrack>> {
  const base = analyseTrack(buf);
  const { musicBeats, musicMood } = await import('./mediaAI');
  const beats = await musicBeats(buf, 0, Math.min(buf.duration, 90)).then((r) => r.beats, () => null);
  const mood = await musicMood(buf).catch(() => null);
  const grid = beats && gridOf(beats);
  return { ...base, bpm: grid ? Math.round(grid.bpm) : beats ? null : base.bpm, mood: mood && mood in MOOD_FR ? (mood as Mood) : base.mood };
}

/* ----------------------------------------------------------- storage */
const DB = 'forge-library';
function idb(): Promise<IDBDatabase> {
  return new Promise((res, rej) => { const r = indexedDB.open(DB, 1); r.onupgradeneeded = () => r.result.createObjectStore('tracks', { keyPath: 'id' }); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
}
export async function listTracks(): Promise<Track[]> {
  const db = await idb();
  return new Promise((res, rej) => { const q = db.transaction('tracks').objectStore('tracks').getAll(); q.onsuccess = () => res((q.result as Track[]).sort((a, b) => b.added.localeCompare(a.added))); q.onerror = () => rej(q.error); });
}
export async function saveTrack(t: Track) {
  const db = await idb();
  return new Promise<void>((res, rej) => { const tx = db.transaction('tracks', 'readwrite'); tx.objectStore('tracks').put(t); tx.oncomplete = () => res(); tx.onerror = () => rej(tx.error); });
}
export async function deleteTrack(id: string) {
  const db = await idb();
  return new Promise<void>((res, rej) => { const tx = db.transaction('tracks', 'readwrite'); tx.objectStore('tracks').delete(id); tx.oncomplete = () => res(); tx.onerror = () => rej(tx.error); });
}

/* ----------------------------------------------------------- choosing and mixing */
/** which moods suit a creative profile (first = best) */
const PROFILE_MOODS: Record<string, Mood[]> = {
  premium: ['calme', 'epique', 'tension'], cosmic: ['epique', 'calme', 'tension'], action: ['energique', 'tension', 'epique'],
  character: ['calme', 'tension', 'epique'], science: ['calme', 'tension'], timeline: ['calme', 'epique'], power: ['epique', 'energique', 'tension'], editorial: ['energique', 'calme', 'tension'],
};
const MOOD_WORDS: Record<Mood, RegExp> = {
  tension: /\b(die[sd]?|death|dead|kill\w*|murder\w*|secret|truth|betray\w*|fear|afraid|dark\w*|threat|hunt\w*|nightmare|blood|mort\w*|tu[ée]\w*|secret|v[ée]rit[ée]|trahi\w*|peur|sombre|menace|sang|meur\w*|d[ée]trui\w*|condamn\w*|disparai\w*|sacrifi\w*|danger\w*)\b/gi,
  epique: /\b(war|battle|army|universe|cosmic|god\w*|legend\w*|power\w*|empire|destiny|hero\w*|planet\w*|guerre|bataille|arm[ée]e|univers|dieu\w*|l[ée]gende\w*|pouvoir|destin|h[ée]ros|plan[èe]te\w*|mondes?|terres?|royaumes?|cosmique\w*)\b/gi,
  energique: /\b(fight\w*|punch\w*|explo\w*|run\w*|chase\w*|attack\w*|smash\w*|fast|crash\w*|combat\w*|frapp\w*|attaqu\w*|poursuite|course|vite)\b/gi,
  calme: /\b(love\w*|remember\w*|memor\w*|lost|alone|sad\w*|quiet|home|family|dream\w*|amour|souvenir\w*|m[ée]moire|perdu|seul\w*|triste|famille|r[êe]v\w*)\b/gi,
};
/** the mood the story itself calls for (words of the script or the voice); null when nothing stands out. Two moods as strong as each other: the darker one, first in the list */
export function storyMood(text: string): Mood | null {
  const n = (m: Mood) => (text.match(MOOD_WORDS[m]) ?? []).length;
  const ranked = (Object.keys(MOOD_WORDS) as Mood[]).map((m) => [m, n(m)] as const).sort((a, b) => b[1] - a[1]);
  return ranked[0][1] >= 2 ? ranked[0][0] : null;
}
/** how much each track suits a mood next to the others (0 to 1): a library of one single genre has the same label everywhere */
function suits(tracks: Track[], mood: Mood): Map<string, number> {
  const rank = (f: (t: Track) => number) => { const v = tracks.map(f).sort((a, b) => a - b); return (t: Track) => (v.length < 2 ? 0.5 : (v.indexOf(f(t)) + v.lastIndexOf(f(t))) / 2 / (v.length - 1)); };
  const bright = rank((t) => t.energy), fast = rank((t) => t.bpm ?? 100), wide = rank((t) => t.dynamics);
  const fit: Record<Mood, (t: Track) => number> = {
    energique: (t) => (bright(t) + fast(t)) / 2, calme: (t) => 1 - (bright(t) + fast(t)) / 2,
    epique: (t) => wide(t) * 0.7 + (1 - fast(t)) * 0.3, tension: (t) => (1 - bright(t)) * 0.6 + (1 - fast(t)) * 0.4,
  };
  return new Map(tracks.map((t) => [t.id, fit[mood](t)]));
}
export function pickTrack(tracks: Track[], profile: string | undefined, duration: number, mood?: Mood | null, recent: string[] = []): Track | null {
  if (!tracks.length) return null;
  const moods = PROFILE_MOODS[profile ?? 'premium'] ?? ['calme'];
  const near = mood ? suits(tracks, mood) : null;
  // the story's own mood first (else the track closest to it), then the creative profile's, then a track long enough
  const score = (t: Track) => (mood && t.mood === mood ? 12 : 0) + (near?.get(t.id) ?? 0) * 6 + (moods.includes(t.mood) ? 10 - moods.indexOf(t.mood) * 3 : 0) + (t.duration >= duration ? 2 : 0) + (t.bpm ? 1 : 0)
    // the music of the last videos only when there is nothing else
    - (recent.includes(t.mediaId) ? 40 - recent.indexOf(t.mediaId) * 5 : 0);
  return [...tracks].sort((a, b) => score(b) - score(a) || a.name.localeCompare(b.name))[0];
}

const BED_LUFS = -21;
/** what the video tells, for the mood of its music */
export const storyText = (p: Project) => `${p.script ?? ''} ${p.subtitles.map((x) => x.text).join(' ')}`;
/** clip gain that brings this track to the bed level */
export const bedGain = (lufs: number) => Math.min(2, Math.max(0.05, Math.pow(10, (BED_LUFS - lufs) / 20)));

/** music clips covering the whole video: loops on bar lines with crossfades, faded in and out */
export function musicClips(t: Track, videoLen: number): AudioClip[] {
  const out: AudioClip[] = [];
  const vol = bedGain(t.lufs);
  const bar = t.bpm ? (60 / t.bpm) * 4 : 2;
  const xf = 2, from = t.from ?? 0, useful = Math.max(4, Math.min(t.to ?? t.duration, t.duration) - from);
  let at = 0;
  while (at < videoLen - 0.05 && out.length < 40) {
    const left = videoLen - at;
    // a loop ends on a whole number of bars (minus the crossfade) so the beat keeps its place
    let len = Math.min(useful, left);
    if (len < left) len = Math.max(bar, Math.floor((len - xf) / bar) * bar + xf);
    out.push({ id: uid('a_'), kind: 'music', name: t.name + (out.length ? ` (boucle ${out.length + 1})` : ''), mediaId: t.mediaId, start: +at.toFixed(3), offset: from, duration: +len.toFixed(3), sourceDuration: t.duration, volume: +vol.toFixed(3), fadeIn: out.length ? xf : 0.6, fadeOut: xf });
    if (len >= left - 1e-3) break;
    at += len - xf;
  }
  const last = out[out.length - 1];
  if (last) last.fadeOut = Math.min(2.5, last.duration / 2);
  return out;
}

/** replace the music of a project by this track, fitted to the video */
export function withMusic(p: Project, t: Track, videoLen: number): Project {
  return { ...p, ducking: true, duckLevel: Math.min(p.duckLevel ?? 0.28, 0.28), audio: [...p.audio.filter((c) => c.kind !== 'music'), ...musicClips(t, videoLen)] };
}
