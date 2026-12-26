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
/**
 * The mixed sound of an hour (1.4 GB) waits on the disk too, a file a minute. Handed to the browser as plain blobs it filled
 * its store, which stops at two gigabytes and only spills over with four free on the disk: parts of the film were then lost
 * and the export failed at its very end. No storage, or no room: the minute stays with the browser, as before.
 */
export interface Shelf { keep(ch: Float32Array[]): Promise<Blob>; drop(): Promise<void> }
export async function soundShelf(now = Date.now()): Promise<Shelf> {
  const d = await folder(true), mine: string[] = []; let free = () => {};
  const root = `${now.toString(36)}-${Math.floor(performance.now() * 1000).toString(36)}`;
  if (d && navigator.locks) {
    await tidyFilms(now).catch(() => 0);
    // held while the sound is needed: that is how the others know this one is not a leftover
    await new Promise<void>((on) => { void navigator.locks.request(LOCK + root, () => { on(); return new Promise<void>((off) => { free = off; }); }).catch(() => on()); });
  }
  return {
    async keep(ch) {
      const b = new Blob(ch as Float32Array<ArrayBuffer>[]), name = `${root}.${mine.length}.son`;
      if (!d) return b;
      mine.push(name);
      try {
        const h = await d.getFileHandle(name, { create: true }), to = await h.createWritable();
        try { await to.write(b); await to.close(); } catch (e) { await to.abort().catch(() => {}); throw e; }
        const f = await h.getFile(); return f.size === b.size ? f : b;
      } catch { return b; }
    },
    async drop() { for (const k of mine.splice(0)) await d?.removeEntry(k).catch(() => {}); free(); },
  };
}
const LOCK = 'forge-son:';
/** the sounds nobody is using: the tab was closed during the export */
async function forgottenSounds(names: string[]): Promise<string[]> {
  const sounds = names.filter((k) => k.endsWith('.son')); if (!sounds.length || !navigator.locks) return [];
  const held = new Set(((await navigator.locks.query()).held ?? []).map((l) => l.name));
  return sounds.filter((k) => !held.has(LOCK + k.split('.')[0]));
}

/** the films of the days before: saved long ago, or forgotten */
export async function tidyFilms(now = Date.now(), keep = 864e5): Promise<number> {
  const d = await folder(false); let n = 0; if (!d) return 0;
  const names: string[] = []; for await (const k of d.keys()) names.push(k);
  const left = new Set(await forgottenSounds(names).catch(() => []));
  for (const k of names) { const at = parseInt(k, 36); if (left.has(k) || !(now - at < keep)) { await d.removeEntry(k).then(() => { n++; }, () => {}); } }
  return n;
}
