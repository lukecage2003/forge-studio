/** the chosen music laid on the story of the open edit (engine/musicMap): listens to the track, then places it */
import { arrange, mapMusic } from '../engine/musicMap';
import { getAudio } from '../engine/media';
import { videoDuration } from '../engine/timeline';
import type { Project } from '../types';
import { idb } from './db';
import { uid } from './util';

/** the moments the music comes back on after a silence that ends on a strong moment */
export function returns(p: Project): number[] {
  const c = p.musicCurve ?? [], out: number[] = [];
  for (let i = 1; i < c.length; i++) if (c[i - 1][1] <= 0.2 && c[i][1] > 0.4 && c[i][0] - c[i - 1][0] < 0.3) out.push(+(c[i - 1][0] + 0.02).toFixed(3));
  return out;
}

/** the bars of a track are searched once (about a minute for four), then kept on this computer */
async function barsOf(mediaId: string, buf: AudioBuffer): Promise<{ downs: number[] } | null> {
  const k = 'bars1:' + mediaId, kept = await idb.get<Blob>('media', k).catch(() => null);
  if (kept) try { return JSON.parse(await kept.text()); } catch { /* unreadable: searched again */ }
  const { musicBeats } = await import('../engine/mediaAI');
  const b = await musicBeats(buf, 0, Math.min(buf.duration, 600)).catch(() => null);
  if (b) await idb.put('media', k, new Blob([JSON.stringify({ downs: b.downs })], { type: 'application/json' })).catch(() => {});
  return b;
}

/** null: nothing changed (no single music, no silence to join in, an irregular or even track, the beat model missing) */
export async function musicOnStory(p: Project): Promise<{ project: Project; lifts: { t: number; from: number; db: number }[] } | null> {
  const clips = p.audio.filter((c) => c.kind === 'music'), m = clips[0], buf = m && getAudio(m.mediaId), hits = returns(p);
  if (!buf || !hits.length || clips.some((c) => c.mediaId !== m.mediaId)) return null;
  const from = Math.min(...clips.map((c) => c.offset)), to = Math.max(buf.duration - 1, ...clips.map((c) => c.offset + c.duration)), len = videoDuration(p);
  const beats = await barsOf(m.mediaId, buf);
  if (!beats) return null;
  const map = mapMusic(buf.getChannelData(0), buf.sampleRate, beats.downs, from, Math.min(to, buf.duration)), parts = map && arrange(map, len, hits);
  if (!parts) return null;
  const audio = parts.map((s, i) => ({ ...m, id: uid('a_'), name: i ? `${m.name} (moment ${i + 1})` : m.name, start: +s.start.toFixed(3), offset: +s.offset.toFixed(3),
    // it stops inside the silence, and starts on its first beat
    duration: +(s.duration - (i < parts.length - 1 ? 0.03 : 0)).toFixed(3), fadeIn: i ? 0.005 : m.fadeIn, fadeOut: i < parts.length - 1 ? 0.05 : Math.min(2.5, s.duration / 2) }));
  return { project: { ...p, audio: [...p.audio.filter((c) => c.kind !== 'music'), ...audio] }, lifts: parts.slice(1).map((s) => ({ t: s.start, from: s.offset, db: +s.lift.toFixed(1) })) };
}
