import type { Page, Project } from '../types';
import { cachedLines } from './paddleOcr';

/**
 * An export that starts again where it stopped. The picture is encoded in short parts, each one a small MP4
 * kept in the browser's private storage as soon as it is finished; the parts are then joined without being
 * encoded again. After a closed tab, a crash or a cancel, the same export finds its parts back.
 * « The same » is strict: same project, same settings, same version of Forge, same encoder, else all is drawn
 * again. The voice is never kept here, only pictures. No storage (private window, full disk): the export goes
 * on, it only can't be resumed.
 */
export const PART_SEC = 5;
/** parts of an export nobody finished are thrown away after a week, and beyond the three latest exports */
const KEEP_MS = 7 * 864e5, KEEP_N = 3;
const FOLDER = 'forge-rendus', INFO = 'info.json';

export interface PartOpts { quality: string; fps: number; scale: number; codec: string; burn: boolean }
/** what Forge finds on a page by itself, in the background, sometimes while the export runs */
const FOUND = ['faces', 'bodies', 'letters', 'kind', 'kindWhy', 'summary'] as const;
type Found = Record<string, Partial<Pick<Page, (typeof FOUND)[number]>>>;
export interface PartsInfo { at: number; total: number; encoder: string; found?: Found; opts?: PartOpts }
export interface PartStore { count: number; get(i: number): Promise<Blob | null>; put(i: number, b: Blob): Promise<boolean>; clear(): Promise<void> }

/** first and last frame (excluded) of each part; a last part under one second goes with the one before */
export function partsOf(frames: number, fps: number, sec = PART_SEC): [number, number][] {
  const n = Math.max(1, Math.round(sec * fps)), out: [number, number][] = [];
  for (let a = 0; a < frames; a += n) out.push([a, Math.min(frames, a + n)]);
  const last = out.at(-1);
  if (out.length > 1 && last && last[1] - last[0] < fps) { out.pop(); out[out.length - 1][1] = frames; }
  return out;
}

/** the parts that can't be joined to the others: not described like most of them (or like `want`), or unreadable */
export function oddParts(ids: (string | null)[], want?: string | null): number[] {
  const n = new Map<string, number>();
  for (const id of ids) if (id) n.set(id, (n.get(id) ?? 0) + 1);
  const as = want ?? [...n].sort((a, b) => b[1] - a[1])[0]?.[0];
  return ids.flatMap((id, i) => (id && id === as ? [] : [i]));
}

/** the same text whatever the order of the keys: a project saved then read back stays the same project */
function canon(v: unknown): string {
  if (Array.isArray(v)) return `[${v.map((x) => canon(x ?? null)).join()}]`;
  if (v && typeof v === 'object') return `{${Object.entries(v).filter(([, x]) => x !== undefined).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)).map(([k, x]) => `${JSON.stringify(k)}:${canon(x)}`).join()}}`;
  return JSON.stringify(v) ?? 'null';
}
const without = (g: Page): Partial<Page> => { const x: Partial<Page> = { ...g }; for (const k of FOUND) delete x[k]; return x; };
/** what was known of the pages when the export started, lettering read by the OCR included */
export function foundOn(p: Project): Found {
  return Object.fromEntries(p.pages.map((g) => {
    const lines = cachedLines(g.mediaId) ?? [], letters = g.letters || lines.length ? [...(g.letters ?? []), ...lines.map(({ x, y, w, h }) => ({ x, y, w, h }))] : undefined;
    return [g.id, { faces: g.faces, bodies: g.bodies, letters, kind: g.kind, kindWhy: g.kindWhy, summary: g.summary }];
  }));
}
/** the pages as they were known then: the words keep off the same places in every part */
export const withFound = (p: Project, f: Found): Project => ({ ...p, pages: p.pages.map((g) => (f[g.id] ? ({ ...without(g), ...f[g.id] } as Page) : g)) });
/** what makes two exports the same one: everything the user sees and sets, the settings and the version of Forge */
export async function exportKey(p: Project, o: PartOpts, build = String(import.meta.env?.VITE_FORGE_BUILD ?? 'dev')): Promise<string> {
  const text = canon([build, o, { ...p, production: undefined, pages: p.pages.map(without) }]);
  const h = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text)));
  return [...h.slice(0, 12)].map((x) => x.toString(16).padStart(2, '0')).join('');
}

type Dir = FileSystemDirectoryHandle & { keys(): AsyncIterable<string> };
async function folder(create: boolean): Promise<Dir | null> {
  try { return (await (await navigator.storage.getDirectory()).getDirectoryHandle(FOLDER, { create })) as Dir; } catch { return null; }
}
async function write(d: Dir, name: string, data: Blob | string) {
  // written aside then put in place when closed: a part cut short by a crash never exists
  const w = await (await d.getFileHandle(name, { create: true })).createWritable();
  try { await w.write(data); await w.close(); } catch (e) { await w.abort().catch(() => {}); throw e; }
}
const read = async (d: Dir, name: string): Promise<Blob | null> => { try { const f = await (await d.getFileHandle(name)).getFile(); return f.size ? f : null; } catch { return null; } };
const infoOf = async (d: Dir): Promise<PartsInfo | null> => { try { return JSON.parse(await (await read(d, INFO))!.text()) as PartsInfo; } catch { return null; } };
const partName = (i: number) => `${String(i).padStart(5, '0')}.mp4`;
async function partsIn(d: Dir) { const out = new Set<string>(); for await (const k of d.keys()) if (/^\d{5}\.mp4$/.test(k)) out.add(k); return out; }

/** throw away what is too old, or beyond the latest exports */
async function tidy(root: Dir, keep: string, now: number) {
  const all: { name: string; at: number }[] = [];
  for await (const name of root.keys()) if (name !== keep) all.push({ name, at: (await infoOf((await root.getDirectoryHandle(name)) as Dir).catch(() => null))?.at ?? 0 });
  all.sort((a, b) => b.at - a.at);
  for (const [i, x] of all.entries()) if (i >= KEEP_N - 1 || now - x.at > KEEP_MS) await root.removeEntry(x.name, { recursive: true }).catch(() => {});
}

const inUse = new Set<string>();
/** the parts of this export, those already there included; null when nothing can be kept */
export async function openParts(key: string, total: number, encoder: string, found: Found, opts: PartOpts, now = Date.now()): Promise<PartStore | null> {
  // the same export twice at once: the second one works without keeping anything
  if (inUse.has(key)) return null;
  const root = await folder(true);
  if (!root) return null;
  try {
    let d = (await root.getDirectoryHandle(key, { create: true })) as Dir;
    const had = await infoOf(d);
    if (!had || had.total !== total || had.encoder !== encoder) { await root.removeEntry(key, { recursive: true }); d = (await root.getDirectoryHandle(key, { create: true })) as Dir; }
    await write(d, INFO, JSON.stringify({ at: now, total, encoder, found, opts } satisfies PartsInfo));
    void tidy(root, key, now).catch(() => {});
    const there = await partsIn(d);
    let full = false;
    inUse.add(key);
    return {
      count: there.size,
      get: async (i) => (there.has(partName(i)) ? read(d, partName(i)) : null),
      put: async (i, b) => { if (full) return false; try { await write(d, partName(i), b); there.add(partName(i)); return true; } catch { full = true; return false; } },
      clear: async () => { there.clear(); await root.removeEntry(key, { recursive: true }).catch(() => {}); d = (await root.getDirectoryHandle(key, { create: true })) as Dir; },
    };
  } catch { return null; }
}
/** the export is over: its parts go when the file is made, they stay when it was stopped */
export async function closeParts(key: string, done: boolean) {
  inUse.delete(key);
  if (done) await (await folder(false))?.removeEntry(key, { recursive: true }).catch(() => {});
}

/** the latest export of this very project that was stopped, whatever its settings; `drawn` gives the project as those settings draw it */
export async function unfinished(drawn: (o: PartOpts) => Project): Promise<PartOpts | null> {
  const root = await folder(false);
  if (!root) return null;
  const all: { at: number; opts: PartOpts }[] = [];
  try {
    for await (const name of root.keys()) {
      const i = inUse.has(name) ? null : await infoOf((await root.getDirectoryHandle(name)) as Dir);
      if (i?.opts && name === (await exportKey(drawn(i.opts), i.opts)) && (await resumable(name)) != null) all.push({ at: i.at, opts: i.opts });
    }
  } catch { return null; }
  return all.sort((a, b) => b.at - a.at)[0]?.opts ?? null;
}

/** what was known of the pages when this export was started, null when it never was */
export async function savedFound(key: string): Promise<Found | null> {
  const root = await folder(false);
  if (!root || inUse.has(key)) return null;
  try { return (await infoOf((await root.getDirectoryHandle(key)) as Dir))?.found ?? null; } catch { return null; }
}

/** how much of this very export is already drawn (0…1), null when there is nothing to resume */
export async function resumable(key: string): Promise<number | null> {
  const root = await folder(false);
  if (!root || inUse.has(key)) return null;
  try { const d = (await root.getDirectoryHandle(key)) as Dir, i = await infoOf(d), n = (await partsIn(d)).size; return i && n ? Math.min(1, n / i.total) : null; } catch { return null; }
}
