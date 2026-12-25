import { describe, it, expect } from 'vitest';
import { cardLabel, comicCard, creditLine } from '../src/engine/comicInfo';
import { plainLetter, rareLetters, relettered } from '../src/engine/glyphs';
import { answerTime } from '../src/lib/liveness';
import { filesToPages } from '../src/engine/importers';
import { buildPost, seriesOf } from '../src/engine/publish';
import { sourceLabel } from '../src/engine/channelPro';
import { newProject } from '../src/store';
import { strToU8, zipSync } from 'fflate';

const XML = `<?xml version="1.0"?><ComicInfo><Series>Nuit &amp; Brume</Series><Number>007</Number><Title><![CDATA[Le <seuil>]]></Title><Year>2013</Year><Writer>Ana Lenoir, Jo Vidal</Writer><Penciller>Sam Orti</Penciller><Inker>Sam Orti; Lee Brun</Inker><Publisher>Éditions Test</Publisher><Pages><Page Image="0" Type="FrontCover" /><Page Image="1" Type="Story"/></Pages></ComicInfo>`;
describe('la fiche du comics', () => {
  it('lit la série, le numéro et les auteurs', () => {
    const c = comicCard(XML)!;
    expect(c).toEqual({ series: 'Nuit & Brume', number: '007', title: 'Le <seuil>', year: 2013, writers: ['Ana Lenoir', 'Jo Vidal'], artists: ['Sam Orti', 'Lee Brun'], publisher: 'Éditions Test' });
    expect(cardLabel(c)).toBe('Nuit & Brume #7');
    expect(creditLine(c)).toBe('Nuit & Brume #7 (Éditions Test, 2013), scénario : Ana Lenoir, Jo Vidal, dessin : Sam Orti, Lee Brun');
    expect(comicCard('<ComicInfo></ComicInfo>')).toBeNull();
    expect(comicCard('<ComicInfo><Series>&#x110000;&#99999999;</Series></ComicInfo>')).not.toBeUndefined();
  });
  it('suit les pages de l’archive jusqu’au texte de publication, pour les seuls comics montrés', async () => {
    const zip = zipSync({ 'ComicInfo.xml': strToU8(XML), 'p1.jpg': new Uint8Array([1]), 'p2.jpg': new Uint8Array([2]) });
    const { pages, errors } = await filesToPages([new File([zip as BlobPart], 'nb007.cbz')], () => {});
    expect(errors).toEqual([]); expect(pages.map((x) => [x.card?.series, x.hint])).toEqual([['Nuit & Brume', 'FrontCover'], ['Nuit & Brume', 'Story']]);
    const page = { id: 'a', name: pages[1].name, mediaId: 'm', width: 1, height: 1, source: pages[1].source } as never;
    const p = { ...newProject(), name: '', pages: [page], comics: { [pages[1].source]: pages[1].card! } };
    expect(seriesOf(p)).toEqual(['Nuit & Brume']); expect(sourceLabel(p, page)).toBe('Nuit & Brume #7');
    expect(buildPost(p, 'shorts').description).not.toContain('Ana Lenoir');
    const shown = { ...p, shots: [{ id: 's', pageId: 'a', caption: { text: '' } } as never] };
    expect(buildPost(shown, 'shorts').description).toContain('Ana Lenoir, Jo Vidal');
  });
});
describe('lettres rares', () => {
  it('ne retient que ce qui sort du français', () => {
    expect(rareLetters('L’été, cœur « Œuvre » … 12 € — à Noël 🔥 ™')).toEqual([]);
    expect(rareLetters('Tōkyō, Š, Ж')).toEqual(['ō', 'Š', 'Ж']);
    expect([plainLetter('ō'), plainLetter('Š'), plainLetter('ł'), plainLetter('Ж')]).toEqual(['o', 'S', 'l', null]);
    // the words drawn change with the text, their times stay
    const [x] = relettered([{ s: 1, e: 2, text: 'Vers Tōkyō', words: [{ w: 'Vers', s: 1, e: 1.4 }, { w: 'To\u0304kyō', s: 1.4, e: 2 }] }], new Map([['ō', 'o']]));
    expect([x.text, x.words.map((w) => w.w), x.words[1].s]).toEqual(['Vers Tokyo', ['Vers', 'Tokyo'], 1.4]);
  });
});
it('réactivité : la réponse la plus lente, une sur cinquante mise à part', () => {
  const l = [40, 900, 120, 60].map((ms) => ({ ms, on: 'x' }));
  expect(answerTime(l, 4)!.ms).toBe(900); expect(answerTime(l, 60)!.ms).toBe(120); expect(answerTime([], 0)).toBeNull();
});
