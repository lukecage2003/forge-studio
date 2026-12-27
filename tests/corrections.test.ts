import { beforeEach, describe, expect, it, vi } from 'vitest';
import { settled, withFix } from '../src/engine/corrections';
import { byTrust, marksOf, noteTrust, rates, weakerThanLocal, betterThanLocal, type Mark } from '../src/engine/trust';
import { onlyInDoubt } from '../src/engine/story';
import { INFO } from '../src/ai/providers';
import { look } from '../src/engine/eye';
import type { Project } from '../src/types';

const R = (x: number, w = 100) => ({ x, y: 0, w, h: 100 });
const shot = (id: string, sentence: string, x: number, by?: string, first = x) => ({ id, pageId: 'p1', rect: R(x), match: { sentence, conf: 0.5, alts: [], source: 'local', by, first: { pageId: 'p1', rect: R(first) } } });
const project = (id: string, shots: unknown[]) => ({ id, shots }) as unknown as Project;

describe('une correction est gardée', () => {
  const p = project('a', [shot('s1', 'Le héros arrive en ville ce soir.', 0), shot('s2', 'Le héros arrive en ville ce soir.', 200), shot('s3', 'Il avance.', 400)]);
  it('la dernière case choisie remplace la précédente ; la deuxième image d’une phrase ne parle pas pour elle', () => {
    const q = withFix(withFix(p, 's1', 'p1', R(200)), 's1', 'p2', R(300));
    expect(q.fixes).toEqual([{ said: 'Le héros arrive en ville ce soir.', pageId: 'p2', rect: R(300) }]);
    expect(withFix(p, 's2', 'p1', R(0)).fixes).toBeUndefined();
  });
  it('retrouvée si la transcription change un mot, jamais devinée', () => {
    const fixes = [{ said: 'Le héros arrive en ville ce soir.', pageId: 'p1', rect: R(200) }], panels = [{ pageId: 'p1', rect: R(0) }, { pageId: 'p1', rect: R(205) }, { pageId: 'p2', rect: R(200) }];
    expect([...settled(fixes, ['Il avance.', 'LE HEROS arrive en ville ce soir !'], panels)]).toEqual([[1, 1]]);
    expect([...settled(fixes, ['Le héros arrive en ville hier soir.'], panels)]).toEqual([[0, 1]]);
    expect(settled(fixes, ['Le méchant quitte la ville.'], panels).size).toBe(0);
    expect(settled(fixes, ['Le héros arrive en ville ce soir.'], [{ pageId: 'p2', rect: R(200) }]).size).toBe(0);
  });
  it('n’est demandée à aucune IA', async () => {
    const ask = vi.fn(async (_by: string, q: string) => ({ choix: /PHRASES DEMANDÉES : ([\d, ]+)/.exec(q)![1].split(', ').map((x) => ({ phrase: +x, cases: ['P1'], sur: 0.9 })) }));
    const r = await look({ sentences: ['a', 'b', 'c'], panels: [{ id: 'x', page: 0 }], guess: [], services: ['gemini'], skip: (i) => i === 1, ask, drawPage: async () => '', drawPanel: async () => '', label: (x) => x });
    expect(r.choices.map((c) => c.sentence)).toEqual([0, 2]);
    expect(ask).toHaveBeenCalledTimes(1);
  });
});

describe('chaque IA notée sur les vidéos finies', () => {
  const store = new Map<string, string>();
  beforeEach(() => { store.clear(); vi.stubGlobal('localStorage', { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v), removeItem: (k: string) => void store.delete(k) }); });
  const mk = (by: string, kept: number, n = 50): Mark[] => [{ p: '1', by, n: n / 2, kept: kept / 2 }, { p: '2', by, n: n / 2, kept: kept / 2 }];
  it('compte les cases gardées ; un nouvel export remplace l’ancien', () => {
    const p = project('a', [shot('s1', 'x', 0, 'Groq'), shot('s2', 'y', 300, 'Groq', 0), shot('s3', 'z', 0)]);
    expect(marksOf(p)).toEqual([{ p: 'a', by: 'Groq', n: 2, kept: 1 }, { p: 'a', by: 'Forge', n: 1, kept: 1 }]);
    noteTrust(p); noteTrust(p);
    expect(rates().find((r) => r.by === 'Groq')).toMatchObject({ n: 2, videos: 1, rate: 0.5 });
  });
  it('l’ordre ne change qu’avec assez de preuves et un écart net', () => {
    const id = (x: string) => x;
    expect(byTrust(['A', 'B'], id, rates([...mk('A', 30), ...mk('B', 46)]))).toEqual(['B', 'A']);
    expect(byTrust(['A', 'B'], id, rates([...mk('A', 44), ...mk('B', 46)]))).toEqual(['A', 'B']);
    expect(byTrust(['A', 'B'], id, rates([...mk('A', 6, 20), ...mk('B', 20, 20)]))).toEqual(['A', 'B']);
    expect(weakerThanLocal('A', rates([...mk('A', 30), ...mk('Forge', 44)]))).toBe(true);
    expect(weakerThanLocal('A', rates(mk('A', 30)))).toBe(false);
    expect(betterThanLocal('A', rates([...mk('A', 48), ...mk('Forge', 44)]))).toBe(true);
    expect(betterThanLocal('A', rates(mk('A', 48)))).toBe(false);
  });
  it('un petit modèle de l’ordinateur, celui de l’application PC compris, ne regarde que les phrases hésitantes, tant que les vidéos finies ne disent pas mieux', () => {
    const two = (by: string, kept: number): Mark[] => ['p1', 'p2'].map((p) => ({ p, by, n: 25, kept: kept / 2 })), L = (x: 'pc' | 'ollama') => INFO[x].label;
    expect([onlyInDoubt('pc', []), onlyInDoubt('ollama', []), onlyInDoubt('lmstudio', []), onlyInDoubt('gemini', [])]).toEqual([true, true, true, false]);
    // the finished videos have the last word, both ways
    expect(onlyInDoubt('pc', rates([...two(L('pc'), 30), ...two('Forge', 44)]))).toBe(true);
    expect(onlyInDoubt('ollama', rates([...two(L('ollama'), 48), ...two('Forge', 44)]))).toBe(false);
    expect(onlyInDoubt('pc', rates([...two(L('pc'), 48), ...two('Forge', 44)]))).toBe(false);
  });
});
