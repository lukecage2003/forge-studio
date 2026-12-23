/** Model Registry: the catalogue of each provider as its API returns it, kept between sessions (no secret inside) */
import type { Capability, ModelInfo, ProviderId } from './types';
import { ADAPTERS, INFO } from './providers';
import { keyOf } from './vault';
import { getConfig, setConfig } from './config';

const KEY = 'forge.ai.models';
let cat: Partial<Record<ProviderId, { at: string; models: ModelInfo[] }>> = (() => { try { return JSON.parse(localStorage.getItem(KEY) || '{}'); } catch { return {}; } })();

export async function refreshModels(id: ProviderId, signal?: AbortSignal): Promise<ModelInfo[]> {
  const a = ADAPTERS[id];
  if (!a) return [];
  const models = await a.listModels(keyOf(id), signal);
  cat[id] = { at: new Date().toISOString(), models };
  try { localStorage.setItem(KEY, JSON.stringify(cat)); } catch { /* */ }
  return models;
}
export const modelsOf = (id: ProviderId) => cat[id]?.models ?? [];
export const catalogueDate = (id: ProviderId) => cat[id]?.at ?? null;
export function setCatalogue(id: ProviderId, models: ModelInfo[]) { cat[id] = { at: new Date().toISOString(), models }; }
export function resetCatalogue() { cat = {}; }

/** free models known to read pictures well, best first. List taken from Open Ultron (frontend/src/lib/brain.ts, checked
 *  there on 2026-12-21), Copyright 2026 Nitish, Apache-2.0: see public/licences.txt. Used only when the catalogue still has them. */
const SEES: Partial<Record<ProviderId, string[]>> = {
  openrouter: ['google/gemma-4-26b-a4b-it:free', 'google/gemma-4-31b-it:free', 'nvidia/nemotron-3.5-super-vl:free'],
  nvidia: ['nvidia/nemotron-3-nano-omni-30b-a3b-reasoning', 'nvidia/nemotron-3.5-super-vl-120b-a12b'],
};

/** the model to use on a provider for these needs: the user's choice, else the catalogue, else the provider's hint */
export function pickModel(id: ProviderId, needs: Capability[]): ModelInfo | null {
  const s = getConfig().providers[id];
  const transcribe = needs.includes('transcribe');
  const chosen = transcribe ? s.transcribeModel : s.model;
  const list = modelsOf(id);
  const fits = (m: ModelInfo) => needs.every((n) => m.caps.includes(n) || (n === 'json' && m.caps.includes('text')));
  // the chosen model cannot see: a picture goes to one of the same provider that can
  const own = list.find((m) => m.id === chosen);
  if (chosen && !(needs.includes('vision') && own && !own.caps.includes('vision') && list.some(fits))) return own ?? { id: chosen, provider: id, caps: [...needs], price: id === 'openrouter' ? undefined : null };
  const ok = list.filter(fits);
  if (ok.length) {
    const known = needs.includes('vision') ? (SEES[id] ?? []).map((x) => ok.find((m) => m.id === x)).find((m) => m && (id !== 'openrouter' || isZero(m))) : undefined;
    if (known) return known;
    // prefer verified-free models, then larger context
    return ok.sort((a, b) => Number(isZero(b)) - Number(isZero(a)) || (b.contextK ?? 0) - (a.contextK ?? 0))[0];
  }
  const hint = transcribe ? INFO[id].transcribeHint : INFO[id].hint;
  if (!hint || list.length) return null; // the catalogue says no model fits
  return { id: hint, provider: id, caps: [...needs], price: id === 'openrouter' ? (hint === 'openrouter/free' ? { input: 0, output: 0 } : undefined) : null };
}
export const isZero = (m: ModelInfo) => !!m.price && m.price.input === 0 && m.price.output === 0;

/** the everyday Gemini model of a catalogue: the newest « flash » that reads images, neither a light, a preview nor a special-purpose one (pure) */
export function newestFlash(ids: string[]): string | null {
  const v = (id: string) => Number(/^gemini-(\d+(?:\.\d+)?)-flash$/.exec(id)?.[1] ?? NaN);
  return ids.filter((id) => !Number.isNaN(v(id))).sort((a, b) => v(b) - v(a))[0] ?? (ids.includes('gemini-flash-latest') ? 'gemini-flash-latest' : null);
}
/** the chosen Gemini model was withdrawn: reads the catalogue, keeps the replacement for next time; null when there is none */
export async function currentGemini(gone: string, signal?: AbortSignal): Promise<string | null> {
  const list = await refreshModels('gemini', signal).catch(() => [] as ModelInfo[]);
  const next = newestFlash(list.filter((m) => m.id !== gone).map((m) => m.id));
  if (next) setConfig((c) => ({ ...c, providers: { ...c.providers, gemini: { ...c.providers.gemini, model: next } } }));
  return next;
}
