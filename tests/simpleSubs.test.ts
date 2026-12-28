import { describe, it, expect } from 'vitest';
import { chunksOf, chunkAt } from '../src/engine/simpleSubs';
import { stagedSubtitles } from '../src/engine/staging';
import { bareSubtitles } from '../src/engine/render';
import type { Subtitle } from '../src/types';

const text = 'Galactus has eaten worlds for billions of years. Nobody ever stopped him. But in 2016, five heroes decided to try something crazy. Black Panther, Captain Marvel, Blue Marvel, Spectrum and Miss America formed the Ultimates.';
const words = text.split(' ').map((w, i) => ({ w, s: i * 0.3, e: i * 0.3 + 0.25 }));
const subs: Subtitle[] = [{ s: 0, e: words[words.length - 1].e, text, words }];

describe('sous-titres simples', () => {
  it('garde chaque mot, dans l’ordre, en morceaux courts', () => {
    const ch = chunksOf(subs);
    expect(ch.flatMap((c) => c.words.map((w) => w.w)).join(' ')).toBe(text);
    for (const c of ch) {
      expect(c.words.length).toBeLessThanOrEqual(5);
      expect(c.words.length).toBeGreaterThanOrEqual(2);
    }
    // a name is never split
    expect(ch.some((c) => c.words.map((w) => w.w).join(' ').includes('Captain Marvel'))).toBe(true);
  });
  it('un seul morceau à l’écran, sans trou entre deux mots proches', () => {
    const ch = chunksOf(subs);
    for (let t = 0; t < words[words.length - 1].e; t += 0.05) expect(chunkAt(ch, t)).not.toBeNull();
  });
});

import { detectLang } from '../src/engine/lang';
describe('langue du script', () => {
  it('reconnaît le français et l’anglais, s’abstient quand c’est trop court', () => {
    expect(detectLang('Galactus dévore des mondes depuis des milliards d’années. Personne ne l’a jamais arrêté. Mais en 2016, cinq héros ont décidé de tenter quelque chose de fou.')).toBe('fr');
    expect(detectLang('Galactus has eaten worlds for billions of years. Nobody ever stopped him. But in 2016, five heroes decided to try something crazy.')).toBe('en');
    expect(detectLang('Black Panther')).toBeNull();
  });
  it('sous-titres en français : jamais un article seul en fin de morceau', () => {
    const t = 'Personne ne l’a jamais arrêté. Mais en 2016, cinq héros ont décidé de tenter quelque chose de fou. Et ce qu’ils ont fait ensuite a changé l’univers Marvel pour toujours.';
    const ws = t.split(' ').map((w, i) => ({ w, s: i * 0.3, e: i * 0.3 + 0.25 }));
    const ch = chunksOf([{ s: 0, e: ws[ws.length - 1].e, text: t, words: ws }]);
    expect(ch.flatMap((c) => c.words.map((w) => w.w)).join(' ')).toBe(t);
    for (const c of ch) expect(/^(le|la|les|un|une|de|du|des|et|à|ne|que|a|ont)$/i.test(c.words[c.words.length - 1].w), c.words.map((w) => w.w).join(' ')).toBe(false);
  });
});

describe('les mots suivent les cases', () => {
  const said = 'on lui met un appareil comme aux autres : le jour venu il va s’allumer dans la main de tous'.split(' ').map((w, i) => ({ w, s: +(i * 0.3).toFixed(2), e: +(i * 0.3 + 0.25).toFixed(2) })), one: Subtitle[] = [{ s: 0, e: said.at(-1)!.e, text: said.map((w) => w.w).join(' '), words: said }];
  const texts = (l: Subtitle[]) => chunksOf(l).map((c) => c.words.map((w) => w.w).join(' '));
  it('un deux-points sépare deux groupes', () => {
    expect(texts(one).some((t) => /: le/.test(t))).toBe(false);
  });
  it('un groupe ne passe jamais d’une case à la suivante, et chaque mot reste', () => {
    // the new panel comes on screen a hair before « dans »
    const cut = said.find((w) => w.w === 'dans')!.s - 0.05, st = stagedSubtitles(one, [cut]);
    expect(st.flatMap((s) => s.words.map((w) => w.w)).join(' ')).toBe(said.map((w) => w.w).join(' '));
    expect(st.find((s) => s.words.some((w) => w.w === 'dans'))!.words[0].w).toBe('dans'); expect(texts(st)).toEqual(st.map((s) => s.text));
    expect(st.filter((s) => s.s < cut).every((s) => s.e <= cut + 0.06)).toBe(true);
    // a panel that changes far from any word cuts nothing
    expect(stagedSubtitles(one, [said.at(-1)!.e + 2])).toEqual(stagedSubtitles(one));
  });
  it('sans ponctuation à l’écran, deux phrases ne se collent pas', () => {
    const w = 'Il tombe. Elle court.'.split(' ').map((x, i) => ({ w: x, s: i * 0.3, e: i * 0.3 + 0.25 })), two = stagedSubtitles([{ s: 0, e: 1.15, text: 'Il tombe. Elle court.', words: w }]);
    expect(texts(bareSubtitles(two))).toEqual(['Il tombe', 'Elle court']);
  });
});
