import type { Project } from '../types';
import { STUDIOS, studioChecks, studioReady, type Check } from './studios';
import type { StudioId } from './commands';

/**
 * ONE WAY THROUGH FORGE — four steps over the eight studios, and the one thing to do next, read from the project.
 * The top bar shows the steps and a single main button; everything else stays in the menus.
 */
export type StepId = 'matter' | 'edit' | 'finish' | 'publish';
export interface Step { id: StepId; label: string; hint: string; studios: StudioId[]; /** the few commands of this step worth a button; the others wait behind « Plus » */ main: string[] }
export const STEPS: Step[] = [
  { id: 'matter', label: 'Matière', hint: 'Ta voix, ton texte, tes planches', studios: ['script', 'visual'], main: ['pages', 'voice', 'record-voice', 'script-write'] },
  { id: 'edit', label: 'Montage', hint: 'Les plans, les mouvements, les sous-titres', studios: ['editing', 'motion'], main: ['auto', 'phrase-review', 'ai-assist', 'watch'] },
  { id: 'finish', label: 'Finition', hint: 'Son, couleur, contrôle', studios: ['audio', 'finishing'], main: ['music', 'pro-finish', 'weak', 'qc'] },
  { id: 'publish', label: 'Publication', hint: 'Export, plateformes, miniature', studios: ['publishing'], main: ['publish-ready', 'export', 'thumb', 'short'] },
];

export const stepChecks = (p: Project, s: Step): Check[] => s.studios.flatMap((id) => studioChecks(p, id));
const stepReady = (p: Project, s: Step) => s.studios.every((id) => studioReady(p, id) || !studioChecks(p, id).some((c) => c.state !== 'info'));
/** in order: imported pages already make shots, but nothing is edited before the voice and the pages are there */
export const stepsReady = (p: Project): boolean[] => { const r = STEPS.map((s) => stepReady(p, s)); return r.map((v) => v && r[0]); };
/** where a click on a step leads: its first studio that still needs something */
export const stepStudio = (p: Project, s: Step) => STUDIOS.find((x) => x.id === (s.studios.find((id) => !studioReady(p, id)) ?? s.studios[0]))!;

export type NextId = 'voice' | 'pages' | 'edit' | 'export';
/** the main button: null on an empty project, where the welcome screen asks for everything itself */
export function nextAction(p: Project): { id: NextId; label: string; why: string } | null {
  const voice = !!p.aroll || p.audio.some((a) => a.kind === 'voice'), pages = p.pages.some((g) => !g.skip);
  if (!voice && !pages) return null;
  if (p.shots.some((s) => s.auto && s.match)) return { id: 'export', label: 'Exporter', why: 'Le montage est fait : contrôle puis export' };
  if (!voice) return { id: 'voice', label: 'Ajouter ma voix', why: 'Fichier du micro ou du téléphone : le montage démarre dès qu’elle est là' };
  if (!pages) return { id: 'pages', label: 'Ajouter mes planches', why: 'PDF, CBZ, CBR ou images : le montage démarre dès qu’elles sont là' };
  return { id: 'edit', label: 'Faire le montage', why: 'Ta voix et tes planches sont là : Forge monte tout seul' };
}
