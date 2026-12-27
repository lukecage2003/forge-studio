/**
 * THE NAME OF EACH HERO THE FIRST TIME HE IS SEEN — only when the user asks for it. A name comes from the cast, the script or
 * the research; it is shown on the first panel where the hero is known to be drawn while the voice speaks of him, else on the
 * first panel shown when he is named. One name for each, never two on the same panel. Pure.
 */
import type { Project, Shot } from '../types';
import { heroesSaid, sameHero, shows } from './heroes';
import { narrationWords } from './narration';
import { layoutShots } from './timeline';

export const hasNames = (p: Project) => p.shots.some((s) => s.nameAuto);
export const withoutNames = (p: Project): Project => (hasNames(p) ? { ...p, shots: p.shots.map((s) => { if (!s.nameAuto) return s; const { nameAuto: _n, nameTag: _t, ...x } = s; return x as Shot; }) } : p);
export function withNames(p0: Project): { project: Project; names: string[] } {
  const p = withoutNames(p0), t = layoutShots(p), heard = heroesSaid(p, narrationWords(p)), names: string[] = [], at = new Map<string, string>();
  const told = p.shots.flatMap((s) => (s.nameTag ? [s.nameTag] : [])), free = (s: Shot) => !!s.pageId && !s.diagram && !s.nameTag && !at.has(s.id) && s.duration >= 1.1;
  for (const h of heard) {
    if (names.some((n) => sameHero(n, h.name)) || told.some((n) => sameHero(n, h.name))) continue;
    const now = t.find((q) => h.s < q.end), i = now ? t.indexOf(now) : -1; if (i < 0) continue;
    // drawn here or in the next two panels; another hero known to be alone in the picture never gets this name
    const near = t.slice(i, i + 3), on = near.find((q) => free(q.shot) && shows(q.shot, h.name)) ?? near.slice(0, 2).find((q) => free(q.shot) && !q.shot.chars?.length); if (!on) continue;
    at.set(on.shot.id, h.name); names.push(h.name);
  }
  return { project: at.size ? { ...p, shots: p.shots.map((s) => (at.has(s.id) ? { ...s, nameTag: at.get(s.id), nameAuto: true as const } : s)) } : p, names };
}
