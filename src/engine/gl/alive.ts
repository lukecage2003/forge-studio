/** The WebGL half of a panel that comes alive (engine/alive): eight pictures on the card, one pass. */
import SRC from './alive.glsl?raw';
import GRAND from './grand.glsl?raw';
import type { AliveLook, AliveParts } from '../alive';
import type { Blast } from '../grand';

const VERT = `#version 300 es
in vec2 p; out vec2 v; void main(){ v = vec2(p.x * 0.5 + 0.5, 0.5 - p.y * 0.5); gl_Position = vec4(p, 0.0, 1.0); }`;
const NAMES = ['back', 'under', 'loose', 'map', 'glow', 'stuff', 'fly', 'gobo'] as const, FLOW = { feu: 1, fumee: 2, eau: 3 };

let gl: WebGL2RenderingContext | null = null, prog: WebGLProgram | null = null, broken = false;
const at = new Map<string, WebGLUniformLocation | null>();
/** pictures of the panels seen last, by panel */
const held = new Map<AliveParts, WebGLTexture[]>(), shapes = new Map<object, WebGLTexture>();

function start(): WebGL2RenderingContext | null {
  if (broken) return null;
  if (gl && !gl.isContextLost()) return gl;
  held.clear(); shapes.clear(); at.clear(); second = null; stills.clear();
  gl = document.createElement('canvas').getContext('webgl2', { preserveDrawingBuffer: true, premultipliedAlpha: false, antialias: false });
  const g = gl;
  if (!g) { broken = true; return null; }
  const make = (type: number, code: string) => { const s = g.createShader(type)!; g.shaderSource(s, code); g.compileShader(s); if (!g.getShaderParameter(s, g.COMPILE_STATUS)) throw new Error(g.getShaderInfoLog(s) ?? 'shader'); return s; };
  try {
    prog = g.createProgram()!; g.attachShader(prog, make(g.VERTEX_SHADER, VERT)); g.attachShader(prog, make(g.FRAGMENT_SHADER, SRC));
    g.bindAttribLocation(prog, 0, 'p'); g.linkProgram(prog);
    if (!g.getProgramParameter(prog, g.LINK_STATUS)) throw new Error(g.getProgramInfoLog(prog) ?? 'link');
  } catch (e) { console.warn('Case vivante indisponible :', (e as Error).message); broken = true; gl = null; return null; }
  g.bindBuffer(g.ARRAY_BUFFER, g.createBuffer()); g.bufferData(g.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), g.STATIC_DRAW);
  g.enableVertexAttribArray(0); g.vertexAttribPointer(0, 2, g.FLOAT, false, 0, 0);
  return g;
}
/** the second pass of a great moment (engine/grand), and the picture the first one leaves it; made the first time one is drawn */
let second: { prog: WebGLProgram; at: Map<string, WebGLUniformLocation | null>; tex: WebGLTexture; fbo: WebGLFramebuffer; w: number; h: number } | null = null, unable = false;
/** drawings shown without their layers, by picture */
const stills = new Map<object, WebGLTexture>();
function pass2(g: WebGL2RenderingContext): NonNullable<typeof second> | null {
  if (second || unable) return second;
  const make = (type: number, code: string) => { const s = g.createShader(type)!; g.shaderSource(s, code); g.compileShader(s); if (!g.getShaderParameter(s, g.COMPILE_STATUS)) throw new Error(g.getShaderInfoLog(s) ?? 'shader'); return s; };
  try {
    const q = g.createProgram()!; g.attachShader(q, make(g.VERTEX_SHADER, VERT)); g.attachShader(q, make(g.FRAGMENT_SHADER, GRAND)); g.bindAttribLocation(q, 0, 'p'); g.linkProgram(q);
    if (!g.getProgramParameter(q, g.LINK_STATUS)) throw new Error(g.getProgramInfoLog(q) ?? 'link');
    second = { prog: q, at: new Map(), tex: g.createTexture()!, fbo: g.createFramebuffer()!, w: 0, h: 0 };
  } catch (e) { console.warn('Grand moment indisponible :', (e as Error).message); unable = true; }
  return second;
}
const soft = (g: WebGL2RenderingContext) => { for (const [k, v] of [[g.TEXTURE_MIN_FILTER, g.LINEAR], [g.TEXTURE_MAG_FILTER, g.LINEAR], [g.TEXTURE_WRAP_S, g.CLAMP_TO_EDGE], [g.TEXTURE_WRAP_T, g.CLAMP_TO_EDGE]]) g.texParameteri(g.TEXTURE_2D, k, v); };
const loc = (g: WebGL2RenderingContext, n: string) => { if (!at.has(n)) at.set(n, g.getUniformLocation(prog!, n)); return at.get(n)!; };

/** a picture given as raw pixels: the colours under a transparent part stay true (a canvas loses them) */
function picture(g: WebGL2RenderingContext, d: ImageData): WebGLTexture {
  const t = g.createTexture()!; g.bindTexture(g.TEXTURE_2D, t);
  g.texImage2D(g.TEXTURE_2D, 0, g.RGBA, d.width, d.height, 0, g.RGBA, g.UNSIGNED_BYTE, d.data);
  soft(g);
  return t;
}
const NOBODY = { width: 1, height: 1, data: new Uint8ClampedArray(4) } as unknown as ImageData, FLAT = { width: 1, height: 1, data: new Uint8ClampedArray([0, 0, 107, 255]) } as unknown as ImageData;

/** the panel at this instant (or the part of it that is seen: x0, y0, x1, y1 in shares), `w` × `h` pixels; null without WebGL 2 */
export function paintAlive(A: AliveParts, L: AliveLook, w: number, h: number, crop: [number, number, number, number] = [0, 0, 1, 1]): HTMLCanvasElement | null {
  const g = start(); if (!g) return null;
  const c = g.canvas as HTMLCanvasElement; if (c.width !== w || c.height !== h) { c.width = w; c.height = h; }
  layers(g, A, L, w, h, crop, null);
  return c;
}
/** the three layers and what moves in them, on whatever is bound; `blast`: for the second pass */
function layers(g: WebGL2RenderingContext, A: AliveParts, L: AliveLook, w: number, h: number, crop: [number, number, number, number], blast: Blast | null, sun = A.sun): void {
  let own = held.get(A);
  if (own) held.delete(A); else own = [A.back, A.under, A.loose, A.map, A.glow, A.more?.stuff ?? FLAT, A.more?.fly?.cut ?? NOBODY].map((d) => picture(g, d));
  held.set(A, own);
  // the card keeps the last three panels
  for (const [k, l] of held) { if (held.size <= 3) break; l.forEach((x) => g.deleteTexture(x)); held.delete(k); }
  const who = L.gobo ?? NOBODY; let shape = shapes.get(who);
  if (!shape) { if (shapes.size > 6) { shapes.forEach((x) => g.deleteTexture(x)); shapes.clear(); } shape = picture(g, who); shapes.set(who, shape); }
  g.useProgram(prog); g.viewport(0, 0, w, h);
  [...own, shape].forEach((x, i) => { g.activeTexture(g.TEXTURE0 + i); g.bindTexture(g.TEXTURE_2D, x); g.uniform1i(loc(g, NAMES[i]), i); });
  const U = Math.min(A.w, A.h), one = (n: string, x: number) => g.uniform1f(loc(g, n), x);
  g.uniform2f(loc(g, 'size'), A.w / U, A.h / U); g.uniform2f(loc(g, 'cam'), L.cam[0], L.cam[1]); g.uniform2f(loc(g, 'sun'), sun.x, sun.y); g.uniform4fv(loc(g, 'crop'), crop);
  g.uniform3fv(loc(g, 'warm'), A.warm); g.uniform3fv(loc(g, 'eyeTint'), L.eyeTint); g.uniform3fv(loc(g, 'shade'), L.shade);
  const e = new Float32Array(16); A.eyes.slice(0, 4).forEach((q, i) => e.set([q.x, q.y, q.rx, q.ry], i * 4)); g.uniform4fv(loc(g, 'eyes'), e);
  one('t', L.t); one('reach', A.reach); one('wind', L.wind); one('sway', L.sway); one('rays', L.rays); one('bloom', L.bloom); one('eye', L.eye); one('lit', L.lit); one('front', L.front);
  one('burst', L.burst); one('rise', L.rise); one('dust', L.dust); one('seed', L.seed); one('thrown', L.gobo ? 1 : 0);
  const M = A.more, sp = M?.spark, four = (n: string, a: number, b: number, c: number, d: number) => g.uniform4f(loc(g, n), a, b, c, d);
  one('flow', M?.flow ? FLOW[M.flow] : 0); one('sparkK', sp?.k ?? 0); one('line', sp?.line ? 1 : 0); one('blink', L.blink); one('talk', L.talk); one('punch', L.punch); one('passing', L.fly); one('lampK', L.lampK); one('lampAt', L.lampAt);
  g.uniform3fv(loc(g, 'sparkTint'), sp?.tint ?? [0, 0, 0]); four('spark', sp?.x ?? 0, sp?.y ?? 0, sp?.ax ?? 0, sp?.ay ?? 0); g.uniform3fv(loc(g, 'lamp'), L.lamp); g.uniform3f(loc(g, 'fist'), M?.fist?.x ?? 0, M?.fist?.y ?? 0, M?.fist?.r ?? 1);
  four('mouth', M?.mouth?.x ?? 0, M?.mouth?.y ?? 0, M?.mouth?.rx ?? 1, M?.mouth?.ry ?? 1); four('lids', ...([0, 1, 2, 3].map((i) => (M?.lids[i] ? 1 : 0)) as [number, number, number, number])); g.uniform2f(loc(g, 'way'), M?.fly?.dx ?? 0, M?.fly?.dy ?? 0);
  one('near', blast?.near ?? 0); one('blow', blast?.wind ?? 0); one('mask', blast ? 1 : 0);
  g.drawArrays(g.TRIANGLE_STRIP, 0, 4);
}

export interface GrandPicture {
  /** the panel cut in layers, at this instant; or its drawing alone, when they could not be made */ alive?: { A: AliveParts; L: AliveLook }; still?: HTMLCanvasElement;
  /** its size; the light: where (shares of the panel), its colour */ w: number; h: number; sun: { x: number; y: number }; warm: [number, number, number];
  blast: Blast; /** how the camera is thrown (shares of the view, radians) */ jolt: [number, number, number]; seed: number;
}
/** a great moment at this instant: the living panel first, then the light, the waves and the pieces over it; null without WebGL 2 */
export function paintGrand(G: GrandPicture, w: number, h: number, crop: [number, number, number, number]): HTMLCanvasElement | null {
  const g = start(), q = g && pass2(g); if (!g || !q) return null;
  const c = g.canvas as HTMLCanvasElement; if (c.width !== w || c.height !== h) { c.width = w; c.height = h; }
  // a little more than what is seen: the camera shakes, and pieces come from beside it
  const cw = crop[2] - crop[0], ch = crop[3] - crop[1], box: [number, number, number, number] = [Math.max(0, crop[0] - cw * 0.14), Math.max(0, crop[1] - ch * 0.14), Math.min(1, crop[2] + cw * 0.14), Math.min(1, crop[3] + ch * 0.14)];
  let tex = q.tex;
  if (G.alive) {
    const W = Math.min(4096, Math.round((w * (box[2] - box[0])) / cw)), H = Math.min(4096, Math.round((h * (box[3] - box[1])) / ch));
    g.activeTexture(g.TEXTURE0); g.bindTexture(g.TEXTURE_2D, q.tex);
    if (q.w !== W || q.h !== H) { g.texImage2D(g.TEXTURE_2D, 0, g.RGBA8, W, H, 0, g.RGBA, g.UNSIGNED_BYTE, null); soft(g); q.w = W; q.h = H; }
    g.bindFramebuffer(g.FRAMEBUFFER, q.fbo); g.framebufferTexture2D(g.FRAMEBUFFER, g.COLOR_ATTACHMENT0, g.TEXTURE_2D, q.tex, 0); g.bindTexture(g.TEXTURE_2D, null);
    layers(g, G.alive.A, G.alive.L, W, H, box, G.blast, G.sun); g.bindFramebuffer(g.FRAMEBUFFER, null);
  } else if (G.still) {
    const had = stills.get(G.still); if (had) tex = had;
    else {
      if (stills.size > 2) { stills.forEach((x) => g.deleteTexture(x)); stills.clear(); }
      tex = g.createTexture()!; g.activeTexture(g.TEXTURE0); g.bindTexture(g.TEXTURE_2D, tex);
      // nobody is cut out of it: the light passes everywhere
      const x = G.still.getContext('2d')!, d = x.getImageData(0, 0, G.still.width, G.still.height); for (let i = 3; i < d.data.length; i += 4) d.data[i] = 0;
      g.texImage2D(g.TEXTURE_2D, 0, g.RGBA, d.width, d.height, 0, g.RGBA, g.UNSIGNED_BYTE, d.data); soft(g); stills.set(G.still, tex);
    }
  } else return null;
  g.useProgram(q.prog); g.viewport(0, 0, w, h); g.activeTexture(g.TEXTURE0); g.bindTexture(g.TEXTURE_2D, tex);
  const at2 = (n: string) => { if (!q.at.has(n)) q.at.set(n, g.getUniformLocation(q.prog, n)); return q.at.get(n)!; }, one = (n: string, x: number) => g.uniform1f(at2(n), x), U = Math.min(G.w, G.h), b = G.blast;
  g.uniform1i(at2('pic'), 0); g.uniform4fv(at2('crop'), crop); g.uniform4fv(at2('box'), G.alive ? box : [0, 0, 1, 1]); g.uniform2f(at2('size'), G.w / U, G.h / U); g.uniform2f(at2('sun'), G.sun.x, G.sun.y);
  g.uniform3fv(at2('warm'), G.warm); g.uniform3fv(at2('jolt'), G.jolt); one('view', Math.min((cw * G.w) / U, (ch * G.h) / U)); one('still', G.alive ? 0 : 1); one('seed', G.seed);
  one('u', b.u); one('flash', b.flash); one('push', b.push); one('glow', b.glow); one('rays', b.rays); one('dark', b.dark); one('sil', b.sil); one('rings', b.rings); one('ring', b.ring); one('shards', b.shards); one('embers', b.embers);
  g.drawArrays(g.TRIANGLE_STRIP, 0, 4);
  return c;
}
