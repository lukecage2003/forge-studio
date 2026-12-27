/**
 * THE TITLE OF THE REAL COVER, letter by letter — a logo is a row of shapes of one flat colour, about as tall as each
 * other and side by side, straight or on a curve. Found by that alone: no model, some tens of milliseconds. When the
 * letters do not stand out clearly, nothing is found, and nothing is cut. Pure: pixels in, a mask out.
 */
export interface CoverTitle { /** 0 or 255, of the picture given */ mask: Uint8Array; box: { x: number; y: number; w: number; h: number }; letters: number; /** the colour of the letters, and of what is right behind them */ ink: number[]; back: number[] }
interface Bit { x: number; y: number; w: number; h: number; area: number; px: number[] }

/** the flat colours of a picture: k means, always started from the same places */
export function flatColours(px: Uint8ClampedArray | Uint8Array, n: number, k = 7): { label: Uint8Array; centre: number[][] } {
  const step = Math.max(1, Math.floor(n / 24000)), pick: number[][] = [];
  for (let i = 0; i < n; i += step) pick.push([px[i * 4], px[i * 4 + 1], px[i * 4 + 2]]);
  const away = (a: number[], b: number[]) => (a[0] - b[0]) ** 2 * 0.9 + (a[1] - b[1]) ** 2 * 1.5 + (a[2] - b[2]) ** 2 * 0.6;
  const centre = [[0, 1, 2].map((c) => pick.reduce((m, p) => m + p[c], 0) / pick.length)], far = pick.map((p) => away(p, centre[0]));
  while (centre.length < k) { let b = 0; for (let i = 1; i < pick.length; i++) if (far[i] > far[b]) b = i; const c = [...pick[b]]; centre.push(c); pick.forEach((p, i) => { far[i] = Math.min(far[i], away(p, c)); }); }
  const nearest = (r: number, g: number, b: number) => { let at = 0, best = Infinity; for (let c = 0; c < centre.length; c++) { const q = centre[c], d = (r - q[0]) ** 2 * 0.9 + (g - q[1]) ** 2 * 1.5 + (b - q[2]) ** 2 * 0.6; if (d < best) { best = d; at = c; } } return at; };
  for (let turn = 0; turn < 9; turn++) {
    const sum = centre.map(() => [0, 0, 0, 0]);
    for (const p of pick) { const s = sum[nearest(p[0], p[1], p[2])]; s[0] += p[0]; s[1] += p[1]; s[2] += p[2]; s[3]++; }
    sum.forEach((s, c) => { if (s[3]) centre[c] = [s[0] / s[3], s[1] / s[3], s[2] / s[3]]; });
  }
  const label = new Uint8Array(n); for (let i = 0; i < n; i++) label[i] = nearest(px[i * 4], px[i * 4 + 1], px[i * 4 + 2]);
  return { label, centre };
}
/** the shapes of one colour that could be letters */
function shapes(on: Uint8Array, w: number, h: number): Bit[] {
  const seen = new Uint8Array(w * h), out: Bit[] = [], stack: number[] = [], low = w * 0.032, high = w * 0.34;
  for (let s = 0; s < w * h; s++) {
    if (!on[s] || seen[s]) continue;
    let x0 = w, x1 = 0, y0 = h, y1 = 0; const px: number[] = []; stack.push(s); seen[s] = 1;
    while (stack.length) {
      const i = stack.pop()!, x = i % w, y = (i / w) | 0; px.push(i);
      if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
      if (x > 0 && on[i - 1] && !seen[i - 1]) { seen[i - 1] = 1; stack.push(i - 1); }
      if (x < w - 1 && on[i + 1] && !seen[i + 1]) { seen[i + 1] = 1; stack.push(i + 1); }
      if (y > 0 && on[i - w] && !seen[i - w]) { seen[i - w] = 1; stack.push(i - w); }
      if (y < h - 1 && on[i + w] && !seen[i + w]) { seen[i + w] = 1; stack.push(i + w); }
    }
    const bw = x1 - x0 + 1, bh = y1 - y0 + 1, full = px.length / (bw * bh);
    if (bh >= low && bh <= high && bw >= low * 0.25 && bw <= high && full > 0.2 && full < 0.97 && y1 < h - 2) out.push({ x: x0, y: y0, w: bw, h: bh, area: px.length, px });
  }
  return out;
}
/** letters side by side and about as tall: the rows they make */
function rows(bits: Bit[]): Bit[][] {
  const left = new Set(bits), out: Bit[][] = [];
  const next = (a: Bit, b: Bit) => {
    const t = (a.h + b.h) / 2, gap = Math.max(a.x, b.x) - Math.min(a.x + a.w, b.x + b.w), dy = Math.abs(a.y + a.h / 2 - b.y - b.h / 2);
    return a.h / b.h > 0.6 && a.h / b.h < 1.67 && gap < t * 0.75 && gap > -t * 0.45 && dy < t * 0.62 && Math.hypot(a.x + a.w / 2 - b.x - b.w / 2, dy) > t * 0.2;
  };
  for (const s of bits) {
    if (!left.delete(s)) continue;
    const row = [s]; for (let i = 0; i < row.length; i++) for (const b of [...left]) if (next(row[i], b)) { left.delete(b); row.push(b); }
    if (row.length >= 3) out.push(row);
  }
  return out;
}
const span = (r: Bit[]) => { const x = Math.min(...r.map((b) => b.x)), y = Math.min(...r.map((b) => b.y)); return { x, y, w: Math.max(...r.map((b) => b.x + b.w)) - x, h: Math.max(...r.map((b) => b.y + b.h)) - y }; };
/** how much a row looks like a title: large, long, regular */
function worth(r: Bit[], w: number): number {
  const mean = r.reduce((m, b) => m + b.h, 0) / r.length, off = Math.sqrt(r.reduce((m, b) => m + (b.h - mean) ** 2, 0) / r.length) / mean, area = r.reduce((m, b) => m + b.area, 0) / (w * w), box = span(r);
  return Math.sqrt(area) * Math.min(1, r.length / 6) * Math.max(0, 1 - off * 1.5) * Math.min(1, (box.w / w) * 1.8);
}

/** `px`: the top of a cover, RGBA */
export function coverTitle(px: Uint8ClampedArray | Uint8Array, w: number, h: number): CoverTitle | null {
  const { label, centre } = flatColours(px, w * h), away = (a: number[], b: number[]) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
  let best: { row: Bit[]; score: number } | null = null;
  // a colour alone, or with the nearest one: many logos go from one shade to another
  const tries = centre.flatMap((c, i) => { const j = centre.map((q, k) => [k === i ? Infinity : away(c, q), k]).sort((a, b) => a[0] - b[0])[0]; return [[i], ...(j[0] < 110 && j[1] > i ? [[i, j[1]]] : [])]; });
  for (const set of tries) {
    const on = new Uint8Array(w * h); for (let i = 0; i < on.length; i++) on[i] = set.includes(label[i]) ? 1 : 0;
    for (const row of rows(shapes(on, w, h))) { const score = worth(row, w); if (score > (best?.score ?? 0) + 1e-6) best = { row, score }; }
  }
  // a small title is a title when its letters are many and alike
  if (!best || best.row.length < 4 || best.score < (best.row.length >= 6 ? 0.03 : 0.055)) return null;
  // the same letters again, by what sets them apart from what is right behind them: a shade darker at one end, they are still the title
  const mean = (r: Bit[]) => r.reduce((m, b) => m + b.h, 0) / r.length, tall = mean(best.row), ink = [0, 0, 0], back = [0, 0, 0], own = new Uint8Array(w * h); let n = 0, m = 0;
  for (const b of best.row) for (const i of b.px) { own[i] = 1; n++; for (let c = 0; c < 3; c++) ink[c] += px[i * 4 + c]; }
  const rim = Math.max(2, Math.round(tall * 0.12));
  for (const b of best.row) for (let y = Math.max(0, b.y - rim); y < Math.min(h, b.y + b.h + rim); y += 2) for (let x = Math.max(0, b.x - rim); x < Math.min(w, b.x + b.w + rim); x += 2) { const i = y * w + x; if (!own[i]) { m++; for (let c = 0; c < 3; c++) back[c] += px[i * 4 + c]; } }
  for (let c = 0; c < 3; c++) { ink[c] /= n; back[c] /= Math.max(1, m); }
  const box = span(best.row), x0 = box.x - tall * 5, x1 = box.x + box.w + tall * 5, y0 = box.y - tall * 3, y1 = box.y + box.h + tall * 3, on = new Uint8Array(w * h);
  for (let y = Math.max(0, Math.floor(y0)); y < Math.min(h, y1); y++) for (let x = Math.max(0, Math.floor(x0)); x < Math.min(w, x1); x++) { const i = y * w + x, q = [px[i * 4], px[i * 4 + 1], px[i * 4 + 2]]; on[i] = away(q, ink) < away(q, back) * 0.95 ? 1 : 0; }
  // a piece of the emblem in the same colour is far heavier than a letter
  const heavy = [...best.row].sort((a, b) => a.area - b.area)[best.row.length >> 1].area * 2.1;
  const like = (b: Bit) => b.area < heavy && b.h > tall * 0.5 && b.h < tall * 1.6 && b.w < tall * 1.9, again = shapes(on, w, h).filter(like), letters = again.filter((b) => b.px.some((i, k) => k % 7 === 0 && own[i]));
  if (letters.length < 4) return null;
  // then the rest of it: another word at one end, along the curve; another line above or below
  for (let more = true; more;) {
    more = false;
    for (const b of again) if (!letters.includes(b)) {
      const near = Math.min(...letters.map((a) => Math.max(Math.max(a.x, b.x) - Math.min(a.x + a.w, b.x + b.w), Math.max(a.y, b.y) - Math.min(a.y + a.h, b.y + b.h))));
      if (near < tall * 0.8) { letters.push(b); more = true; }
    }
  }
  const mask = new Uint8Array(w * h); for (const b of letters) for (const i of b.px) mask[i] = 255;
  return { mask, box: span(letters), letters: letters.length, ink, back };
}
