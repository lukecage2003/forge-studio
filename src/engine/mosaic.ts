/**
 * THE LAST PICTURE — every panel of the video finds its place and together they make the cover of the issue. Each tile is
 * a real panel, chosen for its colour where the cover has the same; the cover itself then comes through them. Drawn flat,
 * from the pages only; a pure function of the time.
 */
import type { Page, Project, Rect, Shot } from '../types';
import { partOf } from './cases';
import { coverOf } from './comic3d';
import { getImage } from './media';
import { piecesOf, type Piece } from './mix';
import { EASE } from './motion';
import { heroFocus } from './pageFaces';
import { hashSeed } from './rng';

type Ctx = CanvasRenderingContext2D;
const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v)), lerp = (a: number, b: number, k: number) => a + (b - a) * k;
const between = (a: Rect, b: Rect, k: number): Rect => ({ x: lerp(a.x, b.x, k), y: lerp(a.y, b.y, k), w: lerp(a.w, b.w, k), h: lerp(a.h, b.h, k) });
/** seconds: the cover comes through the panels, then it is alone */
export const MOSAIC = { out: 1.7, cover: 0.6, hold: 0.55 };
type Rgb = [number, number, number];

/** pure: which panel goes in which cell. `goal`: the colours of the cover, `have`: those of the panels (the first is the shot's own, placed once, near the middle) */
export function placeTiles(goal: Rgb[], have: Rgb[], cols: number): { cell: number[]; own: number } {
  const rows = Math.ceil(goal.length / cols), far = (a: Rgb, b: Rgb) => Math.hypot((a[0] - b[0]) * 0.55, (a[1] - b[1]) * 0.77, (a[2] - b[2]) * 0.33), cell = new Array<number>(goal.length).fill(-1), used = new Array<number>(have.length).fill(0);
  let own = 0, best = Infinity;
  goal.forEach((g, i) => { const c = i % cols, r = Math.floor(i / cols), d = far(g, have[0]) + Math.hypot((c + 0.5) / cols - 0.5, (r + 0.5) / rows - 0.45) * 260; if (d < best) { best = d; own = i; } });
  cell[own] = 0; used[0] = 99;
  // from the middle outwards: the best places first, and never the same panel twice side by side
  const order = goal.map((_, i) => i).filter((i) => i !== own).sort((a, b) => Math.hypot((a % cols) - (own % cols), Math.floor(a / cols) - Math.floor(own / cols)) - Math.hypot((b % cols) - (own % cols), Math.floor(b / cols) - Math.floor(own / cols)) || a - b);
  for (const i of order) {
    let k = have.length > 1 ? 1 : 0, low = Infinity;
    for (let j = 1; j < have.length; j++) {
      let d = far(goal[i], have[j]) + used[j] * (140 / Math.max(1, goal.length / have.length));
      for (const q of [i - 1, i + 1, i - cols, i + cols, i - cols - 1, i - cols + 1, i + cols - 1, i + cols + 1]) if (cell[q] === j) d += 160;
      if (d < low - 1e-9) { low = d; k = j; }
    }
    cell[i] = k; used[k]++;
  }
  return { cell, own };
}

interface Built { key: string; cols: number; rows: number; cell: number[]; own: number; atlas: HTMLCanvasElement; side: number; parts: Rect[]; pieces: Piece[]; cover: Page }
let built: Built | null = null;
const SIDE = 160;

function build(p: Project, s: Shot, key: string): Built | null {
  const cover = coverOf(p), art = cover && getImage(cover.mediaId); if (!cover || !art) return null;
  const all = piecesOf(p, s), pieces: Piece[] = []; let complete = true;
  for (const q of all) { if (getImage(p.pages.find((g) => g.id === q.pageId)?.mediaId ?? '')) pieces.push(q); else complete = false; }
  if (pieces.length < 2) return null;
  // about four times as many tiles as panels: each comes back a few times, never enough to be noticed
  const a = cover.width / cover.height, n = clamp(pieces.length * 5, 96, 320), cols = Math.max(6, Math.round(Math.sqrt(n * a))), rows = Math.max(8, Math.round(cols / a)), ratio = (cover.width / cols) / (cover.height / rows);
  const per = Math.ceil(Math.sqrt(pieces.length)), atlas = document.createElement('canvas'), sh = Math.round(SIDE / ratio); atlas.width = per * SIDE; atlas.height = Math.ceil(pieces.length / per) * sh;
  const x = atlas.getContext('2d')!; x.imageSmoothingQuality = 'high';
  const parts = pieces.map((q) => { const g = p.pages.find((v) => v.id === q.pageId); return partOf(q.rect, ratio, heroFocus(q.rect, g) ?? { x: 0.5, y: 0.45 }, g?.letters, g?.faces, undefined, g?.bodies); });
  pieces.forEach((q, i) => { const img = getImage(p.pages.find((g) => g.id === q.pageId)!.mediaId)!.img, r = parts[i]; x.drawImage(img, r.x, r.y, r.w, r.h, (i % per) * SIDE, Math.floor(i / per) * sh, SIDE, sh); });
  const small = (w: number, h: number, draw: (c: Ctx) => void): Rgb[] => { const c = document.createElement('canvas'); c.width = w * 4; c.height = h * 4; const q = c.getContext('2d', { willReadFrequently: true })!; q.imageSmoothingQuality = 'high'; draw(q); const d = q.getImageData(0, 0, w * 4, h * 4).data; return Array.from({ length: w * h }, (_, i) => { const s3: Rgb = [0, 0, 0]; for (let v = 0; v < 4; v++) for (let u = 0; u < 4; u++) { const o = ((Math.floor(i / w) * 4 + v) * w * 4 + (i % w) * 4 + u) * 4; for (let k = 0; k < 3; k++) s3[k] += d[o + k] / 16; } return s3; }); };
  const goal = small(cols, rows, (c) => c.drawImage(art.img, 0, 0, cols * 4, rows * 4)), have = small(pieces.length, 1, (c) => pieces.forEach((_, i) => c.drawImage(atlas, (i % per) * SIDE, Math.floor(i / per) * sh, SIDE, sh, i * 4, 0, 4, 4)));
  const b: Built = { key: complete ? key : '', cols, rows, ...placeTiles(goal, have, cols), atlas, side: sh, parts, pieces, cover };
  return b;
}

/** one image of it; `card`: where the panel of the shot is on the screen at the start, `view`: the part of the page it shows. False: not possible here */
export function drawMosaic(ctx: Ctx, p: Project, s: Shot, view: Rect, card: Rect, W: number, H: number, local: number, tint: string): boolean {
  const key = `${s.id}:${s.stage?.mix?.with?.length}:${coverOf(p)?.id}:${coverOf(p)?.mediaId}`;
  if (!built || built.key !== key) built = build(p, s, key);
  const b = built; if (!b) return false;
  const tall = H > W, d = s.duration, a = b.cover.width / b.cover.height, zone = { w: W * (tall ? 0.87 : 0.5), h: H * (tall ? 0.66 : 0.84) }, w = Math.min(zone.w, zone.h * a), h = w / a, frame: Rect = { x: (W - w) / 2, y: tall ? H * 0.08 + (zone.h - h) / 2 : (H - h) / 2 - H * 0.02, w, h };
  const out = Math.min(MOSAIC.out, d * 0.5), from = Math.min(0.18, d * 0.06), e = EASE.cinematic(clamp((local - from) / out, 0, 1)), cw = w / b.cols, ch = h / b.rows, oc = b.own % b.cols, or = Math.floor(b.own / b.cols);
  // the camera steps back from the shot's own panel until every tile is there: the same speed to the eye all along
  const near = Math.max(card.w / cw, card.h / ch), z = Math.exp(Math.log(near) * (1 - e)), home = { x: frame.x + (oc + 0.5) * cw, y: frame.y + (or + 0.5) * ch }, go = (1 / z - 1 / near) / Math.max(1e-6, 1 - 1 / near), at = { x: lerp(card.x + card.w / 2, home.x, go), y: lerp(card.y + card.h / 2, home.y, go) };
  const cell = (c: number, r: number): Rect => ({ x: at.x + (c - oc - 0.5) * cw * z, y: at.y + (r - or - 0.5) * ch * z, w: cw * z, h: ch * z }), per = Math.ceil(Math.sqrt(b.pieces.length)), seam = Math.max(0.5, cw * z * 0.012), shown = clamp((local - from * 0.4) / 0.35, 0, 1);
  ctx.save(); ctx.imageSmoothingQuality = 'high';
  ctx.save(); ctx.shadowColor = 'rgba(0,0,0,0.6)'; ctx.shadowBlur = W * 0.04; ctx.shadowOffsetY = W * 0.012; ctx.globalAlpha = shown; ctx.fillStyle = '#05070d'; const all = { x: cell(0, 0).x, y: cell(0, 0).y, w: w * z, h: h * z }; if (z < 3) ctx.fillRect(all.x, all.y, all.w, all.h); ctx.restore();
  for (let r = 0; r < b.rows; r++) for (let c = 0; c < b.cols; c++) {
    const i = r * b.cols + c, q = cell(c, r); if (i === b.own || q.x > W || q.y > H || q.x + q.w < 0 || q.y + q.h < 0) continue;
    const k = b.cell[i], far = Math.hypot(c - oc, (r - or) * (ch / cw)), late = clamp((e * 1.5 - Math.max(0, far - 1.6) * 0.055 - ((hashSeed(`${s.id}${i}`) % 100) / 100) * 0.12) / 0.22, 0, 1), on = Math.min(shown, far < 2.3 ? 1 : EASE.enter(late)); if (on <= 0) continue;
    // it comes from a little further, and turns into its place
    const s2 = 1 + (1 - on) * 0.7, x = q.x + q.w / 2, y = q.y + q.h / 2;
    ctx.save(); ctx.globalAlpha = on; ctx.translate(x, y); if (on < 1) ctx.rotate((1 - on) * ((hashSeed(`${i}`) % 7) - 3) * 0.09); ctx.scale(s2, s2);
    const tw = q.w - seam, th = q.h - seam;
    if (q.w > SIDE * 1.5) { const pg = p.pages.find((g) => g.id === b.pieces[k].pageId)!, v = b.parts[k]; ctx.drawImage(getImage(pg.mediaId)!.img, v.x, v.y, v.w, v.h, -tw / 2, -th / 2, tw, th); }
    else ctx.drawImage(b.atlas, (k % per) * SIDE + 0.5, Math.floor(k / per) * b.side + 0.5, SIDE - 1, b.side - 1, -tw / 2, -th / 2, tw, th);
    ctx.restore();
  }
  // the shot's own: from its card to its tile
  { const q = cell(oc, or), m = EASE.standard(clamp((local - from) / (out * 0.55), 0, 1)), box = between(card, { x: q.x + seam / 2, y: q.y + seam / 2, w: q.w - seam, h: q.h - seam }, m), v = between(view, b.parts[0], m), pg = p.pages.find((g) => g.id === b.pieces[0].pageId)!;
    ctx.drawImage(getImage(pg.mediaId)!.img, v.x, v.y, v.w, v.h, box.x, box.y, box.w, box.h); if (m < 1) { ctx.globalAlpha = 1 - m; ctx.strokeStyle = tint; ctx.lineWidth = Math.min(W, H) * 0.004; ctx.strokeRect(box.x, box.y, box.w, box.h); ctx.globalAlpha = 1; } }
  // the cover comes through all of them, first as a veil of its colours, then itself
  const last = Math.min(d - 0.3, Math.max(from + out + MOSAIC.cover, d - MOSAIC.hold)), veil = 0.42 * EASE.soft(clamp((e - 0.55) / 0.45, 0, 1)), real = EASE.soft(clamp((local - (last - MOSAIC.cover)) / MOSAIC.cover, 0, 1)), img = getImage(b.cover.mediaId);
  if (img && veil > 0) { ctx.globalAlpha = Math.max(veil, real); ctx.drawImage(img.img, all.x, all.y, all.w, all.h); ctx.globalAlpha = real; ctx.strokeStyle = tint; ctx.lineWidth = Math.min(W, H) * 0.0046; ctx.strokeRect(all.x, all.y, all.w, all.h); }
  ctx.restore();
  return true;
}
