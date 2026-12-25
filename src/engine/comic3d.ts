/**
 * The issue itself, in 3D: its cover turns towards us, it opens, leaves pass, and the camera dives into the page until
 * it is on the panel of the shot. Built from the real pages only, lit by a shade on the turning leaves (the drawing of
 * the page that stays is never changed). three.js is loaded on demand (engine/scene3d); without it or without WebGL the
 * shot is simply filmed as usual. A pure function of the time: preview = export.
 */
import type * as THREE_NS from 'three';
import type { Project, Rect, Shot } from '../types';
import { getImage } from './media';
import { EASE } from './motion';
import { paint3D, three } from './scene3d';

/** seconds until the camera is on the panel */
export const COMIC_TIME = 2.4;
const FOV = 34, THICK = 0.034, LEAVES = 5, SEG = 26;
const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v)), lerp = (a: number, b: number, k: number) => a + (b - a) * k;

interface Leaf { group: THREE_NS.Group; geo: THREE_NS.BufferGeometry; mats: THREE_NS.MeshBasicMaterial[]; base: number[] }
interface Book { key: string; scene: THREE_NS.Scene; cam: THREE_NS.PerspectiveCamera; body: THREE_NS.Group; leaves: Leaf[]; w: number; textures: THREE_NS.Texture[]; complete: boolean }
let book: Book | null = null;

/** the page that closes the issue: its cover, else its first page */
export const coverOf = (p: Project) => p.pages.find((g) => g.kind === 'cover' && !g.skip) ?? p.pages.find((g) => g.kind === 'cover' || g.kind === 'variant') ?? p.pages[0];

function build(p: Project, shot: Shot, aspect: number, key: string): Book | null {
  const t = three(), at = p.pages.findIndex((g) => g.id === shot.pageId), pg = p.pages[at];
  if (!t || !pg) return null;
  const textures: THREE_NS.Texture[] = []; let complete = true;
  const skin = (id: string | undefined, most: number) => {
    const a = id ? getImage(id) : undefined;
    if (!a) { complete &&= !id; return null; }
    const k = Math.min(1, most / Math.max(a.width, a.height)), c = document.createElement('canvas'); c.width = Math.max(2, Math.round(a.width * k)); c.height = Math.max(2, Math.round(a.height * k));
    const x = c.getContext('2d')!; x.imageSmoothingQuality = 'high'; x.drawImage(a.img, 0, 0, c.width, c.height);
    const q = new t.CanvasTexture(c); q.colorSpace = t.SRGBColorSpace; q.anisotropy = 8; textures.push(q);
    return q;
  };
  const w = pg.width / pg.height, scene = new t.Scene(), cam = new t.PerspectiveCamera(FOV, aspect, 0.01, 60), body = new t.Group(), paper = '#ece5d6';
  scene.add(body);
  // the light the book takes off the ground under it
  { const c = document.createElement('canvas'); c.width = c.height = 128; const x = c.getContext('2d')!, g = x.createRadialGradient(64, 64, 8, 64, 64, 64); g.addColorStop(0, 'rgba(0,0,0,.75)'); g.addColorStop(1, 'rgba(0,0,0,0)'); x.fillStyle = g; x.fillRect(0, 0, 128, 128); const q = new t.CanvasTexture(c); textures.push(q); const m = new t.Mesh(new t.PlaneGeometry(w * 1.7, 1.55), new t.MeshBasicMaterial({ map: q, transparent: true, depthWrite: false })); m.position.set(w / 2 + 0.03, -0.05, -THICK - 0.09); body.add(m); }
  const back = new t.Mesh(new t.PlaneGeometry(w * 1.012, 1.012), new t.MeshBasicMaterial({ color: '#2a2622', side: t.DoubleSide })); back.position.set(w / 2, 0, -THICK - 0.002); body.add(back);
  // the thickness of the pages: thin lines on its sides
  { const c = document.createElement('canvas'); c.width = 4; c.height = 64; const x = c.getContext('2d')!; for (let i = 0; i < 64; i++) { x.fillStyle = i % 3 ? '#e6dfd0' : '#bdb4a2'; x.fillRect(0, i, 4, 1); } const q = new t.CanvasTexture(c); textures.push(q); const side = new t.MeshBasicMaterial({ map: q }), plain = new t.MeshBasicMaterial({ color: paper }); const m = new t.Mesh(new t.BoxGeometry(w, 1, THICK), [side, side, side, side, plain, plain]); m.position.set(w / 2, 0, -THICK / 2 - 0.0008); body.add(m); }
  const front = new t.Mesh(new t.PlaneGeometry(w, 1), new t.MeshBasicMaterial({ map: skin(pg.mediaId, 2200), color: '#ffffff' })); front.position.set(w / 2, 0, 0); body.add(front);
  const leaves: Leaf[] = [];
  for (let i = 0; i <= LEAVES; i++) {
    // the cover is the last one, on top of the others; under it, the pages that come before the one we go to
    const top = i === LEAVES, g = top ? coverOf(p) : p.pages.slice(0, at).filter((q) => !q.skip && q.id !== coverOf(p)?.id).slice(-LEAVES)[i], big = top ? 1.012 : 1, geo = new t.PlaneGeometry(w * big, big, SEG, 1);
    geo.translate((w * big) / 2, 0, 0);
    const map = g ? skin(g.mediaId, top ? 1600 : 900) : null, a = new t.MeshBasicMaterial({ map, color: map ? '#ffffff' : top ? p.accent : paper, side: t.FrontSide }), b = new t.MeshBasicMaterial({ color: top ? '#d8d0c0' : paper, side: t.BackSide }), group = new t.Group();
    group.add(new t.Mesh(geo, a), new t.Mesh(geo, b)); group.position.z = 0.0012 * (i + 1); body.add(group);
    leaves.push({ group, geo, mats: [a, b], base: map || !top ? [1, 1] : [1, 1] });
  }
  return { key, scene, cam, body, leaves, w, textures, complete };
}
const drop = (b: Book) => { b.textures.forEach((q) => q.dispose()); b.scene.traverse((o) => (o as THREE_NS.Mesh).geometry?.dispose?.()); };

/** a leaf turned by `k` (0 lying on the right, 1 on the left): its free edge comes last, as paper does */
function turn(l: Leaf, k: number, w: number) {
  const open = -Math.PI * 0.985 * k, lag = Math.sin(Math.PI * k) * 0.95, pos = l.geo.attributes.position as THREE_NS.BufferAttribute, step = w / SEG;
  let x = 0, z = 0;
  for (let i = 0; i <= SEG; i++) {
    for (const row of [0, 1]) pos.setXYZ(row * (SEG + 1) + i, x, pos.getY(row * (SEG + 1) + i), z);
    const a = open + lag * (i / SEG) * 1.15; x += Math.cos(a) * step; z += -Math.sin(a) * step;
  }
  pos.needsUpdate = true;
  // the side away from the light goes darker as it stands up
  const face = Math.cos(open + lag * 0.5);
  l.mats[0].color.setScalar(clamp(0.42 + 0.58 * face, 0.3, 1)); if (l.mats[1].userData.tint === undefined) l.mats[1].userData.tint = l.mats[1].color.clone(); l.mats[1].color.copy(l.mats[1].userData.tint as THREE_NS.Color).multiplyScalar(clamp(0.5 - 0.5 * face, 0.34, 1));
}

/** one image of it over what is already drawn; `view` = what the camera of the shot sees when we get there (page px). False: not possible here */
export function drawComic(ctx: CanvasRenderingContext2D, p: Project, shot: Shot, view: Rect, W: number, H: number, local: number): boolean {
  const t = three(), pg = p.pages.find((g) => g.id === shot.pageId);
  if (!t || !pg) return false;
  const key = `${shot.pageId}:${coverOf(p)?.id}:${W}x${H}:${p.accent}`;
  if (!book || book.key !== key || !book.complete) { if (book) drop(book); book = build(p, shot, W / H, key); }
  if (!book) return false;
  const b = book, tan = Math.tan((FOV * Math.PI) / 360), aspect = W / H, w = b.w;
  // it comes up from below and faces us, then opens, then we go in
  const up = EASE.enter(clamp(local / 0.55, 0, 1)), dive = EASE.cinematic(clamp((local - 1.0) / (COMIC_TIME - 1.0), 0, 1));
  b.body.rotation.set(lerp(0.34, 0.1, up) * (1 - dive), (lerp(-1.15, -0.42, up) + 0.16 * clamp(local / 1.2, 0, 1)) * (1 - dive), 0.03 * (1 - dive)); b.body.position.y = -(1 - up) * 1.1;
  b.leaves.forEach((l, i) => { const n = b.leaves.length - 1 - i; turn(l, EASE.standard(clamp((local - 0.62 - n * 0.09) / 0.62, 0, 1)), l === b.leaves[b.leaves.length - 1] ? w * 1.012 : w); });
  const whole = Math.max(1.32 / 2 / tan, (w * 1.32) / 2 / (tan * aspect)), near = view.h / pg.height / 2 / tan;
  // distances are felt as ratios: the same share of the way at each instant
  const z = Math.exp(lerp(Math.log(whole), Math.log(near), dive)), go = (whole - z) / Math.max(1e-6, whole - near);
  b.cam.aspect = aspect; b.cam.position.set(lerp(w / 2, ((view.x + view.w / 2) / pg.width) * w, go), lerp(0, 0.5 - (view.y + view.h / 2) / pg.height, go), z); b.cam.rotation.set(0, 0, 0); b.cam.updateProjectionMatrix();
  return paint3D(ctx, b.scene, b.cam, W, H);
}
