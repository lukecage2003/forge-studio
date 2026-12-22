import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname } from 'node:path';
import { compileFunction, constants } from 'node:vm';
import { beforeAll, describe, expect, it } from 'vitest';
// the grammar engine of WebLLM itself (same version): what it accepts is what a local model can write
import { analyseSchema, assistantSchema, placeSchema, punctuateSchema, reviewSchema, stressSchema, type Schema } from '../src/ai/schemas';

interface Engine {
  TokenizerInfo: { createTokenizerInfo: (v: string[], type: string, space: boolean) => Promise<unknown> };
  GrammarCompiler: { createGrammarCompiler: (t: unknown) => Promise<{ compileJSONSchema: (s: string, ws: boolean, i?: number, sep?: unknown, strict?: boolean, max?: number) => Promise<unknown> }> };
  GrammarMatcher: { createGrammarMatcher: (c: unknown, stop?: number[], end?: boolean) => Promise<{ _acceptString: (s: string) => boolean; isTerminated: () => boolean; dispose: () => void }> };
}
let accepts: (schema: Schema, answer: unknown) => Promise<boolean>;
beforeAll(async () => {
  // the package is a CommonJS bundle labelled as an ES module: loaded as what it is
  const req = createRequire(import.meta.url), file = req.resolve('@mlc-ai/web-xgrammar');
  const module = { exports: {} as Engine };
  const run = compileFunction(readFileSync(file, 'utf8'), ['exports', 'module', 'require', '__filename', '__dirname'], { filename: file, importModuleDynamically: constants.USE_MAIN_CONTEXT_DEFAULT_LOADER });
  run.call(globalThis, module.exports, module, req, file, dirname(file));
  const X = module.exports;
  const vocab = ['</s>', ...Array.from({ length: 95 }, (_, i) => String.fromCharCode(32 + i))];
  const comp = await X.GrammarCompiler.createGrammarCompiler(await X.TokenizerInfo.createTokenizerInfo(vocab, 'raw', false));
  accepts = async (schema, answer) => {
    // the exact call WebLLM makes for `response_format: { type: 'json_object', schema }`
    const g = await comp.compileJSONSchema(JSON.stringify(schema), true, undefined, undefined, true, 16);
    const m = await X.GrammarMatcher.createGrammarMatcher(g, undefined, true);
    const ok = m._acceptString(typeof answer === 'string' ? answer : JSON.stringify(answer)) && m.isTerminated();
    m.dispose();
    return ok;
  };
}, 30_000);

const S = assistantSchema({ shotIds: ['s_1', 's_2'], commandIds: ['export'], rush: false, voice: true });
const say = (...propositions: unknown[]) => ({ resume: 'Voilà ce que je propose : « plus court ».', propositions });

describe('réponses imposées aux IA locales', () => {
  it('accepte une vraie réponse, accents compris', async () => {
    expect(await accepts(S, say({ type: 'shot.duration', shotId: 's_1', seconds: 3.5, raison: 'trop long' }, { type: 'voice.speed', speed: 1.1, raison: '' }, { type: 'command', id: 'export', raison: 'prêt' }, { type: 'note', text: 'Bien joué' }))).toBe(true);
    expect(await accepts(S, say())).toBe(true);
  });
  it('rend impossibles un plan inventé, une action inconnue, un outil qui n’existe pas', async () => {
    expect(await accepts(S, say({ type: 'shot.delete', shotId: 's_9', raison: '' }))).toBe(false);
    expect(await accepts(S, say({ type: 'format.disk', raison: '' }))).toBe(false);
    expect(await accepts(S, say({ type: 'command', id: 'rm', raison: '' }))).toBe(false);
    expect(await accepts(S, say({ type: 'rush.cut', s: 1, e: 2, raison: '' }))).toBe(false); // no rush in this project
  });
  it('rend impossible un JSON coupé ou entouré de texte', async () => {
    expect(await accepts(S, '{"resume":"ok","propositions":[')).toBe(false);
    expect(await accepts(S, 'Voici : {"resume":"ok","propositions":[]}')).toBe(false);
    expect(await accepts(S, '{"resume":"ok"}')).toBe(false);
  });
  it('un projet vide a quand même un format valable', async () => {
    const e = assistantSchema({ shotIds: [], commandIds: [], rush: false, voice: false });
    expect(await accepts(e, say({ type: 'note', text: 'Importe tes planches' }))).toBe(true);
    expect(await accepts(e, say({ type: 'voice.speed', speed: 1.1, raison: '' }))).toBe(false);
  });
  it('les autres tâches', async () => {
    expect(await accepts(punctuateSchema(2), { lignes: ['Batman arrive.', 'Il tombe.'] })).toBe(true);
    expect(await accepts(punctuateSchema(2), { lignes: ['Batman arrive.'] })).toBe(false);
    expect(await accepts(stressSchema(), { phrases: [{ i: 0, mots: ['tombe'] }] })).toBe(true);
    expect(await accepts(placeSchema(), { plans: [{ i: 0, zones: ['tl', 'br'] }] })).toBe(true);
    expect(await accepts(placeSchema(), { plans: [{ i: 0, zones: ['centre'] }] })).toBe(false);
    expect(await accepts(reviewSchema(), { notes: [{ i: -1, type: 'accroche', constat: 'a', conseil: 'b' }], verdict: 'c' })).toBe(true);
    expect(await accepts(analyseSchema(), { passages: [{ i: 0, role: 'accroche', illustration: '', raison: 'x' }], entites: [{ nom: 'Thor', type: 'personnage' }], sequences: [], visuels: [], rythme: [] })).toBe(true);
  });
});
