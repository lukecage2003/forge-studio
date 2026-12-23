/**
 * THE EDIT READ AGAIN BY FORGE, once made: what the quality control finds and can put right without a doubt is put
 * right. A correction stays only if it really helps — its remark is gone, no new error, fewer remarks in all — and if
 * no cut moved under the voice. The rest is left to the user, in the quality review.
 */
import type { Project } from '../types';
import { checkProject, type Issue } from './qc';
import { tooFastToRead } from './readTime';
import { layoutShots } from './timeline';
import { narrationWords } from './narration';

/** corrections that never change the story, the framing or the intentions of the staging */
const SAFE = new Set(['Harmoniser les couleurs', 'Remplacer par une coupe', 'Remplacer par des coupes', 'Un seul style', 'Ramener à 100 %', 'Baisser sous la voix', 'Remonter dans la zone sûre', 'Corriger les noms', 'Corriger d’après le script', 'Retirer ces superpositions']);
const SAID: Record<string, string> = {
  'Harmoniser les couleurs': 'couleurs des pages accordées', 'Remplacer par une coupe': 'transitions répétées retirées', 'Remplacer par des coupes': 'transitions gênantes retirées', 'Un seul style': 'schémas d’un seul style',
  'Ramener à 100 %': 'volumes ramenés à la normale', 'Baisser sous la voix': 'musique baissée sous la voix', 'Remonter dans la zone sûre': 'textes sortis de dessous les boutons', 'Corriger les noms': 'noms corrigés', 'Corriger d’après le script': 'mots corrigés d’après le script', 'Retirer ces superpositions': 'images manquantes retirées',
};
const cuts = (p: Project) => layoutShots(p).map((t) => t.start.toFixed(2)).join();

export function correctByItself(p: Project, check: (p: Project) => Issue[] = checkProject): { project: Project; done: string[] } {
  let cur = p, issues = check(p); const done: string[] = [], tried = new Set<string>(), at = cuts(p);
  for (let i = issues.find((x) => x.fix && SAFE.has(x.fix.label)); i; i = issues.find((x) => x.fix && SAFE.has(x.fix.label) && !tried.has(x.fix.label))) {
    const label = i.fix!.label; tried.add(label);
    let next: Project; try { next = i.fix!.apply(cur); } catch { continue; }
    const after = check(next), errors = (l: Issue[]) => l.filter((x) => x.level === 'error').length;
    if (cuts(next) !== at || after.some((x) => x.fix?.label === label) || errors(after) > errors(issues) || after.length >= issues.length) continue;
    cur = next; issues = after; done.push(SAID[label] ?? label);
  }
  return { project: cur, done };
}

/**
 * Balloons nobody has the time to read while the voice is silent: the panel takes the time it needs from the next
 * (or the previous) one, only over silence, so that the voice, the music and the length of the video do not move.
 */
export function withReadingTime(p: Project): { project: Project; longer: number } {
  if (p.aroll) return { project: p, longer: 0 };
  const said = narrationWords(p), silent = (a: number, b: number) => !said.some((w) => w.e > a && w.s < b), KEEP = 1.2;
  let shots = p.shots, longer = 0;
  for (const f of tooFastToRead(p)) {
    const timed = layoutShots({ ...p, shots }), i = timed.findIndex((t) => t.shot.id === f.id), t = timed[i], n = timed[i + 1], b = timed[i - 1];
    const lend = (x?: typeof t) => (x?.shot.auto && x.shot.pageId && !x.shot.diagram && !x.shot.cutout ? x.shot.duration - KEEP : 0);
    if (!t?.shot.auto) continue;
    let want = f.need - t.shot.duration, after = Math.max(0, Math.min(want, lend(n)));
    while (after > 0.05 && !silent(t.end, t.end + after)) after -= 0.1;
    after = after > 0.05 ? after : 0; want -= after;
    let before = Math.max(0, Math.min(want, lend(b)));
    while (before > 0.05 && !silent(t.start - before, t.start)) before -= 0.1;
    before = before > 0.05 ? before : 0;
    // half the way there would still be too fast to read, and would only shorten a neighbour
    if ((t.shot.duration + after + before) * 1.25 < f.need) continue;
    const by: Record<number, number> = { [i]: after + before, [i + 1]: -after, [i - 1]: -before };
    shots = shots.map((s, k) => { if (!by[k]) return s; const duration = +(s.duration + by[k]).toFixed(3); return { ...s, duration, auto: s.auto && { ...s.auto, duration } }; }); longer++;
  }
  return { project: longer ? { ...p, shots } : p, longer };
}
