import { toast } from '../components/Toast';
import { narration } from '../engine/narration';
import { fullView } from '../engine/render';
import { layoutShots, shotAt } from '../engine/timeline';
import { amend, getState, update } from '../store';
import { FORMATS, type NBox, type Pointed, type Project, type Shot } from '../types';

/** the words that call a mark drawn at `t`: the one being said, and a few before it so that it is found again */
export function wordsAt(p: Project, t: number): string {
  const all = narration(p).sentences.flatMap((s) => s.words), i = all.findLastIndex((w) => w.s <= t + 0.12);
  return i < 0 || t - all[i].e > 1.2 ? '' : all.slice(Math.max(0, i - 4), i + 1).map((w) => w.w).join(' ');
}
/** a frame drawn on the preview (0..1 of the picture) becomes a mark on the page, at the word being said; false: nothing to draw on there */
export function drawnByHand(pen: Pointed['form'] | 'loupe', area: NBox): boolean {
  const { project: p, ui } = getState(), ts = shotAt(layoutShots(p), ui.playhead), F = FORMATS[p.format], A = F.w / F.h;
  if (!ts?.shot.pageId || ts.shot.layout !== 'full' || ts.shot.diagram) { toast('Place d’abord le curseur sur une case.', 'error'); return false; }
  if (area.w < 0.015 && area.h < 0.015) return false;
  const s = ts.shot, local = ui.playhead - ts.start, v = fullView(p, s, Math.min(1, Math.max(0, local / s.duration)), A), h = v.vw / A;
  const rect = { x: Math.round(v.cx + (area.x - 0.5) * v.vw), y: Math.round(v.cy + (area.y - 0.5) * h), w: Math.max(4, Math.round(area.w * v.vw)), h: Math.max(4, Math.round(area.h * h)) }, said = wordsAt(p, ui.playhead);
  const form = pen === 'loupe' ? 'cercle' as const : pen, mark: Pointed = { pageId: s.pageId!, rect, form, own: true, at: +Math.max(0.1, local).toFixed(2), ...(said ? { said } : {}) };
  // « Tu l'as vu ? »: the detail is not circled, the glass will find it once everything has stopped
  if (pen === 'loupe') {
    void import('../engine/staging').then(({ withMomentAt }) => {
      const x = getState().project, y = withMomentAt({ ...x, shots: x.shots.map((q) => (q.id === s.id ? { ...q, point: [mark] } : q)) }, s.id, 'loupe');
      if (y) { update(() => y); void import('../engine/momentsSettle').then(async (m) => { const p = getState().project, z = await m.settlePauses(p); if (z !== p) amend((q) => (q.shots === p.shots ? z : q)); }); } else toast('Pas de pause possible ici : la voix ne s’arrête pas dans ce plan.', 'error');
    });
    return true;
  }
  update((x) => ({ ...x, shots: x.shots.map((q) => (q.id === s.id ? { ...q, point: [...(q.point ?? []), mark] } : q)) }));
  return true;
}
/** the marks of a shot taken away, also from the other shots of its sentence, which carry them too */
export const withoutMarks = (p: Project, s: Shot): Project => ({ ...p, shots: p.shots.map((q) => { if (!q.point || (q.id !== s.id && !(s.match && q.match?.sentence === s.match.sentence))) return q; const { point: _, ...rest } = q; return rest; }) });
