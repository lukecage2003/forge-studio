/**
 * THE FILE OF A LONG VIDEO is written on the disk as it is made (the browser's private storage), never in memory: an hour
 * weighs four gigabytes, more than a page may hold in one piece. It waits there until it is saved or downloaded.
 */
const FOLDER = 'forge-films';
type Dir = FileSystemDirectoryHandle & { keys(): AsyncIterable<string> };
const folder = async (create: boolean): Promise<Dir | null> => { try { return (await (await navigator.storage.getDirectory()).getDirectoryHandle(FOLDER, { create })) as Dir; } catch { return null; } };

export interface FilmFile { to: FileSystemWritableFileStream; /** the finished film, read from the disk */ film(): Promise<Blob>; drop(): Promise<void> }
/** null: no storage here, the film is then made in memory as a short one */
export async function filmFile(now = Date.now()): Promise<FilmFile | null> {
  const d = await folder(true); if (!d) return null;
  await tidyFilms(now).catch(() => 0);
  const name = `${now.toString(36)}.mp4`;
  try {
    const h = await d.getFileHandle(name, { create: true }), to = await h.createWritable();
    return { to, film: async () => new Blob([await h.getFile()], { type: 'video/mp4' }), drop: async () => { await d.removeEntry(name).catch(() => {}); } };
  } catch { return null; }
}
/** the films of the days before: saved long ago, or forgotten */
export async function tidyFilms(now = Date.now(), keep = 864e5): Promise<number> {
  const d = await folder(false); let n = 0; if (!d) return 0;
  const names: string[] = []; for await (const k of d.keys()) names.push(k);
  for (const k of names) { const at = parseInt(k, 36); if (!(now - at < keep)) { await d.removeEntry(k).then(() => { n++; }, () => {}); } }
  return n;
}
