import type { Rect } from '../types';
import { sticker, trimAlpha } from './brand';
import { magicTouchCutout } from './segment';
import { cutoutOf, depthCutout, hasWebGPU } from './vision';

// Character cut-outs for thumbnails: pure canvas work, kept apart from the studio UI.

const hasAlpha = (c: HTMLCanvasElement) => {
  const x = c.getContext('2d', { willReadFrequently: true })!;
  const d = x.getImageData(0, 0, c.width, c.height).data;
  let t = 0;
  for (let i = 3; i < d.length; i += 4 * 7) if (d[i] < 200) t++;
  return t > d.length / (4 * 7) * 0.04;
};

export async function imageToCanvas(blob: Blob) {
  const bmp = await createImageBitmap(blob);
  const k = Math.min(1, 1400 / Math.max(bmp.width, bmp.height));
  const c = document.createElement('canvas');
  c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k);
  c.getContext('2d')!.drawImage(bmp, 0, 0, c.width, c.height);
  return c;
}

/** share of the picture a cut-out keeps: a character, not the whole panel, is between 4 % and 80 % */
function keptShare(c: HTMLCanvasElement) {
  const d = c.getContext('2d', { willReadFrequently: true })!.getImageData(0, 0, c.width, c.height).data;
  let n = 0, k = 0;
  for (let i = 3; i < d.length; i += 4 * 5) { n++; if (d[i] > 128) k++; }
  return n ? k / n : 1;
}
/** opaque share of the top, left and right borders: a panel kept whole is opaque all round (the bottom may cut a body) */
function borderShare(c: HTMLCanvasElement) {
  const d = c.getContext('2d', { willReadFrequently: true })!.getImageData(0, 0, c.width, c.height).data;
  const W = c.width, H = c.height; let n = 0, k = 0;
  const at = (x: number, y: number) => { n++; if (d[(y * W + x) * 4 + 3] > 128) k++; };
  for (let x = 0; x < W; x += 3) at(x, 0);
  for (let y = 0; y < H; y += 3) { at(0, y); at(W - 1, y); }
  return n ? k / n : 1;
}
/** transparent holes inside the figure (an erased balloon over the body), as a share of the figure */
function holeShare(c: HTMLCanvasElement) {
  const d = c.getContext('2d', { willReadFrequently: true })!.getImageData(0, 0, c.width, c.height).data;
  const S = 4, gw = Math.ceil(c.width / S), gh = Math.ceil(c.height / S);
  const op = new Uint8Array(gw * gh); let solid = 0;
  for (let y = 0; y < gh; y++) for (let x = 0; x < gw; x++) { const v = d[(Math.min(c.height - 1, y * S) * c.width + Math.min(c.width - 1, x * S)) * 4 + 3] > 128; op[y * gw + x] = v ? 1 : 0; if (v) solid++; }
  const out = new Uint8Array(gw * gh); const q: number[] = [];
  for (let i = 0; i < gw * gh; i++) { const x = i % gw, y = (i - x) / gw; if (!op[i] && (x === 0 || y === 0 || x === gw - 1 || y === gh - 1)) { out[i] = 1; q.push(i); } }
  while (q.length) { const j = q.pop()!; const x = j % gw; for (const k of [x > 0 ? j - 1 : -1, x < gw - 1 ? j + 1 : -1, j - gw, j + gw]) if (k >= 0 && k < gw * gh && !op[k] && !out[k]) { out[k] = 1; q.push(k); } }
  let holes = 0; for (let i = 0; i < gw * gh; i++) if (!op[i] && !out[i]) holes++;
  return solid ? holes / solid : 1;
}
/** a character, not a panel nor a vehicle: part of the picture, borders free, figure-shaped (not much wider than tall), no hole */
function characterScore(c: HTMLCanvasElement) {
  const t = trimAlpha(c);
  return { kept: keptShare(c), border: borderShare(c), aspect: t.height / Math.max(1, t.width), holes: holeShare(c) };
}
const isCharacter = (c: HTMLCanvasElement | null) => {
  if (!c) return false;
  const s = characterScore(c);
  return s.kept > 0.05 && s.kept < 0.65 && s.border < 0.4 && s.aspect >= 0.75 && s.holes < 0.03;
};

/**
 * a cut-out made clean: balloons and lettering (read on the page) erased, then only the
 * main figure kept (the biggest solid part)
 */
function cleanCut(c: HTMLCanvasElement, erase: Rect[] = []): HTMLCanvasElement {
  const W = c.width, H = c.height;
  const out = document.createElement('canvas'); out.width = W; out.height = H;
  const x = out.getContext('2d', { willReadFrequently: true })!;
  x.drawImage(c, 0, 0);
  // generous margin: a caption's frame or a balloon's outline must go too
  for (const r of erase) { const m = Math.max(5, Math.min(r.w, r.h) * 0.12); x.clearRect(r.x - m, r.y - m, r.w + 2 * m, r.h + 2 * m); }
  const id = x.getImageData(0, 0, W, H); const d = id.data;
  // parts on a quarter grid (fast), then pixels outside the kept parts cleared
  const S = 4, gw = Math.ceil(W / S), gh = Math.ceil(H / S);
  const on = new Uint8Array(gw * gh);
  for (let gy = 0; gy < gh; gy++) for (let gx = 0; gx < gw; gx++) on[gy * gw + gx] = d[((Math.min(H - 1, gy * S + 1) * W) + Math.min(W - 1, gx * S + 1)) * 4 + 3] > 128 ? 1 : 0;
  const lab = new Int32Array(gw * gh); const sizes = [0]; const q: number[] = [];
  for (let i = 0; i < on.length; i++) {
    if (!on[i] || lab[i]) continue;
    const L = sizes.length; let n = 0; lab[i] = L; q.length = 0; q.push(i);
    while (q.length) { const j = q.pop()!; n++; const gx = j % gw, gy = (j - gx) / gw;
      for (const k of [gx > 0 ? j - 1 : -1, gx < gw - 1 ? j + 1 : -1, gy > 0 ? j - gw : -1, gy < gh - 1 ? j + gw : -1]) if (k >= 0 && on[k] && !lab[k]) { lab[k] = L; q.push(k); } }
    sizes.push(n);
  }
  const big = Math.max(0, ...sizes);
  // one figure: the biggest part only (two characters side by side make two stickers, not one)
  const keep = sizes.map((n, i) => n > 0 && n === big && sizes.indexOf(big) === i);
  // only pixels of dropped parts are cleared: the kept figure's own edge stays smooth
  const near = (gx: number, gy: number) => { for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) { const X = gx + i, Y = gy + j; if (X >= 0 && Y >= 0 && X < gw && Y < gh && keep[lab[Y * gw + X]]) return true; } return false; };
  for (let gy = 0; gy < gh; gy++) for (let gx = 0; gx < gw; gx++) {
    const l = lab[gy * gw + gx];
    if (keep[l] || (!l && near(gx, gy))) continue;
    for (let y = gy * S; y < Math.min(H, gy * S + S); y++) for (let X = gx * S; X < Math.min(W, gx * S + S); X++) d[(y * W + X) * 4 + 3] = 0;
  }
  x.putImageData(id, 0, 0);
  return out;
}

/**
 * a thumbnail shows a CHARACTER, never a panel: transparent PNGs are used as they are,
 * anything else is cut out (background model, Magic Touch, then depth); when no cut-out
 * isolates a character, the picture is refused rather than pasted as a rectangle
 */
export async function toSticker(src: HTMLCanvasElement, focus = { x: 0.5, y: 0.45 }, erase: Rect[] = []): Promise<HTMLCanvasElement> {
  let cut: HTMLCanvasElement | null = hasAlpha(src) ? src : null;
  const r = { x: 0, y: 0, w: src.width, h: src.height };
  const ok = (c: HTMLCanvasElement | null) => { if (!c) return null; const k = cleanCut(c, erase.map((e) => ({ x: e.x * c.width / src.width, y: e.y * c.height / src.height, w: e.w * c.width / src.width, h: e.h * c.height / src.height }))); return isCharacter(k) ? k : null; };
  // the background model (BiRefNet) first: on the graphics card, else tried on the processor
  if (!cut) { try { cut = ok(await cutoutOf(src, r)); } catch { /* next */ } }
  if (!cut && !(await hasWebGPU())) { try { cut = ok(await magicTouchCutout(src, r, focus)); } catch { /* next */ } }
  if (!cut) { try { cut = ok(await depthCutout(src, r)); } catch { /* next */ } }
  if (!cut) throw new Error('aucun personnage détouré dans cette image : prends une autre case ou colle un PNG du personnage');
  const t = trimAlpha(cut);
  return sticker(t, Math.max(6, Math.max(t.width, t.height) * 0.014));
}
