/** A PDF made of pictures, one JPEG per page: the few lines of the format that this needs, no library. */
export function picturePdf(pages: { jpeg: Uint8Array; w: number; h: number }[], title = ''): Blob {
  const enc = new TextEncoder(), parts: Uint8Array[] = [], at: number[] = [];
  let size = 0;
  const put = (x: string | Uint8Array) => { const b = typeof x === 'string' ? enc.encode(x) : x; parts.push(b); size += b.length; };
  const obj = (n: number, body: () => void) => { at[n] = size; put(`${n} 0 obj\n`); body(); put('\nendobj\n'); };
  // text of the file card, in UTF-16 so that accents hold
  const hex = (s: string) => 'FEFF' + Array.from({ length: s.length }, (_, i) => s.charCodeAt(i).toString(16).padStart(4, '0')).join('').toUpperCase();
  put('%PDF-1.4\n'); put(new Uint8Array([37, 226, 227, 207, 211, 10]));
  const page = (i: number) => 4 + i * 3, W = 595.28;
  obj(1, () => put('<< /Type /Catalog /Pages 2 0 R >>'));
  obj(2, () => put(`<< /Type /Pages /Count ${pages.length} /Kids [${pages.map((_, i) => `${page(i)} 0 R`).join(' ')}] >>`));
  obj(3, () => put(`<< /Title <${hex(title)}> /Producer (Forge Studio) >>`));
  pages.forEach((p, i) => {
    const n = page(i), H = (W * p.h) / p.w, draw = `q ${W} 0 0 ${H.toFixed(2)} 0 0 cm /P Do Q`;
    obj(n, () => put(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${W} ${H.toFixed(2)}] /Resources << /XObject << /P ${n + 1} 0 R >> >> /Contents ${n + 2} 0 R >>`));
    obj(n + 1, () => { put(`<< /Type /XObject /Subtype /Image /Width ${p.w} /Height ${p.h} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${p.jpeg.length} >>\nstream\n`); put(p.jpeg); put('\nendstream'); });
    obj(n + 2, () => put(`<< /Length ${draw.length} >>\nstream\n${draw}\nendstream`));
  });
  const start = size, count = 4 + pages.length * 3;
  put(`xref\n0 ${count}\n0000000000 65535 f \n${Array.from({ length: count - 1 }, (_, i) => `${String(at[i + 1]).padStart(10, '0')} 00000 n \n`).join('')}trailer\n<< /Size ${count} /Root 1 0 R /Info 3 0 R >>\nstartxref\n${start}\n%%EOF\n`);
  return new Blob(parts as BlobPart[], { type: 'application/pdf' });
}
