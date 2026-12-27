import { describe, expect, it } from 'vitest';
import { heldFor, orderOf, Phrases, shotNow } from '../src/engine/spoken';
import { layoutShots, videoDuration } from '../src/engine/timeline';
import { edit } from './stagedEdit';

const said = (...l: string[]) => l.map((t) => orderOf(t)?.do ?? null);
describe('ordres à la voix', () => {
  it('« change cette case », dit de toutes les façons', () => { for (const t of ['Change cette case.', 'change la case', 'Forge, change cette image s’il te plaît', 'Mets une autre case', 'Une autre', 'Essaie autre chose.', 'Alors, remplace ce dessin', 'Trouve-moi une autre image', 'Change-la.', 'Prends une autre image ici']) expect([t, orderOf(t)?.do]).toEqual([t, 'swap']); });
  it('la durée, la lecture, l’annulation', () => {
    expect(said('Plus longtemps.', 'Garde-la plus longtemps', 'Un peu plus long', 'Allonge cette case')).toEqual(['hold', 'hold', 'hold', 'hold']); expect(orderOf('Beaucoup plus court')).toEqual({ do: 'hold', by: -1 }); expect(orderOf('raccourcis cette case')).toEqual({ do: 'hold', by: -0.4 });
    expect(said('Annule.', 'Annule ça', 'Remets comme avant', 'Refais', 'Pause', 'Lecture', 'Reviens au début', 'Suivante', 'La case suivante', 'Va au plan suivant', 'Précédente', 'Reviens à la case d’avant')).toEqual(['undo', 'undo', 'undo', 'redo', 'pause', 'play', 'start', 'next', 'next', 'next', 'prev', 'prev']);
    expect(said('Enlève cette case', 'Supprime-la', 'Musique moins forte', 'Plus de musique', 'Note ça', 'Arrête d’écouter', 'Coupe le micro')).toEqual(['merge', 'merge', 'music', 'music', 'mark', 'stop', 'stop']); expect(orderOf('Va au plan 12')).toEqual({ do: 'shot', n: 12 }); expect(orderOf('case vingt-trois')).toEqual({ do: 'shot', n: 23 });
  });
  it('une négation ou une phrase de plus ne change rien toute seule', () => { expect(said('Ne change pas cette case', 'Change pas cette case, garde-la', 'Touche à rien')).not.toContain('swap'); expect(orderOf('Le voisin est encore en train de téléphoner')).toBeNull(); expect(orderOf('Trouve les passages trop longs dans la vidéo')).toEqual({ do: 'ask', text: 'Trouve les passages trop longs dans la vidéo' }); });
  it('un bruit, un mot perdu ou une phrase inventée par la transcription : rien', () => { expect(said('', 'Euh', 'Merci.', 'Merci d’avoir regardé cette vidéo !', 'Sous-titres réalisés par la communauté', 'Voiture', 'Oui')).toEqual([null, null, null, null, null, null, null]); });
  it('une case tenue plus longtemps prend le temps de la suivante : la voix ne bouge pas', () => {
    const p = edit(), l = layoutShots(p), k = 3, id = l[k].shot.id, r = heldFor(p, id, 0.4)!, m = layoutShots(r.project); expect(m[k].shot.duration - l[k].shot.duration).toBeCloseTo(r.by, 2); expect(m[k + 2].start).toBeCloseTo(l[k + 2].start, 2); expect(videoDuration(r.project)).toBeCloseTo(videoDuration(p), 2);
    const s = heldFor(p, id, -50)!; expect(layoutShots(s.project)[k].shot.duration).toBeCloseTo(0.6, 2); expect(heldFor(s.project, id, -0.4)).toBeNull(); expect(heldFor(p, 'rien', 1)).toBeNull(); expect(shotNow(p, l[k].start + 0.1)?.id).toBe(id);
  });
});
describe('les phrases du micro', () => {
  const block = (a: number, k: number) => Float32Array.from({ length: 512 }, (_, i) => a * Math.sin((i + k * 512) * 0.12) + 0.001 * Math.sin((i + k * 512) * 1.7)), run = (l: [number, number][]) => { const got: number[] = [], p = new Phrases((x) => got.push(x.length / 16000)); let k = 0; for (const [sec, a] of l) for (let i = 0; i < (sec * 16000) / 512; i++) p.push(block(a, k++)); return got; };
  it('une phrase par prise de parole, avec un peu d’avance', () => { const g = run([[1, 0], [1.2, 0.2], [1, 0], [0.8, 0.15], [1, 0]]); expect(g.length).toBe(2); expect(g[0]).toBeGreaterThan(1.6); expect(g[0]).toBeLessThan(2.3); });
  it('une respiration dans la phrase ne la coupe pas ; un claquement n’est pas une phrase', () => { expect(run([[1, 0], [0.6, 0.2], [0.3, 0], [0.6, 0.2], [1, 0]]).length).toBe(1); expect(run([[1, 0], [0.09, 0.6], [1.2, 0]]).length).toBe(0); });
  it('une pièce bruyante : le bruit de fond n’est pas une voix, et une parole sans fin est rendue par morceaux', () => { expect(run([[12, 0.012], [1, 0.2], [1.2, 0.012]]).length).toBeGreaterThanOrEqual(1); expect(run([[1, 0], [20, 0.2], [1, 0]]).every((x) => x < 9.5)).toBe(true); });
});
