import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { doubled, holdsTo, setFrench, spellFrench, unpackFrench } from '../src/engine/french';
import { chunkAt, chunksOf, leaves } from '../src/engine/simpleSubs';
import { sameOpening, saidTwice, tongueTwister, wordingAdvice } from '../src/engine/wording';
import { exportSrt, exportVtt } from '../src/engine/export';
import { newProject } from '../src/store';
import type { Subtitle, Word } from '../src/types';

const said = (t: string, step = 0.3): Word[] => t.split(' ').map((w, i) => ({ w, s: i * step, e: i * step + step - 0.02 }));
const subs = (words: Word[]): Subtitle[] => [{ s: words[0].s, e: words[words.length - 1].e, text: words.map((w) => w.w).join(' '), words }];
const lines = (t: string, step?: number) => chunksOf(subs(said(t, step))).map((c) => c.words.map((w) => w.w).join(' '));
const fr = unpackFrench(readFileSync('public/data/francais.txt', 'utf8'));

describe('sous-titres : coupe choisie sur toute la phrase', () => {
  it('ne finit jamais une ligne sur un mot qui appelle le suivant', () => {
    for (const t of ['Elle le regarde droit dans les yeux et lui dit que tout est de sa faute.', 'Une ville entière doit être effacée avec tous ses habitants avant le lever du jour.', 'Le roi y amène les jeunes génies de la ville pour les présenter à ses ancêtres.', 'Un pays caché en avance de plusieurs siècles sur nous.'])
      for (const l of lines(t).slice(0, -1)) expect(holdsTo(l.split(' ').pop()!, 'zzz'), l).toBeLessThan(0.9);
  });
  it('garde la négation entière et chaque ligne lisible', () => {
    const l = lines('Sauf que ce n’est pas notre système solaire mais celui d’un autre monde.');
    expect(l.some((x) => /n’est pas/.test(x))).toBe(true);
    for (const x of l) expect(x.length).toBeLessThanOrEqual(36);
  });
  it('un guillemet seul va avec son mot, un mot-outil entendu deux fois n’est lu qu’une fois', () => {
    expect(lines('« Aide-moi à faire ce que nous allons faire. » Puis il part.').join(' | ')).toMatch(/faire\. »/);
    expect(lines('Une langue si ancienne qu’on qu’on pense à une autre.').join(' ')).toBe('Une langue si ancienne qu’on pense à une autre.');
    expect(doubled('nous', 'nous')).toBe(false);
    expect(doubled('non,', 'non')).toBe(false);
  });
  it('ne clignote pas entre deux phrases proches et laisse le temps de lire', () => {
    const w = [...said('Tout meurt.'), ...said('Tout recommence ailleurs.').map((x) => ({ ...x, s: x.s + 1.1, e: x.e + 1.1 }))], c = chunksOf(subs(w));
    expect(chunkAt(c, 0.95)).not.toBeNull();
    const quick = chunksOf(subs(said('Il était déjà parti.', 0.08)));
    expect(leaves(quick[0], undefined) - quick[0].s).toBeGreaterThanOrEqual(0.8);
  });
});

describe('orthographe de la transcription', () => {
  it('rend ses accents à un mot qui n’existe pas sans eux, jamais à un nom', () => {
    const r = spellFrench(said('Les jeunes genies de la planete Kimono suivent.'), fr);
    expect(r.words.map((w) => w.w).join(' ')).toBe('Les jeunes génies de la planète Kimono suivent.');
    expect(spellFrench(said('Le grand Decide parle de genie.'), fr, ['Decide', 'Genie']).fixed).toEqual([]);
  });
  it('la liste se lit aussi avec les fins de ligne de Windows', () => {
    const win = unpackFrench('0génie\r\n5s\r\n#\r\n0riposte\r\n');
    expect([[...win.accents], [...win.verbs]]).toEqual([[['genie', 'génie'], ['genies', 'génies']], ['riposte']]);
  });
  it('laisse un mot dont les accents peuvent aller de deux façons', () => {
    expect(spellFrench(said('Il revele tout.'), fr).fixed).toEqual([]);
  });
  it('accorde le verbe après un peuple, pas une préposition', () => {
    expect(spellFrench(said('Les Zorgiens riposte, puis Les Zorgiens contre tous.'), fr).words.map((w) => w.w).join(' ')).toBe('Les Zorgiens ripostent, puis Les Zorgiens contre tous.');
    expect(spellFrench(said('Le Zorgiens riposte.'), fr).fixed).toEqual([]);
  });
});

describe('typographie et fichiers de sous-titres', () => {
  it('espaces fines, guillemets et apostrophes, sans toucher aux liens', () => {
    expect(setFrench("L'ombre arrive... Qui est là ? « Moi »")).toBe('L’ombre arrive… Qui est là\u202f? «\u00a0Moi\u00a0»');
    expect(setFrench('https://a.b/c?d=1 à 12:30')).toBe('https://a.b/c?d=1 à 12:30');
    expect(setFrench('1 234 567 morts')).toBe('1\u202f234\u202f567 morts');
  });
  it('écrit le même contenu en .srt et en .vtt', () => {
    const p = { ...newProject(), lang: 'fr' as const, subtitles: subs(said('Qui a fait ça ? Personne <ne> sait.', 0.5)) };
    expect(exportSrt(p)).toContain('00:00:00,000 --> ');
    const v = exportVtt(p);
    expect(v.startsWith('WEBVTT\n\n1\n00:00:00.000 --> ')).toBe(true);
    expect(v).toContain('&lt;ne>');
  });
});

describe('conseils d’écriture', () => {
  it('repère ce qui est dit deux fois', () => { expect(saidTwice('Il monte en haut de la tour.')[0]).toEqual({ said: 'monte en haut', enough: 'monter' }); expect(saidTwice('Il monte la garde.')).toEqual([]); });
  it('repère trois phrases qui commencent pareil', () => { expect(sameOpening(['Il court.', 'Il tombe.', 'Il se relève.'])?.word).toBe('Il'); expect(sameOpening(['Il court.', 'Elle tombe.', 'Il se relève.'])).toBeNull(); });
  it('repère une suite de mots qui fait fourcher la langue', () => { expect(tongueTwister('Ces cinq chasseurs sachant chasser sont là.')).toBeTruthy(); expect(tongueTwister('Le roi présente la relève à ses ancêtres.')).toBeNull(); });
  it('ne dit rien d’un texte propre', () => expect(wordingAdvice(['Tout commence ici.', 'Le roi refuse.', 'Alors la guerre éclate.'])).toEqual([]));
});
