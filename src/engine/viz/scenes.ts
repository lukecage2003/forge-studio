import type { Certainty, Diagram, DiagramKind, LinkKind } from '../../types';
import { hashSeed, rng } from '../rng';
import { clamp, lerp } from '../../lib/util';
import { alpha, fmtFigure, mix, rankAt } from './tokens';
import { geoNow } from './geo';
import { board as wallBoard } from './board';
import { WALL } from './wall';
import { filmCollision, filmGlobe, filmMap, filmPlanet, filmSky, filmSystem, filmGate, filmHole, filmMoon, filmSun, filmTown } from './space';
import { card, CERTAINTY_FR, enter, fontOf, frame, gridBoxes, label, labelHeight, legend, link, linkColor, linkLabel, LINK_FR, measure, node, text, type Box, type Scene } from './kit';

/**
 * COMPOSITIONS — where things go, for each kind of scene. Two or three per
 * kind, each for tall and wide frames, all drawn with the kit, so the four
 * visual systems apply to every one of them.
 */
type Draw = (S: Scene, A: Box) => void;
export interface Composition { id: string; label: string; desc: string; draw: Draw; /** draws its own title and fills the frame */ full?: boolean }

const sm = (t: number) => { const x = clamp(t, 0, 1); return x * x * (3 - 2 * x); };
const best = (S: Scene, i: number) => S.d.items[i];
const pic = (S: Scene, i: number) => !!(best(S, i).pageId && best(S, i).rect);

/** scenes that show one element at a time: who is on, since when, and the passage from the one before */
function turn(S: Scene, lead = 0.35) {
  const n = S.d.items.length, voice = S.d.reveal === 'voix' && S.d.items.every((x) => x.at != null);
  const starts = S.d.items.map((it, i) => (voice ? it.at! : lead + ((S.dur - lead) * i) / n));
  let i = 0; while (i + 1 < n && S.local >= starts[i + 1]) i++;
  const since = S.local - starts[i], end = i + 1 < n ? starts[i + 1] : S.dur;
  return { i, since, k: S.v.motion.ease(clamp(since / Math.min(S.v.motion.dur, 0.7), 0, 1)), u: clamp(since / Math.max(0.1, end - starts[i]), 0, 1), starts };
}

/* ------------------------------------------------------------ timeline */

const thread: Draw = (S, A) => {
  const { ctx, U, v, vertical } = S, n = S.d.items.length, c = v.color;
  const p = Math.max(...S.d.items.map((_, i) => (i + S.raw(i)) / n));
  if (vertical) {
    const x = A.x + 26 * U, rh = A.h / n, iw = Math.min(A.w * 0.42, rh * 1.15);
    link(S, [x, A.y], [x, A.y + A.h * p], 1, { color: c.accent });
    S.d.items.forEach((it, i) => {
      const y = A.y + rh * (i + 0.5), tx = x + 58 * U + (pic(S, i) ? iw + 28 * U : 0), tw = A.x + A.w - tx;
      enter(S, i, A.x + A.w / 2, y, () => {
        dot(S, x, y, i);
        if (pic(S, i)) frame(S, it, { x: x + 58 * U, y: y - (rh * 0.84) / 2, w: iw, h: rh * 0.84 }, i, 1.02);
        const date = measure(S, it.sub ?? '', v.type.body * 1.1, { font: 'figure', max: tw, lines: 1 }).h, lh = labelHeight(S, it, tw, { sub: false, lines: 3 });
        let ty = y - (date + lh + 6 * U) / 2;
        if (it.sub) { text(S, it.sub, tx, ty, v.type.body * 1.1, { font: 'figure', max: tw, lines: 1, color: v.id === 'editorial' ? c.ink : c.accent }); ty += date + 6 * U; }
        label(S, it, tx, ty, tw, { sub: false, lines: 3 });
      }, [1, 0]);
    });
  } else {
    const y = A.y + A.h * 0.5, cw = A.w / n;
    link(S, [A.x, y], [A.x + A.w * p, y], 1, { color: c.accent, bend: 0 });
    S.d.items.forEach((it, i) => {
      const x = A.x + cw * (i + 0.5), up = i % 2 === 0, w = Math.min(cw * 1.5, A.w / Math.max(2, n) * 1.45, A.w * 0.42), half = A.h * 0.5 - 40 * U;
      const lh = labelHeight(S, it, w, { lines: 2 }), b: Box = { x: clamp(x - w / 2, A.x, A.x + A.w - w), y: up ? A.y : y + 40 * U, w, h: half };
      enter(S, i, x, y, () => {
        dot(S, x, y, i);
        ctx.strokeStyle = c.line; ctx.lineWidth = v.stroke.hair * U; ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x, up ? y - 40 * U : y + 40 * U); ctx.stroke();
        const ih = half - lh - 14 * U;
        if (pic(S, i) && ih > 60 * U) frame(S, it, { x: b.x, y: up ? b.y : b.y + lh + 14 * U, w, h: ih }, i);
        label(S, it, b.x, up ? b.y + half - lh : b.y, w);
      }, [0, up ? 1 : -1]);
    });
  }
};
function dot(S: Scene, x: number, y: number, i: number) {
  const { ctx, U, v } = S, r = (v.id === 'editorial' ? 21 : 13) * U;
  ctx.save(); ctx.fillStyle = v.id === 'editorial' ? v.color.surface : v.color.bg; ctx.strokeStyle = v.id === 'editorial' ? v.color.ink : v.color.accent; ctx.lineWidth = v.stroke.line * U;
  ctx.beginPath(); if (v.id === 'science') ctx.rect(x - r, y - r, 2 * r, 2 * r); else ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fill(); ctx.stroke();
  if (S.focus[i] > 0.6 && S.app(i) > 0.9) { ctx.fillStyle = v.color.accent; ctx.beginPath(); ctx.arc(x, y, r * 0.5, 0, Math.PI * 2); ctx.fill(); }
  ctx.restore();
}

const parade: Draw = (S, A) => {
  const { ctx, U, v } = S, n = S.d.items.length, T = turn(S), it = best(S, T.i), c = v.color;
  const bar = 60 * U, H0 = A.h - bar, dh = it.sub ? measure(S, it.sub, v.type.figure, { font: 'figure', lines: 1 }).h : 0, lh = labelHeight(S, it, A.w, { sub: false, size: v.type.name * 1.25, lines: 3 });
  ctx.save(); ctx.globalAlpha = clamp(T.since * 5, 0, 1);
  const k = (1 - T.k) * v.motion.travel * 1.6 * U;
  if (it.sub) text(S, it.sub, A.x - k, A.y, v.type.figure, { font: 'figure', lines: 1, color: v.id === 'editorial' ? c.ink : c.accent });
  const ph = H0 - dh - lh - 44 * U;
  if (ph > 80 * U && (pic(S, T.i) || !it.sub)) frame(S, it, { x: A.x + k, y: A.y + dh + 8 * U, w: A.w, h: ph }, T.i, 1 + 0.06 * T.u);
  label(S, it, A.x, A.y + H0 - lh - 14 * U + k * 0.3, A.w, { sub: false, size: v.type.name * 1.25, lines: 3 });
  ctx.restore();
  // where we are in the story
  const y = A.y + A.h - 16 * U;
  ctx.fillStyle = alpha(c.ink, 0.25); ctx.fillRect(A.x, y, A.w, v.stroke.line * U);
  ctx.fillStyle = v.id === 'editorial' ? c.ink : c.accent; ctx.fillRect(A.x, y - v.stroke.line * U, (A.w * (T.i + sm(T.u))) / n, v.stroke.line * 3 * U);
};

const dates: Draw = (S, A) => {
  const { ctx, U, v } = S, n = S.d.items.length, rh = Math.min(A.h / n, 260 * U), y0 = A.y + (A.h - rh * n) * (S.vertical ? 0.35 : 0.5), dw = A.w * (S.vertical ? 0.36 : 0.26);
  S.d.items.forEach((it, i) => {
    const y = y0 + rh * i;
    ctx.save(); ctx.globalAlpha *= S.app(i); ctx.fillStyle = v.color.line; ctx.fillRect(A.x, y, A.w * clamp(S.app(i), 0, 1), v.stroke.hair * U); ctx.restore();
    enter(S, i, A.x, y + rh / 2, () => {
      text(S, it.sub ?? String(i + 1), A.x, y + rh / 2, Math.min(v.type.figure * 0.62, 88), { font: 'figure', max: dw, lines: 1, baseline: 'middle', color: v.id === 'editorial' ? v.color.ink : v.color.accent });
      const lh = labelHeight(S, it, A.w - dw - 24 * U, { sub: false, lines: 3 });
      label(S, it, A.x + dw + 24 * U, y + (rh - lh) / 2, A.w - dw - 24 * U, { sub: false, lines: 3 });
    }, [1, 0]);
  });
};

/* ------------------------------------------------------------- network */

const linksOf = (d: Diagram): Diagram['links'] => (d.links.length ? d.links.filter((l) => l.a !== l.b && d.items[l.a] && d.items[l.b]) : d.items.slice(1).map((_, i) => ({ a: 0, b: i + 1 })));

/** a name on a small plate, laid across a line or the edge of a portrait */
function nameplate(S: Scene, str: string, x: number, y: number, max: number, size: number) {
  if (!str) return;
  const { ctx, U, v } = S, c = v.color, m = measure(S, str, size, { font: 'title', max, lines: 1 }), w = m.w + 36 * U, h = m.h + 12 * U, bg = v.id === 'editorial' || v.id === 'cinema' ? c.accent : c.ink;
  ctx.fillStyle = bg; ctx.fillRect(x - w / 2, y - h / 2, w, h); if (v.id === 'editorial') { ctx.strokeStyle = c.ink; ctx.lineWidth = v.stroke.hair * 1.4 * U; ctx.strokeRect(x - w / 2, y - h / 2, w, h); }
  text(S, str, x, y, size, { font: 'title', max, lines: 1, align: 'center', baseline: 'middle', color: v.id === 'editorial' || v.id === 'cinema' ? c.onAccent : c.surface, on: bg });
}
function graph(S: Scene, A: Box, pos: [number, number][], r: (i: number) => number, o: { heart?: boolean; above?: boolean; beside?: boolean; elbow?: (i: number) => number } = {}) {
  const { v, U } = S, ls = linksOf(S.d);
  // the key of the colours and dashes used
  const kinds = [...new Set(ls.map((l) => l.kind).filter((k): k is LinkKind => !!k && k !== 'autre'))], sts = [...new Set(ls.map((l) => l.status).filter((k): k is Certainty => !!k))];
  const keys = [...(kinds.length > 1 || sts.length ? kinds.map((k) => ({ color: linkColor(S, k), text: LINK_FR[k] })) : []), ...sts.map((s) => ({ color: v.color.ink, text: CERTAINTY_FR[s], status: s }))];
  const seen: { l: Diagram['links'][number]; p: number; at: [number, number] }[] = [];
  ls.forEach((l) => {
    const p = v.motion.ease(clamp((Math.min(S.raw(l.a), S.raw(l.b)) - 0.35) / 0.65, 0, 1)), a = pos[l.a], b = pos[l.b], len = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    const cut = (from: [number, number], to: [number, number], q: number): [number, number] => [from[0] + ((to[0] - from[0]) * q) / len, from[1] + ((to[1] - from[1]) * q) / len];
    S.ctx.save(); S.ctx.globalAlpha *= lerp(0.2, 1, Math.max(S.focus[l.a], S.focus[l.b]));
    if (o.elbow && (l.a === 0 || l.b === 0)) {
      // down a trunk, then across: no line runs through another portrait
      const i = l.a === 0 ? l.b : l.a, x = o.elbow(i), q = pos[i], side = q[0] < x ? 1 : -1, end: [number, number] = [q[0] + side * r(i), q[1]];
      link(S, [x, pos[0][1] + r(0) * 0.9], [x, q[1]], clamp(p * 2, 0, 1), { kind: l.kind, status: l.status }); link(S, [x, q[1]], end, clamp(p * 2 - 1, 0, 1), { kind: l.kind, status: l.status });
      S.ctx.restore(); seen.push({ l, p, at: [(x + end[0]) / 2, q[1]] });
      return;
    }
    const f0 = cut(a, b, r(l.a)), f1 = cut(b, a, r(l.b));
    link(S, f0, f1, p, { kind: l.kind, status: l.status });
    S.ctx.restore();
    // under the main portrait its own name takes the first third of the line
    const k = o.heart && l.a === 0 ? 0.62 : o.heart && l.b === 0 ? 0.38 : 0.5;
    seen.push({ l, p, at: [lerp(f0[0], f1[0], k), lerp(f0[1], f1[1], k)] });
  });
  pos.forEach(([x, y], i) => node(S, i, x, y, r(i)));
  // names: under the portrait, above it at the top of the drawing, on its lower edge for the one everything starts from
  const mid = pos.reduce((a, q) => a + q[1], 0) / pos.length;
  S.d.items.forEach((it, i) => {
    const m = Math.max(2 * r(i) + 70 * U, 230 * U), x = clamp(pos[i][0], A.x + m / 2 - 40 * U, A.x + A.w - m / 2 + 40 * U), size = v.type.name * 0.8;
    enter(S, i, x, pos[i][1], () => {
      if (o.heart && !i) nameplate(S, it.label, x, pos[i][1] + r(i) - 4 * U, m, size);
      else if (o.beside && Math.abs(pos[i][0] - pos[0][0]) > r(i)) {
        const s = pos[i][0] < pos[0][0] ? -1 : 1, x1 = pos[i][0] + s * (r(i) + 18 * U), room = Math.max(120 * U, s > 0 ? A.x + A.w - x1 : x1 - A.x), h = labelHeight(S, it, room, { size });
        label(S, it, x1, pos[i][1] - h / 2, room, { align: s > 0 ? 'left' : 'right', size });
      } else if (o.above && pos[i][1] < mid - r(i)) label(S, it, x, pos[i][1] - r(i) - 12 * U - labelHeight(S, it, m, { size }), m, { align: 'center', size });
      else label(S, it, x, pos[i][1] + r(i) + 14 * U, m, { align: 'center', size });
    });
  });
  seen.forEach(({ l, p, at }) => linkLabel(S, l.label ?? '', at[0], at[1], clamp((p - 0.6) / 0.4, 0, 1) * lerp(0.2, 1, Math.max(S.focus[l.a], S.focus[l.b])), linkColor(S, l.kind), 260 * U));
  if (keys.length) legend(S, keys, A.x, A.y + A.h - v.type.note * 1.8 * U * Math.ceil(keys.length / 3), A.w, clamp((S.local - 1) / 0.5, 0, 1));
}
const inner = (S: Scene, A: Box): Box => { const has = S.d.links.some((l) => (l.kind && l.kind !== 'autre') || l.status); return { ...A, h: A.h - (has ? 130 * S.U : 0) }; };

const hub: Draw = (S, A0) => {
  const A = inner(S, A0), n = S.d.items.length, U = S.U, foot = 105 * U;
  const R = Math.min(A.w, A.h) * (n > 6 ? 0.09 : 0.115), cx = A.x + A.w / 2, cy = A.y + A.h / 2;
  const rx = A.w / 2 - R - 10 * U, ry = A.h / 2 - R - foot * 0.92, off = n === 3 ? (S.vertical ? -Math.PI / 2 : 0) : -Math.PI / 2;
  if (!S.vertical && A.w > A.h * 1.6 && n > 2) {
    // wide picture: a column on each side of the one everything starts from, names beside the portraits
    const right = Math.ceil((n - 1) / 2), left = n - 1 - right, r = Math.min(A.h * 0.17, (A.h / Math.max(right, 2)) * 0.36), R0 = A.h * 0.24;
    const at = S.d.items.map((_, i): [number, number] => { if (!i) return [cx, cy]; const s = i <= right ? 1 : -1, k = s > 0 ? i - 1 : i - 1 - right, m = s > 0 ? right : left; return [cx + s * A.w * 0.29, A.y + (A.h * (k + 0.5)) / m]; });
    graph(S, A0, at, (i) => (i ? r : R0), { heart: true, beside: true });
    return;
  }
  const pos = S.d.items.map((_, i): [number, number] => { if (!i) return [cx, cy]; const a = off + ((i - 1) / (n - 1)) * Math.PI * 2; return [cx + Math.cos(a) * rx, cy + Math.sin(a) * ry]; });
  graph(S, A0, pos, (i) => (i ? R : R * 1.3), { heart: true, above: true });
};
const ring: Draw = (S, A0) => {
  const A = inner(S, A0), n = S.d.items.length, U = S.U, foot = 100 * U, R = Math.min(A.w, A.h) * Math.min(0.15, 0.62 / n), cx = A.x + A.w / 2, cy = A.y + A.h / 2;
  graph(S, A0, S.d.items.map((_, i): [number, number] => { const a = -Math.PI / 2 + (i / n) * Math.PI * 2; return [cx + Math.cos(a) * (S.vertical ? A.w / 2 - R : A.w * 0.29), cy + Math.sin(a) * (A.h / 2 - (S.vertical ? foot : foot * 0.75) - R)]; }), () => R, { above: true, beside: !S.vertical });
};
const camps: Draw = (S, A0) => {
  const A = inner(S, A0), U = S.U, n = S.d.items.length, foe = new Set(linksOf(S.d).filter((l) => l.kind === 'ennemi' && (l.a === 0 || l.b === 0)).map((l) => (l.a === 0 ? l.b : l.a)));
  const L: number[] = [], Rr: number[] = []; for (let i = 1; i < n; i++) (foe.has(i) ? Rr : L).push(i);
  const wide = !S.vertical, most = Math.max(L.length, Rr.length, 1), R = wide ? Math.min(A.h * 0.12, ((A.h * 0.62) / most) * 0.42) : Math.min(A.w * 0.13, A.h / (most + 1.4) * 0.3), top = A.y + R * 1.35, y0 = A.y + R * 4.1, hh = A.h - R * 4.1;
  const pos: [number, number][] = [[A.x + A.w / 2, top]];
  L.forEach((i, k) => { pos[i] = [A.x + A.w * 0.2, y0 + (hh * (k + 0.4)) / Math.max(1, L.length)]; });
  Rr.forEach((i, k) => { pos[i] = [A.x + A.w * 0.8, y0 + (hh * (k + 0.4)) / Math.max(1, Rr.length)]; });
  const cx = A.x + A.w / 2, one = !L.length || !Rr.length;
  graph(S, A0, pos, (i) => (i ? R : R * 1.35), { heart: true, beside: wide, elbow: (i) => (one ? cx : cx + (foe.has(i) ? 1 : -1) * 34 * U) });
};

/* -------------------------------------------------------------- versus */

const face: Draw = (S) => {
  const { ctx, W, H, U, v, vertical } = S, c = v.color, two = S.d.items.slice(0, 2), sl = vertical ? H * 0.045 : W * 0.05, gap = 7 * U;
  two.forEach((it, i) => {
    const a = S.app(i), off = (1 - a) * (vertical ? H : W) * 0.5 * (i ? 1 : -1);
    if (S.raw(i) <= 0) return;
    ctx.save(); ctx.globalAlpha *= lerp(0.35, 1, S.focus[i]);
    ctx.translate(vertical ? 0 : off, vertical ? off : 0);
    ctx.beginPath();
    if (vertical) { if (!i) { ctx.moveTo(0, 0); ctx.lineTo(W, 0); ctx.lineTo(W, H / 2 - sl - gap); ctx.lineTo(0, H / 2 + sl - gap); } else { ctx.moveTo(0, H / 2 + sl + gap); ctx.lineTo(W, H / 2 - sl + gap); ctx.lineTo(W, H); ctx.lineTo(0, H); } }
    else if (!i) { ctx.moveTo(0, 0); ctx.lineTo(W / 2 + sl - gap, 0); ctx.lineTo(W / 2 - sl - gap, H); ctx.lineTo(0, H); } else { ctx.moveTo(W / 2 + sl + gap, 0); ctx.lineTo(W, 0); ctx.lineTo(W, H); ctx.lineTo(W / 2 - sl + gap, H); }
    ctx.closePath(); ctx.save(); ctx.clip();
    const b: Box = vertical ? { x: 0, y: i ? H / 2 - sl : 0, w: W, h: H / 2 + sl } : { x: i ? W / 2 - sl : 0, y: 0, w: W / 2 + sl, h: H };
    if (!pic(S, i) || !S.picture(ctx, it, b, 1 + 0.07 * (S.local / S.dur))) { ctx.fillStyle = i ? (v.id === 'editorial' ? c.accent2 : c.bg2) : v.id === 'editorial' ? c.bg2 : c.surface; ctx.fillRect(b.x, b.y, b.w, b.h); }
    // the names stay readable on any drawing
    const pad = 60 * U, max = (vertical ? W : W / 2 - sl) - 2 * pad, size = v.type.title * 0.9, max2 = vertical ? max * 0.86 : max, m = measure(S, it.label, size, { font: 'title', max: max2, lines: 2 }), q = it.sub ? measure(S, it.sub, v.type.body, { max: max2, lines: 1 }) : { w: 0, h: 0 };
    const x = vertical ? (i ? W - pad - Math.max(m.w, q.w) - W * 0.07 : pad) : i ? W / 2 + pad + sl : pad, y = vertical ? (i ? H / 2 + sl + 70 * U : H / 2 - sl - m.h - 120 * U) : H * 0.74 - m.h;
    const plate = v.id === 'cinema' ? '#08090c' : v.id === 'science' || v.id === 'documentaire' ? c.surface : i ? c.accent2 : c.accent, on = v.id === 'editorial' && !i ? c.onAccent : v.id === 'cinema' ? '#f3efe6' : v.id === 'editorial' ? '#ffffff' : c.ink;
    ctx.fillStyle = v.id === 'cinema' ? alpha(plate, 0.62) : plate; ctx.fillRect(x - 22 * U, y - 12 * U, m.w + 44 * U, m.h + 24 * U);
    if (v.id === 'editorial') { ctx.strokeStyle = c.ink; ctx.lineWidth = v.stroke.line * U; ctx.strokeRect(x - 22 * U, y - 12 * U, m.w + 44 * U, m.h + 24 * U); }
    text(S, it.label, x, y, size, { font: 'title', max: max2, lines: 2, color: on, on: plate });
    if (it.sub) { ctx.fillStyle = v.id === 'cinema' ? alpha(plate, 0.62) : c.surface; ctx.fillRect(x - 22 * U, y + m.h + 12 * U, q.w + 44 * U, q.h + 12 * U); text(S, it.sub, x, y + m.h + 18 * U, v.type.body, { max: max2, lines: 1, color: v.id === 'cinema' ? '#f3efe6' : c.ink, on: v.id === 'cinema' ? plate : c.surface }); }
    ctx.restore(); ctx.restore();
  });
  // the clash
  const hit = clamp((S.local - 0.65) / 0.35, 0, 1), k = v.motion.ease(hit);
  if (hit > 0) {
    ctx.save();
    ctx.strokeStyle = v.id === 'editorial' ? c.surface : v.id === 'cinema' ? c.accent : c.ink; ctx.lineWidth = gap * 2 * (v.id === 'cinema' ? 0.5 : 1);
    ctx.beginPath(); if (vertical) { ctx.moveTo(0, H / 2 + sl); ctx.lineTo(W * k, H / 2 + sl - 2 * sl * k); } else { ctx.moveTo(W / 2 + sl, 0); ctx.lineTo(W / 2 + sl - 2 * sl * k, H * k); } ctx.stroke();
    ctx.translate(W / 2, H / 2); const s = lerp(2.4, 1, k); ctx.scale(s, s); ctx.globalAlpha = hit; ctx.rotate(v.id === 'editorial' ? -0.12 : 0);
    const r = 92 * U; ctx.fillStyle = v.id === 'cinema' ? '#08090c' : v.id === 'editorial' ? c.accent : c.ink; ctx.beginPath();
    if (v.id === 'editorial') for (let q = 0; q < 24; q++) { const rr = q % 2 ? r * 1.05 : r * 1.5, an = (q / 24) * Math.PI * 2; ctx[q ? 'lineTo' : 'moveTo'](Math.cos(an) * rr, Math.sin(an) * rr); } else ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.closePath(); ctx.fill(); ctx.strokeStyle = v.id === 'cinema' ? c.accent : v.id === 'editorial' ? c.ink : c.surface; ctx.lineWidth = v.stroke.line * U; ctx.stroke();
    ctx.font = fontOf(S, 92 * U, { font: 'title' }); ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillStyle = v.id === 'editorial' ? c.onAccent : v.id === 'cinema' ? c.accent : c.surface; ctx.fillText('VS', 0, 5 * U);
    ctx.restore();
  }
};

/** « Force 90 ; Vitesse 70 » in the detail of each fighter → one comparison row per criterion */
export function criteria(d: Diagram): { name: string; a: number; b: number }[] {
  const read = (s?: string) => new Map((s ?? '').split(/[;\n]/).map((x) => /^\s*(.+?)\s*[:=]?\s*(-?\d+(?:[.,]\d+)?)\s*$/.exec(x)).filter((m): m is RegExpExecArray => !!m).map((m) => [m[1].trim(), Number(m[2].replace(',', '.'))] as const));
  const A = read(d.items[0]?.sub), B = read(d.items[1]?.sub);
  return [...A].filter(([k]) => B.has(k)).map(([name, a]) => ({ name, a, b: B.get(name)! }));
}
const board: Draw = (S, A) => {
  const { ctx, U, v } = S, c = v.color, rows = criteria(S.d), gap = 30 * U, cw = (A.w - gap) / 2, ph = rows.length ? Math.min(A.h * 0.45, cw * 1.05) : A.h;
  [0, 1].forEach((i) => { if (S.d.items[i]) card(S, i, { x: A.x + i * (cw + gap), y: A.y, w: cw, h: ph }, { dir: [i ? 1 : -1, 0], sub: !rows.length }); });
  if (!rows.length) return;
  const y0 = A.y + ph + 46 * U, rh = Math.min((A.h - ph - 46 * U) / rows.length, 150 * U), mid = A.x + A.w / 2, half = A.w / 2 - 20 * U;
  rows.forEach((r, k) => {
    const y = y0 + k * rh, p = v.motion.ease(clamp((S.local - 0.9 - k * 0.22) / v.motion.dur, 0, 1)), mx = Math.max(Math.abs(r.a), Math.abs(r.b), 1e-9), bh = Math.min(rh * 0.36, 40 * U), by = y + v.type.body * 1.5 * U;
    ctx.save(); ctx.globalAlpha *= clamp(p * 2, 0, 1);
    text(S, r.name, mid, y, v.type.body, { align: 'center', max: A.w * 0.5, lines: 1, weight: 700 });
    text(S, fmtFigure(r.a * p, S.d.unit, r.a), A.x, y, v.type.body, { font: 'figure', lines: 1, max: A.w * 0.24 }); text(S, fmtFigure(r.b * p, S.d.unit, r.b), A.x + A.w, y, v.type.body, { font: 'figure', align: 'right', lines: 1, max: A.w * 0.24 });
    ctx.fillStyle = alpha(c.ink, 0.12); ctx.fillRect(mid - half - 6 * U, by, half, bh); ctx.fillRect(mid + 6 * U, by, half, bh);
    // the higher figure takes the accent; the bars share one scale
    ctx.fillStyle = r.a >= r.b ? c.accent : c.line; const wa = half * (Math.abs(r.a) / mx) * p; ctx.fillRect(mid - 6 * U - wa, by, wa, bh);
    ctx.fillStyle = r.b >= r.a ? c.accent : c.line; ctx.fillRect(mid + 6 * U, by, half * (Math.abs(r.b) / mx) * p, bh);
    ctx.restore();
  });
};

/* ---------------------------------------------------- ranking and scale */

const list: Draw = (S, A) => {
  const { ctx, U, v } = S, c = v.color, n = S.d.items.length, rh = Math.min(A.h / n, 240 * U), y0 = A.y + (A.h - rh * n) * 0.3, rk = rankAt(S.d, S.local);
  S.d.items.map((_, i) => i).sort((a, b) => S.focus[a] - S.focus[b]).forEach((i) => {
    const it = best(S, i), y = y0 + rk[i] * rh, nb = String(Math.round(rk[i]) + 1), nw = 96 * U, th = rh * 0.82, has = pic(S, i), tw = has ? Math.min(th * 1.25, A.w * 0.28) : 0, x = A.x + nw + (has ? tw + 26 * U : 0), val = S.values[i];
    enter(S, i, A.x + A.w / 2, y + rh / 2, () => {
      if (v.id === 'editorial') { ctx.fillStyle = c.surface; ctx.fillRect(A.x, y + rh * 0.09, A.w, th); ctx.strokeStyle = c.ink; ctx.lineWidth = v.stroke.hair * 1.5 * U; ctx.strokeRect(A.x, y + rh * 0.09, A.w, th); }
      else { ctx.fillStyle = alpha(c.line, 0.6); ctx.fillRect(A.x, y + rh - 1, A.w, v.stroke.hair * U); }
      const first = Math.round(rk[i]) === 0;
      if (v.id === 'editorial') { ctx.fillStyle = first ? c.accent : c.bg; ctx.fillRect(A.x + 2 * U, y + rh * 0.09 + 2 * U, nw - 14 * U, th - 4 * U); }
      text(S, nb, A.x + (nw - 12 * U) / 2, y + rh / 2, Math.min(84, (rh / U) * 0.5), { font: 'figure', align: 'center', baseline: 'middle', lines: 1, max: nw - 14 * U, color: first && v.id !== 'editorial' ? c.accent : c.ink, on: v.id === 'editorial' ? (first ? c.accent : c.bg) : undefined });
      if (has) frame(S, it, { x: A.x + nw, y: y + rh * 0.09, w: tw, h: th }, i);
      const vt = val != null && it.sub ? fmtFigure(val * S.app(i), S.d.unit, val) : '', vw = vt ? measure(S, fmtFigure(val!, S.d.unit), v.type.name, { font: 'figure', lines: 1 }).w + 34 * U : 0, mw = A.x + A.w - x - vw - 16 * U;
      const lh = labelHeight(S, { ...it, sub: val == null ? it.sub : undefined }, mw);
      label(S, { ...it, sub: val == null ? it.sub : undefined }, x, y + (rh - lh) / 2, mw, { plate: false });
      if (vt) text(S, vt, A.x + A.w - 18 * U, y + rh / 2, v.type.name, { font: 'figure', align: 'right', baseline: 'middle', lines: 1, max: vw, color: v.id === 'editorial' ? c.ink : c.accent, on: v.id === 'editorial' ? c.surface : undefined });
    }, [-1, 0]);
  });
};

/** a block of the scene: brushed metal under the light of a film set, a flat colour in the printed looks */
function slab(S: Scene, x: number, y: number, w: number, h: number, color: string, lit = false) {
  const { ctx, U, v } = S;
  if (v.id !== 'cinema') { ctx.fillStyle = color; ctx.fillRect(x, y, w, h); return; }
  if (w < 0.5 || h < 0.5) return;
  const across = w >= h, r = rng(hashSeed(`${Math.round(x)}|${color}`));
  ctx.save();
  ctx.save(); ctx.shadowColor = lit ? alpha(color, 0.55) : 'rgba(0,0,0,.75)'; ctx.shadowBlur = (lit ? 46 : 30) * U; ctx.shadowOffsetY = lit ? 0 : 14 * U; ctx.fillStyle = mix(color, '#000000', 0.5); ctx.fillRect(x, y, w, h); ctx.restore();
  const g = across ? ctx.createLinearGradient(0, y, 0, y + h) : ctx.createLinearGradient(x, 0, x + w, 0);
  g.addColorStop(0, mix(color, '#ffffff', 0.34)); g.addColorStop(0.14, mix(color, '#ffffff', 0.1)); g.addColorStop(0.5, mix(color, '#000000', 0.12)); g.addColorStop(0.86, mix(color, '#000000', 0.52)); g.addColorStop(1, mix(color, '#000000', 0.3));
  ctx.fillStyle = g; ctx.fillRect(x, y, w, h);
  ctx.beginPath(); ctx.rect(x, y, w, h); ctx.clip();
  // the marks of the brush, then the light that slides over the metal
  const L = across ? h : w, N = Math.min(90, Math.round(L / (1.6 * U)));
  for (let i = 0; i < N; i++) { const p = r() * L, a = 0.02 + 0.07 * r(); ctx.fillStyle = r() < 0.5 ? `rgba(255,255,255,${a})` : `rgba(0,0,0,${a * 1.3})`; if (across) ctx.fillRect(x, y + p, w, Math.max(0.5, U)); else ctx.fillRect(x + p, y, Math.max(0.5, U), h); }
  const D = Math.max(w, h), at = ((S.local * 0.16 + 0.15) % 1.5 - 0.25) * D, s = across ? ctx.createLinearGradient(x + at - D * 0.14, y, x + at + D * 0.14, y + h * 0.4) : ctx.createLinearGradient(x, y + h - at + D * 0.14, x + w * 0.4, y + h - at - D * 0.14);
  s.addColorStop(0, 'rgba(255,255,255,0)'); s.addColorStop(0.5, `rgba(255,255,255,${lit ? 0.4 : 0.2})`); s.addColorStop(1, 'rgba(255,255,255,0)'); ctx.globalCompositeOperation = 'screen'; ctx.fillStyle = s; ctx.fillRect(x, y, w, h);
  ctx.restore();
}

const podium: Draw = (S, A) => {
  const { ctx, U, v } = S, c = v.color, rk = rankAt(S.d, S.local), top = S.d.items.map((_, i) => i).filter((i) => rk[i] < 2.5).sort((a, b) => rk[a] - rk[b]), g = 16 * U, w = (A.w - 2 * g) / 3;
  const X = [1, 0, 2], hs = [0.42, 0.3, 0.22];
  top.forEach((i, k) => {
    const x = A.x + X[k] * (w + g), bh = A.h * hs[k], a = v.motion.ease(clamp((S.local - 0.3 - (2 - k) * 0.35) / 0.7, 0, 1)), y = A.y + A.h - bh * a, it = best(S, i);
    if (a <= 0) return;
    ctx.save(); ctx.globalAlpha *= lerp(0.3, 1, S.focus[i]);
    slab(S, x, y, w, bh * a, k ? (v.id === 'editorial' ? c.surface : mix(c.bg, c.ink, v.id === 'cinema' ? 0.3 : 0.14)) : c.accent, !k);
    if (v.id === 'editorial' || v.id === 'science') { ctx.strokeStyle = c.ink; ctx.lineWidth = v.stroke.line * U; ctx.strokeRect(x, y, w, bh * a); }
    text(S, String(k + 1), x + w / 2, y + 20 * U, v.type.figure * 0.8, { font: 'figure', align: 'center', lines: 1, color: k ? c.ink : c.onAccent, on: k ? (v.id === 'editorial' ? c.surface : mix(c.bg, c.ink, 0.14)) : c.accent });
    const lh = labelHeight(S, it, w, { size: v.type.name * 0.8 }), ph = Math.min(w * 1.25, A.h * (1 - hs[k]) - lh - 40 * U);
    label(S, it, x + w / 2, y - lh - 14 * U, w, { align: 'center', size: v.type.name * 0.8 });
    if (ph > 60 * U) frame(S, it, { x, y: y - lh - ph - 30 * U, w, h: ph }, i);
    ctx.restore();
  });
};

const countdown: Draw = (S, A) => {
  const n = S.d.items.length, T = turn({ ...S, d: { ...S.d, items: [...S.d.items].reverse() } } as Scene), i = n - 1 - T.i, { ctx, U, v } = S, c = v.color, it = best(S, i);
  const lh = labelHeight(S, it, A.w, { size: v.type.name * 1.3 }), k = (1 - T.k) * v.motion.travel * 1.5 * U;
  ctx.save(); ctx.globalAlpha = clamp(T.since * 5, 0, 1);
  frame(S, it, { x: A.x + k, y: A.y, w: A.w, h: A.h - lh - 24 * U }, i, 1 + 0.06 * T.u);
  const s = v.type.figure * 1.5, b = { w: 190 * U, h: 210 * U };
  slab(S, A.x - 16 * U, A.y - 16 * U, b.w, b.h, c.accent, true);
  if (v.id === 'editorial') { ctx.strokeStyle = c.ink; ctx.lineWidth = v.stroke.line * U; ctx.strokeRect(A.x - 16 * U, A.y - 16 * U, b.w, b.h); }
  text(S, String(i + 1), A.x - 16 * U + b.w / 2, A.y - 16 * U + b.h / 2, s, { font: 'figure', align: 'center', baseline: 'middle', lines: 1, max: b.w, color: c.onAccent, on: c.accent });
  label(S, it, A.x, A.y + A.h - lh, A.w, { size: v.type.name * 1.3 });
  ctx.restore();
};

const bars: Draw = (S, A) => {
  const { ctx, U, v } = S, c = v.color, n = S.d.items.length, vals = S.values.map((x) => x ?? 0), mx = Math.max(...vals.map(Math.abs), 1e-9), rk = rankAt(S.d, S.local), rh = Math.min(A.h / n, 210 * U), y0 = A.y + (A.h - rh * n) * 0.3;
  S.d.items.forEach((it, i) => {
    const y = y0 + rk[i] * rh, bh = Math.min(rh * 0.4, 66 * U), by = y + rh * 0.5, w = A.w * (Math.abs(vals[i]) / mx) * S.app(i), top = Math.round(rk[i]) === 0, val = S.values[i];
    enter(S, i, A.x, y + rh / 2, () => {
      const vt = val == null ? '–' : fmtFigure(val * S.app(i), S.d.unit, val), vw = measure(S, val == null ? '–' : fmtFigure(val, S.d.unit), v.type.name * 0.9, { font: 'figure', lines: 1 }).w;
      text(S, it.label, A.x, by - 10 * U - v.type.name * 0.92 * U, v.type.name * 0.82, { font: v.id === 'science' ? 'body' : 'title', weight: v.id === 'science' ? 700 : undefined, max: A.w - vw - 24 * U, lines: 1 });
      text(S, vt, A.x + A.w, by - 10 * U - v.type.name * 0.94 * U, v.type.name * 0.9, { font: 'figure', align: 'right', lines: 1, max: A.w * 0.5, color: v.id === 'editorial' ? c.ink : top ? c.accent : c.ink });
      ctx.fillStyle = alpha(c.ink, 0.1); ctx.fillRect(A.x, by, A.w, bh);
      slab(S, A.x, by, w, bh, top ? c.accent : v.id === 'editorial' ? c.accent2 : c.line, top);
      if (v.id === 'editorial') { ctx.strokeStyle = c.ink; ctx.lineWidth = v.stroke.hair * 1.6 * U; ctx.strokeRect(A.x, by, w, bh); }
    }, [0, 0]);
  });
};

const columns: Draw = (S, A) => {
  const { ctx, U, v } = S, c = v.color, n = S.d.items.length, vals = S.values.map((x) => x ?? 0), mx = Math.max(...vals.map(Math.abs), 1e-9), g = 20 * U, w = Math.min((A.w - g * (n - 1)) / n, 260 * U), x0 = A.x + (A.w - (w * n + g * (n - 1))) / 2, foot = 150 * U, rk = rankAt(S.d, S.local);
  const base = A.y + A.h - foot, H0 = A.h - foot - 80 * U;
  S.d.items.forEach((it, i) => {
    const x = x0 + i * (w + g), h = H0 * (Math.abs(vals[i]) / mx) * S.app(i), top = rk[i] < 0.5;
    ctx.save(); ctx.globalAlpha *= lerp(0.3, 1, S.focus[i]) * clamp(S.raw(i) * 3, 0, 1);
    if (pic(S, i) && h > w * 0.5) S.picture(ctx, it, { x, y: base - h, w, h }); else slab(S, x, base - h, w, h, top ? c.accent : v.id === 'editorial' ? c.accent2 : c.line, top);
    if (v.id !== 'cinema' || pic(S, i)) { ctx.strokeStyle = top ? c.accent : c.ink; ctx.lineWidth = v.stroke.line * U; ctx.strokeRect(x, base - h, w, h); }
    text(S, S.values[i] == null ? '–' : fmtFigure(vals[i] * S.app(i), S.d.unit, vals[i]), x + w / 2, base - h - 14 * U - v.type.name * U, v.type.name * 0.85, { font: 'figure', align: 'center', max: w + g, lines: 1 });
    text(S, it.label, x + w / 2, base + 16 * U, v.type.body, { align: 'center', max: w + g * 0.8, lines: 3, weight: 700 });
    ctx.restore();
  });
  ctx.fillStyle = c.ink; ctx.fillRect(A.x, base, A.w, v.stroke.line * U);
};

/** a disc is a lit ball in the filmed look */
function ball(S: Scene, x: number, y: number, r: number, color: string) {
  if (S.v.id !== 'cinema') return color;
  const g = S.ctx.createRadialGradient(x - r * 0.38, y - r * 0.44, r * 0.04, x, y, Math.max(0.2, r));
  g.addColorStop(0, mix(color, '#ffffff', 0.75)); g.addColorStop(0.16, mix(color, '#ffffff', 0.28)); g.addColorStop(0.5, color); g.addColorStop(0.86, mix(color, '#000000', 0.62)); g.addColorStop(1, mix(color, '#000000', 0.4));
  return g;
}
/** discs whose AREA follows the figure (a diameter would exaggerate it) */
const discs: Draw = (S, A) => {
  const { ctx, U, v } = S, c = v.color, vals = S.values.map((x) => Math.max(0, x ?? 0)), mx = Math.max(...vals, 1e-9), n = vals.length, bs = gridBoxes(n, A, 0.8, 24 * U), foot = 130 * U;
  S.d.items.forEach((it, i) => {
    const b = bs[i], R = Math.min(b.w / 2, (b.h - foot) / 2), r = R * Math.sqrt(vals[i] / mx) * S.app(i), cx = b.x + b.w / 2, cy = b.y + (b.h - foot) - r;
    enter(S, i, cx, b.y + b.h / 2, () => {
      ctx.save(); ctx.beginPath(); ctx.arc(cx, cy, Math.max(0.1, r), 0, Math.PI * 2); ctx.fillStyle = ball(S, cx, cy, r, vals[i] === mx ? c.accent : v.id === 'editorial' ? c.accent2 : c.line); ctx.fill(); ctx.clip();
      if (pic(S, i)) S.picture(ctx, it, { x: cx - r, y: cy - r, w: 2 * r, h: 2 * r }); ctx.restore();
      ctx.beginPath(); ctx.arc(cx, cy, Math.max(0.1, r), 0, Math.PI * 2); ctx.strokeStyle = v.id === 'cinema' ? c.accent : c.ink; ctx.lineWidth = v.stroke.line * U; if (v.id !== 'cinema' || pic(S, i)) ctx.stroke();
      const f = text(S, S.values[i] == null ? '–' : fmtFigure(vals[i] * S.app(i), S.d.unit, vals[i]), cx, b.y + b.h - foot + 12 * U, v.type.name, { font: 'figure', align: 'center', lines: 1, max: b.w });
      text(S, it.label, cx, b.y + b.h - foot + 16 * U + f.h, v.type.body, { align: 'center', max: b.w, lines: 2, weight: 700 });
    });
  });
};

/* --------------------------------------------------------------- quote */

function quoteWords(S: Scene, b: Box, size: number, align: 'left' | 'center', on?: string, color?: string) {
  const { ctx, U, v } = S, it = S.d.items[0], str = v.upper ? it.label.toLocaleUpperCase('fr') : it.label, words = str.split(/\s+/).filter(Boolean);
  let px = size * U; const lead = v.id === 'editorial' ? 1.16 : 1.2;
  const o = { font: 'title' as const, italic: v.id === 'cinema' || v.id === 'documentaire', weight: v.id === 'documentaire' ? 500 : undefined };
  let lines: string[][] = [];
  for (;;) {
    ctx.font = fontOf(S, px, o); lines = [[]];
    for (const w of words) { const cur = lines[lines.length - 1]; if (cur.length && ctx.measureText([...cur, w].join(' ')).width > b.w) lines.push([w]); else cur.push(w); }
    if ((lines.length * px * lead <= b.h && words.every((w) => ctx.measureText(w).width <= b.w)) || px < 30 * U) break;
    px *= 0.94;
  }
  const h = lines.length * px * lead, per = Math.min(0.24, (S.dur * 0.55) / Math.max(1, words.length)), sp = ctx.measureText(' ').width;
  S.log?.push({ text: str, size: px / U, min: 30, ratio: 21, box: { x: b.x, y: b.y, w: b.w, h }, cut: h > b.h * 1.02 });
  ctx.save(); ctx.textAlign = 'left'; ctx.textBaseline = 'middle'; ctx.fillStyle = color ?? v.color.ink; void on;
  let k = 0;
  lines.forEach((l, li) => {
    const lw = ctx.measureText(l.join(' ')).width; let x = align === 'center' ? b.x + (b.w - lw) / 2 : b.x;
    for (const w of l) {
      const e = v.motion.ease(clamp((S.local - 0.2 - k * per) / 0.35, 0, 1));
      ctx.globalAlpha = clamp(e, 0, 1); ctx.fillText(w, x, b.y + px * lead * (li + 0.5) + (1 - e) * 16 * U);
      x += ctx.measureText(w).width + sp; k++;
    }
  });
  ctx.restore();
  return { h, end: 0.2 + words.length * per + 0.2 };
}
const sign = (S: Scene, x: number, y: number, max: number, at: number, align: 'left' | 'center', color?: string, on?: string) => {
  const s = best(S, 0).sub; if (!s) return;
  S.ctx.save(); S.ctx.globalAlpha = clamp((S.local - at) / 0.4, 0, 1);
  text(S, s, x, y, S.v.type.body, { align, max, lines: 2, color: color ?? S.v.color.muted, on, weight: 700 }); S.ctx.restore();
};
const plain: Draw = (S, A) => {
  const { ctx, U, v } = S, centre = v.id === 'cinema', drop = S.d.title ? 130 * U : 0, b: Box = { x: A.x + (centre ? 0 : 40 * U), y: A.y + 130 * U + drop, w: A.w - (centre ? 0 : 40 * U), h: A.h - 260 * U - drop };
  // the quotation mark, large: the only ornament
  ctx.save(); ctx.globalAlpha = clamp(S.local / 0.5, 0, 1); ctx.font = `${v.weight.title} ${300 * U}px ${v.font.title}`; ctx.textBaseline = 'top'; ctx.textAlign = centre ? 'center' : 'left'; ctx.fillStyle = v.color.accent; ctx.fillText('«', centre ? A.x + A.w / 2 : A.x, A.y - 150 * U + drop); ctx.restore();
  const q = quoteWords(S, b, 104, centre ? 'center' : 'left');
  sign(S, centre ? A.x + A.w / 2 : b.x, b.y + q.h + 34 * U, b.w, q.end, centre ? 'center' : 'left', v.id === 'editorial' ? v.color.ink : undefined);
};
const portrait: Draw = (S) => {
  const { ctx, W, H, U, v, vertical } = S, c = v.color, A = S.area;
  if (!pic(S, 0)) return plain(S, A);
  const b: Box = vertical ? { x: 0, y: 0, w: W, h: H * 0.58 } : { x: 0, y: 0, w: W * 0.5, h: H }, z = 1 + 0.08 * (S.local / S.dur), panel = v.id === 'cinema' ? c.bg : v.id === 'editorial' ? c.ink : c.surface, ink = v.id === 'editorial' ? '#ffffff' : c.ink;
  S.picture(ctx, best(S, 0), b, z);
  const e = v.motion.ease(clamp(S.local / 0.7, 0, 1));
  ctx.save();
  if (v.id === 'cinema') { const g = vertical ? ctx.createLinearGradient(0, H * 0.25, 0, H * 0.58) : ctx.createLinearGradient(W * 0.25, 0, W * 0.5, 0); g.addColorStop(0, alpha(panel, 0)); g.addColorStop(1, panel); ctx.fillStyle = g; ctx.fillRect(0, 0, vertical ? W : W * 0.501, vertical ? H * 0.5805 : H); }
  ctx.fillStyle = panel; ctx.beginPath(); const s = v.id === 'editorial' ? 60 * U : 0;
  if (vertical) { const y = H * 0.58 + (1 - e) * 200 * U; ctx.moveTo(0, y + s); ctx.lineTo(W, y - s); ctx.lineTo(W, H); ctx.lineTo(0, H); } else { ctx.moveTo(W * 0.5 + s, 0); ctx.lineTo(W, 0); ctx.lineTo(W, H); ctx.lineTo(W * 0.5 - s, H); }
  ctx.fill(); ctx.restore();
  const q: Box = vertical ? { x: A.x, y: H * 0.61, w: A.w, h: Math.min(H * 0.26, H * 0.89 - H * 0.61) } : { x: W * 0.56, y: H * 0.18, w: W * 0.38, h: H * 0.56 };
  const r = quoteWords(S, q, 84, 'left', panel, ink);
  sign(S, q.x, q.y + r.h + 20 * U, q.w, r.end, 'left', v.id === 'editorial' ? c.accent : c.muted, panel);
};

/* ---------------------------------------------------------------- maps */

/** a pin and its name, on whichever side keeps it inside the frame */
function pin(S: Scene, i: number, x: number, y: number, a: number, name = true) {
  if (a <= 0) return;
  const { ctx, U, v } = S, c = v.color, it = best(S, i), r = 17 * U, pulse = (S.local * 0.7 + i * 0.3) % 1;
  ctx.save(); ctx.globalAlpha *= clamp(a, 0, 1) * lerp(0.35, 1, S.focus[i]);
  if (v.id === 'cinema' || v.id === 'science') { ctx.strokeStyle = alpha(c.accent, 0.8 * (1 - pulse)); ctx.lineWidth = v.stroke.line * U; ctx.beginPath(); ctx.arc(x, y, r + pulse * 46 * U, 0, Math.PI * 2); ctx.stroke(); }
  const y1 = y - (1 - clamp(a, 0, 1)) * 60 * U;
  ctx.fillStyle = c.accent; ctx.strokeStyle = v.id === 'editorial' ? c.ink : c.surface; ctx.lineWidth = v.stroke.line * U; ctx.beginPath(); ctx.arc(x, y1, r, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
  if (name) {
    const max = Math.min(420 * U, S.W * 0.42), m = measure(S, it.label, v.type.name * 0.85, { font: 'title', max, lines: 2 }), sub = it.sub ? measure(S, it.sub, v.type.note, { max, lines: 1 }) : { w: 0, h: 0 }, w = Math.max(m.w, sub.w) + 34 * U, h = m.h + sub.h + 20 * U;
    const right = x + r + 14 * U + w < S.area.x + S.area.w + 20 * U, bx = right ? x + r + 14 * U : Math.max(12 * U, x - r - 14 * U - w), by = y1 - h / 2, plate = v.id === 'editorial' ? c.accent : v.id === 'cinema' ? '#0b0d12' : c.surface, ink = v.id === 'editorial' ? c.onAccent : v.id === 'cinema' ? '#f3efe6' : c.ink;
    ctx.fillStyle = v.id === 'cinema' ? alpha(plate, 0.82) : plate; ctx.fillRect(bx, by, w, h);
    if (v.id !== 'cinema') { ctx.strokeStyle = c.ink; ctx.lineWidth = v.stroke.hair * U; ctx.strokeRect(bx, by, w, h); }
    text(S, it.label, bx + 17 * U, by + 10 * U, v.type.name * 0.85, { font: 'title', max, lines: 2, color: ink, on: plate });
    if (it.sub) text(S, it.sub, bx + 17 * U, by + 10 * U + m.h, v.type.note, { max, lines: 1, color: ink, on: plate });
  }
  ctx.restore();
}
const mapXY = (S: Scene) => { const n = S.d.items.length; return S.d.items.map((it, i): [number, number] => [it.x ?? 0.2 + (0.6 * (i + 0.5)) / n, it.y ?? 0.3 + (0.4 * (i + 0.5)) / n]); };

const plateMap = (travel: boolean): Draw => (S) => {
  const { ctx, W, H, U, v } = S, c = v.color, n = S.d.items.length, m = S.d.map, pts = mapXY(S), T = turn(S, 0.9);
  const asp = m ? m.rect.w / m.rect.h : W / H, cover = Math.max(W, H * asp) / W; // the map covers the frame…
  // …unless that would leave a place outside: then it is shown as large as all the places allow
  const ys = pts.map((q) => q[1]), xs = pts.map((q) => q[0]), top = S.area.y + (S.d.title.trim() ? measure(S, S.d.title.trim(), v.type.title, { font: 'title', lines: 2 }).h + v.space.l * U : 0) + 60 * U, low = H - 90 * U, sy = ys.length ? Math.max(...ys) - Math.min(...ys) : 0, sx = xs.length ? Math.max(...xs) - Math.min(...xs) : 0;
  const base = Math.min(cover, sy > 0 ? ((low - top) * asp) / (sy * W) : cover, sx > 0 ? 0.72 / sx : cover), tight = base < cover * 0.999;
  const Z = travel && n ? base * lerp(1, 1.7, sm((S.local - 0.5) / 1) * (1 - sm((S.local - S.dur + 1.5) / 1))) : base * lerp(1, 1.06, S.local / S.dur);
  const from = pts[Math.max(0, T.i - 1)] ?? [0.5, 0.5], to = pts[T.i] ?? [0.5, 0.5], q = sm(T.since / 0.9), z01 = travel ? clamp((Z / base - 1) / 0.7, 0, 1) : 0;
  let cx = lerp(0.5, lerp(T.i ? from[0] : to[0], to[0], q), z01), cy = lerp(0.5, lerp(T.i ? from[1] : to[1], to[1], q), z01);
  const mw = W * Z, mh = mw / asp, my = lerp((top + low) / 2, H / 2, z01), my0 = ys.length ? (Math.max(...ys) + Math.min(...ys)) / 2 : 0.5;
  if (tight || (ys.length > 0 && H / 2 + (Math.min(...ys) - 0.5) * mh < top)) cy = lerp(my0, cy, z01);
  cx = mw > W ? clamp(cx, W / 2 / mw, 1 - W / 2 / mw) : 0.5; if (mh > H) cy = clamp(cy, my / mh, 1 - (H - my) / mh);
  const X = (x: number) => W / 2 + (x - cx) * mw, Y = (y: number) => my + (y - cy) * mh;
  if (m) S.picture(ctx, { id: 'map', label: '', pageId: m.pageId, rect: m.rect }, { x: X(0), y: Y(0), w: mw, h: mh });
  else { ctx.strokeStyle = alpha(c.line, 0.4); ctx.lineWidth = v.stroke.hair * U; for (let i = 0; i <= 12; i++) { ctx.beginPath(); ctx.moveTo(X(i / 12), Y(0)); ctx.lineTo(X(i / 12), Y(1)); ctx.moveTo(X(0), Y(i / 12)); ctx.lineTo(X(1), Y(i / 12)); ctx.stroke(); } }
  ctx.fillStyle = v.id === 'cinema' ? 'rgba(6,7,10,0.38)' : alpha(c.bg, 0.12); ctx.fillRect(0, 0, W, H);
  const on = (i: number) => (S.local < T.starts[i] ? 0 : clamp((S.local - T.starts[i]) / 0.8, 0, 1));
  for (let i = 1; i < n; i++) link(S, [X(pts[i - 1][0]), Y(pts[i - 1][1])], [X(pts[i][0]), Y(pts[i][1])], sm(on(i)), { arrow: true, bend: 0.14, color: v.id === 'editorial' ? c.bg2 : c.accent });
  const wide = !travel || S.local > S.dur - 1.2;
  pts.forEach(([x, y], i) => pin(S, i, X(x), Y(y), v.motion.ease(clamp((on(i) - 0.35) / 0.65, 0, 1)), wide || i === T.i));
};

const world = (globe: boolean): Draw => (S, A0) => {
  const G = geoNow(); if (!G) return;
  const { ctx, W, H, U, v } = S, c = v.color, its = S.d.items.map((it, i) => ({ it, i })).filter(({ it }) => it.lat != null && it.lon != null), pts = its.map(({ it }) => [it.lon!, it.lat!] as [number, number]), n = pts.length;
  const T = n ? turn({ ...S, d: { ...S.d, items: its.map((x) => x.it) } } as Scene, 0.7) : { i: 0, since: 0, starts: [0] }, A = globe ? A0 : A0;
  if (globe && v.id === 'cinema' && filmGlobe(S, A, T, its)) return;
  const film = !globe && v.id === 'cinema' ? filmMap(S, A, pts, T) : null;
  let proj;
  if (film) proj = film;
  else if (globe) {
    // the Earth turns to each place along the great circle, then stays on it
    const a = pts[Math.max(0, T.i - 1)] ?? [2, 25], b = pts[T.i] ?? [2, 25], at = G.d3.geoInterpolate(T.i ? a : [b[0] - 55, b[1] * 0.4], b)(sm(T.since / 1.5)), drift = n > 1 ? 0 : S.local * 1.5;
    const R = Math.min(A.w * 0.56, A.h * 0.5);
    proj = G.d3.geoOrthographic().rotate([-at[0] - drift, -at[1] * 0.75]).scale(R).translate([A.x + A.w / 2, A.y + A.h / 2]).clipAngle(90).precision(0.4);
    const cx = A.x + A.w / 2, cy = A.y + A.h / 2;
    if (v.id === 'cinema') { const g = ctx.createRadialGradient(cx, cy, R * 0.96, cx, cy, R * 1.25); g.addColorStop(0, alpha(c.accent2, 0.5)); g.addColorStop(1, alpha(c.accent2, 0)); ctx.fillStyle = g; ctx.beginPath(); ctx.arc(cx, cy, R * 1.25, 0, Math.PI * 2); ctx.fill(); }
    if (v.id === 'editorial') { ctx.fillStyle = c.ink; ctx.beginPath(); ctx.arc(cx + 18 * U, cy + 18 * U, R, 0, Math.PI * 2); ctx.fill(); }
  } else if (pts.length > 1) {
    // framed on the places, never closer than a continent
    const lons = pts.map((p) => p[0]), lats = pts.map((p) => p[1]), mid: [number, number] = [(Math.min(...lons) + Math.max(...lons)) / 2, (Math.min(...lats) + Math.max(...lats)) / 2];
    const span = Math.max(50, (Math.max(...lons) - Math.min(...lons)) * 1.5, (Math.max(...lats) - Math.min(...lats)) * 1.6 * (A.w / A.h));
    proj = G.d3.geoNaturalEarth1().rotate([-mid[0], 0]).center([0, mid[1]]).scale((W * 0.92) / ((span * Math.PI) / 180) * lerp(0.82, 1, sm(S.local / 2.5))).translate([A.x + A.w / 2, A.y + A.h / 2]).precision(0.3);
  } else proj = G.d3.geoNaturalEarth1().center(pts[0] ? [0, pts[0][1] * 0.6] : [0, 10]).rotate([-(pts[0]?.[0] ?? 0), 0]).scale(W * 0.3 * lerp(0.9, 1.05, sm(S.local / S.dur))).translate([A.x + A.w / 2, A.y + A.h / 2]).precision(0.3);
  const path = G.d3.geoPath(proj, ctx), sea = v.id === 'cinema' ? '#0d1a26' : v.id === 'documentaire' ? mix(c.bg, c.accent2, 0.22) : v.id === 'science' ? '#dfe9f1' : c.accent2, land = v.id === 'cinema' ? '#5a6672' : v.id === 'documentaire' ? c.surface : v.id === 'science' ? '#ffffff' : c.bg;
  ctx.save(); if (!globe) { ctx.beginPath(); ctx.rect(0, 0, W, H); ctx.clip(); }
  if (!film) {
    ctx.beginPath(); path({ type: 'Sphere' }); ctx.fillStyle = sea; ctx.fill();
    ctx.beginPath(); path(G.d3.geoGraticule10()); ctx.strokeStyle = alpha(v.id === 'editorial' ? '#ffffff' : c.line, 0.28); ctx.lineWidth = v.stroke.hair * U; ctx.stroke();
    ctx.beginPath(); path(G.land); ctx.fillStyle = land; ctx.fill(); ctx.strokeStyle = v.id === 'cinema' ? alpha(c.ink, 0.35) : c.ink; ctx.lineWidth = v.stroke.hair * (v.id === 'editorial' ? 1.4 : 1) * U; ctx.stroke();
    ctx.beginPath(); path(G.borders); ctx.strokeStyle = alpha(v.id === 'cinema' ? c.ink : c.line, 0.3); ctx.lineWidth = v.stroke.hair * 0.8 * U; ctx.stroke();
  }
  // the country named by a place lights up when its turn comes
  its.forEach(({ it }, k) => { if (S.local < T.starts[k]) return; const co = G.countries.find((x) => G.d3.geoContains(x.shape as Parameters<typeof G.d3.geoContains>[0], [it.lon!, it.lat!])); if (co) { ctx.beginPath(); path(co.shape); ctx.fillStyle = alpha(c.accent, (film ? 0.24 : 0.55) * clamp((S.local - T.starts[k]) / 0.6, 0, 1)); ctx.fill(); if (film) { ctx.save(); ctx.globalAlpha *= clamp((S.local - T.starts[k]) / 0.6, 0, 1); ctx.shadowColor = c.accent; ctx.shadowBlur = 24 * U; ctx.strokeStyle = mix(c.accent, '#ffffff', 0.35); ctx.lineWidth = 2.6 * U; ctx.lineJoin = 'round'; ctx.stroke(); ctx.restore(); } } });
  if (globe) { ctx.beginPath(); path({ type: 'Sphere' }); if (v.id === 'cinema') { const t = proj.translate(), R = proj.scale(), g = ctx.createRadialGradient(t[0] - R * 0.4, t[1] - R * 0.45, R * 0.2, t[0], t[1], R); g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(0.7, 'rgba(0,0,0,0.25)'); g.addColorStop(1, 'rgba(0,0,0,0.8)'); ctx.fillStyle = g; ctx.fill(); } ctx.strokeStyle = v.id === 'cinema' ? alpha(c.accent2, 0.8) : c.ink; ctx.lineWidth = v.stroke.line * U; ctx.stroke(); }
  ctx.restore();
  // routes follow the great circle, as a plane does
  for (let k = 1; k < n; k++) {
    const p = sm((S.local - T.starts[k]) / 1.4); if (p <= 0) continue;
    const it = G.d3.geoInterpolate(pts[k - 1], pts[k]), co = Array.from({ length: 41 }, (_, q) => it((q / 40) * p));
    for (const [w, col] of (v.id === 'cinema' ? [[5, alpha(c.accent, 0.2)], [1.4, c.accent]] : v.id === 'editorial' ? [[2.2, c.surface], [1.2, c.bg2]] : [[1.2, c.accent]]) as [number, string][]) { ctx.beginPath(); path({ type: 'LineString', coordinates: co }); ctx.strokeStyle = col; ctx.lineWidth = v.stroke.bold * w * U; ctx.stroke(); }
  }
  its.forEach(({ i }, k) => {
    const p = proj(pts[k]), vis = !globe || G.d3.geoDistance(pts[k], proj.invert!([A.x + A.w / 2, A.y + A.h / 2])!) < 1.35;
    if (p && vis) pin(S, i, p[0], p[1], v.motion.ease(clamp((S.local - T.starts[k] - (globe ? 0.9 : 0.5) * (k ? 1 : 0.4)) / 0.5, 0, 1)), !globe || k === T.i);
  });
};

/* ---------------------------------------------------------------- tree */

export function levels(d: Diagram): { depth: number[]; parent: number[] } {
  const n = d.items.length, parent = Array<number>(n).fill(-1);
  linksOf(d).forEach((l) => { if (parent[l.b] < 0 && l.b !== 0) parent[l.b] = l.a; });
  const depth = d.items.map((_, i) => { let k = 0, j = i; while (parent[j] >= 0 && k < n) { j = parent[j]; k++; } return k < n ? k : 0; });
  return { depth, parent };
}
const generations: Draw = (S, A) => {
  const { U, v } = S, { depth, parent } = levels(S.d), D = Math.max(...depth) + 1, rh = A.h / D;
  // children sit under their parent: order each row by the place of the parent
  const place: number[] = [], rows = Array.from({ length: D }, (_, k) => S.d.items.map((_, i) => i).filter((i) => depth[i] === k));
  rows.forEach((r, k) => { r.sort((a, b) => (k ? place[parent[a]] - place[parent[b]] : 0) || a - b); r.forEach((i, q) => { place[i] = (q + 0.5) / r.length; }); });
  const most = Math.max(...rows.map((r) => r.length)), cw = Math.min((A.w - 18 * U * (most - 1)) / most, 400 * U), ch = rh - 70 * U;
  const at = (i: number): Box => ({ x: A.x + A.w * place[i] - cw / 2, y: A.y + rh * depth[i], w: cw, h: ch });
  S.d.items.forEach((_, i) => {
    if (parent[i] < 0) return;
    const p = at(parent[i]), q = at(i), l = S.d.links.find((x) => x.a === parent[i] && x.b === i), k = v.motion.ease(clamp(S.raw(i) * 1.4, 0, 1)), x0 = p.x + cw / 2, y0 = p.y + ch + 8 * U, x1 = q.x + cw / 2, y1 = q.y - 6 * U, m = (y0 + y1) / 2;
    const o = { kind: l?.kind ?? ('famille' as LinkKind), status: l?.status, bend: 0 };
    if (Math.abs(x1 - x0) < 4 * U) link(S, [x0, y0], [x1, y1], k, o);
    else { link(S, [x0, y0], [x0, m], clamp(k * 3, 0, 1), o); link(S, [x0, m], [x1, m], clamp(k * 3 - 1, 0, 1), o); link(S, [x1, m], [x1, y1], clamp(k * 3 - 2, 0, 1), o); }
  });
  S.d.items.forEach((_, i) => card(S, i, at(i), { size: v.type.name * 0.72, sub: rh > 330 * U }));
};
const branches: Draw = (S, A) => {
  const { U, v } = S, { depth, parent } = levels(S.d), order: number[] = [], walk = (i: number) => { order.push(i); S.d.items.forEach((_, j) => { if (parent[j] === i) walk(j); }); };
  S.d.items.forEach((_, i) => { if (parent[i] < 0) walk(i); });
  const n = order.length, rh = Math.min(A.h / n, 200 * U), ind = Math.min(96 * U, (A.w * 0.4) / Math.max(1, Math.max(...depth))), r = rh * 0.34, y = (i: number) => A.y + rh * (order.indexOf(i) + 0.5), x = (i: number) => A.x + depth[i] * ind + r;
  S.d.items.forEach((_, i) => { if (parent[i] < 0) return; const p = parent[i], k = v.motion.ease(S.raw(i)), l = S.d.links.find((q) => q.a === p && q.b === i), o = { kind: l?.kind ?? ('famille' as LinkKind), status: l?.status, bend: 0 }; link(S, [x(p), y(p) + r], [x(p), y(i)], clamp(k * 2, 0, 1), o); link(S, [x(p), y(i)], [x(i) - r, y(i)], clamp(k * 2 - 1, 0, 1), o); });
  S.d.items.forEach((it, i) => { node(S, i, x(i), y(i), r); const tx = x(i) + r + 24 * U, tw = A.x + A.w - tx, h = labelHeight(S, it, tw, { size: v.type.name * 0.9, lines: 1 }); enter(S, i, tx, y(i), () => { label(S, it, tx, y(i) - h / 2, tw, { size: v.type.name * 0.9, lines: 1 }); }, [1, 0]); });
};

/* ------------------------------------------------------------- process */

const steps: Draw = (S, A) => {
  const { U, v, vertical } = S, n = S.d.items.length, g = 64 * U;
  S.d.items.forEach((it, i) => {
    const b: Box = vertical ? { x: A.x, y: A.y + i * ((A.h + g) / n), w: A.w, h: (A.h + g) / n - g } : { x: A.x + i * ((A.w + g) / n), y: A.y + A.h * 0.12, w: (A.w + g) / n - g, h: A.h * 0.76 };
    if (i) { const p = v.motion.ease(S.raw(i, 0.35)); if (vertical) link(S, [A.x + A.w / 2, b.y - g + 6 * U], [A.x + A.w / 2, b.y - 10 * U], p, { arrow: true, color: v.id === 'editorial' ? v.color.ink : v.color.accent }); else link(S, [b.x - g + 6 * U, b.y + b.h / 2], [b.x - 10 * U, b.y + b.h / 2], p, { arrow: true, color: v.id === 'editorial' ? v.color.ink : v.color.accent }); }
    if (!vertical) return card(S, i, b, { dir: [1, 0] });
    enter(S, i, b.x + b.w / 2, b.y + b.h / 2, () => {
      const c = v.color, ed = v.id === 'editorial', iw = pic(S, i) ? Math.min(b.w * 0.42, b.h * 1.3) : 0, x = b.x + (iw ? iw + 30 * U : 30 * U), w = b.x + b.w - x - 24 * U;
      S.ctx.fillStyle = v.id === 'cinema' ? alpha(c.surface, 0.85) : c.surface; S.ctx.fillRect(b.x, b.y, b.w, b.h); S.ctx.strokeStyle = v.id === 'cinema' ? c.line : c.ink; S.ctx.lineWidth = (ed ? v.stroke.line : v.stroke.hair) * U; S.ctx.strokeRect(b.x, b.y, b.w, b.h);
      if (iw) frame(S, it, { x: b.x + 14 * U, y: b.y + 14 * U, w: iw - 14 * U, h: b.h - 28 * U }, i);
      const nh = v.type.name * 1.1 * U, h = labelHeight(S, it, w, { lines: 2 }), y = b.y + (b.h - nh - h - 8 * U) / 2;
      text(S, String(i + 1), x, y, v.type.name, { font: 'figure', lines: 1, color: ed ? c.bg2 : c.accent, on: c.surface });
      label(S, it, x, y + nh + 8 * U, w, { plate: false });
    });
  });
};
const cycle: Draw = (S, A) => {
  const { U, v } = S, n = S.d.items.length, r = Math.min(A.w, A.h) * Math.min(0.15, 0.6 / n), foot = 100 * U, cx = A.x + A.w / 2, cy = A.y + A.h / 2, R = Math.min(A.w, A.h - 2 * foot) / 2 - r, at = (i: number): [number, number] => { const a = -Math.PI / 2 + (i / n) * Math.PI * 2; return [cx + Math.cos(a) * R, cy + Math.sin(a) * Math.min(R * 1.25, A.h / 2 - foot - r)]; };
  S.d.items.forEach((_, i) => { const j = (i + 1) % n, a = at(i), b = at(j), len = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, q = (r + 16 * U) / len, p = v.motion.ease(clamp((S.local - 0.25 - (i + 1) * Math.min(0.45, (S.dur * 0.5) / n)) / 0.6, 0, 1)); link(S, [lerp(a[0], b[0], q), lerp(a[1], b[1], q)], [lerp(b[0], a[0], q), lerp(b[1], a[1], q)], p, { arrow: true, bend: -0.16, color: v.id === 'editorial' ? v.color.ink : v.color.accent }); });
  S.d.items.forEach((it, i) => { const [x, y] = at(i); node(S, i, x, y, r); const m = 2 * r + 110 * U, size = v.type.name * 0.78; enter(S, i, x, y, () => { label(S, it, x, y < cy - r ? y - r - 12 * U - labelHeight(S, it, m, { size }) : y + r + 12 * U, m, { align: 'center', size }); }); });
};

/* --------------------------------------------------------------- curve */

/** round graduations that hold the values */
export function ticks(lo: number, hi: number, n = 4): number[] {
  if (hi <= lo) hi = lo + 1;
  const raw = (hi - lo) / n, p = 10 ** Math.floor(Math.log10(raw)), st = [1, 2, 2.5, 5, 10].map((k) => k * p).find((k) => k >= raw)!;
  const out: number[] = []; for (let x = Math.floor(lo / st) * st; x <= hi + st * 0.999; x += st) out.push(+x.toFixed(10));
  return out;
}
const curve = (area: boolean): Draw => (S, A) => {
  const { ctx, U, v } = S, c = v.color, n = S.d.items.length, known = S.values.map((x, i) => [x, i] as const).filter((q): q is readonly [number, number] => q[0] != null);
  if (known.length < 2) return;
  const vs = known.map((q) => q[0]), lo = area ? Math.min(0, ...vs) : Math.min(...vs), tk = ticks(lo, Math.max(...vs)), y0 = tk[0], y1 = tk[tk.length - 1];
  const gw = Math.max(...tk.map((t) => measure(S, fmtFigure(t, S.d.unit), v.type.note, { font: 'figure', lines: 1 }).w)) + 18 * U, P: Box = { x: A.x + gw, y: A.y + 50 * U, w: A.w - gw - 20 * U, h: Math.min(A.h - 160 * U, A.w * 1.1) };
  const X = (i: number) => P.x + (P.w * i) / Math.max(1, n - 1), Y = (q: number) => P.y + P.h * (1 - (q - y0) / (y1 - y0));
  ctx.save(); ctx.globalAlpha = clamp(S.local / 0.5, 0, 1);
  tk.forEach((t) => { ctx.fillStyle = alpha(c.line, t === tk[0] ? 1 : 0.45); ctx.fillRect(P.x, Y(t), P.w, (t === tk[0] ? v.stroke.line : v.stroke.hair) * U); text(S, fmtFigure(t, S.d.unit), P.x - 14 * U, Y(t), v.type.note, { font: 'figure', align: 'right', baseline: 'middle', lines: 1, max: gw, color: c.muted }); });
  ctx.restore();
  // the line is drawn from the first point to the last; straight between the points: nothing is invented between two measures
  const u = sm((S.local - 0.4) / Math.max(1.2, S.dur * 0.45)) * (n - 1), pts: [number, number][] = [];
  for (let k = 0; k < known.length; k++) { const [q, i] = known[k]; if (i <= u) pts.push([X(i), Y(q)]); else { const [pv, pi] = known[k - 1] ?? known[0]; if (k && pi < u) { const f = (u - pi) / (i - pi); pts.push([X(u), Y(pv + (q - pv) * f)]); } break; } }
  if (pts.length > 1) {
    const col = v.id === 'editorial' ? c.bg2 : c.accent;
    if (area) { ctx.beginPath(); pts.forEach(([x, y], k) => ctx[k ? 'lineTo' : 'moveTo'](x, y)); ctx.lineTo(pts[pts.length - 1][0], Y(y0)); ctx.lineTo(pts[0][0], Y(y0)); const g = ctx.createLinearGradient(0, P.y, 0, P.y + P.h); g.addColorStop(0, alpha(col, 0.55)); g.addColorStop(1, alpha(col, 0.08)); ctx.fillStyle = g; ctx.fill(); }
    for (const [w, k] of (v.id === 'cinema' ? [[4, alpha(col, 0.2)], [1.2, col]] : v.id === 'editorial' ? [[2, c.ink], [1.1, col]] : [[1.2, col]]) as [number, string][]) { ctx.beginPath(); pts.forEach(([x, y], q) => ctx[q ? 'lineTo' : 'moveTo'](x, y)); ctx.strokeStyle = k; ctx.lineWidth = v.stroke.bold * w * U; ctx.lineJoin = 'round'; ctx.stroke(); }
  }
  const every = Math.ceil(n / (S.vertical ? 5 : 9)), hi = known.reduce((a, b) => (b[0] > a[0] ? b : a));
  known.forEach(([q, i]) => {
    const on = clamp((u - i) * 3 + 0.4, 0, 1); if (on <= 0 && i) return;
    ctx.save(); ctx.globalAlpha *= on * lerp(0.35, 1, S.focus[i]); ctx.fillStyle = v.id === 'editorial' ? c.surface : c.bg; ctx.strokeStyle = v.id === 'editorial' ? c.ink : c.accent; ctx.lineWidth = v.stroke.line * U; ctx.beginPath(); ctx.arc(X(i), Y(q), 11 * U, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    // only the peak and the last value are written: the others are read on the axis
    if (i === hi[1] || i === known[known.length - 1][1] || (S.focus[i] > 0.9 && S.focus.some((f) => f < 0.5))) text(S, fmtFigure(q, S.d.unit), clamp(X(i), P.x + 60 * U, P.x + P.w - 40 * U), i && i !== hi[1] && (S.values[i - 1] ?? q) > q && Y(q) + 90 * U < P.y + P.h ? Y(q) + 18 * U : Y(q) - 24 * U - v.type.name * U, v.type.name * 0.9, { font: 'figure', align: 'center', lines: 1, max: 300 * U });
    ctx.restore();
  });
  S.d.items.forEach((it, i) => { if (i % every && i !== n - 1) return; if (i !== n - 1 && n - 1 - i < every * 0.6) return; ctx.save(); ctx.globalAlpha *= clamp(S.local / 0.5, 0, 1); text(S, it.label, clamp(X(i), P.x, P.x + P.w - 10 * U), P.y + P.h + 20 * U, v.type.note, { align: i === 0 ? 'left' : i === n - 1 ? 'right' : 'center', lines: 2, max: (P.w / Math.max(1, (n - 1) / every)) * 0.95 }); ctx.restore(); });
};

/* --------------------------------------------------------------- stars */

/** a planet drawn by code from its name: bands, craters or continents, one light, sometimes a ring */
export function planet(S: Scene, name: string, x: number, y: number, r: number, spin = 0) {
  if (r < 0.5) return;
  if (S.v.id === 'cinema' && filmPlanet(S, name, x, y, r, spin)) return;
  const { ctx, U, v } = S, rnd = rng(hashSeed(name || 'x')), c = v.color, hue = Math.floor(rnd() * 360), type = Math.floor(rnd() * 3), ringed = rnd() > 0.72, flat = v.id === 'editorial' || v.id === 'science';
  const base = v.id === 'editorial' ? [c.accent, c.accent2, c.bg2, c.good][Math.floor(rnd() * 4)] : v.id === 'science' ? c.surface : v.id === 'documentaire' ? mix(c.surface, `#${['8d6b45', '56707a', '7d4a3a'][type]}`, 0.6) : `hsl(${hue} 34% 46%)`, dark = v.id === 'science' ? c.line : flat ? c.ink : v.id === 'documentaire' ? '#5a4630' : `hsl(${hue} 40% 24%)`;
  const ringPath = (from: number, to: number) => { ctx.beginPath(); ctx.ellipse(x, y, r * 1.75, r * 0.45, -0.35, from, to); };
  ctx.save(); ctx.strokeStyle = flat ? c.ink : alpha(c.accent, 0.75); ctx.lineWidth = Math.max(1, r * 0.09);
  if (ringed) { ringPath(Math.PI, Math.PI * 2); ctx.stroke(); }
  ctx.save(); ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.clip(); ctx.fillStyle = base; ctx.fillRect(x - r, y - r, 2 * r, 2 * r);
  ctx.fillStyle = dark; ctx.globalAlpha *= flat ? 0.35 : 0.5;
  if (type === 0) for (let k = 0; k < 6; k++) { const yy = y - r + ((k + 0.3 + rnd() * 0.4) / 6) * 2 * r; ctx.beginPath(); ctx.ellipse(x, yy, r * 1.1, r * (0.03 + rnd() * 0.09), -0.12, 0, Math.PI * 2); ctx.fill(); }
  else for (let k = 0; k < 9; k++) { const a = rnd() * 2, q = ((a + spin * 0.12) % 2) * 2 * r - 2 * r + r * 0.3, yy = y + (rnd() - 0.5) * 1.7 * r, s = r * (type === 1 ? 0.07 + rnd() * 0.16 : 0.2 + rnd() * 0.3); ctx.beginPath(); ctx.ellipse(x + q + r * 0.7, yy, s, s * (type === 1 ? 0.9 : 0.55), rnd(), 0, Math.PI * 2); ctx.fill(); }
  ctx.restore();
  if (v.id !== 'science') { // night side
    ctx.save(); ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.clip();
    if (flat) { ctx.fillStyle = alpha(c.ink, 0.45); ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.arc(x - r * 0.42, y - r * 0.3, r * 1.12, 0, Math.PI * 2, true); ctx.fill(); }
    else { const g = ctx.createRadialGradient(x - r * 0.5, y - r * 0.5, r * 0.15, x - r * 0.1, y - r * 0.1, r * 1.25); g.addColorStop(0, 'rgba(255,255,255,0.28)'); g.addColorStop(0.35, 'rgba(0,0,0,0)'); g.addColorStop(1, 'rgba(0,0,0,0.88)'); ctx.fillStyle = g; ctx.fillRect(x - r, y - r, 2 * r, 2 * r); }
    ctx.restore();
  }
  if (flat) { ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.strokeStyle = c.ink; ctx.lineWidth = v.stroke.line * U * Math.min(1, r / (40 * U)); ctx.stroke(); }
  if (ringed) { ctx.strokeStyle = flat ? c.ink : alpha(c.accent, 0.85); ctx.lineWidth = Math.max(1, r * 0.09); ringPath(0, Math.PI); ctx.stroke(); }
  ctx.restore();
}
function sky(S: Scene) {
  if (S.v.id === 'cinema' && filmSky(S)) return;
  const { ctx, W, H, U, v, local } = S, r = rng(hashSeed(S.d.title + 'sky')), c = v.color;
  if (v.id === 'cinema' || v.id === 'editorial') for (let i = 0; i < 220; i++) { const z = r(), x = r() * W, y = r() * H; ctx.fillStyle = v.id === 'cinema' ? alpha(c.ink, (0.15 + 0.75 * z * z) * (0.75 + 0.25 * Math.sin(local * (1 + r() * 2) + i))) : alpha(c.ink, 0.35); ctx.beginPath(); ctx.arc(x, y, (0.7 + 2.2 * z * z) * U, 0, Math.PI * 2); ctx.fill(); }
}
const system: Draw = (S, A) => {
  if (S.v.id === 'cinema' && filmSystem(S, A)) return;
  sky(S);
  const { ctx, U, v } = S, c = v.color, n = S.d.items.length, cx = A.x + A.w / 2, cy = A.y + A.h / 2, sun = Math.min(A.w, A.h) * 0.075, rx = A.w / 2 - 50 * U, ry = A.h / 2 - 40 * U, per = Math.max(1, Math.ceil(n / Math.max(1, Math.min(4, Math.ceil(n / 3))))), rings = Math.ceil(n / per);
  const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, sun * 3.2); g.addColorStop(0, alpha(c.accent, v.id === 'cinema' ? 0.7 : 0.3)); g.addColorStop(1, alpha(c.accent, 0)); ctx.fillStyle = g; ctx.fillRect(cx - sun * 4, cy - sun * 4, sun * 8, sun * 8);
  ctx.fillStyle = v.id === 'cinema' ? '#fff1cf' : c.accent; ctx.beginPath(); ctx.arc(cx, cy, sun, 0, Math.PI * 2); ctx.fill(); if (v.id !== 'cinema') { ctx.strokeStyle = c.ink; ctx.lineWidth = v.stroke.line * U; ctx.stroke(); }
  for (let k = 0; k < rings; k++) { const q = 0.36 + (0.64 * (k + 1)) / rings - (rings === 1 ? 0.1 : 0), p = S.v.motion.ease(clamp((S.local - 0.1 - k * 0.15) / 0.9, 0, 1)); ctx.beginPath(); ctx.ellipse(cx, cy, rx * q, ry * q, 0, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * p); ctx.strokeStyle = alpha(v.id === 'cinema' ? c.accent : c.ink, 0.38); ctx.lineWidth = v.stroke.hair * U; ctx.stroke(); }
  S.d.items.forEach((it, i) => {
    const k = i % rings, q = 0.36 + (0.64 * (k + 1)) / rings - (rings === 1 ? 0.1 : 0), a = -Math.PI / 2 + (i / n) * Math.PI * 2 + S.local * 0.04, x = cx + Math.cos(a) * rx * q, y = cy + Math.sin(a) * ry * q, r = Math.min(A.w, A.h) * (n > 8 ? 0.06 : 0.07) * (0.75 + 0.5 * rng(hashSeed(it.label + i))()) * lerp(1, 1.25, S.focus.some((f) => f < 0.5) ? S.focus[i] : 0);
    enter(S, i, x, y, () => { planet(S, it.label + i, x, y, r * clamp(S.app(i), 0, 1.2), S.local); if (it.label) label(S, it, clamp(x, A.x + 70 * U, A.x + A.w - 70 * U), y + r + 12 * U, 240 * U, { align: 'center', size: v.type.name * 0.66, lines: 1, plate: false }); }, [0, 0]);
  });
};
const constellation: Draw = (S, A) => {
  sky(S);
  const { U, v } = S, n = S.d.items.length, bs = gridBoxes(n, A, 1, 10 * U), pos = S.d.items.map((it, i): [number, number] => { const r = rng(hashSeed(it.label + i + 'c')), b = bs[i]; return [b.x + b.w * (0.35 + 0.3 * r()), b.y + b.h * (0.25 + 0.3 * r())]; });
  const ls = S.d.links.length ? linksOf(S.d) : S.d.items.slice(1).map((_, i) => ({ a: i, b: i + 1 }) as Diagram['links'][number]);
  ls.forEach((l) => link(S, pos[l.a], pos[l.b], v.motion.ease(S.raw(Math.max(l.a, l.b))), { kind: l.kind, status: l.status, width: v.stroke.line }));
  S.d.items.forEach((it, i) => { const [x, y] = pos[i], r = Math.min(bs[i].w, bs[i].h) * (v.id === 'cinema' ? 0.23 : 0.17); enter(S, i, x, y, () => { planet(S, it.label + i, x, y, r * clamp(S.app(i), 0, 1.2), S.local); label(S, it, x, y + r + 14 * U, bs[i].w, { align: 'center', size: v.type.name * 0.75, lines: 2, plate: false }); }, [0, 0]); });
};

/** the Earth with its real coastlines (Natural Earth); without them, a planet drawn from its name */
function earth(S: Scene, name: string, x: number, y: number, r: number, turn: number, red: boolean) {
  const G = geoNow(); if (!G) { planet(S, name, x, y, r, turn); return; }
  const { ctx, U, v } = S, c = v.color, flat = v.id === 'editorial' || v.id === 'science';
  const sea = v.id === 'cinema' ? (red ? '#4a1512' : '#0f3a5c') : v.id === 'editorial' ? (red ? c.bg2 : c.accent2) : v.id === 'science' ? (red ? '#f3dcd8' : '#d6e6f2') : mix(c.surface, red ? '#8a3324' : c.accent2, 0.45), land = v.id === 'cinema' ? (red ? '#b0523a' : '#5f8a55') : v.id === 'editorial' ? (red ? c.accent : c.bg) : v.id === 'science' ? '#ffffff' : c.surface;
  if (v.id === 'cinema') { const g = ctx.createRadialGradient(x, y, r * 0.95, x, y, r * 1.28); g.addColorStop(0, alpha(red ? '#ff6a45' : '#5fb4ff', 0.55)); g.addColorStop(1, alpha(red ? '#ff6a45' : '#5fb4ff', 0)); ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y, r * 1.28, 0, Math.PI * 2); ctx.fill(); }
  const proj = G.d3.geoOrthographic().rotate([turn, -12]).scale(r).translate([x, y]).clipAngle(90).precision(0.6), path = G.d3.geoPath(proj, ctx), disc = () => { ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); };
  disc(); ctx.fillStyle = sea; ctx.fill(); ctx.beginPath(); path(G.land); ctx.fillStyle = land; ctx.fill(); if (flat) { ctx.strokeStyle = c.ink; ctx.lineWidth = v.stroke.hair * U; ctx.stroke(); }
  if (!flat) { disc(); const g = ctx.createRadialGradient(x - r * 0.45, y - r * 0.5, r * 0.15, x - r * 0.1, y - r * 0.1, r * 1.2); g.addColorStop(0, 'rgba(255,255,255,0.2)'); g.addColorStop(0.4, 'rgba(0,0,0,0)'); g.addColorStop(1, 'rgba(0,0,0,0.88)'); ctx.fillStyle = g; ctx.fill(); }
  else { disc(); ctx.strokeStyle = c.ink; ctx.lineWidth = v.stroke.line * U; ctx.stroke(); }
}
/** two Earths on a collision course; with a moment that lights one of them, they hold and the other one burns away */
const collision: Draw = (S) => {
  if (S.v.id === 'cinema' && filmCollision(S)) return;
  sky(S);
  // the coastlines are still being read: the sky alone, never two flat discs for an instant
  if (S.v.id === 'cinema' && !geoNow()) return;
  const { ctx, W, H, U, v, vertical } = S, c = v.color, hold = (S.d.states ?? []).some((s) => s.focus != null), r = vertical ? W * (S.d.title ? 0.255 : 0.285) : H * 0.27, an = vertical ? 1.12 : 0.12, cx = W / 2, cy = vertical ? H * (S.d.title ? 0.5 : 0.445) : H * 0.55;
  // slow, then faster and faster; they touch just before the end
  const hit = Math.max(0.6, S.dur - 0.75), k = clamp(S.local / hit, 0, 1), far = vertical ? 1.75 : 1.9, gap = hold ? lerp(1.35, 1.12, sm(S.local / S.dur)) : lerp(far, 0.97, k ** 2.2), shake = !hold && S.local > hit ? Math.exp(-(S.local - hit) * 5) * 16 * U : 0;
  const ux = Math.cos(an), uy = Math.sin(an), near = hold ? 0 : clamp((1.35 - gap) / 0.38, 0, 1);
  const at = [0, 1].map((i): [number, number] => { const s = i ? 1 : -1; return [cx + s * ux * r * gap + Math.sin(S.local * 71 + i) * shake, cy + s * uy * r * gap + Math.cos(S.local * 67 + i) * shake]; });
  at.forEach(([x, y], i) => {
    if (i >= S.d.items.length) return;
    const gone = hold ? clamp((1 - S.focus[i]) / 0.65, 0, 1) : 0, rr = r * (1 - 0.12 * gone);
    ctx.save(); ctx.globalAlpha *= clamp(S.local / 0.35, 0, 1) * (1 - gone) + 0.0001; earth(S, S.d.items[i].label + i, x, y, rr, -20 + i * 150 + S.local * 9, !!i); ctx.restore();
    if (gone > 0) { // ember and fragments blown away from the other world
      const q = rng(hashSeed(S.d.items[i].label + 'gone')), s = i ? 1 : -1; ctx.save(); ctx.globalCompositeOperation = v.id === 'cinema' ? 'screen' : 'source-over';
      const g = ctx.createRadialGradient(x, y, 0, x, y, r * 1.1); g.addColorStop(0, alpha('#ff7a3c', 0.55 * Math.sin(Math.PI * Math.min(1, gone * 0.85)))); g.addColorStop(1, alpha('#ff7a3c', 0)); ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y, r * 1.1, 0, Math.PI * 2); ctx.fill();
      for (let j = 0; j < 260; j++) { const a = q() * Math.PI * 2, d0 = Math.sqrt(q()) * r, sp = q(), dr = gone * (0.25 + sp) * r * 1.3 + (S.local * 14 * sp * U) * gone, z = (1.5 + 6 * q() ** 3) * U; ctx.fillStyle = alpha(j % 5 ? '#ff8a4a' : '#ffe3b8', (1 - 0.65 * gone) * (0.4 + 0.6 * q()) * Math.min(1, gone * 4)); ctx.beginPath(); ctx.arc(x + Math.cos(a) * d0 + s * ux * dr, y + Math.sin(a) * d0 + s * uy * dr, z, 0, Math.PI * 2); ctx.fill(); }
      ctx.restore();
    }
  });
  if (near > 0) { // the light where they meet
    ctx.save(); ctx.globalCompositeOperation = v.id === 'cinema' ? 'screen' : 'source-over'; const R = r * (0.25 + 1.5 * near * near), g = ctx.createRadialGradient(cx, cy, 0, cx, cy, R); g.addColorStop(0, alpha('#ffffff', near)); g.addColorStop(0.25, alpha(v.id === 'cinema' ? '#ffb46b' : c.accent, 0.8 * near)); g.addColorStop(1, alpha(v.id === 'cinema' ? '#ff5a2a' : c.accent, 0)); ctx.fillStyle = g; ctx.beginPath(); ctx.arc(cx, cy, R, 0, Math.PI * 2); ctx.fill();
    ctx.translate(cx, cy); ctx.rotate(an + Math.PI / 2); ctx.scale(1, 0.05); ctx.beginPath(); ctx.arc(0, 0, R * 1.5, 0, Math.PI * 2); ctx.fillStyle = g; ctx.translate(-cx, -cy); ctx.restore();
  }
  S.d.items.slice(0, 2).forEach((it, i) => { const [x, y] = at[i], left = 1 - near * (hold ? 0 : 1), gone = hold ? clamp((1 - S.focus[i]) / 0.65, 0, 1) : 0; if (!it.label || left < 0.05) return; ctx.save(); ctx.globalAlpha *= left * lerp(1, 0.55, gone) * clamp((S.local - 0.2) / 0.3, 0, 1); nameplate(S, it.label, clamp(x, W * 0.24, W * 0.76), y + (vertical ? (i ? -0.35 : -0.1) * r : 0.75 * r), r * 1.7, v.type.name); ctx.restore(); });
};

/** a scene that only a shader can draw; without WebGL 2, the sky alone and the name */
const cosmic = (film: (S: Scene) => boolean): Draw => (S) => { if (film(S)) return; sky(S); const it = S.d.items[0]; if (it?.label) text(S, it.label, S.W / 2, S.H * 0.45, S.v.type.name * 1.6, { font: 'title', align: 'center', max: S.W * 0.8, lines: 2 }); };

/* ------------------------------------------------------------ catalogue */

const C = (id: string, label2: string, desc: string, draw: Draw, full = false): Composition => ({ id, label: label2, desc, draw, full });
export const COMPOSITIONS: Partial<Record<DiagramKind, Composition[]>> = {
  timeline: [C('fil', 'Le fil', 'Tous les événements le long d’un fil.', thread), C('defile', 'Défilé', 'Un événement à la fois, en grand.', parade), C('dates', 'Dates', 'Les dates en grand, une ligne par événement.', dates)],
  network: [C('centre', 'Au centre', 'Le premier au milieu, les autres autour.', hub), C('cercle', 'En cercle', 'Tous à égalité, sur un cercle.', ring), C('camps', 'Deux camps', 'Alliés à gauche, ennemis à droite.', camps), C(WALL, 'Tableau', 'Un mur d’enquête : la caméra suit le fil rouge de case en case, puis recule et montre tout.', (S) => wallBoard(S), true)],
  versus: [C('face', 'Face à face', 'Deux images plein cadre, coupées en biais.', face, true), C('tableau', 'Comparatif', 'Une barre par critère (« Force 90 ; Vitesse 70 »).', board)],
  ranking: [C('liste', 'Liste', 'Le rang, l’image, le nom.', list), C('podium', 'Podium', 'Les trois premiers.', podium), C('compte', 'Compte à rebours', 'Du dernier au premier, un par un.', countdown)],
  scale: [C('barres', 'Barres', 'Une barre par valeur, la même échelle pour toutes.', bars), C('colonnes', 'Colonnes', 'Des colonnes remplies par les cases.', columns), C('disques', 'Disques', 'La surface de chaque disque suit la valeur.', discs)],
  quote: [C('plein', 'Pleine page', 'Les mots seuls.', plain), C('portrait', 'Avec portrait', 'Le personnage, puis ses mots.', portrait, true)],
  map: [C('voyage', 'Voyage', 'La caméra va de lieu en lieu.', plateMap(true), true), C('ensemble', 'Vue d’ensemble', 'Toute la carte, le trajet se trace.', plateMap(false), true)],
  world: [C('globe', 'Globe', 'La Terre tourne vers chaque lieu.', world(true)), C('planisphere', 'Planisphère', 'La carte à plat, cadrée sur les lieux.', world(false), true)],
  tree: [C('generations', 'Générations', 'Un rang par génération.', generations), C('branches', 'Branches', 'Une ligne par personne, décalée sous son parent.', branches)],
  process: [C('etapes', 'Étapes', 'L’une après l’autre.', steps), C('cycle', 'Cycle', 'La dernière ramène à la première.', cycle)],
  chart: [C('courbe', 'Courbe', 'La ligne se trace point par point.', curve(false)), C('aire', 'Aire', 'Surface remplie, l’axe part de zéro.', curve(true))],
  stars: [C('systeme', 'Système', 'Des planètes en orbite.', system), C('constellation', 'Constellation', 'Des mondes reliés entre eux.', constellation), C('collision', 'Collision', 'Deux Terres qui se percutent ; avec un « moment », l’une tient et l’autre disparaît.', collision, true), C('trounoir', 'Trou noir', 'La lumière des étoiles se courbe autour de lui.', cosmic(filmHole), true), C('soleil', 'Soleil qui meurt', 'Il gonfle, rougit, puis explose au « moment ».', cosmic(filmSun), true), C('lune', 'Lune qui se brise', 'Elle éclate au-dessus de la Terre, au « moment ».', cosmic(filmMoon), true), C('portail', 'Portail', 'Un passage s’ouvre sur un autre univers.', cosmic(filmGate), true), C('ville', 'Ville qui s’éteint', 'Une grande ville la nuit, quartier par quartier.', cosmic(filmTown), true)],
};

/** the composition that suits the content, and why (rules only, the same content always gives the same choice) */
export function chooseComposition(d: Diagram, vertical: boolean): { id: string; why: string } {
  const n = d.items.length, pics = d.items.filter((x) => x.pageId).length, long = d.items.some((x) => x.label.length > 38);
  switch (d.kind) {
    case 'timeline': return n > 5 ? { id: 'defile', why: `${n} événements : un à la fois, sinon les textes seraient trop petits` } : !pics ? { id: 'dates', why: 'pas d’image : les dates portent la scène' } : { id: 'fil', why: 'peu d’événements : on les voit tous ensemble' };
    case 'network': return d.links.some((l) => l.kind === 'ennemi') && d.links.some((l) => l.kind === 'allie') && n > 3 ? { id: 'camps', why: 'il y a des alliés et des ennemis' } : d.links.length && d.links.some((l) => l.a !== 0 && l.b !== 0) ? { id: 'cercle', why: 'les liens ne passent pas tous par le premier' } : { id: 'centre', why: 'tout passe par le premier' };
    case 'versus': return criteria(d).length ? { id: 'tableau', why: 'des critères chiffrés sont donnés pour les deux' } : { id: 'face', why: 'deux images à opposer' };
    case 'ranking': return n > 6 ? { id: 'compte', why: `${n} éléments : un par un, en grand` } : { id: 'liste', why: 'tout tient dans une liste lisible' };
    case 'scale': return !vertical && n <= 7 ? { id: 'colonnes', why: 'image large : des colonnes' } : { id: 'barres', why: 'les noms restent lisibles en entier' };
    case 'quote': return pics ? { id: 'portrait', why: 'la case du personnage est fournie' } : { id: 'plein', why: 'pas de case : les mots seuls' };
    case 'world': return n > 1 && n <= 5 && !vertical ? { id: 'planisphere', why: 'plusieurs lieux à voir ensemble' } : { id: 'globe', why: vertical ? 'image haute : un globe la remplit mieux qu’une carte à plat' : 'un seul lieu : on tourne vers lui' };
    case 'tree': return n > 7 || long ? { id: 'branches', why: 'beaucoup de noms : une ligne chacun' } : { id: 'generations', why: 'peu de personnes : les portraits restent grands' };
    case 'stars': return d.links.length ? { id: 'constellation', why: 'les mondes sont reliés' } : { id: 'systeme', why: 'des mondes sans lien entre eux' };
    default: return { id: COMPOSITIONS[d.kind]?.[0].id ?? '', why: 'composition principale' };
  }
}
