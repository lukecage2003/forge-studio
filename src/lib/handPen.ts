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
export function drawnByHand(pen: Pointed['form'] | 'loupe' | 'flotte' | 'coup' | 'passe' | 'lumiere', area: NBox): boolean {
  const { project: p, ui } = getState(), ts = shotAt(layoutShots(p), ui.playhead), F = FORMATS[p.format], A = F.w / F.h;
  if (!ts?.shot.pageId || ts.shot.layout !== 'full' || ts.shot.diagram) { toast('Place d’abord le curseur sur une case.', 'error'); return false; }
  const touch = pen === 'flotte' || pen === 'coup' || pen === 'passe' || pen === 'lumiere';
  if (!touch && area.w < 0.015 && area.h < 0.015) return false;
  const s = ts.shot, local = ui.playhead - ts.start, v = fullView(p, s, Math.min(1, Math.max(0, local / s.duration)), A), h = v.vw / A;
  const rect = { x: Math.round(v.cx + (area.x - 0.5) * v.vw), y: Math.round(v.cy + (area.y - 0.5) * h), w: Math.max(4, Math.round(area.w * v.vw)), h: Math.max(4, Math.round(area.h * h)) }, said = wordsAt(p, ui.playhead);
  // what is touched floats (a cape, a flag), comes at the screen (a fist, a weapon), or crosses the panel (a ship)
  // the light of a great moment comes from there
  if (pen === 'lumiere') { const light = { x: rect.x + rect.w / 2, y: rect.y + rect.h / 2 }; void import('../engine/staging').then(({ withGrandAt }) => { const x = withGrandAt(getState().project, s.id, { lightAt: light }); if (x) update(() => x); }); return true; }
  if (touch) { const tap = { x: rect.x + rect.w / 2, y: rect.y + rect.h / 2 }; if (s.stage?.moment?.kind === 'vit') { void import('../engine/moments').then(({ withAlive }) => { update((x) => withAlive(x, s.id, pen === 'flotte' ? { taps: [...(s.stage!.moment!.alive?.taps ?? []), tap] } : pen === 'passe' ? { flyAt: tap } : { punchAt: tap, punch: +Math.min(Math.max(0.2, s.duration - 0.9), Math.max(0.2, local)).toFixed(2) })); void giveLife(s.id); }); } return true; }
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
/** the panels whose preparation was announced: said once each, however many things are chosen in the meantime */
const told = new Set<string>();
/** a panel prepared to come alive, with a word when it takes a while, and one when it could not */
export async function giveLife(id: string): Promise<void> {
  const [{ ensureLayers }, { aliveFor }] = await Promise.all([import('../engine/layers'), import('../engine/aliveShot')]), here = () => { const p = getState().project, s = p.shots.find((q) => q.id === id); return s ? { p, s } : null; }, q = here();
  if (!q || aliveFor(q.p, q.s)) return;
  const slow = setTimeout(() => !told.has(id) && told.add(id) && toast('Forge découpe la case pour l’animer : quelques secondes, une seule fois.', 'info'), 900);
  await ensureLayers(q.p, q.s).catch(() => undefined); clearTimeout(slow);
  const now = here(), A = now && aliveFor(now.p, now.s)?.A;
  if (now?.s.stage?.moment?.kind !== 'vit') return;
  if (!A) toast('Forge n’a pas pu animer cette case : elle reste comme elle est.', 'error');
  else {
    // said as it is: what Forge found in this drawing, and what it did not
    const M = A.more, c = now.s.stage.moment.alive ?? {}, found = [A.floats && 'ce qui flotte', M?.flow === 'feu' && 'le feu', M?.flow === 'fumee' && 'la fumée', M?.flow === 'eau' && 'l’eau', M?.spark && 'l’énergie', M?.lids.some(Boolean) && 'les paupières', M?.mouth && 'la bouche', M?.fist && 'le coup', M?.fly && 'ce qui traverse'].filter(Boolean);
    const lost = c.punch !== undefined && !M?.fist ? 'Forge n’a pas trouvé le poing ni l’arme : clic droit > Case vivante > « Toucher ce qui bouge ».' : c.flyAt && !M?.fly ? 'Forge n’a pas pu découper ce que tu as touché : essaie un autre endroit.' : '';
    toast(lost || `La case vit : ${found.length ? `lumière, profondeur, ${found.join(', ')}` : 'lumière, souffle, profondeur'}.${found.length ? '' : ' Une cape, un poing ? Clic droit > Case vivante > « Toucher ce qui bouge ».'}`, lost ? 'error' : 'info');
  }
}
/** the marks of a shot taken away, also from the other shots of its sentence, which carry them too */
export const withoutMarks = (p: Project, s: Shot): Project => ({ ...p, shots: p.shots.map((q) => { if (!q.point || (q.id !== s.id && !(s.match && q.match?.sentence === s.match.sentence))) return q; const { point: _, ...rest } = q; return rest; }) });
