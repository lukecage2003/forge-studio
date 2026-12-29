/**
 * TWO FAULTS THE USER FOUND IN A FINISHED VIDEO and never wants to see again: a silence much longer than the other
 * pauses of the voice, and a character left at the side of the picture. Read before every export (engine/qc), each with
 * its correction. Nothing is changed without the user: a pause or a framing can be meant. Pure.
 */
import type { Project, Rect, Shot } from '../types';
import type { Issue } from './qc';
import type { CamKey } from './camerapath';
import { FORMATS } from '../types';
import { cameraAt, fullView } from './render';
import { layoutShots } from './timeline';
import { pauseOf } from './pauses';
import { tightPoints, withTightening, type Tight } from './tighten';
import { voiceCuts, voiceLevel, voicesMeasured } from './voiceClean';

/** the blanks of the voice that are too long; one opened on purpose (« Tu l'as vu ? », engine/pauses) is not one */
export function longSilences(p: Project): Tight[] {
  const meant = layoutShots(p).flatMap(({ shot, start }) => { const q = pauseOf(shot); return q ? [{ s: start + q.at, e: start + q.at + q.d }] : []; });
  return tightPoints(p, voicesMeasured(p) ? voiceCuts(p) : undefined, voiceLevel(p)).filter((q) => q.kind === 'blanc' && !meant.some((m) => q.t < m.e + 0.05 && q.t + q.d > m.s - 0.05));
}

/** how far from the middle the face may stand (part of the width of the picture), and what a correction must gain to be worth it */
export const ASIDE = 0.2, WORTH = 0.08;
const SEEN = [0.15, 0.5, 0.85];
export interface OffCentre { id: string; start: number; /** from the middle, + = right, part of the width */ by: number; /** page px the camera has to move */ dx: number }

const inside = (f: Rect, r: Rect) => { const x = f.x + f.w / 2, y = f.y + f.h / 2; return x > r.x && x < r.x + r.w && y > r.y && y < r.y + r.h; };

/**
 * The panels whose only character stays on the same side from the beginning to the end, while the camera has room to
 * bring them to the middle without leaving the drawing. Several faces, a panel seen whole, a camera that travels from
 * one side to the other or that reads a balloon: these are choices, left alone.
 */
export function offCentre(p: Project): OffCentre[] {
  const { w: W, h: H } = FORMATS[p.format], A = W / H;
  return layoutShots(p).flatMap(({ shot, start }) => {
    const pg = shot.pageId ? p.pages.find((x) => x.id === shot.pageId) : undefined, r = shot.rect;
    if (!pg?.faces?.length || shot.layout !== 'full' || shot.diagram || shot.cutout || (shot.stage?.mix && !shot.stage.mix.screen) || shot.stage?.treat === 'page' || shot.stage?.treat === 'split' || shot.stage?.treat === 'stack') return [];
    const here = pg.faces.filter((f) => inside(f, r));
    if (here.length !== 1) return [];
    const x = here[0].x + here[0].w / 2, y = here[0].y + here[0].h / 2, views = SEEN.map((q) => fullView(p, shot, q, A));
    if (views.some((v) => Math.abs(y - v.cy) > v.vw / A / 2 || Math.abs(x - v.cx) > v.vw / 2)) return [];
    // a balloon at the middle is what the camera shows
    if ([...(pg.letters ?? []), ...(shot.balloons ?? [])].some((b) => views.every((v) => Math.abs(b.x + b.w / 2 - v.cx) < v.vw * 0.12 && Math.abs(b.y + b.h / 2 - v.cy) < (v.vw / A) * 0.2))) return [];
    const by = views.map((v) => (x - v.cx) / v.vw), side = Math.sign(by[0]);
    if (by.some((b) => Math.sign(b) !== side || Math.abs(b) < ASIDE)) return [];
    // the room left in the drawing on that side, all along the shot
    const room = Math.min(...views.map((v) => (side > 0 ? r.x + r.w - (v.cx + v.vw / 2) : v.cx - v.vw / 2 - r.x))), dx = side * Math.min(room, Math.min(...views.map((v) => Math.abs(x - v.cx))));
    if (room <= 0 || Math.abs(dx) < WORTH * Math.max(...views.map((v) => v.vw))) return [];
    return [{ id: shot.id, start, by: +by[1].toFixed(3), dx: Math.round(dx) }];
  });
}

/** the same move, brought sideways: a path is moved whole, an ordinary move becomes the path it was */
export function centred(p: Project, shot: Shot, dx: number): Shot {
  const A = FORMATS[p.format].w / FORMATS[p.format].h, rtl = p.readingOrder === 'rtl';
  const path: CamKey[] = shot.path?.length ? shot.path : [0, 0.25, 0.5, 0.75, 1].map((t) => ({ t, ...cameraAt(shot, t, A, rtl), ease: 'linear' as const }));
  return { ...shot, path: path.map((k) => ({ ...k, cx: k.cx + dx })) };
}
export const withCentred = (p: Project): Project => { const off = new Map(offCentre(p).map((o) => [o.id, o.dx])); return off.size ? { ...p, shots: p.shots.map((s) => (off.has(s.id) ? centred(p, s, off.get(s.id)!) : s)) } : p; };

const sec = (t: number) => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}`;
export function guardIssues(p: Project): Issue[] {
  const out: Issue[] = [], blanks = longSilences(p), off = offCentre(p);
  if (blanks.length) out.push({
    level: 'warn', at: Math.max(0, blanks[0].t - 0.5), text: `${blanks.length} silence${blanks.length > 1 ? 's' : ''} trop long${blanks.length > 1 ? 's' : ''} dans la voix (${blanks.slice(0, 3).map((q) => `${sec(q.t)}, avant « ${q.after} »`).join(' ; ')}${blanks.length > 3 ? '…' : ''}).`,
    fix: { label: 'Raccourcir ces silences', apply: (x) => withTightening(x, longSilences(x)) },
  });
  if (off.length) out.push({
    level: 'warn', at: off[0].start, text: `${off.length} case${off.length > 1 ? 's' : ''} où le personnage n’est pas au centre (${off.slice(0, 4).map((o) => `${sec(o.start)}, trop à ${o.by > 0 ? 'droite' : 'gauche'}`).join(' ; ')}${off.length > 4 ? '…' : ''}).`,
    fix: { label: 'Recentrer', apply: withCentred },
  });
  return out;
}
