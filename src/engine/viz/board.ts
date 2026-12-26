import { clamp, lerp } from '../../lib/util';
import { hashSeed, rng } from '../rng';
import { shadesOf } from '../shades';
import type { Certainty, Diagram, LinkKind } from '../../types';
import { alpha, luminance, mix } from './tokens';
import { BORDER, footOf, glide, linksOf, planWall, timeWall, viewAt, type Pinned } from './wall';
import { CERTAINTY_FR, fontOf, initials, legend, linkColor, LINK_FR, measure, text, tile, type Box, type Scene } from './kit';

/** THE INVESTIGATION WALL, drawn: panels pinned on cork, a red thread between them, stamps, a camera (./wall says where) */
const RED = '#c4201a', PAPER = '#f4f0e7', INK = '#191512';

function wallTile(S: Scene): HTMLCanvasElement {
  const { v, U } = S, tex = S.d.style?.texture !== false, cork = v.id === 'cinema' || v.id === 'documentaire';
  const sh = S.d.style?.tones ? shadesOf(S.d.style.tones) : null;
  const base = S.d.style?.bg ?? (v.id === 'cinema' ? (sh ? mix(sh.night, sh.deep, 0.14) : '#33241a') : v.id === 'documentaire' ? (sh ? mix(sh.night, sh.deep, 0.42) : '#8a6544') : v.color.bg), side = 540 * U;
  return tile(`wall:${v.id}:${base}:${v.color.bg2}:${tex}`, side, side, (x, w, h) => {
    x.fillStyle = base; x.fillRect(0, 0, w, h);
    if (!tex) return;
    if (cork) {
      const r = rng(hashSeed('cork')), tones = [mix(base, '#000000', 0.3), mix(base, '#ffffff', 0.1), mix(base, '#ffffff', 0.17), mix(base, '#000000', 0.16)];
      for (let i = 0; i < 7000; i++) {
        const px = r() * w, py = r() * h, s = (1 + r() * 4) * U; x.fillStyle = alpha(tones[Math.floor(r() * 4)], 0.6);
        // drawn again on the other side, so the tile has no seam
        for (const dx of [0, -w]) for (const dy of [0, -h]) x.fillRect(px + dx, py + dy, s, s * 0.7);
      }
    } else if (v.id === 'science') {
      x.strokeStyle = v.color.bg2;
      for (let i = 0; i < 15; i++) { const q = (i * w) / 15; x.lineWidth = (i % 5 ? 1 : 2.4) * U; x.beginPath(); x.moveTo(q, 0); x.lineTo(q, h); x.moveTo(0, q); x.lineTo(w, q); x.stroke(); }
    } else {
      x.fillStyle = mix(base, v.color.bg2, 0.3);
      for (let j = 0; j < 20; j++) for (let i = 0; i < 20; i++) { x.beginPath(); x.arc(((i + (j % 2) / 2 + 0.25) * w) / 20, ((j + 0.5) * h) / 20, w * 0.012, 0, Math.PI * 2); x.fill(); }
    }
  });
}

const hits = (b: Box, c: Pinned, m = 14) => b.x < c.x + c.w / 2 + m && b.x + b.w > c.x - c.w / 2 - m && b.y < c.y + c.h / 2 + m && b.y + b.h > c.y - c.h / 2 - m;

export function board(S: Scene) {
  const { ctx, W, H, U, v, d } = S, t = S.local, plain = !S.d.style?.bg;
  // the room left by the title, the key of the colours, the subtitles and the buttons of the apps
  const head = d.title.trim() ? measure(S, d.title.trim(), v.type.title, { font: 'title', lines: 2 }).h + v.space.l * U : 0, ls = linksOf(d);
  const kinds = [...new Set(ls.map((l) => l.kind).filter((k): k is LinkKind => !!k && k !== 'autre'))], sts = [...new Set(ls.map((l) => l.status).filter((k): k is Certainty => !!k))];
  // the thread: red, or a light shade of the channel's colour when the scene is drawn in its shades (an enemy's stays red)
  const red = v.id === 'science' ? v.color.accent : d.style?.tones ? (v.id === 'editorial' ? v.color.bg2 : shadesOf(d.style.tones).light) : RED, tint = (k?: LinkKind) => (!k || k === 'autre' ? red : linkColor(S, k));
  const keys = [...(kinds.length > 1 || sts.length ? kinds.map((k) => ({ color: tint(k), text: LINK_FR[k] })) : []), ...sts.map((s) => ({ color: red, text: CERTAINTY_FR[s], status: s }))];
  const foot = keys.length ? v.type.note * 1.8 * Math.ceil(keys.length / 3) + 34 : 0;
  const room: Box = { x: S.area.x, y: S.area.y + head, w: S.area.w, h: S.area.h - head - foot * U }, view = { w: room.w / U, h: room.h / U };
  const P = planWall(d, view, S.vertical), T = timeWall(d, S.dur), cam = viewAt(P, T, view, t, S.dur), wide = viewAt(P, T, view, S.dur, S.dur).z;
  // a stamp makes the wall jump
  let jump = 0; for (const s of T.stamp) if (s != null && t > s + 0.12 && t < s + 0.45) jump = Math.max(jump, 1 - (t - s - 0.12) / 0.33);
  const toScreen = () => { ctx.translate(room.x + room.w / 2 + Math.sin(t * 71) * 8 * U * jump, room.y + room.h / 2 + Math.cos(t * 83) * 8 * U * jump); ctx.rotate(cam.roll); ctx.scale(cam.z, cam.z); ctx.translate(-cam.x * U, -cam.y * U); };

  ctx.save(); toScreen();
  const far = (Math.hypot(W, H) * 1.2) / cam.z, q = ctx.createPattern(wallTile(S), 'repeat');
  if (q) { ctx.fillStyle = q; ctx.fillRect(cam.x * U - far, cam.y * U - far, 2 * far, 2 * far); }
  ctx.scale(U, U);

  /* threads first: they pass behind the cards and never cross a drawing */
  const born = (i: number) => (T.over <= 0 || i === T.order[0] ? -1 : T.at[i] - 0.45 * T.travel[i]), curve: { l: Diagram['links'][number]; p: number; at: (k: number) => [number, number] }[] = [];
  ls.forEach((l, n) => {
    const late = T.at[l.a] > T.at[l.b] ? l.a : l.b, t0 = T.over <= 0 ? 0.25 + 0.15 * n : T.at[late] - 0.7 * T.travel[late], p = glide((t - t0) / Math.max(0.35, T.travel[late]));
    if (p <= 0) return;
    // it always leaves from the card told first
    const f = P.threads[n], at: typeof f = late === l.b ? f : (k) => f(1 - k);
    curve.push({ l, p, at });
    // never thinner than a thread one can see when the whole wall is shown
    const w = Math.max(11, 4.2 / cam.z), path = () => { ctx.beginPath(); for (let k = 0; k <= 40; k++) { const [x, y] = at((k / 40) * p); ctx[k ? 'lineTo' : 'moveTo'](x, y); } }, col = tint(l.kind);
    ctx.save(); ctx.globalAlpha *= lerp(0.25, 1, Math.max(S.focus[l.a], S.focus[l.b])); ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    ctx.setLineDash(l.status === 'hypothese' ? [w * 0.4, w * 2.6] : l.status === 'interpretation' ? [w * 4, w * 2.6] : []);
    ctx.translate(5, 12); path(); ctx.strokeStyle = 'rgba(0,0,0,0.32)'; ctx.lineWidth = w; ctx.stroke(); ctx.translate(-5, -12);
    path(); ctx.strokeStyle = col; ctx.stroke(); path(); ctx.strokeStyle = mix(col, '#ffffff', 0.35); ctx.lineWidth = w * 0.28; ctx.stroke();
    ctx.restore();
  });

  const paper = v.id === 'cinema' || v.id === 'documentaire' ? PAPER : '#ffffff', fh = footOf(d), reach = Math.hypot(W, H) / U / cam.z / 2;
  d.items.forEach((it, i) => {
    const c = P.cards[i], a = clamp((t - born(i)) / 0.42, 0, 1), e = 1 - (1 - a) ** 3;
    if (a <= 0 || Math.hypot(c.x - cam.x, c.y - cam.y) > reach + Math.hypot(c.w, c.h)) return;
    ctx.save(); ctx.translate(c.x, c.y); ctx.rotate(c.rot + (1 - e) * 0.1); const k = 1 + (1 - e) * 0.3; ctx.scale(k, k); ctx.globalAlpha *= clamp(a * 2.5, 0, 1);
    const x = -c.w / 2, y = -c.h / 2, b: Box = { x: x + BORDER, y: y + BORDER, w: c.w - 2 * BORDER, h: c.h - BORDER - fh };
    ctx.save(); ctx.shadowColor = 'rgba(0,0,0,0.55)'; ctx.shadowBlur = 38 * cam.z * U; ctx.shadowOffsetX = 8 * cam.z * U; ctx.shadowOffsetY = 20 * cam.z * U; ctx.fillStyle = paper; ctx.fillRect(x, y, c.w, c.h); ctx.restore();
    if (v.id === 'editorial') { ctx.strokeStyle = v.color.ink; ctx.lineWidth = 9; ctx.strokeRect(x, y, c.w, c.h); }
    if (!(it.pageId && it.rect) || !S.picture(ctx, it, b)) {
      ctx.fillStyle = mix(paper, INK, 0.14); ctx.fillRect(b.x, b.y, b.w, b.h);
      ctx.fillStyle = mix(paper, INK, 0.55); ctx.font = fontOf(S, Math.min(b.w, b.h) * 0.4, { font: 'title' }); ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(initials(it.label), b.x + b.w / 2, b.y + b.h / 2);
    }
    // text() counts in px of the frame: this drawing is already in design px
    ctx.save(); ctx.scale(1 / U, 1 / U);
    const size = clamp(34 / wide, v.type.name * 1.25, 104), max = (c.w - 36) * U, mid = (y + c.h - fh + (it.sub?.trim() ? 68 : fh / 2 - 3)) * U;
    text(S, it.label, 0, mid, size, { font: 'title', align: 'center', baseline: 'middle', max, lines: 1, color: INK, on: paper });
    if (it.sub?.trim()) text(S, it.sub, 0, (y + c.h - 50) * U, 44, { align: 'center', baseline: 'middle', max, lines: 1, color: mix(INK, paper, 0.25), on: paper });
    ctx.restore();
    const st = T.stamp[i];
    if (st != null && t > st) {
      // slammed on the lower edge of the picture: it never sits on a face
      const s = clamp((t - st) / 0.13, 0, 1), word = it.stamp!.trim().toLocaleUpperCase('fr'), z = 2.1 - 1.1 * s * s, want = Math.min(c.w * 0.27, 190);
      ctx.save(); ctx.translate(c.w * 0.03, b.y + b.h - want * 0.62); ctx.rotate(-0.12 - c.rot); ctx.scale(z / U, z / U); ctx.globalAlpha *= s;
      const o = { font: 'title' as const, max: c.w * 0.76 * U, lines: 1 }, m = measure(S, word, want, o), w = m.w + 56 * U, h = m.h + 22 * U;
      ctx.fillStyle = alpha(PAPER, 0.93); ctx.fillRect(-w / 2, -h / 2, w, h); ctx.strokeStyle = RED; ctx.lineWidth = 9 * U; ctx.strokeRect(-w / 2, -h / 2, w, h); ctx.lineWidth = 3 * U; ctx.strokeRect(-w / 2 + 11 * U, -h / 2 + 11 * U, w - 22 * U, h - 22 * U);
      text(S, word, 0, 0, want, { ...o, align: 'center', baseline: 'middle', color: RED, on: PAPER });
      ctx.restore();
    }
    // another element has the light
    if (S.focus[i] < 0.999) { ctx.fillStyle = `rgba(0,0,0,${0.62 * (1 - S.focus[i])})`; ctx.fillRect(x, y, c.w, c.h); }
    const g = ctx.createRadialGradient(-8, y - 4, 2, 0, y + 4, 27);
    ctx.fillStyle = 'rgba(0,0,0,0.35)'; ctx.beginPath(); ctx.arc(6, y + 16, 25, 0, Math.PI * 2); ctx.fill();
    g.addColorStop(0, mix(red, '#ffffff', 0.6)); g.addColorStop(0.4, red); g.addColorStop(1, mix(red, '#000000', 0.5)); ctx.fillStyle = g; ctx.beginPath(); ctx.arc(0, y + 4, 27, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
  });

  /* what links them, written on the thread where the wall is bare */
  const taken: Box[] = [];
  for (const { l, p, at } of curve) {
    const str = l.label?.trim(); if (!str) continue;
    ctx.save(); ctx.scale(1 / U, 1 / U);
    const size = clamp(30 / wide, 44, 84), o = { font: 'title' as const, max: 420 * U, lines: 2 }, m = measure(S, str, size, o), w = m.w / U + 40, h = m.h / U + 22;
    const box = (k: number): Box => { const [x, y] = at(k); return { x: x - w / 2, y: y - h / 2, w, h }; };
    const cost = (k: number) => P.cards.filter((c) => hits(box(k), c)).length * 4 + taken.filter((q2) => { const b = box(k); return b.x < q2.x + q2.w && b.x + b.w > q2.x && b.y < q2.y + q2.h && b.y + b.h > q2.y; }).length * 3 + Math.abs(k - 0.5);
    let k = 0.5; for (let j = 1; j < 50; j++) if (cost(j / 50) < cost(k) - 1e-9) k = j / 50;
    const b = box(k); taken.push(b);
    ctx.globalAlpha *= clamp((p - 0.75) / 0.25, 0, 1) * lerp(0.25, 1, Math.max(S.focus[l.a], S.focus[l.b]));
    ctx.fillStyle = paper; ctx.fillRect(b.x * U, b.y * U, b.w * U, b.h * U); ctx.fillStyle = tint(l.kind); ctx.fillRect(b.x * U, (b.y + b.h - 7) * U, b.w * U, 7 * U);
    text(S, str, (b.x + b.w / 2) * U, (b.y + b.h / 2 - 3) * U, size, { ...o, align: 'center', baseline: 'middle', color: INK, on: paper });
    ctx.restore();
  }
  ctx.restore();

  // the title has its own dark: no card shows through its words
  if (head && v.id === 'cinema') { const y = room.y - v.space.l * 0.45 * U, g = ctx.createLinearGradient(0, 0, 0, y + 70 * U); g.addColorStop(0, v.color.bg); g.addColorStop(y / (y + 70 * U), v.color.bg); g.addColorStop(1, alpha(v.color.bg, 0)); ctx.fillStyle = g; ctx.fillRect(0, 0, W, y + 70 * U); }
  // a lamp over the wall
  if (plain && v.id === 'documentaire') { const g = ctx.createRadialGradient(W / 2, H * 0.45, Math.min(W, H) * 0.5, W / 2, H / 2, Math.hypot(W, H) * 0.6); g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(1, 'rgba(0,0,0,0.45)'); ctx.fillStyle = g; ctx.fillRect(0, 0, W, H); }
  if (keys.length) {
    const a = clamp((t - T.over) / 0.5, 0, 1), y = room.y + room.h + 22 * U, dark = luminance(v.color.ink) > 0.4;
    ctx.save(); ctx.globalAlpha *= a; ctx.fillStyle = dark ? 'rgba(8,9,12,0.82)' : alpha(v.color.bg, 0.94); ctx.fillRect(S.area.x - 22 * U, y - 8 * U, S.area.w + 44 * U, (foot - 14) * U); ctx.restore();
    legend(S, keys, S.area.x, y, S.area.w, a);
  }
}
