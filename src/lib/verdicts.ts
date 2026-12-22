import type { Project } from '../types';
import { editContext, type Proposal } from '../ai/tasks';
import { download } from './util';

/**
 * What the user accepted or refused among the assistant's proposals, kept in this browser. Exported as JSONL in
 * the « prompt / completion / label » form that TRL (Hugging Face, Apache-2.0) reads to train a language model
 * on preferences (KTO): see outils/entrainement. Nothing is sent. The text of the edit is in the file, so the
 * export is only made when the user asks for it.
 */
export interface Verdict { prompt: string; completion: string; label: boolean; at: string }
const KEY = 'forge.verdicts', MAX = 400;

export const verdicts = (): Verdict[] => { try { const a = JSON.parse(localStorage.getItem(KEY) || '[]'); return Array.isArray(a) ? a : []; } catch { return []; } };

/** the edit as it was when the choice was made */
export function noteVerdict(p: Project, proposal: Proposal, label: boolean) {
  if (proposal.type === 'note') return;
  const row: Verdict = { prompt: `Propose une amélioration de ce montage.\n${editContext(p).slice(0, 3000)}`, completion: JSON.stringify(proposal), label, at: new Date().toISOString() };
  try { localStorage.setItem(KEY, JSON.stringify([...verdicts(), row].slice(-MAX))); } catch { /* storage full or blocked */ }
}

export const verdictsJsonl = (v: Verdict[]) => v.map(({ prompt, completion, label }) => JSON.stringify({ prompt, completion, label })).join('\n') + '\n';
export const exportVerdicts = () => download(new Blob([verdictsJsonl(verdicts())], { type: 'application/x-ndjson' }), 'forge-choix.jsonl');
