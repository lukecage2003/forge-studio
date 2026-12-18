/**
 * THE INSTAGRAM GRID — a Reel's cover is shown on the profile cropped to 3:4, the middle of the 9:16
 * picture (the top and bottom eighths are cut). The cover of the export is the picture at COVER_T: this
 * checks that what the eye goes to (the drawn faces of the page, else the point the camera aims at)
 * stays inside that crop. Read from the project (camera of the renderer), no render.
 */
import type { Project, Rect } from '../types';
import { layoutShots, videoDuration } from './timeline';
import { fullView } from './render';
import { coverPicks } from './pro';

/** when the cover picture is taken in the export (same rule as the publication kit) */
export const coverTime = (dur: number) => Math.min(1.2, dur / 3);

/** the part of a 9:16 picture the 3:4 grid shows, as fractions of the height */
export function gridBand(aspect = 9 / 16): { top: number; bottom: number } {
  const h = Math.min(1, aspect / (3 / 4));   // 3:4 crop of the full width
  return { top: (1 - h) / 2, bottom: 1 - (1 - h) / 2 };
}

export interface GridCheck { level: 'ok' | 'warn'; text: string; subject: { top: number; bottom: number } | null }

/**
 * The moment of the video that makes the best cover: the strongest panels (big, characters, few balloons),
 * at the middle of their shot, the first whose face stays inside the Instagram grid; else the start.
 */
export function coverAt(p: Project): { t: number; why: string } {
  const dur = videoDuration(p), timed = layoutShots(p);
  const picks = coverPicks(p, 4);
  const cand = picks.map((s) => timed.find((x) => x.shot.id === s.id)).filter((x): x is NonNullable<typeof x> => !!x && x.shot.layout === 'full');
  for (const c of cand) {
    const t = +(c.start + Math.min(c.end - c.start, 2) / 2).toFixed(2);
    const sub = coverSubject(p, t);
    if (!sub) return { t, why: 'case la plus forte de la vidéo' };
    const g = gridBand(), h = Math.max(1e-6, sub.bottom - sub.top);
    if ((Math.max(0, g.top - sub.top) + Math.max(0, sub.bottom - g.bottom)) / h <= 0.25) return { t, why: 'case forte, visage dans la grille Instagram' };
  }
  return { t: coverTime(dur), why: 'début de la vidéo' };
}

/** where the subject of the cover is on screen (fractions of the height), or null when it cannot be read */
export function coverSubject(p: Project, at?: number): { top: number; bottom: number } | null {
  if (p.format !== '9:16') return null;
  const t = at ?? coverAt(p).t;
  const ts = layoutShots(p).find((x) => t >= x.start && t < x.end);
  const shot = ts?.shot;
  if (!shot?.pageId || shot.layout !== 'full' || shot.cutout || shot.diagram || p.aroll) return null;
  const pg = p.pages.find((x) => x.id === shot.pageId);
  const r = shot.rect;
  const inside = (f: Rect) => f.x + f.w / 2 >= r.x && f.x + f.w / 2 <= r.x + r.w && f.y + f.h / 2 >= r.y && f.y + f.h / 2 <= r.y + r.h;
  const faces = (pg?.faces ?? []).filter(inside);
  const aim = shot.focus ? { x: r.x + shot.focus.x * r.w - r.w * 0.05, y: r.y + shot.focus.y * r.h - r.h * 0.05, w: r.w * 0.1, h: r.h * 0.1 } : null;
  const boxes: Rect[] = faces.length ? faces : aim ? [aim] : [];
  if (!boxes.length) return null;
  const aspect = 9 / 16, v = fullView(p, shot, (t - ts!.start) / Math.max(0.01, shot.duration), aspect);
  const vh = v.vw / aspect, y0 = v.cy - vh / 2;
  const top = Math.min(...boxes.map((b) => (b.y - y0) / vh)), bottom = Math.max(...boxes.map((b) => (b.y + b.h - y0) / vh));
  return { top: Math.max(0, top), bottom: Math.min(1, bottom) };
}

export function gridCheck(p: Project): GridCheck | null {
  const s = coverSubject(p);
  if (!s) return null;
  const g = gridBand(), h = Math.max(1e-6, s.bottom - s.top);
  const cut = (Math.max(0, g.top - s.top) + Math.max(0, s.bottom - g.bottom)) / h;
  return cut > 0.25
    ? { level: 'warn', subject: s, text: `Couverture : ${Math.round(cut * 100)} % du visage sort de la grille du profil Instagram (recadrée en 3:4). L’aperçu « couverture-grille » est dans le kit de publication.` }
    : { level: 'ok', subject: s, text: 'Couverture : le visage reste dans la grille 3:4 du profil Instagram' };
}
