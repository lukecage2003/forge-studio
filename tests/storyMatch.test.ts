import { describe, expect, it } from 'vitest';
import { fitOf, inContext, linesOf, matchMeaning, namesSaid, onlyNames, phrasesOf, repeatsBalloon, standOut, type Clue } from '../src/engine/storyMatch';
import { balloonNames, hearNames } from '../src/engine/lexicon';
import { project, meaningFor } from '../src/engine/embed';
import { ideasOf } from '../src/engine/narration';

const words = (t: string) => t.split(' ').map((w, i) => ({ w, s: i * 0.3, e: i * 0.3 + 0.28 }));
const text = (w: { w: string }[]) => w.map((x) => x.w).join(' ');

describe('images d’après le sens', () => {
  it('lit chaque phrase avec ses voisines', () => {
    expect(inContext(['a', 'b', 'c'])).toEqual(['a b', 'a b c', 'b c']);
  });

  it('une page qui répond à tout ne gagne pas partout', () => {
    // column 0 is always high; column 1 answers only to the second sentence
    const c: Clue = { sim: [[0.8, 0.3, 0.4], [0.8, 0.75, 0.4], [0.8, 0.3, 0.45]], of: [0, 1, 2], weight: 1 };
    const z = standOut(c);
    expect(z[1][1]).toBeGreaterThan(z[1][0]);
  });

  it('une page sans texte ne compte ni pour ni contre', () => {
    const z = standOut({ sim: [[NaN, 0.2, 0.6], [NaN, 0.6, 0.2]], of: [0, 1, 2], weight: 1 });
    expect(z[0][0]).toBe(0);
    expect(z[1][0]).toBe(0);
  });

  const panels = Array.from({ length: 12 }, (_, j) => ({ id: `c${j}`, page: `p${j >> 1}` }));
  const clue = (best: number[], strong = 0.9): Clue => ({ sim: best.map((b) => panels.map((_, j) => (j === b ? strong : 0.3 + 0.01 * ((j * 7) % 3)))), of: panels.map((_, j) => j), weight: 1 });

  it('une image ne traîne pas : la fin d’une histoire n’est pas une seule image', () => {
    // eight sentences of 3 s, the last panel a little ahead of the others for each of them
    const near = { sim: Array.from({ length: 8 }, () => panels.map((_, j) => (j === panels.length - 1 ? 0.5 : j >= panels.length - 4 ? 0.45 : 0.1))), of: panels.map((_, j) => j), weight: 1 };
    const stay = (a: { shotId: string | null }[]) => { let run = 1, max = 1; a.forEach((x, i) => { run = i && a[i - 1].shotId === x.shotId ? run + 1 : 1; max = Math.max(max, run); }); return max; };
    expect(stay(matchMeaning([near], panels))).toBeGreaterThan(4);
    expect(stay(matchMeaning([near], panels, undefined, Array(8).fill(3)))).toBeLessThanOrEqual(3);
    // a panel the user picked holds as long as they want
    const known = new Map([0, 1, 2, 3, 4, 5, 6, 7].map((i) => [i, 2]));
    expect(new Set(matchMeaning([near], panels, known, Array(8).fill(3)).map((a) => a.shotId)).size).toBe(1);
  });
  it('une bulle qui ne dit qu’un nom ne dit pas ce qui se passe', () => {
    const names = namesSaid(['Trois jeunes, Nino et Lila, arrivent.', 'Alors Lila part.']);
    expect([...names].sort()).toEqual(['lila', 'nino']);
    expect(onlyNames('LILA.. NINO!', names)).toBe(true);
    expect(onlyNames('LILA, RUN!', names)).toBe(false);
    expect(onlyNames('', names)).toBe(false);
  });
  it('suit l’histoire et revient en arrière quand les bulles et le dessin sont d’accord', () => {
    const want = [0, 2, 4, 6, 1, 8, 11];
    expect(matchMeaning([clue(want), clue(want), clue(want)], panels).map((a) => a.shotId)).toEqual(want.map((j) => `c${j}`));
  });

  it('ne saute pas des pages entières pour un indice à peine meilleur', () => {
    // the 2nd sentence is told by panel 2 (next page); panel 10, five pages on, answers a hair better
    const c = clue([0, 2, 4, 6]); c.sim[1][10] = 0.92;
    expect(matchMeaning([c], panels).map((a) => a.shotId)).toEqual(['c0', 'c2', 'c4', 'c6']);
  });

  it('sans aucun indice, avance dans l’ordre des pages', () => {
    const flat: Clue = { sim: Array.from({ length: 6 }, () => panels.map(() => 0.5)), of: panels.map((_, j) => j), weight: 1 };
    const got = matchMeaning([flat], panels).map((a) => Number(a.shotId!.slice(1)));
    for (let i = 1; i < got.length; i++) expect(got[i]).toBeGreaterThanOrEqual(got[i - 1]);
    expect(got[5] - got[0]).toBeGreaterThan(5);
  });

  it('la confiance dit si la page se détache, et propose d’autres pages', () => {
    const r = matchMeaning([clue([0, 4, 8])], panels);
    expect(r.every((a) => a.conf > 0.7)).toBe(true);
    expect(new Set(r[0].alts).size).toBe(r[0].alts.length);
    const flat = matchMeaning([{ sim: [[0.5, 0.5], [0.5, 0.5]], of: [0, 1], weight: 1 }], [{ id: 'a', page: 'p' }, { id: 'b', page: 'q' }]);
    expect(flat.every((a) => a.conf <= 0.5)).toBe(true);
    expect(matchMeaning([], panels)).toEqual([]);
  });

  it('dit ce que vaut chaque case pour chaque phrase, le dessin à part', () => {
    const c = clue([0, 4, 8]), d = { ...clue([1, 5, 9]), drawn: true }, f = fitOf([c, d], panels), best = (r: Float64Array) => r.indexOf(Math.max(...r));
    expect(f.ids).toEqual(panels.map((p) => p.id));
    expect(f.drawn!.map(best)).toEqual([1, 5, 9]);
    expect(fitOf([c], panels).drawn).toBeNull();
    expect(fitOf([c], panels).all.map(best)).toEqual([0, 4, 8]);
    // a drawing is read with what comes before it, never with what the voice has not said yet
    expect(inContext(['a', 'b', 'c'], 1, 0)).toEqual(['a', 'a b', 'b c']);
  });

  it('modèle selon la mémoire, et dernière couche normalisée', () => {
    expect([meaningFor(4), meaningFor(8), meaningFor(undefined)]).toEqual(['small', 'large', 'large']);
    const v = project(Float32Array.from([1, 0, 0, 1, 1, 1]), Float32Array.from([3, 4]));
    expect(v.length).toBe(3);
    expect(Math.hypot(...v)).toBeCloseTo(1, 5);
  });
});

describe('la voix répète une bulle', () => {
  it('phrases de la voix et lignes des bulles, écrites pareil', () => {
    expect(phrasesOf('Plus tard, elle donne l’ordre, ouvrez-les.')).toEqual(['Plus tard, elle donne l’ordre, ouvrez-les.', 'Plus tard.', 'Elle donne l’ordre.', 'Ouvrez-les.']);
    // a script without commas: the words that turn the sentence cut it as well
    expect(phrasesOf('La nuit tombe oui je sais mais on reste')).toEqual(['La nuit tombe oui je sais mais on reste.', 'La nuit tombe.', 'Oui je sais.', 'Mais on reste.']);
    expect(phrasesOf('Jamais il ne ment.')).toEqual(['Jamais il ne ment.']);
    expect(phrasesOf('« Bienvenue au port ! »')).toEqual(['Bienvenue au port !']); expect(phrasesOf('Non.')).toEqual([]);
    expect(linesOf('THE NIGHT FALLS. RUN! SO WE LEAVE-- TOGETHER NOW...')).toEqual(['The night falls.', 'So we leave', 'Together now']); expect(linesOf('')).toEqual([]);
  });
  it('même sens et aucune autre bulle proche : cette case ; sinon rien', () => {
    const far = Array.from({ length: 40 }, (_, k) => 0.4 + (k % 5) * 0.02), row = (at: Record<number, number>) => far.map((v, k) => at[k] ?? v), of = far.map((_, k) => 100 + k);
    const got = (at: Record<number, number>) => repeatsBalloon([row(at)], [7], of).get(7);
    expect([got({ 3: 0.91 }), got({ 3: 0.82 }), got({ 3: 0.75 }), got({ 3: 0.91, 9: 0.88 })]).toEqual([103, 103, undefined, undefined]);
    // over 0.8 but not far above the others: it only talks about the same thing
    expect(repeatsBalloon([[0.82, 0.68, 0.6, 0.5]], [0], [0, 1, 2, 3]).size).toBe(0); expect(repeatsBalloon([[0.9, 0.68, 0.6, 0.5]], [0], [0, 1, 2, 3]).get(0)).toBe(0);
    // two phrases of one sentence: the closest one
    expect(repeatsBalloon([row({ 3: 0.86 }), row({ 5: 0.95 })], [7, 7], of).get(7)).toBe(105); expect(repeatsBalloon([[]], [0], []).size).toBe(0);
  });
});

describe('noms des bulles dans la voix', () => {
  const names = balloonNames(["Z'KORAN! I'LL WAIT.", "WE'RE HERE, N'BALO.", "L'HOMME D'ACCORD DON'T O'CLOCK"]);
  it('garde les noms, pas les contractions ni les élisions', () => expect(names).toEqual(["Z'Koran", "N'Balo"]));
  it('écrit le nom comme la bulle, même coupé en deux', () => {
    expect(text(hearNames(words('zkoran arrive avec un balo, et zekoran sourit'), names).words)).toBe("Z'Koran arrive avec N'Balo, et Z'Koran sourit");
    // the first sound lost, or a neighbour of it: only for a word written as a name
    expect(text(hearNames(words('puis Koran parle, Zporan répond'), names).words)).toBe("puis Z'Koran parle, Z'Koran répond");
    expect(hearNames(words('le koran et la zone'), names).fixed).toBe(0);
  });
  it('ne touche à rien d’autre', () => {
    const t = 'le ballon roule et la corne sonne';
    expect(hearNames(words(t), names)).toEqual({ words: words(t), fixed: 0 });
  });
});

describe('une image par idée', () => {
  const say = (t: string, d = 0.4) => { const w = t.split(' ').map((x, i) => ({ w: x, s: i * d, e: i * d + d - 0.05 })); return { text: t, s: 0, e: w[w.length - 1].e, words: w }; };
  const parts = (t: string, d?: number) => ideasOf([say(t, d)]).map((x) => x.text);
  it('coupe une longue phrase là où elle respire', () => {
    expect(parts('Son frère garde la porte du nord, et sous la montagne il y a une ville, la dernière cité des nains du royaume.')).toEqual([
      'Son frère garde la porte du nord,', 'et sous la montagne il y a une ville,', 'la dernière cité des nains du royaume.']);
  });
  it('laisse entière une phrase courte, ou sans endroit où couper', () => {
    expect(parts('Il tombe, puis se relève.')).toHaveLength(1);
    expect(parts('Le vieux capitaine traverse lentement toute la salle du trône vide')).toHaveLength(1);
  });
  it('ne perd aucun mot, et les idées se suivent', () => {
    const s = say('Elle ouvre la boîte, regarde la carte, comprend enfin le piège, mais il est déjà trop tard pour prévenir les autres.');
    const r = ideasOf([s]);
    expect(r.flatMap((x) => x.words)).toEqual(s.words);
    for (let i = 1; i < r.length; i++) expect(r[i].s).toBeGreaterThanOrEqual(r[i - 1].e);
    expect(r[r.length - 1].e).toBe(s.e);
  });
});
