import { withProFinish } from '../engine/pro';
import { isStagingId, withoutStaging, withStagedFinish, type StagingId } from '../engine/staging';
import type { Project } from '../types';

/** the staging the user chose last, kept for the next edits on this computer */
export type StagingChoice = StagingId | 'classique';
const KEY = 'forge.staging';
export function stagingChoice(): StagingChoice {
  try { const v = localStorage.getItem(KEY); if (v === 'classique' || isStagingId(v)) return v; } catch { /* storage off */ }
  return 'cinema';
}
export function rememberStaging(v: StagingChoice) { try { localStorage.setItem(KEY, v); } catch { /* storage off */ } }

/** the same edit put on screen another way: same voice, same panels, one undo step */
export function withStagingChoice(p: Project, v: StagingChoice): Project {
  if (v !== 'classique') return withStagedFinish(p, v);
  return p.staging ? withProFinish(withoutStaging(p)) : p;
}
