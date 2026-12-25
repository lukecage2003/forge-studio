/** The PC app's own AI: a model that reads and looks at pictures, on the graphics card (lib/pcApp, desktop/brain.cjs). Nothing leaves the computer. */
import { AiError, type AiAnswer, type ProviderAdapter } from '../types';
import { heavy, onRelease } from '../../engine/jobs';
import { inPcApp, pcBrain } from '../../lib/pcApp';

const WHO = 'IA de ton PC';
// another large model needs the card: this one gives its memory back
onRelease('brain', () => { void pcBrain('rest'); });

/** the body of a request: the pictures first, as this model expects them, then the question */
export function pcBody(q: { system?: string; prompt?: string; images?: string[]; schema?: unknown; json?: boolean; maxTokens?: number }) {
  const pictures = (q.images ?? []).map((url) => ({ type: 'image_url', image_url: { url } }));
  return {
    // the same question gives the same answer
    temperature: 0, seed: 1, max_tokens: q.maxTokens ?? 3000,
    messages: [...(q.system ? [{ role: 'system', content: q.system }] : []), { role: 'user', content: pictures.length ? [...pictures, { type: 'text', text: q.prompt ?? '' }] : q.prompt ?? '' }],
    ...(q.schema ? { response_format: { type: 'json_schema', json_schema: { name: 'reponse', strict: true, schema: q.schema } } } : q.json ? { response_format: { type: 'json_object' } } : {}),
  };
}

export function askPc(q: Parameters<typeof pcBody>[0], signal?: AbortSignal): Promise<AiAnswer> {
  if (!inPcApp()) throw new AiError('unsupported', `${WHO} : seulement dans l’application PC.`);
  return heavy('brain', async () => {
    signal?.throwIfAborted();
    let r: Response;
    try { r = await fetch('/__ia/chat', { method: 'POST', signal, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(pcBody(q)) }); }
    catch (e) { if ((e as Error).name === 'AbortError') throw e; throw new AiError('server', `${WHO} : elle s’est arrêtée.`); }
    const d = await r.json().catch(() => null) as { choices?: { message?: { content?: string } }[]; usage?: { prompt_tokens?: number; completion_tokens?: number }; error?: { message?: string } } | null;
    if (!r.ok) throw new AiError(r.status === 409 ? 'unsupported' : r.status >= 500 ? 'server' : 'bad-request', `${WHO} : ${d?.error?.message ?? r.status}`, { status: r.status });
    const text = d?.choices?.[0]?.message?.content ?? '';
    if (!text) throw new AiError('invalid-answer', `${WHO} : réponse vide.`);
    return { text, usage: { inputTokens: d?.usage?.prompt_tokens, outputTokens: d?.usage?.completion_tokens } };
  });
}

export const pc: ProviderAdapter = {
  id: 'pc',
  async listModels() {
    const b = await pcBrain();
    return b?.ready ? [{ id: b.model, provider: 'pc', label: b.label, caps: ['text', 'json', 'vision'], contextK: 16, price: null }] : [];
  },
  chat: (_key, _model, task, signal) => askPc(task, signal),
};
