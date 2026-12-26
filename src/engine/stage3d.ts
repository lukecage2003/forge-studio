/**
 * The great scenes in space of « Case par case »: the panels that fall one on another up to the strongest, the corridor
 * of panels, every issue of the saga side by side, the panel that stands up like a pop-up book. Built from the real
 * pages only, never relit: a picture is always its own print. three.js is loaded on demand (engine/scene3d); without it
 * or without WebGL the shot is simply filmed as usual. The camera ends exactly on the panel as the shot films it, so the
 * scene gives way to it without a jump. A pure function of the time: preview = export.
 */
import type * as THREE_NS from 'three';
import type { Page, Project, Rect, Shot } from '../types';
import { issueOf } from '../lib/mediaLibrary';
import { langOf } from './lang';
import type { Layers } from './layers';
import { getImage } from './media';
import { CORRIDOR_TIME, DOMINO_TIME, type Piece, FALL, FIRST, STEP } from './mix';
import { SAGA_TIME } from './moments';
import { ghost } from './momentsDraw';
import { EASE } from './motion';
import { paint3D, three } from './scene3d';

type Ctx = CanvasRenderingContext2D;
type T3 = typeof THREE_NS;
export interface Colours { night: string; deep: string; base: string; light: string }
const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v)), lerp = (a: number, b: number, k: number) => a + (b - a) * k;
const RAD = Math.PI / 180, PAPER = '#efe8d8';

/* ------------------------------------------------------------ a scene, kept until another one of its kind is asked for */

interface Scene<D> { key: string; scene: THREE_NS.Scene; cam: THREE_NS.PerspectiveCamera; textures: THREE_NS.Texture[]; complete: boolean; d: D }
const kept = new Map<string, Scene<unknown>>();
/** what builds a scene: its own textures are noted, so they can be given back */
class Kit {
  textures: THREE_NS.Texture[] = [];
  complete = true;
  readonly t: T3;
  scene: THREE_NS.Scene;
  constructor(t: T3) { this.t = t; this.scene = new t.Scene(); }
  /** a canvas as a texture */
  tex(c: HTMLCanvasElement) { const q = new this.t.CanvasTexture(c); q.colorSpace = this.t.SRGBColorSpace; q.anisotropy = 8; this.textures.push(q); return q; }
  /** a part of a page, with the edge of a card when asked (`edge`: share of its smaller side) */
  picture(p: Project, pageId: string | undefined, r: Rect | null, most: number, edge?: { tint: string; w: number }) {
    const pg = p.pages.find((g) => g.id === pageId), a = pg && getImage(pg.mediaId);
    if (!a || !pg) { this.complete &&= !pageId; return null; }
    const q = r ?? { x: 0, y: 0, w: a.width, h: a.height }, k = Math.min(1, most / Math.max(q.w, q.h)), c = document.createElement('canvas'); c.width = Math.max(2, Math.round(q.w * k)); c.height = Math.max(2, Math.round(q.h * k));
    const x = c.getContext('2d')!; x.imageSmoothingQuality = 'high'; x.drawImage(a.img, q.x, q.y, q.w, q.h, 0, 0, c.width, c.height);
    if (edge) { const e = Math.max(1, Math.min(c.width, c.height) * edge.w); x.strokeStyle = edge.tint; x.lineWidth = e; x.strokeRect(e / 2, e / 2, c.width - e, c.height - e); }
    return this.tex(c);
  }
  mat(o: THREE_NS.MeshBasicMaterialParameters) { return new this.t.MeshBasicMaterial(o); }
  add(geo: THREE_NS.BufferGeometry, mat: THREE_NS.Material | THREE_NS.Material[], to: THREE_NS.Object3D = this.scene) { const m = new this.t.Mesh(geo, mat); to.add(m); return m; }
  /** a round soft shadow */
  shade(w: number, h: number, a: number) {
    const c = document.createElement('canvas'); c.width = c.height = 128; const x = c.getContext('2d')!, g = x.createRadialGradient(64, 64, 4, 64, 64, 64); g.addColorStop(0, `rgba(0,0,0,${a})`); g.addColorStop(0.5, `rgba(0,0,0,${a * 0.55})`); g.addColorStop(1, 'rgba(0,0,0,0)'); x.fillStyle = g; x.fillRect(0, 0, 128, 128);
    return new this.t.Mesh(new this.t.PlaneGeometry(w, h), this.mat({ map: this.tex(c), transparent: true, depthWrite: false }));
  }
}
function sceneOf<D>(kind: string, key: string, fov: number, aspect: number, build: (k: Kit) => D | null): Scene<D> | null {
  const t = three(), had = kept.get(kind) as Scene<D> | undefined;
  if (!t) return null;
  if (had && had.key === key && had.complete) return had;
  if (had) { had.textures.forEach((q) => q.dispose()); had.scene.traverse((o) => (o as THREE_NS.Mesh).geometry?.dispose?.()); kept.delete(kind); }
  const kit = new Kit(t), d = build(kit);
  if (!d) return null;
  const made: Scene<D> = { key, scene: kit.scene, cam: new t.PerspectiveCamera(fov, aspect, 0.01, 80), textures: kit.textures, complete: kit.complete, d };
  kept.set(kind, made as Scene<unknown>);
  return made;
}
/** where the card of the shot is when the camera arrives, in heights of the frame from its middle */
const landing = (view: Rect, card: Rect) => ({ w: card.w / view.h, h: card.h / view.h, x: (card.x + card.w / 2 - view.x - view.w / 2) / view.h, y: (view.y + view.h / 2 - card.y - card.h / 2) / view.h });
/** from here one height of the frame is exactly 1 */
const home = (fov: number) => 0.5 / Math.tan((fov * RAD) / 2);
const at = (r: Rect) => `${Math.round(r.x)},${Math.round(r.y)},${Math.round(r.w)},${Math.round(r.h)}`;
/** the shape a panel hung there takes: its own, within reason */
const cropOf = (r: Rect, least: number, most: number): Rect => { const a = r.w / r.h, k = clamp(a, least, most); return a > k ? { x: r.x + (r.w - r.h * k) / 2, y: r.y, w: r.h * k, h: r.h } : a < k ? { x: r.x, y: r.y + (r.h - r.w / k) * 0.25, w: r.w, h: r.w / k } : r; };

/* ------------------------------------------------------------ the dominoes */


/** `pieces`: the panels that fall, the oldest first; `view`, `card`: what the shot shows when the camera arrives */
export function drawDominos(ctx: Ctx, p: Project, shot: Shot, pieces: Piece[], view: Rect, card: Rect, W: number, H: number, local: number, col: Colours): boolean {
  const fov = 34, D = home(fov), L = landing(view, card), n = pieces.length, key = `${shot.id}:${at(card)}:${W}x${H}:${col.light}:${pieces.map((q) => q.pageId + at(q.rect)).join()}`;
  const s = sceneOf('dominos', key, fov, W / H, (k) => {
    const { t } = k, foot = L.y - L.h / 2, h = Math.min(L.h, 0.62) * 0.94, side = k.mat({ color: PAPER }), back = k.mat({ color: '#1b2030' }), thick = 0.014, tiles: { g: THREE_NS.Group; z: number; rest: number }[] = [];
    { const f = k.shade(3.4, h * 2 + n * h * 0.36 + 2.6, 0.92); f.rotation.x = -Math.PI / 2; f.position.set(L.x, foot - 0.004, (h + n * h * 0.36) / 2); k.scene.add(f); }
    const tile = (w: number, hh: number, map: THREE_NS.Texture | null, z: number) => {
      const g = new t.Group(), m = k.add(new t.BoxGeometry(w, hh, thick), [side, side, side, side, k.mat(map ? { map } : { color: col.base }), back], g); m.position.set(0, hh / 2, -thick / 2); g.position.set(L.x, foot, z); k.scene.add(g); return g;
    };
    const own = tile(L.w, L.h, k.picture(p, shot.pageId!, card, 1800, { tint: col.light, w: 0.007 }), 0);
    pieces.forEach((q, i) => { const c = cropOf(q.rect, 0.62, 1.5), w = Math.min((h * c.w) / c.h, L.w * 1.12), hh = (w * c.h) / c.w, left = n - 1 - i; tiles.push({ g: tile(w, hh, k.picture(p, q.pageId, c, 900, { tint: col.light, w: 0.01 }), h * 1.03 + left * h * 0.36), z: h * 1.03 + left * h * 0.36, rest: 90 - Math.min(3, left) * 2.2 }); });
    return { tiles, own, foot, h };
  });
  if (!s) return false;
  const { tiles, own, h } = s.d;
  tiles.forEach((q, i) => {
    // it goes slowly, then all at once; a small rebound on the one it lands on
    const a = clamp((local - FIRST - i * STEP) / FALL, 0, 1), b = clamp((local - FIRST - i * STEP - FALL) / 0.16, 0, 1);
    q.g.rotation.x = -RAD * (q.rest * Math.pow(a, 2.3) - (a >= 1 ? 5 * Math.sin(Math.PI * b) * (1 - b) : 0));
  });
  // the strongest is hit, and stays
  const hit = local - (FIRST + (n - 1) * STEP + FALL), shake = hit > 0 ? Math.exp(-hit * 9) * Math.sin(hit * 52) : 0;
  own.rotation.x = -0.05 * shake;
  // the camera sees the row from its side, goes along it with the fall, and comes down in front of the one that stands
  const k = EASE.cinematic(clamp((local - 0.18) / (DOMINO_TIME - 0.34), 0, 1)), far = tiles[0].z, a0 = { x: L.x - 0.95 - far * 0.28, y: s.d.foot + h * 2.5, z: far + 1.75 }, look = { x: lerp(L.x + 0.02, 0, k), y: lerp(s.d.foot + h * 0.28, 0, k), z: lerp(far * 0.62, 0, k) };
  s.cam.position.set(lerp(a0.x, 0, k), lerp(a0.y, 0, k) + 0.12 * Math.sin(Math.PI * k), lerp(a0.z, D, k)); s.cam.aspect = W / H;
  if (k >= 1) s.cam.rotation.set(0, 0, 0); else s.cam.lookAt(look.x, look.y, look.z);
  s.cam.updateProjectionMatrix();
  return paint3D(ctx, s.scene, s.cam, W, H);
}

/* ------------------------------------------------------------ the corridor */

export function drawCorridor(ctx: Ctx, p: Project, shot: Shot, pieces: Piece[], view: Rect, card: Rect, W: number, H: number, local: number, col: Colours): boolean {
  const fov = 58, D = home(fov), L = landing(view, card), aspect = W / H, per = Math.ceil(pieces.length / 2), key = `${shot.id}:${at(card)}:${W}x${H}:${col.light}:${pieces.map((q) => q.pageId + at(q.rect)).join()}`;
  const s = sceneOf('couloir', key, fov, aspect, (k) => {
    const { t } = k, wall = Math.max(L.w / 2 + Math.abs(L.x) + 0.05, 0.5 * Math.min(aspect, 1.1) * 1.32), low = -0.6, high = 0.74, gap = 0.98, long = D + per * gap + 1.4;
    k.scene.fog = new t.Fog(col.night, D * 1.25, D + per * gap * 0.92);
    const paint = (w: number, h: number, draw: (x: Ctx) => void) => { const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d')!); return k.tex(c); };
    // walls lit from the top, a floor that shines a little, lines that run to the end
    const wallMap = paint(16, 256, (x) => { const g = x.createLinearGradient(0, 0, 0, 256); g.addColorStop(0, col.base); g.addColorStop(0.16, col.deep); g.addColorStop(1, col.night); x.fillStyle = g; x.fillRect(0, 0, 16, 256); x.fillStyle = col.light; x.globalAlpha = 0.85; x.fillRect(0, 0, 16, 3); x.globalAlpha = 0.5; x.fillRect(0, 251, 16, 3); });
    const floorMap = paint(256, 256, (x) => { x.fillStyle = col.night; x.fillRect(0, 0, 256, 256); const g = x.createLinearGradient(0, 0, 256, 0); g.addColorStop(0, col.deep); g.addColorStop(0.5, col.base); g.addColorStop(1, col.deep); x.globalAlpha = 0.55; x.fillStyle = g; x.fillRect(0, 0, 256, 256); x.globalAlpha = 0.4; x.fillStyle = col.light; x.fillRect(0, 0, 256, 2); });
    floorMap.wrapS = floorMap.wrapT = t.RepeatWrapping; floorMap.repeat.set(1, Math.round(long / 0.5));
    for (const m of [-1, 1]) { const q = k.add(new t.PlaneGeometry(long, high - low), k.mat({ map: wallMap })); q.rotation.y = -m * Math.PI / 2; q.position.set(m * wall, (high + low) / 2, long / 2 - 0.02); }
    for (const y of [low, high]) { const q = k.add(new t.PlaneGeometry(wall * 2, long), k.mat(y === low ? { map: floorMap } : { color: col.night })); q.rotation.x = (y === low ? -1 : 1) * Math.PI / 2; q.position.set(0, y, long / 2 - 0.02); }
    k.add(new t.PlaneGeometry(wall * 2, high - low), k.mat({ map: wallMap })).position.set(0, (high + low) / 2, -0.02);
    k.add(new t.PlaneGeometry(L.w, L.h), k.mat({ map: k.picture(p, shot.pageId!, card, 1800, { tint: col.light, w: 0.007 }) })).position.set(L.x, L.y, 0);
    pieces.forEach((q, i) => {
      // the latest told hang the closest to the end; each is turned a little towards the one who walks by
      const m = i % 2 ? 1 : -1, c = cropOf(q.rect, 0.7, 1.5), h = 0.66, w = Math.min(0.86, (h * c.w) / c.h), hh = (w * c.h) / c.w, g = new t.Group(), z = D * 0.62 + (Math.floor(i / 2) + (m > 0 ? 0.42 : 0)) * gap;
      k.add(new t.PlaneGeometry(w, hh), k.mat({ map: k.picture(p, q.pageId, c, 800, { tint: col.light, w: 0.012 }) }), g);
      const sh = k.shade(w * 1.3, hh * 1.25, 0.8); sh.position.z = -0.03; g.add(sh);
      g.rotation.y = -m * (90 - 22) * RAD; g.position.set(m * (wall - Math.sin(22 * RAD) * (w / 2) - 0.012), 0.08, z); k.scene.add(g);
    });
    return { far: D + per * gap };
  });
  if (!s) return false;
  // it sets off at once and stops in front of the right one; the eyes go from one wall to the other
  const e = clamp(local / (CORRIDOR_TIME - 0.14), 0, 1), k = 1 - Math.pow(1 - e, 2.1), look = Math.sin(e * Math.PI * 2) * 0.1 * (1 - e);
  s.cam.position.set(Math.sin(e * Math.PI * 2) * 0.03 * (1 - e), Math.sin(e * Math.PI * per) * 0.008 * (1 - e), lerp(s.d.far, D, k)); s.cam.rotation.set(0, look, 0); s.cam.aspect = aspect; s.cam.updateProjectionMatrix();
  return paint3D(ctx, s.scene, s.cam, W, H);
}

/* ------------------------------------------------------------ the saga seen from afar */

export interface Issue { source: string; page: Page; label: string }
/** every issue of the video, in the order of the pages, each with the page that stands for it */
export function issuesOf(p: Project): Issue[] {
  const by = new Map<string, Page[]>();
  for (const g of p.pages) if (g.source && !(g.skip && g.kind !== 'cover')) by.set(g.source, [...(by.get(g.source) ?? []), g]);
  return [...by].map(([source, l]) => { const i = issueOf(source); return { source, page: l.find((g) => g.kind === 'cover') ?? l[0], label: i.issue ? `${langOf(p) === 'en' ? '#' : 'n° '}${i.issue}` : i.year ?? '' }; });
}

export function drawSaga(ctx: Ctx, p: Project, shot: Shot, from: string | undefined, W: number, H: number, local: number, col: Colours): boolean {
  const all = issuesOf(p), to = all.findIndex((x) => x.source === p.pages.find((g) => g.id === shot.pageId)?.source);
  if (all.length < 3 || to < 0) return false;
  const was = Math.max(0, all.findIndex((x) => x.source === from)), aspect = W / H, fov = 34, tan = Math.tan((fov * RAD) / 2), n = all.length, cols = aspect < 1 ? (n <= 4 ? 2 : n <= 12 ? 3 : 4) : clamp(Math.ceil(Math.sqrt(n * 2.2)), 3, 9), rows = Math.ceil(n / cols), X = 0.86, Y = 1.34;
  const key = `${shot.pageId}:${W}x${H}:${col.light}:${all.map((x) => x.page.id).join()}`, spot = (i: number) => { const r = Math.floor(i / cols), here = Math.min(cols, n - r * cols); return { x: ((i % cols) - (here - 1) / 2) * X, y: ((rows - 1) / 2 - r) * Y }; };
  const s = sceneOf('saga', key, fov, aspect, (k) => {
    const { t } = k;
    all.forEach((x, i) => {
      const { x: px, y: py } = spot(i), w = Math.min(0.76, x.page.width / x.page.height), g = new t.Group(); g.position.set(px, py, 0);
      const sh = k.shade(w * 1.6, 1.5, 0.75); sh.position.set(0.02, -0.04, -0.05); g.add(sh);
      if (i === to) { const e = 0.024; k.add(new t.PlaneGeometry(w + e * 2, 1 + e * 2), k.mat({ color: col.light }), g).position.z = -0.006; }
      const side = k.mat({ color: PAPER }), map = k.picture(p, x.page.id, null, i === to || i === was ? 1700 : 620);
      k.add(new t.BoxGeometry(w, 1, 0.022), [side, side, side, side, k.mat(map ? { map } : { color: col.base }), side], g).position.z = 0.006;
      if (x.label) {
        const c = document.createElement('canvas'); c.width = 384; c.height = 96; const q = c.getContext('2d')!; q.font = '72px "Anton", Impact, sans-serif'; q.textAlign = 'center'; q.textBaseline = 'middle'; q.lineJoin = 'round'; q.lineWidth = 12; q.strokeStyle = '#04070f'; q.strokeText(x.label, 192, 50); q.fillStyle = i === to ? '#ffffff' : col.light; q.fillText(x.label, 192, 50);
        k.add(new t.PlaneGeometry(0.62, 0.155), k.mat({ map: k.tex(c), transparent: true, depthWrite: false }), g).position.set(0, -0.6, 0.012);
      }
      k.scene.add(g);
    });
    return {};
  });
  if (!s) return false;
  const a = spot(was), b = spot(to), near = (i: number) => { const w = Math.min(0.76, all[i].page.width / all[i].page.height); return Math.max(1.02 / 2 / tan, (w * 1.04) / 2 / (tan * aspect)); }, wide = Math.max((rows * Y + 0.1) / 2 / tan / (aspect < 1 ? 0.74 : 0.9), (Math.min(cols, n) * X + 0.06) / 2 / (tan * aspect));
  // back at once from the issue we leave, a look at all of them, then down into the next one
  const out = EASE.push(clamp(local / 0.95, 0, 1)), dive = EASE.cinematic(clamp((local - 1.25) / (SAGA_TIME - 1.25), 0, 1));
  const z = Math.exp(lerp(lerp(Math.log(near(was)), Math.log(wide), out), Math.log(near(to) * 0.9), dive)), mid = { x: 0, y: aspect < 1 ? -wide * tan * 0.08 : 0 };
  const go = (1 - Math.exp(-3 * dive)) / (1 - Math.exp(-3)), x = lerp(lerp(a.x, mid.x, out), b.x, go), y = lerp(lerp(a.y, mid.y, out), b.y, go), lean = Math.sin(Math.PI * clamp(local / SAGA_TIME, 0, 1)) * 0.2 * (hashSide(shot.id) ? 1 : -1);
  s.cam.aspect = aspect; s.cam.position.set(x + Math.sin(lean) * z, y + 0.06 * z * out * (1 - dive), z * Math.cos(lean)); s.cam.lookAt(x, y, 0); s.cam.updateProjectionMatrix();
  return paint3D(ctx, s.scene, s.cam, W, H);
}
const hashSide = (id: string) => [...id].reduce((h, c) => h + c.charCodeAt(0), 0) % 2 === 0;

/* ------------------------------------------------------------ the pop-up book */

/** the panel opens like a pop-up book: its scenery stands up at the back, the figure in front of it, cut in card */
export function drawPopup(ctx: Ctx, L: Layers, panel: Rect, id: string, W: number, H: number, local: number, d: number, col: Colours): boolean {
  const fov = 30, aspect = W / H, tan = Math.tan((fov * RAD) / 2), w = panel.w / panel.h, deep = 0.6, gap = 0.19, key = `${id}:${W}x${H}:${L.fg.width}x${L.fg.height}:${L.redrawn ? 1 : 0}`;
  const s = sceneOf('popup', key, fov, aspect, (k) => {
    const { t } = k, side = k.mat({ color: PAPER, side: t.DoubleSide }), copy = (draw: (x: Ctx, c: HTMLCanvasElement) => void) => { const q = Math.min(1, 1700 / Math.max(L.fg.width, L.fg.height)), c = document.createElement('canvas'); c.width = Math.round(L.fg.width * q); c.height = Math.round(L.fg.height * q); const x = c.getContext('2d')!; x.imageSmoothingQuality = 'high'; draw(x, c); return k.tex(c); };
    { const f = k.shade(w * 2, 2.1, 0.85); f.rotation.x = -Math.PI / 2; f.position.set(0, -0.03, deep * 0.4); k.scene.add(f); }
    // the leaf that stays flat: plain card, darker at the fold
    const c = document.createElement('canvas'); c.width = 64; c.height = 128; { const x = c.getContext('2d')!; x.fillStyle = PAPER; x.fillRect(0, 0, 64, 128); const g = x.createLinearGradient(0, 0, 0, 128); g.addColorStop(0, 'rgba(60,46,26,.55)'); g.addColorStop(0.3, 'rgba(60,46,26,.12)'); g.addColorStop(1, 'rgba(60,46,26,0)'); x.fillStyle = g; x.fillRect(0, 0, 64, 128); }
    const floor = k.add(new t.BoxGeometry(w * 1.03, 0.012, deep), [side, side, k.mat({ map: k.tex(c) }), side, side, side]); floor.position.set(0, -0.007, deep / 2);
    const back = new t.Group(), front = new t.Group(); k.scene.add(back, front); front.position.z = gap;
    k.add(new t.BoxGeometry(w * 1.03, 1.015, 0.012), side, back).position.set(0, 0.5, -0.0085);
    k.add(new t.PlaneGeometry(w, 1), k.mat({ map: copy((x, q) => x.drawImage(L.bg, 0, 0, q.width, q.height)) }), back).position.set(0, 0.5, 0);
    // what the figure hides from the light, soft on the scenery behind it
    const dark = k.add(new t.PlaneGeometry(w, 1), k.mat({ map: copy((x, q) => { x.filter = `blur(${Math.max(4, q.width * 0.014)}px)`; x.globalAlpha = 0.6; x.drawImage(ghost(L, '#05060c', 1500), 0, 0, q.width, q.height); }), transparent: true, depthWrite: false }), back); dark.position.set(0.05, 0.485, 0.004);
    k.add(new t.PlaneGeometry(w, 1), k.mat({ map: copy((x, q) => { x.drawImage(ghost(L, '#fbf8f0', 1700, 6), 0, 0, q.width, q.height); x.drawImage(L.fg, 0, 0, q.width, q.height); }), transparent: true, alphaTest: 0.04 }), front).position.set(0, 0.5, 0);
    return { back, front, dark };
  });
  if (!s) return false;
  // it opens: the scenery first, the figure a moment later, with the small rebound of card
  const up = (from: number, dur: number) => { const a = clamp((local - from) / dur, 0, 1); return a >= 1 ? 1 : EASE.standard(a) + Math.sin(a * Math.PI) * 0.06 * a; }, b = up(0.06, 0.72), f = up(0.16, 0.76);
  s.d.back.rotation.x = Math.PI * 0.5 * (1 - b); s.d.front.rotation.x = Math.PI * 0.498 * (1 - f); s.d.front.position.y = 0.001;
  ((s.d.dark as THREE_NS.Mesh).material as THREE_NS.MeshBasicMaterial).opacity = f;
  const come = EASE.cinematic(clamp(local / 1.25, 0, 1)), side = hashSide(id) ? 1 : -1, turn = clamp(local / Math.max(0.1, d), 0, 1), yaw = side * lerp(-0.3, 0.17, EASE.soft(turn)), pitch = lerp(1.02, 0.17, come), room = Math.max((w * 1.14) / 2 / (tan * aspect), 1.2 / 2 / tan / (aspect < 1 ? 0.62 : 0.8)) + gap, z = room * lerp(1.16, 0.97, EASE.soft(turn)), ty = lerp(0.12, 0.44, come) - (aspect < 1 ? 0.075 : 0.03) * 2 * tan * z;
  s.cam.aspect = aspect; s.cam.position.set(Math.sin(yaw) * Math.cos(pitch) * z, ty + Math.sin(pitch) * z, Math.cos(yaw) * Math.cos(pitch) * z); s.cam.lookAt(0, ty, lerp(deep * 0.3, 0.05, come)); s.cam.updateProjectionMatrix();
  return paint3D(ctx, s.scene, s.cam, W, H) && !!col;
}
