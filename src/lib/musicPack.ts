/**
 * The user's music, in one file (`.forgemusic`): every track with its sound and what was measured on it, to keep
 * a copy or fill the library of another computer. It never leaves the user's machine by itself.
 */
import { strFromU8, strToU8, unzipSync, zipSync, type Zippable } from 'fflate';
import { listenTrack, listTracks, saveTrack, type Track } from '../engine/library';
import { importAudio, mediaBlob, putShared } from '../engine/media';
import { uid } from './util';

const MAGIC = 'forge-music@1';
export const isPack = (f: File) => /\.forgemusic$/i.test(f.name);

/** the sound of a video file alone (the picture would only take room), copied without loss */
async function soundOf(f: File): Promise<Blob> {
  const { ALL_FORMATS, BlobSource, BufferTarget, Conversion, Input, Mp4OutputFormat, Output } = await import('mediabunny');
  const input = new Input({ source: new BlobSource(f), formats: ALL_FORMATS });
  if (!(await input.getPrimaryAudioTrack())) throw new Error('cette vidéo n’a pas de son.');
  if (!(await input.getPrimaryVideoTrack())) return f;
  const output = new Output({ format: new Mp4OutputFormat(), target: new BufferTarget() });
  const conv = await Conversion.init({ input, output, video: { discard: true } });
  await conv.execute();
  return new Blob([(output.target as InstanceType<typeof BufferTarget>).buffer!], { type: 'audio/mp4' });
}

/** one file (sound or video) into the library, listened to once */
export async function addTrack(f: File, known: Partial<Pick<Track, 'mood' | 'tags'>> = {}): Promise<Track> {
  const video = f.type.startsWith('video/') || /\.(mp4|mov|webm|mkv|m4v)$/i.test(f.name);
  const { id, buffer } = await importAudio(video ? await soundOf(f) : f, true);
  const t: Track = { id: uid('t_'), name: f.name.replace(/\.[^.]+$/, ''), mediaId: id, tags: [], added: new Date().toISOString(), ...(await listenTrack(buffer)), ...known };
  await saveTrack(t);
  return t;
}

export async function packMusic(): Promise<Blob> {
  const tracks = await listTracks(), files: Zippable = {}, types: Record<string, string> = {}, kept: Track[] = [];
  for (const t of tracks) {
    const b = await mediaBlob(t.mediaId); if (!b) continue;
    files[`media/${t.mediaId}`] = [new Uint8Array(await b.arrayBuffer()), { level: 0 }]; types[t.mediaId] = b.type; kept.push(t);
  }
  files['pack.json'] = strToU8(JSON.stringify({ magic: MAGIC, tracks: kept, types }));
  return new Blob([zipSync(files)], { type: 'application/zip' });
}

/** a pack into the library; a track already there (same title, same length) is left as it is */
export async function unpackMusic(f: Blob): Promise<{ added: number; known: number }> {
  let z: Record<string, Uint8Array>;
  try { z = unzipSync(new Uint8Array(await f.arrayBuffer())); } catch { throw new Error('pack de musiques illisible.'); }
  const data = z['pack.json'] ? JSON.parse(strFromU8(z['pack.json'])) : null;
  if (data?.magic !== MAGIC || !Array.isArray(data.tracks)) throw new Error('ce n’est pas un pack de musiques Forge.');
  const here = await listTracks(); let added = 0, known = 0;
  for (const t of data.tracks as Track[]) {
    const bytes = z[`media/${t.mediaId}`]; if (!bytes) continue;
    if (here.some((h) => h.mediaId === t.mediaId || (h.name === t.name && Math.abs(h.duration - t.duration) < 0.5))) { known++; continue; }
    await putShared(t.mediaId, new Blob([bytes as Uint8Array<ArrayBuffer>], { type: data.types?.[t.mediaId] ?? 'audio/mp4' }));
    await saveTrack(t); added++;
  }
  return { added, known };
}
