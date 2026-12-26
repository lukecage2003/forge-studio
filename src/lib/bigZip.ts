/**
 * ZIP FILES THAT NEVER SIT IN MEMORY. A film of an hour weighs four gigabytes and a long project holds hundreds of pages:
 * what is stored as it is (images, sound, film) stays on the disk, the archive is only a list of pieces around it
 * (written after PKWARE's APPNOTE 6.3, with the ZIP64 fields when the 4 GB of the old format are not enough).
 */
import { inflateSync, strFromU8, strToU8 } from 'fflate';

const TABLE = Uint32Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
const crcOf = (d: Uint8Array, c = 0xffffffff) => { for (let i = 0; i < d.length; i++) c = TABLE[(c ^ d[i]) & 255] ^ (c >>> 8); return c >>> 0; };
const PIECE = 16 << 20, MAX = 0xffffffff;
const pieces = async (b: Blob, f: (d: Uint8Array) => void) => { for (let a = 0; a < b.size; a += PIECE) f(new Uint8Array(await b.slice(a, a + PIECE).arrayBuffer())); };

function record(size: number) {
  const b = new Uint8Array(size), v = new DataView(b.buffer); let o = 0;
  return { b, u2: (n: number) => { v.setUint16(o, n, true); o += 2; }, u4: (n: number) => { v.setUint32(o, n >>> 0, true); o += 4; }, u8: (n: number) => { v.setBigUint64(o, BigInt(n), true); o += 8; }, put: (d: Uint8Array) => { b.set(d, o); o += d.length; } };
}

/** the files one after the other, as they are */
export async function bigZip(files: Record<string, Blob | Uint8Array | string>, type = 'application/zip'): Promise<Blob> {
  const out: BlobPart[] = [], list: BlobPart[] = []; let at = 0, listed = 0, n = 0;
  const now = new Date(), time = (now.getHours() << 11) | (now.getMinutes() << 5) | (now.getSeconds() >> 1), day = ((now.getFullYear() - 1980) << 9) | ((now.getMonth() + 1) << 5) | now.getDate();
  for (const [name, d] of Object.entries(files)) {
    const data = typeof d === 'string' ? strToU8(d) : d, id = strToU8(name), size = data instanceof Blob ? data.size : data.length;
    let c = 0xffffffff; if (data instanceof Blob) await pieces(data, (x) => { c = crcOf(x, c); }); else c = crcOf(data);
    const crc = (c ^ 0xffffffff) >>> 0, wide = size >= MAX, far = at >= MAX, room = wide ? 20 : 0, more = (wide ? 16 : 0) + (far ? 8 : 0), extra = more ? 4 + more : 0;
    const h = record(30 + id.length + room);
    h.u4(0x04034b50); h.u2(wide ? 45 : 20); h.u2(0x800); h.u2(0); h.u2(time); h.u2(day); h.u4(crc); h.u4(wide ? MAX : size); h.u4(wide ? MAX : size); h.u2(id.length); h.u2(room); h.put(id);
    if (wide) { h.u2(1); h.u2(16); h.u8(size); h.u8(size); }
    out.push(h.b, data as BlobPart);
    const e = record(46 + id.length + extra);
    e.u4(0x02014b50); e.u2(45); e.u2(wide || far ? 45 : 20); e.u2(0x800); e.u2(0); e.u2(time); e.u2(day); e.u4(crc); e.u4(wide ? MAX : size); e.u4(wide ? MAX : size); e.u2(id.length); e.u2(extra); e.u2(0); e.u2(0); e.u2(0); e.u4(0); e.u4(far ? MAX : at); e.put(id);
    if (more) { e.u2(1); e.u2(more); if (wide) { e.u8(size); e.u8(size); } if (far) e.u8(at); }
    list.push(e.b); listed += e.b.length; at += h.b.length + size; n++;
  }
  if (at >= MAX || listed >= MAX || n >= 0xffff) {
    const z = record(76);
    z.u4(0x06064b50); z.u8(44); z.u2(45); z.u2(45); z.u4(0); z.u4(0); z.u8(n); z.u8(n); z.u8(listed); z.u8(at);
    z.u4(0x07064b50); z.u4(0); z.u8(at + listed); z.u4(1); list.push(z.b);
  }
  const end = record(22);
  end.u4(0x06054b50); end.u2(0); end.u2(0); end.u2(Math.min(n, 0xffff)); end.u2(Math.min(n, 0xffff)); end.u4(Math.min(listed, MAX)); end.u4(Math.min(at, MAX)); end.u2(0);
  return new Blob([...out, ...list, end.b], { type });
}

export interface ZipEntry { name: string; size: number; /** what is stored as it is stays on the disk */ blob(type?: string): Promise<Blob>; text(): Promise<string> }
/** the files of an archive, without reading them; null: not one (or cut short) */
export async function readZip(file: Blob): Promise<ZipEntry[] | null> {
  const part = async (a: number, n: number) => new DataView(await file.slice(a, a + n).arrayBuffer());
  const tailAt = Math.max(0, file.size - 66000), tail = await part(tailAt, 66000);
  let e = -1; for (let i = tail.byteLength - 22; i >= 0; i--) if (tail.getUint32(i, true) === 0x06054b50) { e = i; break; }
  if (e < 0) return null;
  let n = tail.getUint16(e + 10, true), size = tail.getUint32(e + 12, true), from = tail.getUint32(e + 16, true);
  if ((n === 0xffff || size === MAX || from === MAX) && e >= 20 && tail.getUint32(e - 20, true) === 0x07064b50) {
    const z = await part(Number(tail.getBigUint64(e - 12, true)), 56);
    if (z.byteLength < 56 || z.getUint32(0, true) !== 0x06064b50) return null;
    n = Number(z.getBigUint64(32, true)); size = Number(z.getBigUint64(40, true)); from = Number(z.getBigUint64(48, true));
  }
  const v = await part(from, size), out: ZipEntry[] = [];
  for (let i = 0, o = 0; i < n; i++) {
    if (o + 46 > v.byteLength || v.getUint32(o, true) !== 0x02014b50) return null;
    const how = v.getUint16(o + 10, true), nl = v.getUint16(o + 28, true), xl = v.getUint16(o + 30, true), cl = v.getUint16(o + 32, true);
    let packed = v.getUint32(o + 20, true), full = v.getUint32(o + 24, true), at = v.getUint32(o + 42, true);
    const name = strFromU8(new Uint8Array(v.buffer, v.byteOffset + o + 46, nl));
    for (let x = o + 46 + nl, end = x + xl; x + 4 <= end;) {
      const id = v.getUint16(x, true), len = v.getUint16(x + 2, true); let q = x + 4;
      if (id === 1) { const next = () => { const r = Number(v.getBigUint64(q, true)); q += 8; return r; }; if (full === MAX) full = next(); if (packed === MAX) packed = next(); if (at === MAX) at = next(); }
      x += 4 + len;
    }
    o += 46 + nl + xl + cl;
    const raw = async () => { const h = await part(at, 30); if (h.byteLength < 30 || h.getUint32(0, true) !== 0x04034b50) throw new Error('Archive abîmée.'); const a = at + 30 + h.getUint16(26, true) + h.getUint16(28, true); if (a + packed > file.size) throw new Error('Archive incomplète.'); return file.slice(a, a + packed); };
    const blob = async (type = '') => { const b = await raw(); if (how === 0) return b.slice(0, b.size, type); if (how !== 8) throw new Error('Archive d’un format inconnu.'); return new Blob([inflateSync(new Uint8Array(await b.arrayBuffer()), { out: new Uint8Array(full) }) as Uint8Array<ArrayBuffer>], { type }); };
    out.push({ name, size: full, blob, text: async () => (await blob()).text() });
  }
  return out;
}
