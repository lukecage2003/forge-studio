/**
 * WHAT THE VIDEO SAYS TO THE VIEWER HIMSELF — two small signs, only when they are asked for: the comment this video answers,
 * as the application shows it, while the first sentence is said; and, before the end of a story is told, a warning with the
 * time where to come back. Both stand at the top, where there is no face, and the subtitles keep clear of them. Pure.
 */
import type { Project, Rect } from '../types';
import { langOf } from './lang';
import { narration } from './narration';
import { layoutShots, videoDuration } from './timeline';

type Ctx = CanvasRenderingContext2D;
type Wide = (font: string, text: string) => number;
export interface Notice { kind: 'reponse' | 'spoiler'; s: number; e: number; /** the comment; the time where to come back */ text: string; /** who wrote it */ who?: string }

export const mmss = (t: number) => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}`;
const plain = (s: string) => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/’/g, "'");

/** the seconds a viewer who wants no spoiler has to skip; `end`: nothing is safe after */
export function spoilerSpan(p: Project): { s: number; e: number; end: boolean } | null {
  if (!p.spoiler) return null;
  const l = layoutShots(p), a = l.find((t) => t.shot.id === p.spoiler!.from), z = p.spoiler.to ? l.find((t) => t.shot.id === p.spoiler!.to) : undefined, total = videoDuration(p);
  if (!a) return null;
  return z && z.start > a.start + 1 ? { s: a.start, e: z.start, end: false } : { s: a.start, e: total, end: true };
}
const WARNS = /(?<!sans |pas de |aucun |zero |no |without )\bspoil\w*/, OVER = /\b(fin|fini|finis|termine|plus) (de |des |du |avec les |les )?spoil|\bspoilers? (are |is )?(over|finis?|termines?)|\bend of (the )?spoil|\bno more spoil|reprends? (la video )?ici|tu peux revenir/;
/** where the end of the story is told: said by the voice when it warns, otherwise from the shot given to the next chapter */
export function findSpoiler(p: Project, at: number): { spoiler: NonNullable<Project['spoiler']>; heard: boolean } | null {
  const l = layoutShots(p), S = narration(p).sentences, on = (t: number) => l.find((x) => x.start >= t - 0.35) ?? null; if (!l.length) return null;
  const i = S.findIndex((q) => WARNS.test(plain(q.text)) && !OVER.test(plain(q.text))), from = i >= 0 ? [...l].reverse().find((x) => x.start <= S[i].s + 0.1) ?? l[0] : [...l].reverse().find((x) => x.start <= at + 0.05) ?? l[0];
  const over = S.findIndex((q, k) => k > i && q.s > from.start + 1 && OVER.test(plain(q.text)));
  const chapter = (p.fx ?? []).filter((f) => f.kind === 'chapter').map((f) => l.find((x) => x.shot.id === f.anchor)?.start ?? f.start).filter((t) => t > from.start + 6).sort((a, b) => a - b)[0];
  const back = over >= 0 ? on(S[over].e) : chapter !== undefined ? on(chapter) : null;
  return { spoiler: { from: from.shot.id, ...(back ? { to: back.shot.id } : {}) }, heard: i >= 0 };
}

export function noticesOf(p: Project): Notice[] {
  const out: Notice[] = [], total = videoDuration(p);
  if (p.reply?.text.trim()) { const first = narration(p).sentences[0]; out.push({ kind: 'reponse', s: 0, e: Math.min(total, Math.max(3.4, Math.min(6, (first?.e ?? 4) + 0.2))), text: p.reply.text.replace(/\s+/g, ' ').trim().replace(/ (?=[?!:;»])/g, '\u00a0').replace(/« /g, '«\u00a0'), who: p.reply.who?.trim() || undefined }); }
  const sp = spoilerSpan(p); if (sp) out.push({ kind: 'spoiler', s: sp.s, e: Math.min(sp.e, sp.s + 5), text: sp.end ? '' : mmss(Math.ceil(sp.e)) });
  return out;
}

/* ------------------------------------------------------------ drawing */
const FONT = '"Inter Variable", Inter, system-ui, sans-serif', HEAD = '"Space Grotesk Variable", "Space Grotesk", system-ui, sans-serif';
interface Laid { w: number; h: number; lines: string[]; size: number; head: string; small: string; pad: number }
function breakLines(text: string, max: number, w: (t: string) => number): string[] { const out: string[] = []; let cur = ''; for (const x of text.split(' ')) { const t = cur ? `${cur} ${x}` : x; if (cur && w(t) > max) { out.push(cur); cur = x; } else cur = t; } if (cur) out.push(cur); return out; }
export function layNotice(n: Notice, wide: Wide, W: number, H: number, lang: 'fr' | 'en'): Laid {
  const U = Math.min(W, H), en = lang === 'en';
  if (n.kind === 'spoiler') {
    const size = U * 0.062, small = n.text ? (en ? `skip to ${n.text}` : `reprends à ${n.text}`) : en ? 'until the end' : 'jusqu’à la fin', head = en ? 'SPOILERS' : 'SPOILER', pad = size * 0.5;
    return { head, small, lines: [], size, pad, w: Math.max(wide(`800 ${size}px ${HEAD}`, head), wide(`600 ${size * 0.66}px ${FONT}`, small)) + pad * 2, h: size * 2.55 };
  }
  // four lines at most: a long comment is written smaller, then cut on a word
  const max = Math.min(U * 0.8, W * 0.76), head = en ? (n.who ? `Reply to ${n.who}’s comment` : 'Reply to a comment') : n.who ? `Réponse au commentaire de ${n.who}` : 'Réponse à un commentaire'; let size = U * 0.046, lines: string[] = [];
  for (let k = 0; k < 6; k++) { lines = breakLines(n.text, max, (t) => wide(`700 ${size}px ${FONT}`, t)); if (lines.length <= 4) break; size *= 0.92; }
  if (lines.length > 4) lines = [...lines.slice(0, 3), `${lines[3].replace(/\s*\S+$/, '')}…`];
  // the last line never holds one short word
  for (let lo = max * 0.55, hi = max, k = 0; k < 7 && lines.length > 1 && lines.length < 4; k++) { const m = (lo + hi) / 2, l = breakLines(n.text, m, (t) => wide(`700 ${size}px ${FONT}`, t)); if (l.length > lines.length) lo = m; else { hi = m; lines = l; } }
  const pad = U * 0.034, w = Math.max(wide(`500 ${U * 0.031}px ${FONT}`, head), ...lines.map((t) => wide(`700 ${size}px ${FONT}`, t))) + pad * 2;
  return { head, small: '', lines, size, pad, w: Math.min(w, W * 0.86), h: pad * 1.7 + U * 0.045 + lines.length * size * 1.24 };
}
/** the place of a sign: at the top, moved down or to the other side when a face, a balloon or a title is under it */
export function placeNotice(n: Notice, box: { w: number; h: number }, W: number, H: number, under: Rect[], /** a panel in its frame: better beside it than over it */ cards: Rect[] = []): { x: number; y: number } {
  const tall = H > W, ys = tall ? [0.1, 0.085, 0.13, 0.16, 0.21, 0.27, 0.62] : [0.07, 0.12, 0.18, 0.6], xs = n.kind === 'spoiler' ? [(W - box.w) / 2, W * 0.06, W * (tall ? 0.86 : 0.94) - box.w] : [W * 0.07, Math.max(W * 0.05, (W - box.w) / 2), W * (tall ? 0.88 : 0.94) - box.w];
  const over = (x: number, y: number, r: Rect) => (Math.max(0, Math.min(x + box.w, r.x + r.w) - Math.max(x, r.x)) * Math.max(0, Math.min(y + box.h, r.y + r.h) - Math.max(y, r.y))) / Math.max(1, Math.min(r.w * r.h, box.w * box.h));
  let best = { x: xs[0], y: ys[0] * H }, cost = Infinity;
  ys.forEach((fy, i) => xs.forEach((x, j) => { const y = fy * H, c = i * 0.04 + j * 0.03 + under.reduce((s, r) => s + over(x, y, r), 0) + (0.7 * cards.reduce((s, r) => s + over(x, y, r), 0)) / Math.max(1, cards.length); if (c < cost - 1e-9) { cost = c; best = { x, y }; } }));
  return best;
}
const ease = (k: number) => { const c = 1.4, x = Math.max(0, Math.min(1, k)) - 1; return 1 + (c + 1) * x * x * x + c * x * x; };
export function drawNotice(c: Ctx, n: Notice, L: Laid, at: { x: number; y: number }, t: number, W: number, H: number, look: { ink: string; bg: string }): void {
  const k = ease((t - n.s) / 0.32), out = Math.max(0, Math.min(1, (n.e - t) / 0.25)), U = Math.min(W, H); if (k <= 0 || out <= 0) return;
  c.save(); c.globalAlpha *= Math.min(1, Math.max(0, (t - n.s) / 0.14)) * out; c.textBaseline = 'alphabetic'; c.textAlign = 'left';
  if (n.kind === 'reponse') {
    // the bubble of the application: white, round, its tail at the bottom left; it opens from there
    const r = L.pad * 0.95, tail = U * 0.03, x = at.x, y = at.y; c.translate(x + tail, y + L.h); c.scale(0.7 + 0.3 * k, 0.7 + 0.3 * k); c.translate(-(x + tail), -(y + L.h));
    c.shadowColor = 'rgba(0,0,0,0.38)'; c.shadowBlur = U * 0.03; c.shadowOffsetY = U * 0.008; c.fillStyle = '#ffffff'; c.beginPath(); c.roundRect(x, y, L.w, L.h, r); c.moveTo(x + r * 2.1, y + L.h - 2); c.quadraticCurveTo(x + r * 1.7, y + L.h + tail * 0.9, x + r * 0.25, y + L.h + tail); c.quadraticCurveTo(x + r * 0.95, y + L.h + tail * 0.75, x + r * 0.9, y + L.h - 2); c.closePath(); c.fill();
    c.shadowColor = 'transparent'; c.fillStyle = '#7a7b83'; c.font = `500 ${U * 0.031}px ${FONT}`; c.fillText(L.head, x + L.pad, y + L.pad * 0.85 + U * 0.031);
    c.fillStyle = '#121216'; c.font = `700 ${L.size}px ${FONT}`; L.lines.forEach((l, i) => c.fillText(l, x + L.pad, y + L.pad * 0.85 + U * 0.045 + L.size * (1.02 + i * 1.24)));
  } else {
    const s = L.size, x = at.x, y = at.y; c.translate(0, -(1 - k) * s * 0.8);
    c.shadowColor = 'rgba(0,0,0,0.4)'; c.shadowBlur = U * 0.03; c.fillStyle = look.bg; c.fillRect(x, y, L.w, L.h); c.shadowColor = 'transparent';
    c.textAlign = 'center'; c.fillStyle = '#ffffff'; c.font = `800 ${s}px ${HEAD}`; c.fillText(L.head, x + L.w / 2, y + s * 1.12); c.fillStyle = look.ink; c.font = `600 ${s * 0.66}px ${FONT}`; c.fillText(L.small, x + L.w / 2, y + s * 1.98);
    // the time left to leave
    c.fillStyle = 'rgba(255,255,255,0.18)'; c.fillRect(x, y + L.h - s * 0.12, L.w, s * 0.12); c.fillStyle = look.ink; c.fillRect(x, y + L.h - s * 0.12, L.w * Math.max(0, Math.min(1, (n.e - t) / Math.max(0.1, n.e - n.s))), s * 0.12);
  }
  c.restore();
}
export const noticeLang = (p: Project) => langOf(p);
