/**
 * « À REVOIR » — a moment noted while watching (on the phone, or in the timeline), kept until it is dealt with. It is
 * tied to its shot, so it stays on the right picture when the edit moves. Pure.
 */
import type { Project } from '../types';
import { layoutShots } from './timeline';

export interface Mark { id: string; /** the shot, and the seconds since it began */ shot: string; at: number; from: 'tel' | 'forge' }
export const markTime = (p: Project, m: Mark): number | null => { const t = layoutShots(p).find((x) => x.shot.id === m.shot); return t ? t.start + Math.min(m.at, Math.max(0, t.shot.duration - 0.05)) : null; };
/** noted at this second; twice at the same place is once */
export function withMark(p: Project, t: number, from: Mark['from'], id: string): Project {
  const s = layoutShots(p).filter((x) => x.start <= t + 1e-6).at(-1); if (!s) return p;
  const l = p.marks ?? [], at = Math.round((t - s.start) * 100) / 100;
  if (l.some((m) => m.shot === s.shot.id && Math.abs(m.at - at) < 0.75)) return p;
  return { ...p, marks: [...l, { id, shot: s.shot.id, at, from }] };
}
export const withoutMark = (p: Project, id: string): Project => { const marks = (p.marks ?? []).filter((m) => m.id !== id); return { ...p, marks: marks.length ? marks : undefined }; };
/** in the order of the video; those whose shot is gone are dealt with */
export const marksOf = (p: Project): { mark: Mark; t: number }[] => (p.marks ?? []).flatMap((mark) => { const t = markTime(p, mark); return t === null ? [] : [{ mark, t }]; }).sort((a, b) => a.t - b.t);
