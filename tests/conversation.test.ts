import { describe, expect, it } from 'vitest';
import { brain, findPassages, lost, matchCommands } from '../src/ai/brain';
import { validProposals } from '../src/ai/tasks';
import { assistantPrompt } from '../src/ai/prompts';
import { newProject, newShot } from '../src/store';
import { commands } from '../src/lib/commands';
import type { Project } from '../src/types';

const catalog = commands().map(({ id, label, group }) => ({ id, label, group }));
const line = (s: number, text: string) => ({ id: 's' + s, s, e: s + 2, text, words: [] }) as never;
const video = (): Project => {
  const p = newProject();
  p.pages = [{ id: 'pg', name: 'p', mediaId: 'm', width: 10, height: 10 } as never];
  p.shots = [newShot(p, { id: 'a', pageId: 'pg', duration: 4 }), newShot(p, { id: 'b', pageId: 'pg', duration: 9 }), newShot(p, { id: 'c', pageId: 'pg', duration: 3 })];
  p.subtitles = [line(0, 'Thor perd son marteau.'), line(5, 'Loki arrive à Asgard.'), line(9, 'Le marteau choisit Jane.')];
  return p;
};

describe('l’assistant comprend sans IA', () => {
  // what people type → the command it must offer first
  it.each([
    ['exporte ma vidéo', 'export'], ['Je veux enregistrer ma voix', 'record-voice'], ['traduis la vidéo en anglais', 'translate-en'], ['fais une miniature youtube', 'thumb'],
    ['importe des planches', 'pages'], ['lance le montage automatique', 'auto'], ['ouvre le storyboard', 'storyboard'], ['mets la vidéo au format 16:9', 'f169'],
    ['ajoute une frise chronologique', 'd-time'], ['télécharger Forge sur mon PC', 'pc-app'], ['ouvre la bibliothèque musicale', 'music'], ['crée l’épisode suivant', 'next-episode'],
  ])('« %s » → %s', (text, id) => expect(brain(text, video(), catalog)?.commands?.[0]).toBe(id));

  it('questions sur le montage : la vraie réponse', () => {
    const p = video();
    expect(brain('combien de plans ?', p, catalog)!.text).toContain('3 plans');
    expect(brain('Quel est le plan le plus long ?', p, catalog)!.text).toContain('plan 2');
    const f = brain('où je parle du marteau ?', p, catalog)!;
    expect(f.found!.map((x) => x.at)).toEqual([0, 9]);
    expect(brain('à quel moment je parle de Hulk ?', p, catalog)!.text).toContain('Rien sur « hulk »');
    expect(findPassages('', p)).toEqual([]);
  });
  it('état de la vidéo : les vrais problèmes, et la prochaine étape une par une', () => {
    const all = brain('qu’est-ce qui ne va pas ?', video(), catalog)!;
    expect(all.text).toContain('Pas encore de voix');
    expect(all.commands).toContain('record-voice');
    expect(brain('que faire ensuite ?', video(), catalog)!.text).toMatch(/^Prochaine étape/);
    expect(brain('analyse cette vidéo', newProject(), catalog)!.commands).toContain('pages');
  });
  it('conversation : oui, annule', () => {
    expect(brain('oui vas-y', video(), catalog)!.applyLast).toBe(true);
    expect(brain('oui mais plus court à la fin', video(), catalog)?.applyLast).toBeFalsy();
    expect(brain('annule', video(), catalog)!.commands).toEqual(['undo']);
  });
  it('une demande ouverte est laissée à l’IA, jamais une réponse inventée', () => {
    for (const t of ['pourquoi Odin a banni Thor ?', 'propose une meilleure phrase de fin', 'raconte-moi la guerre civile de Marvel']) expect(brain(t, video(), catalog)).toBeNull();
    expect(lost('pourquoi Odin a banni Thor ?', catalog).text).toMatch(/sans IA|sûr/);
    expect(matchCommands('', catalog)).toEqual([]);
  });
});

describe('les réponses de l’IA branchée', () => {
  it('nouvelles actions vérifiées contre le projet', () => {
    const p = video();
    const ok = validProposals([
      { type: 'command', id: 'export' }, { type: 'command', id: 'format-disque' },
      { type: 'shot.delete', shotId: 'a' }, { type: 'shot.delete', shotId: 'zz' }, { type: 'shot.motion', shotId: 'b', motion: 'zoom-in' }, { type: 'shot.layout', shotId: 'b', layout: 'hologramme' },
      { type: 'subtitle.replace', from: 'marteau', to: 'Mjolnir' }, { type: 'subtitle.replace', from: 'absent', to: 'x' }, { type: 'music.volume', factor: 50 }, { type: 'subs.size', factor: 1.2 },
    ], p, new Set(['export']));
    expect(ok.map((x) => x.type)).toEqual(['command', 'shot.delete', 'shot.motion', 'subtitle.replace', 'subs.size']);
    expect(ok[3]).toMatchObject({ count: 2 });
    expect(validProposals([{ type: 'command', id: 'export' }], p)).toEqual([]);
  });
  it('la demande porte la conversation, les problèmes connus et les outils', () => {
    const t = assistantPrompt('et la fin ?', 'ctx', { history: [{ from: 'user', text: 'le début est lent' }, { from: 'forge', text: 'Je raccourcis.' }], problems: ['Pas de voix'], commands: [{ id: 'export', label: 'Exporter' }] });
    for (const x of ['le début est lent', 'Je raccourcis.', 'Pas de voix', 'export (Exporter)', 'et la fin ?']) expect(t).toContain(x);
    expect(assistantPrompt('x', 'ctx')).not.toContain('conversation');
  });
});
