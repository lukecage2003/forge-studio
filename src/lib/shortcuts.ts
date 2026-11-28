import type { Project } from '../types';
import { layoutShots } from '../engine/timeline';

/** every keyboard shortcut of the studio: the one list the help sheet and the inspector show */
export interface Shortcut { keys: string[]; label: string; group: 'Lecture' | 'Montage' | 'Navigation' }
export const SHORTCUTS: Shortcut[] = [
  { keys: ['Espace'], label: 'Lecture / pause', group: 'Lecture' },
  { keys: ['L'], label: 'Lecture', group: 'Lecture' },
  { keys: ['K'], label: 'Pause', group: 'Lecture' },
  { keys: ['J'], label: 'Reculer de 2 s', group: 'Lecture' },
  { keys: ['←', '→'], label: 'Image précédente / suivante', group: 'Lecture' },
  { keys: ['Maj', '←', '→'], label: 'Une seconde avant / après', group: 'Lecture' },
  { keys: ['↑', '↓'], label: 'Coupe précédente / suivante', group: 'Lecture' },
  { keys: ['Début', 'Fin'], label: 'Début / fin de la vidéo', group: 'Lecture' },
  { keys: ['S'], label: 'Couper le plan à la tête de lecture (ou B)', group: 'Montage' },
  { keys: ['['], label: 'Le plan commence à la tête de lecture', group: 'Montage' },
  { keys: [']'], label: 'Le plan finit à la tête de lecture', group: 'Montage' },
  { keys: ['Suppr'], label: 'Supprimer la sélection', group: 'Montage' },
  { keys: ['Ctrl', 'Z'], label: 'Annuler', group: 'Montage' },
  { keys: ['Ctrl', 'Maj', 'Z'], label: 'Rétablir (ou Ctrl Y)', group: 'Montage' },
  { keys: ['A'], label: 'Montage automatique', group: 'Montage' },
  { keys: ['1', '2', '3'], label: 'Rush · Découpe · Aperçu', group: 'Navigation' },
  { keys: ['Ctrl', 'K'], label: 'Toutes les commandes', group: 'Navigation' },
  { keys: ['?'], label: 'Cette fiche', group: 'Navigation' },
  { keys: ['Échap'], label: 'Fermer, désélectionner', group: 'Navigation' },
];

/** the cut points of the main track (shot starts and the end), sorted */
export function cutPoints(p: Project): number[] {
  const t = new Set<number>([0]);
  for (const s of layoutShots(p)) { t.add(+s.start.toFixed(4)); t.add(+s.end.toFixed(4)); }
  return [...t].sort((a, b) => a - b);
}

/** the next cut after t (dir 1) or before it (dir -1); t itself when there is none */
export function nextCut(points: number[], t: number, dir: 1 | -1): number {
  const eps = 1e-3;
  if (dir > 0) return points.find((x) => x > t + eps) ?? t;
  for (let i = points.length - 1; i >= 0; i--) if (points[i] < t - eps) return points[i];
  return t;
}
