import { withProFinish } from '../engine/pro';
import { isAngleId, rankAngles, type AngleId } from '../engine/angle';
import { canStage, isStagingId, themesOf, withoutStaging, withStagedFinish, type StagingId } from '../engine/staging';
import { SUBJECTS, subjectOf, type SubjectId } from '../engine/subject';
import type { Project } from '../types';

/** the staging the user chose last, kept for the next edits on this computer */
export type StagingChoice = StagingId | 'classique';
const KEY = 'forge.staging';
export function stagingChoice(): StagingChoice {
  try { const v = localStorage.getItem(KEY); if (v === 'classique' || isStagingId(v)) return v; } catch { /* storage off */ }
  // « Case par case »: the one the user liked on a real issue
  return 'cases';
}
/** the one this video gets: a wide one knows « Case par case » only, whatever vertical staging was chosen last */
export const stagingFor = (p: Project, v = stagingChoice()): StagingChoice => (v === 'classique' || canStage(p, v) || !canStage(p, 'cases') ? v : 'cases');
export function rememberStaging(v: StagingChoice) { try { localStorage.setItem(KEY, v); } catch { /* storage off */ } }

/** the same edit put on screen another way: same voice, same panels, one undo step */
export function withStagingChoice(p: Project, v: StagingChoice): Project {
  if (v !== 'classique') return withStagedFinish(p, v);
  return p.staging ? withProFinish(withoutStaging(p)) : p;
}

/* the angle of each video, latest first: two videos in a row never get the same one */
const ANGLES_KEY = 'forge.angles';
interface Used { p: string; a: AngleId }
const usedAngles = (): Used[] => { try { const v = JSON.parse(localStorage.getItem(ANGLES_KEY) || '[]'); return Array.isArray(v) ? v.filter((u) => u && typeof u.p === 'string' && isAngleId(u.a)) : []; } catch { return []; } };
/** remembered once per video, with the angle it has now */
export function noteAngle(p: Project) {
  if (!p.angle) return;
  try { localStorage.setItem(ANGLES_KEY, JSON.stringify([{ p: p.id, a: p.angle }, ...usedAngles().filter((u) => u.p !== p.id)].slice(0, 12))); } catch { /* storage off */ }
}
/** the angle that suits this story, away from those of the other recent videos; the one it already has stays */
export const angleFor = (p: Project): AngleId => p.angle ?? rankAngles(themesOf(p), usedAngles().filter((u) => u.p !== p.id).map((u) => u.a), SUBJECTS[subjectOf(p)].angles)[0];
/** the same edit seen from another angle, one undo step */
export function withAngle(p: Project, a: AngleId | undefined): Project {
  const x = { ...p, angle: a };
  return p.staging ? withStagedFinish(x, p.staging) : x;
}
/** the kind of video set by hand (undefined: read in the voice again), one undo step */
export function withSubject(p: Project, s: SubjectId | undefined): Project {
  const x: Project = { ...p, subject: s, angle: undefined }, y = { ...x, angle: p.angle && angleFor(x) };
  return p.staging ? withStagedFinish(y, p.staging) : y;
}
