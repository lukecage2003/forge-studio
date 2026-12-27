import type { VideoLang } from '../engine/lang';
import { BLUE, wasYellow } from '../engine/shades';

/**
 * THE CHANNEL'S HABITS — what every new project starts with: the language of the
 * videos and whether the channel shows a face. Kept in this browser; the user
 * changes them in the settings. Faceless hides the face camera, it removes nothing.
 */
export interface Channel { lang: VideoLang; faceless: boolean; /** saved since the channel is blue */ blue?: boolean; /** the speaker's mic and room, measured by the mic check: the same cleaning on every take */ mic?: { floor: number; speech: number; denoise: 'light' | 'auto' | 'strong'; at: string }; /** the speaker's own voice correction, measured on a real take (engine/voiceMatch) */ voiceEq?: { f: number; g: number }[];
  /** the voice the speaker hides behind (engine/disguise), kept from one project to the next */ disguise?: 'naturelle' | 'masquee' | 'grave';
  /** the set drawn behind the panels (engine/ground), kept from one project to the next */ ground?: import('./myGround').MyGround;
  /** the hook A/B tests read from the statistics (engine/hookStats): wins per opening, tests already counted */ hooks?: { wins: { A: number; B: number; C: number }; seen: string[] };
  /** the statistics reader of « Prêt à publier » (off by default: the user only edits) */ statsTool?: boolean;
  /** the hours of the posts, per language (the week plan) */ postHours?: { fr: string; en: string }; /** three Shorts are exported with a long video */ shortsToo?: boolean }
const KEY = 'forge.channel';
const DEFAULT: Channel = { lang: 'en', faceless: true };
const subs = new Set<() => void>();

/** the set kept from the yellow years, in the channel's blue; a yellow chosen since then stays */
const blueGround = (c: Channel): Channel => (!c.blue && c.ground?.tint && wasYellow(c.ground.tint) ? { ...c, ground: { ...c.ground, tint: BLUE.accent } } : c);

export function getChannel(): Channel {
  try { const v = JSON.parse(localStorage.getItem(KEY) ?? 'null'); return blueGround({ ...DEFAULT, ...(v ?? {}) }); } catch { return DEFAULT; }
}
export function setChannel(c: Partial<Channel>) {
  try { localStorage.setItem(KEY, JSON.stringify({ ...getChannel(), ...c, blue: true })); } catch { /* storage blocked: this session only */ }
  subs.forEach((f) => f());
}
const onChannel = (f: () => void) => (subs.add(f), () => { subs.delete(f); });

/* React: the channel's habits, re-read when they change */
import { useSyncExternalStore } from 'react';
let snap: Channel | null = null;
const read = () => (snap ??= getChannel());
onChannel(() => { snap = null; });
export const useChannel = () => useSyncExternalStore(onChannel, read, read);

/* ---------------------------------------------------------------- series intro / outro (voice) */
/**
 * the series' spoken intro and outro, recorded once and laid on every episode: the
 * recording is kept apart from any project (cleaning a project never removes it),
 * with the pieces kept after the cut
 */
export type SeriesPart = 'intro' | 'outro';
export interface SeriesVoice { pieces: { offset: number; duration: number; volume: number }[]; text: string; seconds: number }
const PART = (k: SeriesPart) => `forge.series.${k}`;
export function seriesVoice(k: SeriesPart): SeriesVoice | null {
  try { return JSON.parse(localStorage.getItem(PART(k)) ?? 'null'); } catch { return null; }
}
export async function saveSeriesVoice(k: SeriesPart, blob: Blob, v: SeriesVoice) {
  const { idb } = await import('./db');
  await idb.put('media', 'channel:' + k, blob);
  try { localStorage.setItem(PART(k), JSON.stringify(v)); } catch { /* storage blocked */ }
  subs.forEach((f) => f());
}
export async function seriesVoiceBlob(k: SeriesPart): Promise<Blob | null> {
  const { idb } = await import('./db');
  return (await idb.get<Blob>('media', 'channel:' + k)) ?? null;
}

/** the cleaning a room needs, from its noise floor (dBFS, measured in the pauses of the mic check) */
export const denoiseFor = (floor: number): 'light' | 'auto' | 'strong' => (floor > -52 ? 'strong' : floor < -66 ? 'light' : 'auto');
