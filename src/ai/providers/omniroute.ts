import { AiError, type ModelInfo, type ProviderAdapter } from '../types';
import { getConfig } from '../config';
import { call } from './http';
import { describe, openaiCompat } from './openaiCompat';

/**
 * OmniRoute (github.com/cheaper-inference/OmniRoute, MIT): a program on the user's computer that passes each request
 * to online services. It is NOT a local AI: what it receives leaves the computer, so Forge asks before the first send
 * and never uses it in « local uniquement ».
 * Tried for real on 3.8.55 (2026-12-23), hence the rules below:
 *  - its « auto » routes also go through web chats used without an account (DuckDuckGo): Forge never uses them, only
 *    the list named « forge » that the user makes there with the services he chose;
 *  - a list whose models it does not know to see has its pictures sent to « auto/vision » instead, so to those same
 *    web chats: the first header stops that. The second keeps the prompts whole;
 *  - it says a list costs 0 even with a paid model in it: the price is unknown for Forge, and « Zéro coût » refuses it
 *    until the user states that the account is free.
 */
export const FORGE_LIST = 'forge';
const base = () => (getConfig().providers.omniroute.baseUrl ?? '').replace(/\/$/, '') + '/v1';
const http = openaiCompat({ id: 'omniroute', label: 'OmniRoute', base, headers: () => ({ 'x-omniroute-disabled-guardrails': 'vision-bridge', 'x-omniroute-compression': 'off' }) });

export const omniroute: ProviderAdapter = {
  ...http,
  async listModels(key, signal) {
    if (!key) throw new AiError('auth', 'OmniRoute : aucune clé enregistrée.');
    const d = await (await call(`${base()}/models`, { headers: { Authorization: `Bearer ${key}` }, signal }, 'OmniRoute')).json();
    const raw = ((d.data ?? []) as Parameters<typeof describe>[1][]).find((m) => m.owned_by === 'combo' && m.id === FORGE_LIST);
    if (!raw) throw new AiError('unsupported', `OmniRoute répond, mais il n’a pas de liste nommée « ${FORGE_LIST} » : crée-la dans sa page « Combos ».`);
    // the catalogue does not say whether the models of a list see: the user is told to choose ones that do
    const m: ModelInfo = describe('omniroute', raw);
    return [{ ...m, label: 'Ta liste « forge »', price: null, caps: [...new Set([...m.caps, 'vision' as const])] }];
  },
};
