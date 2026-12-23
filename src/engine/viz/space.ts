import { hashSeed, rng } from '../rng';
import { clamp, lerp } from '../../lib/util';
import { drawWorld, nebula, setCoastline, type World, type WorldLook } from '../planet';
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

function coast() {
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

/** two Earths fall on each other: the ground splits as they near, then the hit; with a « moment », one is burnt away */
export function filmCollision(S: Scene): boolean {
  if (!coast()) return false;
  const { ctx, W, H, U, v, vertical } = S, hold = (S.d.states ?? []).some((s) => s.focus != null), two = S.d.items.length > 1;
  const r0 = vertical ? W * 0.315 : H * 0.30, an = vertical ? 1.10 : 0.10, cx = W / 2, cy = vertical ? H * (S.d.title ? 0.40 : 0.345) : H * 0.46;
  const hit = Math.max(0.7, S.dur - Math.min(1.3, S.dur * 0.34)), k = clamp(S.local / hit, 0, 1), after = hold ? 0 : Math.max(0, S.local - hit);
  const push = 1 + 0.10 * sm(S.local / S.dur) + 0.05 * out4(after / 0.5), r = r0 * push, gap = hold ? lerp(1.20, 1.09, sm(S.local / S.dur)) : lerp(vertical ? 1.42 : 1.7, 0.94, k ** 2) - 0.05 * out4(after / 1.2);
  const near = hold ? 0 : clamp((1.22 - gap) / 0.28, 0, 1), sh = after > 0 ? Math.exp(-after * 4.2) * 20 * U : near * near * 2.2 * U, jx = Math.sin(S.local * 71) * sh, jy = Math.cos(S.local * 63) * sh;
  ctx.save(); ctx.translate(jx, jy);
  if (!deep(S, [S.local * 14 * U, S.local * 9 * U], '#c4452e')) { ctx.restore(); return false; }
  const ux = Math.cos(an), uy = Math.sin(an), at = [0, 1].map((i): V3 => { const s = i ? 1 : -1; return [cx + s * ux * r * gap, cy + s * uy * r * gap, i]; }), sun: V3 = [-0.62, 0.50, 0.50];
  const gone = [0, 1].map((i) => (hold ? clamp((1 - (S.focus[i] ?? 1)) / 0.65, 0, 1) : 0));
  let ok = true;
  // the one behind first; their facing sides look at each other
  for (const i of [1, 0]) {
    if (i && !two) continue;
    const [x, y] = at[i], s = i ? -1 : 1, burn = gone[i] ? sm(gone[i]) * (0.72 + 0.28 * sm((S.local - 0.3) / S.dur)) : 0;
    ok = ok && drawWorld(ctx, EARTH, { x, y, r: r * (i ? 0.97 : 1), lat: i ? 8 : 16, lon: (i ? 100 : -8) + S.local * (i ? -5 : 5), sun, air: i ? '#ff8a63' : '#6fb2ff', drift: S.local * 1.4 + i * 130, crack: hold ? gone[i] * 0.9 : clamp(near * 0.82 + out4(after / 0.7) * 0.3, 0, 1), heat: hold ? 0 : clamp(near ** 3 * 0.75 + (after ? 0.35 : 0), 0, 1), hit: [s * ux, -s * uy], gone: burn, alpha: clamp(S.local / 0.3, 0, 1) });
    if (gone[i] > 0.05) rocks(S, x, y, r * 1.05, an, gone[i] * 2.2, 90, hashSeed(S.d.items[i].label + 'r'));
  }
  if (!ok) { ctx.restore(); return false; }
  if (!hold && near > 0) {
    ctx.save(); ctx.globalCompositeOperation = 'screen';
    // the air between them catches fire along the line of contact
    const R = r * (0.35 + 1.1 * near ** 2 + 0.9 * out4(after / 0.6)), g = ctx.createRadialGradient(0, 0, 0, 0, 0, R); g.addColorStop(0, alpha('#fff4dc', near)); g.addColorStop(0.18, alpha('#ffb45a', 0.75 * near)); g.addColorStop(0.5, alpha('#e2431a', 0.32 * near)); g.addColorStop(1, alpha('#e2431a', 0));
    ctx.translate(cx, cy); ctx.rotate(an + Math.PI / 2); ctx.scale(1.25, 0.34); ctx.fillStyle = g; ctx.beginPath(); ctx.arc(0, 0, R, 0, Math.PI * 2); ctx.fill(); ctx.restore();
    rocks(S, cx, cy, r * 1.25, an + Math.PI / 2, Math.max(0, S.local - hit * 0.80) * 1.5, 130, hashSeed((S.d.items[0]?.label ?? '') + 'hit'));
  }
  if (after > 0) {
    ctx.save(); ctx.globalCompositeOperation = 'screen';
    const w = out4(after / 1.3); ctx.translate(cx, cy); ctx.rotate(an + Math.PI / 2);
    for (const [q, c] of [[1, '#ffd9a0'], [0.9, '#ff7a3a']] as [number, string][]) { ctx.strokeStyle = alpha(c, 0.85 * (1 - w)); ctx.lineWidth = lerp(46, 4, w) * U; ctx.beginPath(); ctx.ellipse(0, 0, r * 3.3 * w * q, r * 1.05 * w * q, 0, 0, Math.PI * 2); ctx.stroke(); }
    ctx.restore();
  }
  ctx.restore();
  if (after > 0 && after < 0.3) { ctx.fillStyle = alpha('#fff3e0', 0.9 * (1 - after / 0.3) ** 1.6); ctx.fillRect(0, 0, W, H); }
  S.d.items.slice(0, 2).forEach((it, i) => {
    const [x, y] = at[i], left = (1 - sm(near * 1.6)) * lerp(1, 0.4, gone[i]) * clamp((S.local - 0.15 - i * 0.2) / 0.5, 0, 1), max = W * 0.46;
    card(S, it, clamp(x, max / 2 + 24 * U, W - max / 2 - 24 * U), vertical ? (i ? y + r * 0.10 : y - r * 0.28) : y + r + 20 * U, left, max, 1.02);
  });
  void v;
  return true;
}
