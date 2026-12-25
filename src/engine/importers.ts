import { unzipSync } from 'fflate';

/**
 * Turns whatever the user drops into page images: PDF (every page rendered),
 * CBZ/ZIP and CBR/RAR, CB7/7z, CBT/tar comic archives, or plain images.
 * Everything happens locally. An archive is recognised by its first bytes, not
 * its extension: many .cbr files are renamed ZIPs, and the other way round.
 */
export interface PageImage { name: string; blob: Blob; source: string; srcIndex: number; srcCount: number; hint?: string; card?: ComicCard; /** cut from a long vertical strip (engine/strip) */ strip?: true }

import { comicCard, type ComicCard } from './comicInfo';

const natural = new Intl.Collator('fr', { numeric: true, sensitivity: 'base' });
const IMG = /\.(jpe?g|png|webp|gif|bmp|avif)$/i;

const ARCHIVE = /\.(cbz|zip|cbr|rar|cb7|7z|cbt|tar)$/i;
/** what the file pickers offer for pages */
export const PAGE_ACCEPT = 'image/*,.pdf,.cbz,.zip,.cbr,.rar,.cb7,.7z,.cbt,.tar,application/pdf';

const isPdf = (f: File) => f.type === 'application/pdf' || /\.pdf$/i.test(f.name);
const isArchive = (f: File) => ARCHIVE.test(f.name) || f.type === 'application/zip' || f.type === 'application/x-cbz' || f.type === 'application/vnd.comicbook-rar' || f.type === 'application/x-cbr';
const isImage = (f: File) => f.type.startsWith('image/') || IMG.test(f.name);
export const isComicFile = (f: File) => isPdf(f) || isArchive(f) || isImage(f);

let pdfjs: typeof import('pdfjs-dist') | null = null;
async function loadPdfjs() {
  if (pdfjs) return pdfjs;
  pdfjs = await import('pdfjs-dist');
  const worker = (await import('pdfjs-dist/build/pdf.worker.min.mjs?url')).default;
  pdfjs.GlobalWorkerOptions.workerSrc = worker;
  return pdfjs;
}

const toBlob = (c: HTMLCanvasElement, type = 'image/jpeg', q = 0.9) =>
  new Promise<Blob>((res, rej) => c.toBlob((b) => (b ? res(b) : rej(new Error('Rendu de page impossible'))), type, q));

async function pdfPages(file: File, onPage: (i: number, n: number) => void): Promise<PageImage[]> {
  const lib = await loadPdfjs();
  let doc;
  try {
    doc = await lib.getDocument({ data: new Uint8Array(await file.arrayBuffer()) }).promise;
  } catch (e) {
    const msg = (e as Error).name === 'PasswordException' ? 'PDF protégé par mot de passe' : 'PDF illisible';
    throw new Error(`${file.name} : ${msg}.`);
  }
  const base = file.name.replace(/\.pdf$/i, '');
  const out: PageImage[] = [];
  for (let i = 1; i <= doc.numPages; i++) {
    onPage(i, doc.numPages);
    try {
      const page = await doc.getPage(i);
      const v1 = page.getViewport({ scale: 1 });
      // ~2200 px on the long side, max ~7 Mpx: sharp enough for 1080p zooms, light on memory
      let scale = 2200 / Math.max(v1.width, v1.height);
      scale = Math.min(scale, Math.sqrt(7e6 / (v1.width * v1.height)));
      const vp = page.getViewport({ scale });
      const c = document.createElement('canvas');
      c.width = Math.round(vp.width);
      c.height = Math.round(vp.height);
      const ctx = c.getContext('2d')!;
      ctx.fillStyle = '#fff';
      ctx.fillRect(0, 0, c.width, c.height);
      await page.render({ canvasContext: ctx, viewport: vp }).promise;
      out.push({ name: `${base} p${String(i).padStart(2, '0')}`, blob: await toBlob(c), source: base, srcIndex: i - 1, srcCount: doc.numPages });
      page.cleanup();
      c.width = c.height = 0;
    } catch {
      /* a broken page is skipped, the others still import */
    }
  }
  await doc.destroy();
  return out;
}

/** ComicInfo.xml (Anansi standard used by Komga, Kavita, ComicRack): page types when the archive has them */
function comicInfoTypes(xml: string): Record<number, string> {
  const out: Record<number, string> = {};
  for (const m of xml.matchAll(/<Page\b([^>]*)\/?>/g)) {
    const img = /Image="(\d+)"/.exec(m[1]), type = /Type="([^"]+)"/.exec(m[1]);
    if (img && type) out[+img[1]] = type[1];
  }
  return out;
}

/** the container, from its first bytes */
function archiveKind(b: Uint8Array): 'zip' | 'other' {
  return b[0] === 0x50 && b[1] === 0x4b && (b[2] === 3 || b[2] === 5 || b[2] === 7) ? 'zip' : 'other';
}
const wanted = (path: string) => (IMG.test(path) || /comicinfo\.xml$/i.test(path)) && !/(^|\/)(__MACOSX|\.)/.test(path);

const ARCHIVE_LIMIT_MS = 60_000;
/** the library never answers when its worker fails: a silent archive is given up, with a clear message */
const within = <T,>(p: Promise<T>, fail: Promise<never>) => {
  let t: ReturnType<typeof setTimeout>;
  const late = new Promise<never>((_, rej) => { t = setTimeout(() => rej(new Error('délai dépassé')), ARCHIVE_LIMIT_MS); });
  return Promise.race([p, fail, late]).finally(() => clearTimeout(t));
};

/** RAR (4 and 5), 7z and tar: libarchive (WebAssembly, in its own worker), loaded only when such a file is opened */
async function readWithLibarchive(f: File): Promise<Record<string, Uint8Array>> {
  const [{ Archive }, { default: LibWorker }] = await Promise.all([import('libarchive.js'), import('./archiveWorker?worker')]);
  const worker: Worker = new LibWorker();
  const fail = new Promise<never>((_, rej) => { worker.onerror = () => rej(new Error('lecteur d’archives indisponible')); });
  fail.catch(() => { /* reported by the race that waits for it */ });
  Archive.init({ getWorker: () => worker });
  try {
    const a = await within(Archive.open(f), fail);
    if (await within(a.hasEncryptedData(), fail)) throw new Error('chiffrée');
    const out: Record<string, Uint8Array> = {};
    const list = (await within(a.getFilesArray(), fail)) as { file: { extract: () => Promise<File>; name: string }; path: string }[];
    // nothing listed: the library says nothing of a damaged file
    if (!list.length) throw new Error('vide');
    // a damaged or protected page is left out, the others still import
    let lost = 0;
    for (const e of list) {
      const path = e.path + e.file.name;
      if (!wanted(path)) continue;
      try { out[path] = new Uint8Array(await (await within(e.file.extract(), fail)).arrayBuffer()); } catch { lost++; }
    }
    if (lost && !Object.keys(out).length) throw new Error('pages illisibles');
    return out;
  } finally { worker.terminate(); }
}

async function archiveFiles(f: File): Promise<Record<string, Uint8Array>> {
  try {
    const buf = new Uint8Array(await f.arrayBuffer());
    return archiveKind(buf) === 'zip' ? unzipSync(buf, { filter: (x) => wanted(x.name) }) : await readWithLibarchive(f);
  } catch (e) {
    const m = String((e as Error)?.message ?? e);
    throw new Error(`${f.name} : ${/chiffr|encrypt|passphrase|password/i.test(m) ? 'archive protégée par mot de passe.' : /indisponible|délai/.test(m) ? `${m}, réessaie ou convertis le fichier en CBZ.` : 'archive illisible, abîmée ou protégée par mot de passe.'}`);
  }
}

function archivePages(files: Record<string, Uint8Array>, name: string): PageImage[] {
  const base = name.replace(ARCHIVE, '');
  const infoKey = Object.keys(files).find((k) => /comicinfo\.xml$/i.test(k));
  const info = infoKey ? new TextDecoder().decode(files[infoKey]) : '', types = comicInfoTypes(info), card = comicCard(info) ?? undefined;
  const keys = Object.keys(files).filter((k) => IMG.test(k)).sort(natural.compare);
  return keys.map((k, i) => {
    const ext = k.split('.').pop()!.toLowerCase();
    const type = ext === 'jpg' ? 'image/jpeg' : `image/${ext}`;
    return {
      name: `${base} p${String(i + 1).padStart(2, '0')}`, blob: new Blob([files[k] as BlobPart], { type }),
      source: base, srcIndex: i, srcCount: keys.length, hint: types[i], card,
    };
  });
}

export async function filesToPages(files: File[], progress: (label: string) => void): Promise<{ pages: PageImage[]; errors: string[] }> {
  const pages: PageImage[] = [];
  const errors: string[] = [];
  const sorted = [...files].sort((a, b) => natural.compare(a.name, b.name));
  for (const f of sorted) {
    try {
      if (isPdf(f)) {
        pages.push(...(await pdfPages(f, (i, n) => progress(`${f.name} : page ${i}/${n}`))));
      } else if (isArchive(f)) {
        progress(`Ouverture de ${f.name}…`);
        const p = archivePages(await archiveFiles(f), f.name);
        if (!p.length) errors.push(`${f.name} : aucune image dans l’archive.`);
        pages.push(...p);
      } else if (isImage(f)) {
        // loose pictures are pages the user picked, in order: none is taken for a cover because it comes first
        pages.push({ name: f.name.replace(/\.[^.]+$/, ''), blob: f, source: 'images', srcIndex: 1 + pages.filter((x) => x.source === 'images').length, srcCount: 1 + files.filter((x) => isImage(x)).length });
      }
    } catch (e) {
      errors.push((e as Error).message);
    }
  }
  return { pages, errors };
}
