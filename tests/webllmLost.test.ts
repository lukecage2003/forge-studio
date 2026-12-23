import { afterEach, describe, expect, it, vi } from 'vitest';

const LOST = () => Object.assign(new Error('A valid external Instance reference no longer exists.'), { name: 'OperationError' });
let made = 0, dead = 1;
vi.mock('@mlc-ai/web-llm', () => ({
  prebuiltAppConfig: { model_list: [] },
  CreateMLCEngine: async () => {
    const n = ++made;
    return { unload: async () => { throw LOST(); }, chat: { completions: { create: async () => { if (n <= dead) throw LOST(); return { choices: [{ message: { content: `réponse ${n}` } }] }; } } } };
  },
}));
const ask = async () => (await import('../src/ai/providers/webllm')).webllm.chat('', 'm-q4f16_1-MLC', { prompt: 'x' } as never);

describe('IA locale quand la carte graphique se réinitialise', () => {
  afterEach(() => { vi.resetModules(); vi.unstubAllGlobals(); made = 0; });
  it('le moteur perdu est jeté, la question reposée une fois à un neuf', async () => {
    vi.stubGlobal('navigator', { gpu: { requestAdapter: async () => ({ features: new Set(['shader-f16']) }) } }); dead = 1;
    expect((await ask()).text).toBe('réponse 2'); expect(made).toBe(2);
    // the new one is kept
    expect((await ask()).text).toBe('réponse 2'); expect(made).toBe(2);
  });
  it('perdue deux fois : une explication, et la demande suivante repart d’un moteur neuf', async () => {
    vi.stubGlobal('navigator', { gpu: { requestAdapter: async () => ({ features: new Set(['shader-f16']) }) } }); dead = 2;
    await expect(ask()).rejects.toThrow('réinitialisée deux fois'); expect((await ask()).text).toBe('réponse 3');
  });
});
