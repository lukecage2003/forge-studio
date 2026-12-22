/**
 * Local model on the PROCESSOR (llama.cpp compiled for the browser by wllama, MIT): the way to a private,
 * offline AI for a computer without a usable graphics card. Slower than WebLLM, and it says so. The larger
 * of its two models also looks at pictures (engine/seePanels). Downloaded once, only when the user asks.
 */
import { AiError, type AiAnswer, type ModelInfo, type ProviderAdapter } from '../types';
import { heavy, onRelease } from '../../engine/jobs';
import { hfFile, hfUrl } from '../../engine/hfModel';

const LIB = '4.1.0';
const WASM = `https://cdn.jsdelivr.net/npm/@wllama/wllama@${LIB}/esm/wasm/wllama.wasm`;

const QWEN3 = (f: string) => hfUrl('Qwen/Qwen3-VL-2B-Instruct-GGUF', '52d6c8ffea26cc873ac5ad116f8631268d7eb503', f);
interface LocalModel { label: string; mb: number; files: string[]; caps: ModelInfo['caps']; /** GB of memory it needs */ memory: number }
/** both Apache-2.0 */
export const WLLAMA: Record<string, LocalModel> = {
  'qwen3-vl-2b': { label: 'Qwen3-VL 2B : texte et images · 1,6 Go', mb: 1552, memory: 8, caps: ['text', 'json', 'vision'], files: [QWEN3('Qwen3VL-2B-Instruct-Q4_K_M.gguf'), QWEN3('mmproj-Qwen3VL-2B-Instruct-Q8_0.gguf')] },
  'qwen2.5-1.5b': { label: 'Qwen2.5 1.5B : texte · 1,1 Go', mb: 1117, memory: 4, caps: ['text', 'json'], files: [hfUrl('Qwen/Qwen2.5-1.5B-Instruct-GGUF', '91cad51170dc346986eccefdc2dd33a9da36ead9', 'qwen2.5-1.5b-instruct-q4_k_m.gguf')] },
};
/** the largest model this computer can hold, or null: under 4 GB the browser would close the page */
export const wllamaFor = (memoryGb: number | null): string | null => ((memoryGb ?? 8) >= 8 ? 'qwen3-vl-2b' : memoryGb! >= 4 ? 'qwen2.5-1.5b' : null);
const memory = () => (typeof navigator === 'undefined' ? null : (navigator as Navigator & { deviceMemory?: number }).deviceMemory ?? null);

type Part = { type: 'text'; text: string } | { type: 'image'; data: ArrayBuffer };
type Answer = { choices: { message: { content?: string | null } }[]; usage?: { prompt_tokens?: number; completion_tokens?: number } };
interface Engine { loadModel: (b: Blob[], o: Record<string, unknown>) => Promise<unknown>; createChatCompletion: (o: Record<string, unknown>) => Promise<Answer>; exit: () => Promise<void> }
let engine: Engine | null = null, loaded = '';
const subs = new Set<(p: number) => void>();
/** download progress, 0..1 */
export const onWllamaProgress = (f: (p: number) => void) => (subs.add(f), () => { subs.delete(f); });

// llama.cpp runs in the same memory family as WebLLM: only one language model at a time
const drop = async () => { const e = engine; engine = null; loaded = ''; await e?.exit().catch(() => {}); };
onRelease('llama', () => { void drop(); });

async function load(id: string): Promise<Engine> {
  const m = WLLAMA[id];
  if (!m) throw new AiError('unsupported', `IA locale : modèle inconnu (${id}).`);
  const gb = memory();
  if (gb != null && gb < m.memory) throw new AiError('unsupported', `IA locale : ce modèle demande ${m.memory} Go de mémoire, cet ordinateur en annonce ${gb}.`);
  if (engine && loaded === id) return engine;
  await drop();
  const got = m.files.map(() => [0, 1]);
  try {
    const blobs: Blob[] = [];
    for (let i = 0; i < m.files.length; i++) blobs.push(await hfFile(m.files[i], (d, t) => { got[i] = [d, t || 1]; const all = m.mb * 1e6; subs.forEach((f) => f(Math.min(1, got.reduce((n, [x]) => n + x, 0) / all))); }));
    const { Wllama } = await import('@wllama/wllama');
    const quiet = { debug() {}, log() {}, warn() {}, error() {} };
    const e = new Wllama({ default: WASM }, { logger: quiet } as never) as unknown as Engine;
    // several cores only where the page is isolated (the PC app); never the graphics card: same answer on every machine
    const threads = self.crossOriginIsolated ? Math.max(1, Math.min(8, Math.ceil((navigator.hardwareConcurrency || 2) / 2))) : 1;
    await e.loadModel(blobs, { n_ctx: 4096, n_threads: threads, n_gpu_layers: 0 });
    engine = e; loaded = id;
    return e;
  } catch (e) {
    throw e instanceof AiError ? e : new AiError('server', `IA locale : chargement impossible (${(e as Error).message}).`);
  }
}

/** one question to a local model, with pictures if it sees; the answer follows `schema` when there is one */
export function askLocal(id: string, q: { system?: string; prompt: string; images?: ArrayBuffer[]; schema?: Record<string, unknown>; maxTokens?: number }): Promise<AiAnswer> {
  return heavy('llama', async () => {
    const e = await load(id);
    const content: string | Part[] = q.images?.length ? [...q.images.map((data) => ({ type: 'image' as const, data })), { type: 'text', text: q.prompt }] : q.prompt;
    let r: Answer;
    try {
      r = await e.createChatCompletion({
        messages: [...(q.system ? [{ role: 'system', content: q.system }] : []), { role: 'user', content }],
        temperature: 0, max_tokens: q.maxTokens ?? 1024,
        ...(q.schema ? { response_format: { type: 'json_schema', json_schema: { name: 'reponse', schema: q.schema, strict: true } } } : {}),
      });
    } catch (err) {
      // the runtime may be left in a bad state (memory): the next question starts afresh
      await drop();
      throw new AiError('server', `IA locale : ${(err as Error).message}`);
    }
    const text = r.choices?.[0]?.message?.content ?? '';
    if (!text) throw new AiError('invalid-answer', 'IA locale : réponse vide.');
    return { text, usage: { inputTokens: r.usage?.prompt_tokens, outputTokens: r.usage?.completion_tokens } };
  });
}

const bytes = async (url: string) => (await fetch(url)).arrayBuffer();

export const wllama: ProviderAdapter = {
  id: 'wllama',
  listModels: async () => Object.entries(WLLAMA).filter(([, m]) => (memory() ?? 8) >= m.memory)
    .map(([id, m]) => ({ id, provider: 'wllama', label: m.label, caps: m.caps, contextK: 4, price: { input: 0, output: 0 } })),
  async chat(_key, model, task): Promise<AiAnswer> {
    if (task.images?.length && !WLLAMA[model]?.caps.includes('vision')) throw new AiError('unsupported', 'IA locale : ce modèle ne lit pas les images.');
    return askLocal(model, { system: task.system, prompt: task.prompt ?? '', schema: task.schema, images: task.images?.length ? await Promise.all(task.images.map(bytes)) : undefined });
  },
};
