import { darkFor, instantOf } from './instant';
import { hashSeed, rng } from '../rng';
import { clamp, lerp } from '../../lib/util';
import { drawGate, drawHole, drawMoon, drawSun, drawTown, type Sky } from '../cosmos';
import { drawBlast, drawPlate, drawWorld, nebula, setCoastline, type World, type WorldLook } from '../planet';
import { shadesOf } from '../shades';
import { alpha, mix } from './tokens';
import { geoNow } from './geo';
import { measure, text, type Box, type Scene } from './kit';

/**
 * SPACE, FILMED — the « cinema » version of the globe, the system and the collision: lit worlds
 * (engine/planet), one sun for the whole frame, a camera that goes somewhere, and only the words that count.
 * Each function answers false when this computer has no WebGL 2: the flat scene is drawn instead.
 */
const sm = (t: number) => { const x = clamp(t, 0, 1); return x * x * (3 - 2 * x); };
const out4 = (t: number) => 1 - (1 - clamp(t, 0, 1)) ** 4;
type V3 = [number, number, number];

export function coast() {
  const G = geoNow();
  if (!G) return false;
  setCoastline((c, w, h) => { const pr = G.d3.geoEquirectangular().scale(w / (2 * Math.PI)).translate([w / 2, h / 2]).precision(0.1); c.beginPath(); G.d3.geoPath(pr, c)(G.land); c.fill(); });
  return true;
}
const EARTH: WorldLook = { kind: 'terre', seed: 1, tint: ['#000000', '#000000', '#000000'] };

/** gas in the colours of the scene, and stars on three depths that slide with the camera */
function deep(S: Scene, cam: [number, number], hue = S.v.color.accent) {
  const { ctx, W, H, U, local } = S, seed = hashSeed((S.d.title || S.d.items[0]?.label || '') + S.d.comp), cold = '#27476e';
  const n = nebula(W, H, seed, ['#07080d', mix(cold, hue, 0.22), mix(hue, '#8a4a6a', 0.35)]);
  if (!n) return false;
  const z = 1.12;
  ctx.drawImage(n, -W * (z - 1) / 2 - cam[0] * 0.12, -H * (z - 1) / 2 - cam[1] * 0.12, W * z, H * z);
  const r = rng(seed + 7);
  for (let i = 0; i < 420; i++) {
    const d = r(), k = 0.15 + 0.85 * d * d, x = (((r() * W * 1.2 - cam[0] * k) % (W * 1.2)) + W * 1.2) % (W * 1.2) - W * 0.1, y = (((r() * H * 1.2 - cam[1] * k) % (H * 1.2)) + H * 1.2) % (H * 1.2) - H * 0.1, tw = r(), warm = r();
    ctx.fillStyle = alpha(warm > 0.8 ? '#ffd9b0' : warm < 0.25 ? '#b8d2ff' : '#ffffff', (0.12 + 0.8 * d ** 4) * (0.8 + 0.2 * Math.sin(local * (0.6 + tw * 2) + i)));
    const s = (0.6 + 1.9 * d ** 5) * U;
    ctx.beginPath(); ctx.arc(x, y, s, 0, Math.PI * 2); ctx.fill();
  }
  return true;
}
/** a star so bright that it spills over the lens */
function flare(S: Scene, x: number, y: number, r: number, a: number, hue: string) {
  const { ctx, W } = S;
  ctx.save(); ctx.globalCompositeOperation = 'screen'; ctx.globalAlpha *= a;
  for (const [k, c, o] of [[9, hue, 0.30], [3.6, mix(hue, '#ffffff', 0.4), 0.55], [1.25, '#ffffff', 1]] as [number, string, number][]) { const g = ctx.createRadialGradient(x, y, 0, x, y, r * k); g.addColorStop(0, alpha(c, o)); g.addColorStop(0.28, alpha(c, o * 0.42)); g.addColorStop(1, alpha(c, 0)); ctx.fillStyle = g; ctx.fillRect(x - r * k, y - r * k, r * k * 2, r * k * 2); }
  const l = ctx.createLinearGradient(x - W * 0.7, 0, x + W * 0.7, 0); l.addColorStop(0, alpha(hue, 0)); l.addColorStop(0.5, alpha(mix(hue, '#ffffff', 0.6), 0.55)); l.addColorStop(1, alpha(hue, 0));
  ctx.fillStyle = l; ctx.fillRect(x - W * 0.7, y - r * 0.035, W * 1.4, r * 0.07);
  ctx.restore();
}
/** a name set like a film's place card: thin rule, big word, small line under it */
function card(S: Scene, it: { label: string; sub?: string }, x: number, y: number, a: number, max: number, size = 1) {
  if (a <= 0 || !it.label) return;
  const { ctx, U, v } = S, sz = v.type.name * 1.25 * size, m = measure(S, it.label, sz, { font: 'title', max, lines: 2 });
  ctx.save(); ctx.globalAlpha *= clamp(a * 1.4, 0, 1); ctx.shadowColor = 'rgba(0,0,0,0.9)'; ctx.shadowBlur = 22 * U;
  const slide = (1 - out4(a)) * 26 * U;
  ctx.beginPath(); ctx.rect(x - max / 2 - 40 * U, y - 30 * U, max + 80 * U, m.h + 34 * U); ctx.save(); ctx.clip();
  text(S, it.label, x, y + slide, sz, { font: 'title', align: 'center', max, lines: 2, color: '#ffffff' }); ctx.restore();
  const w = Math.min(max, Math.max(m.w, 120 * U)) * out4(a);
  ctx.fillStyle = v.color.accent; ctx.fillRect(x - w / 2, y + m.h + 8 * U, w, 4 * U);
  if (it.sub) { ctx.globalAlpha *= clamp((a - 0.35) / 0.4, 0, 1); text(S, it.sub, x, y + m.h + 24 * U, v.type.note * 1.05, { align: 'center', max, lines: 1, color: '#e9e4da' }); }
  ctx.restore();
}

/** the camera falls towards the Earth, which turns to each place; a light marks it on the ground */
export function filmGlobe(S: Scene, A: Box, T: { i: number; since: number; starts: number[] }, its: { it: Scene['d']['items'][number]; i: number }[]): boolean {
  const G = geoNow();
  if (!G || !coast()) return false;
  const { ctx, W, H, U, v, vertical } = S, c = v.color, n = its.length, pts = its.map(({ it }) => [it.lon!, it.lat!] as [number, number]);
  const fall = out4(S.local / Math.max(1.4, Math.min(3, S.dur * 0.85))), R = (vertical ? W : H * 0.62) * lerp(0.30, 0.55, fall) * (1 + 0.012 * S.local), cx = vertical ? W / 2 : A.x + A.w / 2, cy = vertical ? A.y + A.h * lerp(0.60, 0.53, fall) : H * 0.52;
  if (!deep(S, [S.local * 16 * U + fall * 60 * U, -fall * 90 * U])) return false;
  const b = pts[T.i] ?? [2, 25], from = T.i ? pts[T.i - 1] : [b[0] - 95, b[1] * 0.2 + 8] as [number, number], u = T.i ? sm(T.since / 1.5) : out4(S.local / Math.max(1.1, Math.min(1.9, S.dur * 0.7)));
  const at = G.d3.geoInterpolate(from, b)(u), lon = at[0] + (n > 1 ? 0 : S.local * 0.8), lat = at[1] - 7;
  const sun: V3 = [lerp(-0.95, -0.62, fall), 0.42, lerp(0.30, 0.62, fall)];
  if (!drawWorld(ctx, EARTH, { x: cx, y: cy, r: R, lat, lon, sun, air: '#6fb2ff', drift: S.local * 0.9 + 40 })) return false;
  flare(S, cx - R * 1.02, cy - R * 0.62, R * 0.16, 0.55 * (1 - fall * 0.7), '#ffd2a0');
  const proj = G.d3.geoOrthographic().rotate([-lon, -lat]).scale(R).translate([cx, cy]).clipAngle(88).precision(0.3), path = G.d3.geoPath(proj, ctx);
  // the country named takes light along its borders
  its.forEach(({ it }, k) => {
    const a = clamp((S.local - T.starts[k] - (k ? 0.7 : 0.35)) / 0.5, 0, 1) * (k === T.i ? 1 : 0.35);
    const co = a > 0 && G.countries.find((x) => G.d3.geoContains(x.shape as Parameters<typeof G.d3.geoContains>[0], [it.lon!, it.lat!]));
    if (!co) return;
    ctx.save(); ctx.globalAlpha *= a; ctx.beginPath(); path(co.shape); ctx.fillStyle = alpha(c.accent, 0.20); ctx.fill();
    ctx.shadowColor = c.accent; ctx.shadowBlur = 26 * U; ctx.strokeStyle = mix(c.accent, '#ffffff', 0.35); ctx.lineWidth = 3 * U; ctx.lineJoin = 'round'; ctx.stroke(); ctx.stroke(); ctx.restore();
  });
  for (let k = 1; k < n; k++) {
    const p = sm((S.local - T.starts[k]) / 1.4); if (p <= 0) continue;
    const it = G.d3.geoInterpolate(pts[k - 1], pts[k]), line = Array.from({ length: 41 }, (_, q) => it((q / 40) * p));
    ctx.save(); ctx.shadowColor = c.accent; ctx.shadowBlur = 18 * U; ctx.beginPath(); path({ type: 'LineString', coordinates: line }); ctx.strokeStyle = mix(c.accent, '#ffffff', 0.4); ctx.lineWidth = 4 * U; ctx.stroke(); ctx.restore();
  }
  its.forEach(({ it, i }, k) => {
    const p = proj(pts[k]), far = G.d3.geoDistance(pts[k], [lon, lat]), a = clamp((S.local - T.starts[k] - (k ? 0.9 : 0.4)) / 0.55, 0, 1) * lerp(0.4, 1, S.focus[i]);
    if (!p || far > 1.35 || a <= 0) return;
    const [x, y] = p, sq = Math.max(0.45, Math.cos(far)), top = y - R * 0.40 * out4(a);
    ctx.save(); ctx.globalCompositeOperation = 'screen';
    // rings lying on the ground, and the beam that rises from it
    for (let q = 0; q < 2; q++) { const w = (S.local * 0.75 + q * 0.5) % 1; ctx.strokeStyle = alpha(mix(c.accent, '#ffffff', 0.3), (1 - w) * 0.9 * a); ctx.lineWidth = 4 * U; ctx.beginPath(); ctx.ellipse(x, y, (12 + w * 78) * U, (12 + w * 78) * U * sq, 0, 0, Math.PI * 2); ctx.stroke(); }
    const g = ctx.createLinearGradient(0, y, 0, top); g.addColorStop(0, alpha('#ffffff', 0.95 * a)); g.addColorStop(0.25, alpha(c.accent, 0.8 * a)); g.addColorStop(1, alpha(c.accent, 0.15 * a));
    ctx.fillStyle = g; ctx.beginPath(); ctx.moveTo(x - 7 * U, y); ctx.lineTo(x + 7 * U, y); ctx.lineTo(x + 2 * U, top); ctx.lineTo(x - 2 * U, top); ctx.fill();
    const h = ctx.createRadialGradient(x, y, 0, x, y, 46 * U); h.addColorStop(0, alpha('#ffffff', a)); h.addColorStop(0.3, alpha(c.accent, 0.8 * a)); h.addColorStop(1, alpha(c.accent, 0)); ctx.fillStyle = h; ctx.fillRect(x - 50 * U, y - 50 * U, 100 * U, 100 * U);
    ctx.restore();
    S.log?.push({ text: '◎', size: 99, min: 0, ratio: 21, cut: false, box: { x: x - 80 * U, y: y - 60 * U, w: 160 * U, h: 120 * U } });
    if (k === T.i) { const max = Math.min(760 * U, W * 0.74), mh = measure(S, it.label, v.type.name * 1.6, { font: 'title', max, lines: 2 }).h + (it.sub ? 62 : 22) * U; card(S, it, clamp(x, max / 2 + 30 * U, W - max / 2 - 30 * U), Math.max(A.y, top - mh - 6 * U), a, max, 1.28); }
  });
  return true;
}

/* tints from dark to light, chosen to sit together under one sun */
const TINTS: [World, [string, string, string]][] = [
  ['gazeuse', ['#6b3f25', '#d9a873', '#f4e3c4']], ['roche', ['#3a2a24', '#8c6a55', '#cdb39a']], ['glace', ['#1f4a6b', '#7fb0cc', '#eaf6fb']], ['lave', ['#241714', '#5a3a30', '#a86a4a']],
  ['gazeuse', ['#22406b', '#6d9ccf', '#dfeaf6']], ['roche', ['#4a2018', '#b0563a', '#e8a878']], ['gazeuse', ['#3c2a55', '#8f78b8', '#e6d6ee']], ['roche', ['#2f3532', '#6f7d72', '#b9c4b4']], ['glace', ['#3b3a63', '#a8a6d0', '#f2effa']], ['gazeuse', ['#5a2330', '#c0705f', '#f2c9a8']],
];

/** the worlds strung out in depth towards their sun; the camera glides past, each one lights up in turn */
export function filmSystem(S: Scene, A: Box): boolean {
  const { ctx, W, H, U, v, vertical } = S, n = S.d.items.length, go = out4(S.local / Math.max(2, S.dur)), cam = go * 120 * U + S.local * 10 * U;
  if (!deep(S, [cam, -cam * 0.4])) return false;
  const top = A.y, bot = A.y + A.h * 0.93, sx = vertical ? W * 0.74 : W * 0.80, sy = top + A.h * 0.06, hue = '#ffcf8f';
  const seat = S.d.items.map((it, i) => {
    // 0 = near the camera, 1 = close to the sun
    const u = n > 1 ? i / (n - 1) : 0.3, r = Math.min(W, H) * lerp(n > 7 ? 0.150 : 0.2, 0.040, u ** 0.62) * (0.86 + 0.28 * rng(hashSeed(it.label + i))());
    const x = vertical ? lerp(W * 0.30, sx - W * 0.10, u) + Math.sin(u * 10.2 + 0.4) * W * lerp(0.30, 0.10, u) : lerp(W * 0.14, sx - W * 0.09, u ** 0.8), y = vertical ? lerp(bot - A.h * 0.06, top + A.h * 0.16, u ** 0.8) : A.y + A.h * (0.62 - 0.38 * u) + Math.sin(u * 11) * A.h * 0.2 * (1 - u);
    return { i, u, r, x, y };
  });
  // nobody hides anybody, nor a name set under a world: neighbours push each other apart, the far ones give way
  const under = S.d.items.map((it) => (it.label ? (it.sub ? 96 : 60) * U : 0));
  for (let k = 0; k < 60; k++) for (const a of seat) for (const b of seat) { if (a.i >= b.i) continue; const dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy) || 1, need = (a.r + b.r) * 1.16 + under[dy > 0 ? a.i : b.i] * Math.abs(dy / d) - d; if (need > 0) { b.x += (dx / d) * need * 0.7; b.y += (dy / d) * need * 0.7; a.x -= (dx / d) * need * 0.3; a.y -= (dy / d) * need * 0.3; } for (const q of [a, b]) { q.x = clamp(q.x, q.r * 1.1 + W * 0.02, W * 0.97 - q.r * 1.1); q.y = clamp(q.y, top + q.r, bot - Math.max(q.r * 0.6, under[q.i] ? q.r + under[q.i] : 0)); } }
  flare(S, sx, sy, Math.min(W, H) * 0.075, 0.55 + 0.45 * sm(S.local / 0.8), hue);
  // one orbit per world, seen almost edge on, fading towards us
  ctx.save(); ctx.lineWidth = 1.6 * U;
  for (const s of seat) { const dx = s.x - sx, dy = s.y - sy, a = S.app(s.i); if (a <= 0) continue; const R = Math.hypot(dx, dy / 0.62); ctx.strokeStyle = alpha('#ffe2b8', 0.16 * clamp(a, 0, 1)); ctx.beginPath(); ctx.ellipse(sx, sy, R, R * 0.62, 0, 0, Math.PI * 2); ctx.stroke(); }
  ctx.restore();
  for (const s of [...seat].sort((a, b) => b.u - a.u)) {
    const it = S.d.items[s.i], a = clamp(S.app(s.i), 0, 1.15); if (a <= 0) continue;
    const near = 1 - s.u, x = s.x - (go - 0.5) * near * near * 70 * U, y = s.y + (go - 0.5) * near * 40 * U, h = hashSeed(it.label + s.i), [kind, tint] = TINTS[(s.i * 7 + hashSeed(S.d.title || 'x')) % TINTS.length];
    const dx = sx - x, dy = -(sy - y), l = Math.hypot(dx, dy) || 1, sun: V3 = [(dx / l) * 0.82, (dy / l) * 0.82, 0.48];
    const r = s.r * lerp(0.6, 1, clamp(a, 0, 1)) * lerp(1, 1.16, S.focus.some((f) => f < 0.5) ? S.focus[s.i] : 0);
    if (!drawWorld(ctx, { kind, seed: h % 1000, tint }, { x, y, r, lat: 12 + (h % 24), lon: (h % 360) + S.local * (5 + near * 5), sun, air: tint[2], drift: S.local * 2, alpha: clamp(a, 0, 1) })) return false;
    // the light that finds it, as it appears
    const on = S.raw(s.i, 0.7); if (on > 0 && on < 1) { ctx.save(); ctx.globalCompositeOperation = 'screen'; const g = ctx.createRadialGradient(x, y, r * 0.6, x, y, r * 2.4); g.addColorStop(0, alpha(hue, 0.6 * (1 - on))); g.addColorStop(1, alpha(hue, 0)); ctx.fillStyle = g; ctx.fillRect(x - r * 2.4, y - r * 2.4, r * 4.8, r * 4.8); ctx.restore(); }
    if (it.label) card(S, it, clamp(x, 130 * U, W - 130 * U), y + r + 12 * U, clamp(a, 0, 1), 250 * U, 0.55);
  }
  void v;
  return true;
}

/** rocks torn away, lit by the same sun; pure function of `t` */
function rocks(S: Scene, x: number, y: number, r: number, dir: number, t: number, n: number, seed: number) {
  const { ctx, U } = S, q = rng(seed);
  for (let j = 0; j < n; j++) {
    const a = dir + (q() - 0.5) * 2.6 + (q() > 0.5 ? Math.PI : 0), sp = 0.15 + q() ** 1.8, z = 0.3 + q() * q() * 1.7, d = r * (0.06 + sp * 1.25 * out4(t / 3.2) + 0.05 * t), px = x + Math.cos(a) * d * z ** 0.4, py = y + Math.sin(a) * d * z ** 0.4, s = (2 + 15 * q() ** 3) * z * U, rot = q() * 6 + t * (q() - 0.5) * 3, m = 5 + Math.floor(q() * 4), hot = clamp(1 - t * 0.35 - q() * 0.5, 0, 1);
    ctx.save(); ctx.translate(px, py); ctx.rotate(rot); ctx.globalAlpha *= clamp(t / 0.12, 0, 1);
    ctx.beginPath(); for (let e = 0; e < m; e++) { const w = (e / m) * Math.PI * 2, k = s * (0.65 + 0.5 * q()); ctx.lineTo(Math.cos(w) * k, Math.sin(w) * k); } ctx.closePath();
    const g = ctx.createLinearGradient(-s, -s, s, s); g.addColorStop(0, mix('#b7a08c', '#ffb066', hot)); g.addColorStop(0.55, mix('#3a302b', '#c2401a', hot)); g.addColorStop(1, '#0c0a0a'); ctx.fillStyle = g; ctx.fill(); ctx.restore();
  }
}

/** embers thrown out fast: a streak each, as a camera would catch them; pure function of `t` */
function sparks(S: Scene, x: number, y: number, r: number, dir: number, spread: number, t: number, n: number, seed: number) {
  if (t <= 0) return;
  const { ctx, U } = S, q = rng(seed), go = (k: number, v: number) => r * v * (1 - Math.exp(-k * 1.9));
  ctx.save(); ctx.globalCompositeOperation = 'screen'; ctx.lineCap = 'round';
  for (let j = 0; j < n; j++) {
    const a = dir + (q() + q() - 1) * spread + (q() > 0.5 ? Math.PI : 0), v = 0.35 + 1.5 * q() ** 2, life = 0.5 + 1.6 * q(), z = 0.5 + 2.2 * q() ** 4, k = t / life; if (k >= 1) continue;
    const d1 = go(t, v), d0 = go(Math.max(0, t - 0.045), v), fall = 0.03 * r * t * t, c = Math.cos(a), si = Math.sin(a);
    ctx.strokeStyle = alpha(mix('#ff5a1a', '#ffe9b8', clamp(1.1 - k * 1.5, 0, 1)), (1 - k) ** 1.4); ctx.lineWidth = z * 1.7 * U;
    ctx.beginPath(); ctx.moveTo(x + c * d0, y + si * d0 + fall); ctx.lineTo(x + c * d1, y + si * d1 + fall); ctx.stroke();
  }
  ctx.restore();
}

/** one world of its own, lit by the sun of the frame: never a flat disc in the « cinéma » look */
export function filmPlanet(S: Scene, name: string, x: number, y: number, r: number, spin: number): boolean {
  // an Earth is an Earth, whatever its number; the others take turns, so that two neighbours differ
  const h = hashSeed(name || 'x'), home = /^(terre|earth)(?![\p{L}])/iu.test(name) && coast(), [kind, tint] = TINTS[((+name.slice(-1) || 0) * 7 + hashSeed(S.d.title || 'x')) % TINTS.length];
  return drawWorld(S.ctx, home ? EARTH : { kind, seed: h % 1000, tint }, { x, y, r, lat: 10 + (h % 26), lon: (h % 360) + spin * 7, sun: [-0.62, 0.46, 0.56], air: home ? '#6fb2ff' : tint[2], drift: spin * 2 + (h % 90) });
}
/** the sky behind the worlds: gas and stars in depth */
export const filmSky = (S: Scene) => deep(S, [S.local * 14 * S.U, S.local * 6 * S.U]);

const mercator = (lat: number) => Math.log(Math.tan(Math.PI / 4 + (clamp(lat, -82, 82) * Math.PI) / 360));
/**
 * the Earth laid flat, as a satellite sees it. The frame is always full of it: when the places are too far apart to be
 * held together, the camera flies from one to the next. Gives the projection the pins and the routes are drawn with.
 */
export function filmMap(S: Scene, A: Box, pts: [number, number][], T: { i: number; since: number }) {
  const G = geoNow();
  if (!G || !coast()) return null;
  const { ctx, W, H } = S, rad = Math.PI / 180, lons = pts.map((p) => p[0]), ys = pts.map((p) => mercator(p[1])), n = pts.length;
  const x0 = Math.min(...lons, 180), x1 = Math.max(...lons, -180), y0 = Math.min(...ys, 9), y1 = Math.max(...ys, -9), wide = Math.max(0.75, (x1 - x0) * rad * 1.45), tall = Math.max(0.6, (y1 - y0) * 1.6);
  const all = n > 1 ? Math.min((W * 0.94) / wide, (A.h * 0.94) / tall) : W / 1.25, k0 = Math.max(all, H / 4.6), k = k0 * lerp(0.86, 1, sm(S.local / 2.6)) * (1 + 0.012 * S.local), held = all < k0 * 0.98 && n > 1;
  const u = sm(T.since / 1.5), from = pts[Math.max(0, T.i - 1)] ?? [2, 25], to = pts[T.i] ?? [2, 25];
  const lon = !n ? 2 : held ? lerp(from[0], to[0], T.i ? u : 1) : (x0 + x1) / 2, my = !n ? 0.4 : held ? lerp(mercator(from[1]), mercator(to[1]), T.i ? u : 1) : (y0 + y1) / 2;
  const cx = A.x + A.w / 2, cy = A.y + A.h / 2, midLon = lon + ((W / 2 - cx) / k) / rad, midY = clamp(my - (H / 2 - cy) / k, -2.95 + H / 2 / k, 2.95 - H / 2 / k);
  // evening comes from the east: the towns there are already lit
  if (!drawPlate(ctx, W, H, { lon: midLon, my: midY, k, drift: S.local * 0.5 + 30, sunLon: midLon - 42, sunLat: 24 })) return null;
  return G.d3.geoMercator().rotate([-midLon, 0]).scale(k).translate([W / 2, H / 2 + midY * k]).precision(0.3);
}

/**
 * two Earths fall on each other. The shock falls on the « moment » of the scene that lights nobody (the word that says it), else
 * near the end: the ground melts from the point touched outwards and a curtain of fire is thrown out between them. With a moment
 * that lights one of them, that one holds and the other is blown apart, crust first.
 */
export function filmCollision(S: Scene): boolean {
  if (!coast()) return false;
  const { ctx, W, H, U, vertical } = S, states = S.d.states ?? [], lit = states.find((s) => s.focus != null), hold = !!lit, two = S.d.items.length > 1, seed = hashSeed((S.d.items[0]?.label ?? '') + 'hit');
  const r0 = vertical ? W * 0.315 : H * 0.30, an = vertical ? 1.10 : 0.10, cx = W / 2, cy = vertical ? H * (S.d.title ? 0.40 : 0.305) : H * 0.46;
  const hit = instantOf(S.d, S.dur), k = clamp(S.local / hit, 0, 1), after = hold ? 0 : Math.max(0, S.local - hit);
  const push = 1 + 0.10 * sm(S.local / S.dur) + 0.06 * out4(after / 0.6), r = r0 * push, gap = hold ? lerp(1.20, 1.10, sm(S.local / S.dur)) : after ? 0.985 - 0.10 * (1 - Math.exp(-after * 1.1)) : lerp(vertical ? 1.42 : 1.7, 0.985, k ** 2.2);
  const near = hold ? 0 : clamp((1.24 - gap) / 0.25, 0, 1), blown = lit ? Math.max(0, S.local - lit.at) : 0, shock = hold ? blown : after;
  const sh = shock > 0 ? Math.exp(-shock * 3.4) * (hold ? 12 : 22) * U : near * near * 2.2 * U, jx = Math.sin(S.local * 71) * sh, jy = Math.cos(S.local * 63) * sh;
  // the gas takes the colour of the channel; without one it stays the red of an alarm
  const tones = S.d.style?.tones ? shadesOf(S.d.style.tones) : null, ours = '#6fb2ff', theirs = tones ? tones.ice : '#ff8a63';
  ctx.save(); ctx.translate(jx, jy);
  if (!deep(S, [S.local * 14 * U, S.local * 9 * U], tones ? tones.base : '#c4452e')) { ctx.restore(); return false; }
  const ux = Math.cos(an), uy = Math.sin(an), at = [0, 1].map((i): V3 => { const s = i ? 1 : -1; return [cx + s * ux * r * gap, cy + s * uy * r * gap, i]; }), sun: V3 = [-0.62, 0.50, 0.50];
  const loser = lit ? (lit.focus === 0 ? 1 : 0) : -1, gone = [0, 1].map((i) => (i === loser ? sm(blown / 0.25) * clamp(0.10 + 0.92 * (1 - Math.exp(-blown * 0.95)), 0, 1) : 0));
  let ok = true;
  // the one behind first; their facing sides look at each other
  for (const i of [1, 0]) {
    if (i && !two) continue;
    const [x, y] = at[i], s = i ? -1 : 1, b = i === loser ? blown : 0;
    // what is left of a world blown apart lights the sky behind it
    // its dust hides the stars and the gas behind it, and its glow lights that dust
    if (b > 0) { const D = r * (1.2 + 1.3 * out4(b / 1.6)), q = ctx.createRadialGradient(x, y, 0, x, y, D), o = 0.86 * sm(b / 0.5); q.addColorStop(0, alpha('#0a0605', o)); q.addColorStop(0.55, alpha('#0a0605', 0.7 * o)); q.addColorStop(1, alpha('#0a0605', 0)); ctx.fillStyle = q; ctx.fillRect(x - D, y - D, 2 * D, 2 * D); }
    if (b > 0) { const R = r * (1.1 + 1.5 * out4(b / 1.2)), g = ctx.createRadialGradient(x, y, 0, x, y, R), a = Math.exp(-b * 1.5) * sm(b / 0.12); ctx.save(); ctx.globalCompositeOperation = 'screen'; g.addColorStop(0, alpha('#ffdca0', a)); g.addColorStop(0.35, alpha('#ff8a3a', 0.55 * a)); g.addColorStop(1, alpha('#c2320c', 0)); ctx.fillStyle = g; ctx.fillRect(x - R, y - R, 2 * R, 2 * R); ctx.restore(); }
    ok = ok && drawWorld(ctx, EARTH, { x, y, r: r * (i ? 0.97 : 1) * (1 + 0.05 * sm(b / 1.5)), lat: i ? 8 : 16, lon: (i ? 100 : -8) + S.local * (i ? -5 : 5), sun, air: i ? theirs : ours, drift: S.local * 1.4 + i * 130, time: S.local,
      crack: b > 0 ? clamp(0.25 + b * 0.5, 0, 0.8) : hold ? 0 : after ? clamp(0.10 + 0.80 * (1 - Math.exp(-after * 1.15)), 0, 1) : near * 0.10,
      heat: b > 0 ? Math.exp(-b * 1.2) : i !== loser && blown > 0 ? 0.35 * Math.exp(-blown * 0.8) : hold ? 0 : after ? 0.55 + 0.45 * Math.exp(-after * 1.3) : near ** 3 * 0.6, hit: [s * ux, -s * uy], gone: gone[i], alpha: clamp(S.local / 0.3, 0, 1) });
    if (b > 0) {
      drawBlast(ctx, { x, y, r: r * 2.3, angle: an, t: b, aniso: 0, power: 1, seed: seed + 5 });
      rocks(S, x, y, r * 1.25, an, b * 1.5, 150, hashSeed(S.d.items[i].label + 'r')); sparks(S, x, y, r * 1.3, an, Math.PI, b, 220, seed + 9);
    }
  }
  if (!ok) { ctx.restore(); return false; }
  if (!hold && near > 0) {
    // the air between them glows before they touch
    const R = r * (0.30 + 0.75 * near ** 2), g = ctx.createRadialGradient(0, 0, 0, 0, 0, R), a = near * (after ? Math.exp(-after * 2) : 1);
    ctx.save(); ctx.globalCompositeOperation = 'screen'; g.addColorStop(0, alpha('#fff0d2', a)); g.addColorStop(0.2, alpha('#ffac52', 0.7 * a)); g.addColorStop(0.55, alpha('#d83c14', 0.28 * a)); g.addColorStop(1, alpha('#d83c14', 0));
    ctx.translate(cx, cy); ctx.rotate(an + Math.PI / 2); ctx.scale(1.25, 0.34); ctx.fillStyle = g; ctx.beginPath(); ctx.arc(0, 0, R, 0, Math.PI * 2); ctx.fill(); ctx.restore();
  }
  if (after > 0) {
    drawBlast(ctx, { x: cx, y: cy, r: r * 3.1, angle: an + Math.PI / 2, t: after, aniso: 1, power: 1, seed });
    rocks(S, cx, cy, r * 1.5, an + Math.PI / 2, after * 1.7, 190, seed); sparks(S, cx, cy, r * 1.7, an + Math.PI / 2, 0.95, after, 320, seed + 3);
  }
  ctx.restore();
  // the flash comes from the shock and dies away from it: the black of space stays black
  if (shock > 0 && shock < 0.42) {
    const [x, y] = hold ? at[Math.max(0, loser)] : [cx, cy], a = (hold ? 0.8 : 1) * (1 - shock / 0.42) ** 1.7, R = Math.hypot(W, H) * 0.62, g = ctx.createRadialGradient(x, y, 0, x, y, R);
    g.addColorStop(0, alpha('#fff6e6', a)); g.addColorStop(0.22, alpha('#ffe0ae', 0.82 * a)); g.addColorStop(0.5, alpha('#ff9a4a', 0.30 * a)); g.addColorStop(1, alpha('#ff6a2a', 0));
    ctx.save(); ctx.globalCompositeOperation = 'screen'; ctx.fillStyle = g; ctx.fillRect(0, 0, W, H); ctx.restore();
  }
  // two worlds that bear the same name need none: the voice has just said it
  if (!two || S.d.items[0].label !== S.d.items[1].label) S.d.items.slice(0, 2).forEach((it, i) => {
    const [x, y] = at[i], left = (1 - sm(near * 1.6)) * (i === loser ? 1 - sm(blown / 0.3) : 1) * clamp((S.local - 0.15 - i * 0.2) / 0.5, 0, 1), max = W * 0.46;
    card(S, it, clamp(x, max / 2 + 24 * U, W - max / 2 - 24 * U), vertical ? (i ? y + r * 0.10 : y - r * 0.28) : y + r + 20 * U, left, max, 1.02);
  });
  return true;
}

/* ------------------------------------------------------------ what the sky can do (engine/cosmos) */

/** light spills over what is very bright, as in a real lens: the frame, small and blurred, added to itself */
export function bloom(S: Scene, k: number) {
  const { ctx, W, H } = S, w = Math.max(8, Math.round(W / 6)), h = Math.max(8, Math.round(H / 6)), src = ctx.canvas;
  if (src.width !== W || src.height !== H) return;
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const x = c.getContext('2d')!; x.filter = `brightness(0.72) contrast(2.1) blur(${Math.max(2, Math.round(w / 60))}px)`; x.drawImage(src, 0, 0, w, h);
  ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.globalCompositeOperation = 'screen'; ctx.globalAlpha = k; ctx.imageSmoothingQuality = 'high'; ctx.drawImage(c, 0, 0, W, H); ctx.restore();
}
/** the gas of the sky: the colours of the channel when it has some */
function gasOf(S: Scene, cold = '#27476e', warm = '#8a4a6a'): Sky {
  const tones = S.d.style?.tones ? shadesOf(S.d.style.tones) : null;
  return { t: S.local, seed: hashSeed((S.d.title || S.d.items[0]?.label || '') + S.d.comp) % 97, gas: tones ? [tones.deep, tones.base] : [cold, warm] };
}
/** the instant the voice says it, else late enough for what comes before to be seen */
const saidAt = (S: Scene) => instantOf(S.d, S.dur);
/** the name of the thing, low in the frame, when one was given */
function named(S: Scene, from = 0.5) { const it = S.d.items[0], { W, H, vertical } = S; if (it?.label) card(S, it, W / 2, H * (vertical ? 0.70 : 0.78), clamp((S.local - from) / 0.6, 0, 1), W * 0.8, 1.15); }
const fade = (S: Scene) => { const a = 1 - clamp(S.local / 0.25, 0, 1); if (a > 0) { S.ctx.save(); S.ctx.globalAlpha *= a; S.ctx.fillStyle = '#000'; S.ctx.fillRect(0, 0, S.W, S.H); S.ctx.restore(); } };

/** a black hole: we fall slowly towards it */
export function filmHole(S: Scene): boolean {
  const u = S.local / Math.max(1, S.dur);
  if (!drawHole(S.ctx, S.W, S.H, { ...gasOf(S), dist: lerp(23, 15.5, sm(u) * 0.6 + u * 0.4), tilt: lerp(0.24, 0.11, u), roll: lerp(0.10, 0.24, u), feed: 1 })) return false;
  bloom(S, 0.55); fade(S); named(S); return true;
}
/** a sun grows old in a few seconds: it swells, reddens, then throws its envelope away on the word */
export function filmSun(S: Scene): boolean {
  const at = saidAt(S), k = clamp(S.local / at, 0, 1), after = Math.max(0, S.local - at), sh = after > 0 ? Math.exp(-after * 3) * 0.012 : 0;
  if (!drawSun(S.ctx, S.W, S.H, { ...gasOf(S), r: lerp(0.46, 0.74, sm(k) ** 1.4) * (after > 0 ? 1 : 1 - 0.05 * sm((k - 0.92) / 0.08)), old: sm((k - 0.12) / 0.7), blow: after * 0.62, at: [Math.sin(S.local * 71) * sh, (S.vertical ? 0.22 : 0.04) + Math.cos(S.local * 63) * sh] })) return false;
  bloom(S, after > 0 ? 0.45 : 0.6);
  if (after > 0 && after < 0.45) { const { ctx, W, H } = S, a = (1 - after / 0.45) ** 1.6; ctx.save(); ctx.globalCompositeOperation = 'screen'; ctx.fillStyle = alpha('#fff3dc', a); ctx.fillRect(0, 0, W, H); ctx.restore(); }
  fade(S); named(S); return true;
}
/** the moon breaks over the Earth, on the word */
export function filmMoon(S: Scene): boolean {
  if (!coast()) return false;
  const { ctx, W, H, vertical } = S, m = Math.min(W, H), at = saidAt(S), b = Math.max(0, S.local - at), push = 1 + 0.05 * sm(S.local / S.dur), sh = b > 0 ? Math.exp(-b * 3.2) * 16 * S.U : 0, jx = Math.sin(S.local * 71) * sh, jy = Math.cos(S.local * 63) * sh;
  const sun: V3 = [-0.62, 0.42, 0.55], y = vertical ? 0.42 : 0.10, r = (vertical ? 0.66 : 0.60) * push, cx = W / 2 + jx, cy = H / 2 - (y * m) / 2 + jy;
  ctx.save(); ctx.translate(jx, jy); const ok = deep(S, [S.local * 10 * S.U, S.local * 5 * S.U], S.d.style?.tones ? shadesOf(S.d.style.tones).base : '#6a7ea0'); ctx.restore();
  if (!ok) return false;
  // our world at the bottom of the frame: it will receive the pieces
  const R = vertical ? W * 1.05 : H * 1.15; if (!drawWorld(ctx, EARTH, { x: W / 2 - jx * 0.4, y: H + R * (vertical ? 0.62 : 0.74) - S.local * 5 * S.U, r: R, lat: 24, lon: -4 + S.local * 1.2, sun, air: '#6fb2ff', drift: S.local * 0.6 + 60 })) return false;
  const open = b > 0 ? 0.03 + 0.62 * (1 - Math.exp(-b * 0.42)) : 0;
  if (b > 0) { const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, r * m * 0.9), a = 0.55 * Math.exp(-b * 0.9) * sm(b / 0.1); g.addColorStop(0, alpha('#ffc27a', a)); g.addColorStop(1, alpha('#c2501a', 0)); ctx.save(); ctx.globalCompositeOperation = 'screen'; ctx.fillStyle = g; ctx.fillRect(0, 0, W, H); ctx.restore(); }
  if (!drawMoon(ctx, W, H, { ...gasOf(S), r, at: [(2 * jx) / m, y - (2 * jy) / m], open, hot: b > 0 ? 0.25 + 0.95 * Math.exp(-b * 0.8) : 0, sun })) return false;
  if (b > 0) { rocks(S, cx, cy, r * m * 0.62, 0.4, b * 1.1, 170, 41); rocks(S, cx, cy, r * m * 0.62, 1.9, b * 0.8, 90, 47); sparks(S, cx, cy, r * m * 0.8, 0.6, Math.PI, b, 160, 43); }
  bloom(S, 0.35); fade(S); named(S); return true;
}
/** a passage opens on another universe, on the word: its Earth is seen through it */
export function filmGate(S: Scene): boolean {
  if (!coast()) return false;
  const at = saidAt(S), k = S.local - at, wake = k <= 0 ? 0.004 : out4(k / 1.3) * (1 + 0.05 * Math.sin(Math.min(k, 3) * 5) * Math.exp(-k * 1.6)), tones = S.d.style?.tones ? shadesOf(S.d.style.tones) : null;
  if (!drawGate(S.ctx, S.W, S.H, { ...gasOf(S), wake: Math.max(0.004, wake), dist: lerp(4.6, 2.7, sm(S.local / S.dur)), there: tones ? [tones.ice, tones.base] : ['#7a1f1a', '#d0603a'] })) return false;
  // ours, whole and close, in front of the passage
  const { ctx, W, H, vertical } = S, R = vertical ? W * 1.05 : H * 1.15;
  if (!drawWorld(ctx, EARTH, { x: W * 0.46, y: H + R * (vertical ? 0.66 : 0.78) - S.local * 4 * S.U, r: R, lat: 30, lon: 6 + S.local * 1.1, sun: [-0.62, 0.42, 0.55], air: '#6fb2ff', drift: S.local * 0.6 + 200 })) return false;
  bloom(S, 0.45); fade(S); named(S); return true;
}
/** a great town at night, from the air: quarter after quarter the current goes, from the word on */
export function filmTown(S: Scene): boolean {
  const at = saidAt(S), off = clamp((S.local - at) / darkFor(S.dur, at), 0, 1);
  if (!drawTown(S.ctx, S.W, S.H, { ...gasOf(S, '#1a2740', '#2a3550'), cam: [0.4, 15.5 + S.local * 0.12, S.local * 1.7], pitch: S.vertical ? -0.27 : -0.17, head: 0.06 + S.local * 0.008, off: S.local < at ? 0 : Math.max(0.001, off) })) return false;
  bloom(S, 0.6); fade(S); named(S); return true;
}
