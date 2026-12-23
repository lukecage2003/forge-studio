import { beforeEach, describe, expect, it, vi } from 'vitest';
import { askFor, doubtful, look, readChoices, windowsOf, type EyeGuess, type EyePanel, type EyeWork } from '../src/engine/eye';
import { matchMeaning } from '../src/engine/storyMatch';
import { newestFlash, pickModel, resetCatalogue, setCatalogue } from '../src/ai/models';
import { plan, run, setConsentAsker } from '../src/ai/orchestrator';
import { resetConfig } from '../src/ai/config';
import { resetLedger } from '../src/ai/ledger';
import { setAdapter } from '../src/ai/providers';
import { setKey } from '../src/ai/vault';
import { AiError, type AiTask, type ProviderId } from '../src/ai/types';

// 10 pages of 3 panels, 20 sentences told in order
const panels: EyePanel[] = Array.from({ length: 30 }, (_, i) => ({ id: `s${i}`, page: Math.floor(i / 3), text: `balloon ${i}` }));
const sentences = Array.from({ length: 20 }, (_, i) => `Phrase numéro ${i}.`);
const guess: EyeGuess[] = sentences.map((_, i) => ({ panel: Math.min(29, Math.floor(i * 1.5)), alts: [], conf: 0.6 }));
const asked = (prompt: string) => /PHRASES DEMANDÉES : ([\d, ]+)/.exec(prompt)![1].split(', ').map(Number);
const good = (prompt: string, sure = 0.9) => ({ choix: asked(prompt).map((s) => ({ phrase: s, raison: 'vu', cases: [`P${guess[s].panel + 1}`], mouvement: 'approcher', sur: sure })) });
const stop = (last: string) => Object.assign(new Error(`arrêt ${last}`), { last });
const work = (over: Partial<EyeWork>): EyeWork => ({ sentences, panels, guess, services: ['gemini'], ask: async (_, q) => good(q), drawPage: async (n) => `page${n}`, drawPanel: async (i) => `panel${i}`, label: (p) => p, ...over });

describe('lire la réponse', () => {
  it('ne croit que les phrases demandées et les cases montrées', () => {
    const r = readChoices({ choix: [
      { phrase: 0, cases: ['P2', 'P99'], mouvement: 'glisser', sur: 0.8, raison: 'x' }, { phrase: 0, cases: ['P1'], sur: 1 },
      { phrase: 7, cases: ['P1'], sur: 1 }, { phrase: 1, cases: ['P50'], sur: 1 }, { phrase: 2, cases: ['p3'], mouvement: 'exploser', sur: 85 }, null,
    ] }, [0, 1, 2], (i) => i < 5, 'gemini');
    expect(r.map((x) => [x.sentence, x.panels, x.conf, x.move])).toEqual([[0, [1], 0.8, 'glisser'], [2, [2], 0.85, undefined]]);
    expect(readChoices('n’importe quoi', [0], () => true, 'gemini')).toEqual([]);
  });
});

describe('ce qui est montré', () => {
  it('Gemini : tout le numéro en une demande ; les autres : les pages probables du passage', () => {
    expect(windowsOf([...sentences.keys()], guess, panels, { pages: 30, sentences: 80, again: true })).toHaveLength(1);
    const w = windowsOf([...sentences.keys()], guess, panels, { pages: 3, sentences: 5, again: false });
    expect(w).toHaveLength(4);
    for (const x of w) { expect(x.pages.length).toBeLessThanOrEqual(3); expect(x.pages).toContain(panels[guess[x.sentences[2]].panel].page); }
  });
  it('la question porte les phrases voisines et les bulles des seules pages montrées', () => {
    const q = askFor({ sentences: [5, 6], pages: [2] }, sentences, panels);
    expect(q).toContain('[3] '); expect(q).toContain('[8] '); expect(q).not.toContain('[12] ');
    expect(q).toContain('P7 : « balloon 6 »'); expect(q).not.toContain('balloon 9');
  });
});

describe('le relais', () => {
  it('une seule demande suffit quand Gemini répond à tout', async () => {
    const ask = vi.fn(async (_: ProviderId, q: string) => good(q));
    const r = await look(work({ ask }));
    expect(ask).toHaveBeenCalledTimes(1);
    expect(r.choices).toHaveLength(20); expect(r.stopped).toEqual([]);
  });
  it('limite atteinte en route : le suivant ne reçoit que les phrases sans réponse', async () => {
    const seen: number[] = [];
    let n = 0;
    const r = await look(work({ services: ['openrouter', 'groq'], ask: async (by, q) => {
      if (by === 'openrouter') { if (++n > 2) throw stop('quota'); return good(q); }
      seen.push(...asked(q)); return good(q);
    } }));
    expect(seen).toEqual([10, 11, 12, 13, 14, 15, 16, 17, 18, 19]);
    expect(n).toBe(3); // stopped: not asked again
    expect(r.choices.map((c) => c.by)).toEqual([...Array(10).fill('openrouter'), ...Array(10).fill('groq')]);
    expect(r.stopped).toHaveLength(1);
  });
  it('tout est arrêté : ce qui est déjà choisi est gardé, le reste revient à l’IA locale', async () => {
    let n = 0;
    const r = await look(work({ services: ['groq'], ask: async (_, q) => { if (++n > 1) throw stop('quota'); return good(q); } }));
    expect(r.choices.map((c) => c.sentence)).toEqual([0, 1, 2, 3, 4]);
  });
  it('envoi refusé : aucun autre service en ligne n’est sollicité, une IA de l’ordinateur oui', async () => {
    const by: ProviderId[] = [];
    await look(work({ services: ['gemini', 'groq', 'ollama'], stays: (p) => p === 'ollama', ask: async (p, q) => { by.push(p); if (p === 'gemini') throw stop('blocked'); return good(q); } }));
    expect(new Set(by)).toEqual(new Set(['gemini', 'ollama']));
  });
  it('réponse coupée : redemandée en deux moitiés', async () => {
    const sizes: number[] = [];
    const r = await look(work({ ask: async (_, q) => { sizes.push(asked(q).length); if (asked(q).length > 10) throw stop('invalid-answer'); return good(q); } }));
    expect(sizes).toEqual([20, 10, 10]); expect(r.choices).toHaveLength(20);
  });
  it('phrases oubliées : redemandées une fois, pas en boucle', async () => {
    const ask = vi.fn(async (_: ProviderId, q: string) => ({ choix: good(q).choix.filter((c) => c.phrase !== 4) }));
    const r = await look(work({ ask }));
    expect(ask.mock.calls.length).toBeLessThanOrEqual(3); expect(r.choices).toHaveLength(19);
  });
  it('deuxième regard : seulement les choix douteux, gardé si plus sûr', async () => {
    const pics: string[][] = [];
    const g2 = guess.map((g, i) => (i === 6 ? { ...g, alts: [20] } : g));
    const r = await look(work({ guess: g2, ask: async (_, q, images) => {
      pics.push(images);
      if (pics.length === 1) return { choix: good(q).choix.map((c) => (c.phrase === 6 ? { ...c, sur: 0.3 } : c)) };
      return { choix: [{ phrase: 6, cases: ['P21'], sur: 0.9, mouvement: 'reculer', raison: 'mieux' }] };
    } }));
    expect(pics[1]).toEqual(['panel9', 'panel20']);
    expect(r.choices[6]).toMatchObject({ panels: [20], move: 'reculer', conf: 0.9 });
  });
  it('une page qui casse l’histoire est douteuse même quand l’IA est sûre', () => {
    const c = [2, 25, 4].map((p, i) => ({ sentence: i, panels: [p], conf: 0.95, by: 'gemini' as const }));
    expect(doubtful(c, guess, panels).map((x) => x.sentence)).toEqual([1]);
  });
});

describe('l’IA locale autour de ce qui est connu', () => {
  it('place les phrases restantes autour des cases vues', () => {
    // nothing in the clue tells the pages apart: only the known panel does
    const list = panels.map((p) => ({ id: p.id, page: String(p.page) })), flat = [{ sim: [0, 1, 2, 3].map(() => list.map(() => 0)), of: list.map((_, i) => i), weight: 1 }];
    const r = matchMeaning(flat, list, new Map([[0, 12], [3, 15]]));
    const at = r.map((x) => Number(x.shotId!.slice(1)));
    expect(at[0]).toBe(12); expect(at[3]).toBe(15);
    expect(at[1]).toBeGreaterThanOrEqual(12); expect(at[2]).toBeLessThanOrEqual(15);
  });
});

describe('orchestrateur', () => {
  const task = (over: Partial<AiTask> = {}): AiTask => ({ kind: 'edit.choose', prompt: 'x', needs: ['text', 'json', 'vision'], data: ['texte', 'images'], json: true, fresh: true, ...over });
  beforeEach(async () => { resetConfig(); resetLedger(); resetCatalogue(); setConsentAsker(async () => true); for (const p of ['gemini', 'groq', 'openrouter'] as ProviderId[]) await setKey(p, `${p}-SECRET-KEY-1234567890`); });
  it('« only » : un seul fournisseur, et la raison de l’arrêt est connue', async () => {
    expect(plan(task({ only: ['groq'] })).map((s) => s.provider)).toEqual(['groq']);
    setAdapter('gemini', { id: 'gemini', listModels: async () => [], chat: async () => { throw new AiError('quota', 'Gemini : quota', { retryAfter: 30 }); } });
    const e = await run(task({ only: ['gemini'] })).catch((x) => x as AiError);
    expect((e as AiError).last).toBe('quota');
    // paused: not called again
    expect(plan(task({ only: ['gemini'] }))[0].skip).toMatch(/pause/);
  });
  it('envoi refusé : dit comme tel', async () => {
    setConsentAsker(async () => false);
    expect(((await run(task({ only: ['gemini'] })).catch((x) => x)) as AiError).last).toBe('blocked');
  });
  it('un modèle Gemini retiré est remplacé par le « flash » actuel', async () => {
    const used: string[] = [];
    const m = (id: string) => ({ id, provider: 'gemini' as const, caps: ['text', 'json', 'vision'] as ('text' | 'json' | 'vision')[], price: null });
    setAdapter('gemini', { id: 'gemini', listModels: async () => [m('gemini-8.1-flash'), m('gemini-9.0-flash-lite'), m('gemini-9.0-pro')], chat: async (_k, id) => { used.push(id); if (used.length === 1) throw new AiError('bad-request', 'retiré', { status: 404 }); return { text: '{"choix":[]}' }; } });
    await run(task({ only: ['gemini'] }));
    expect(used[1]).toBe('gemini-8.1-flash');
    expect(newestFlash(['gemini-2.5-flash', 'gemini-10.0-flash', 'gemini-9.5-flash-image', 'autre'])).toBe('gemini-10.0-flash');
  });
  it('une image va au modèle qui voit, même si un modèle de texte est choisi', () => {
    setCatalogue('groq', [{ id: 'txt', provider: 'groq', caps: ['text', 'json'], price: null }, { id: 'voit', provider: 'groq', caps: ['text', 'json', 'vision'], price: null }]);
    expect(pickModel('groq', ['text', 'vision'])?.id).toBe('voit');
  });
});

describe('modèles gratuits qui voient', () => {
  it('ceux connus pour bien lire les images passent devant, s’ils sont au catalogue et vraiment gratuits', () => {
    const m = (id: string, input = 0, contextK = 1000) => ({ id, provider: 'openrouter' as const, caps: ['text' as const, 'json' as const, 'vision' as const], price: { input, output: input }, contextK });
    resetCatalogue();
    setCatalogue('openrouter', [m('inconnu/vl:free', 0, 9000), m('google/gemma-4-31b-it:free')]);
    expect(pickModel('openrouter', ['text', 'json', 'vision'])?.id).toBe('google/gemma-4-31b-it:free');
    setCatalogue('openrouter', [m('inconnu/vl:free'), m('google/gemma-4-31b-it:free', 2)]);
    expect(pickModel('openrouter', ['text', 'json', 'vision'])?.id).toBe('inconnu/vl:free');
    resetCatalogue();
  });
});
