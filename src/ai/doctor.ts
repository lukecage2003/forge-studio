import { getConfig } from './config';
import { cooling } from './ledger';
import { modelsOf, pickModel } from './models';
import { testProvider } from './orchestrator';
import { INFO, PROVIDERS } from './providers';
import { hasKey } from './vault';
import type { ProviderId } from './types';

/**
 * CHECK-UP — one click: does each AI answer, can it look at the pages, is Forge's own ready offline, and who will
 * do the next auto edit, in which order. Only catalogues are read: nothing of the project leaves, no paid call.
 * A service on pause is not called (the pause it asked for is respected). Idea: OpenJarvis' « doctor » command.
 */
export interface Check { level: 'ok' | 'warn' | 'bad' | 'info'; what: string; say: string }
export interface Checkup { relay: string; checks: Check[] }

const used = (p: ProviderId) => { const c = getConfig(); return p !== 'local' && c.providers[p].enabled && !(INFO[p].needsKey && !hasKey(p)) && (INFO[p].direct || !!c.bridge.token); };
const minutes = (until: number) => { const m = Math.max(1, Math.ceil((until - Date.now()) / 60000)); return m < 90 ? `${m} min` : `${Math.ceil(m / 60)} h`; };

async function service(p: ProviderId): Promise<Check> {
  const what = INFO[p].label, cd = cooling(p);
  if (cd?.why === 'auth') return { level: 'bad', what, say: 'clé refusée : recopie-la dans « Fournisseurs », puis « Tester ».' };
  if (cd) return { level: 'warn', what, say: `en pause encore ${minutes(cd.until)} (${cd.message}). Forge ne la sollicite pas avant ; la suivante prend le relais.` };
  const r = await testProvider(p, AbortSignal.timeout(12000));
  if (!r.ok) return { level: 'bad', what, say: r.message };
  if (p === 'omniroute') return { level: 'ok', what, say: 'répond, ta liste « forge » est trouvée. Il ne dit pas si ses modèles voient les images : à toi d’en choisir qui les voient.' };
  // Gemini always sees; for the others the catalogue says it
  const eye = p === 'gemini' || (modelsOf(p).length > 0 && !!pickModel(p, ['text', 'json', 'vision']));
  return eye ? { level: 'ok', what, say: 'répond, et sait regarder les pages.' } : { level: 'info', what, say: 'répond, mais aucun de ses modèles ne voit les images : textes seulement.' };
}

/** Forge's own models: already on this computer, or still to download */
async function own(): Promise<Check> {
  const what = 'IA locale de Forge';
  const { MODELS_ON_DISK } = await import('../engine/embed');
  const need = MODELS_ON_DISK((navigator as Navigator & { deviceMemory?: number }).deviceMemory);
  try {
    const urls = (await Promise.all((await caches.keys()).map(async (k) => (await (await caches.open(k)).keys()).map((r) => r.url)))).flat();
    const missing = need.filter((m) => !urls.some((u) => u.includes(m.repo) && /\.onnx/.test(u)));
    return missing.length
      ? { level: 'warn', what, say: `${need.length - missing.length} modèle(s) sur ${need.length} sur cet ordinateur. Fais un montage en étant connecté : le reste se télécharge une fois, puis tout marche hors ligne.` }
      : { level: 'ok', what, say: 'prête, même hors ligne : elle finit ce que les autres n’ont pas fait.' };
  } catch { return { level: 'info', what, say: 'toujours disponible ; ce navigateur ne dit pas si ses modèles sont déjà téléchargés.' }; }
}

async function room(): Promise<Check[]> {
  const e = await navigator.storage?.estimate?.().catch(() => null);
  if (!e?.quota) return [];
  const left = (e.quota - (e.usage ?? 0)) / 1e9;
  return left < 3 ? [{ level: 'warn', what: 'Place', say: `${left.toFixed(1)} Go libres pour Forge : libère de la place avant un long export.` }] : [{ level: 'ok', what: 'Place', say: `${Math.round(left)} Go libres pour Forge.` }];
}

export async function checkup(): Promise<Checkup> {
  const list = PROVIDERS.map((x) => x.id).filter(used);
  const checks = [...(await Promise.all([...list.map(service), own()])), ...(await room())];
  if (!list.length) checks.unshift({ level: 'info', what: 'IA en ligne', say: 'aucune clé : tout se fait en local. Une clé Gemini gratuite permet de choisir les cases en regardant les pages.' });
  // the same services as the auto edit, in the same order
  const { openEyes, refusedToSend } = await import('../engine/story');
  if (refusedToSend()) checks.unshift({ level: 'info', what: 'Envoi des pages', say: 'tu l’as refusé : les IA en ligne ne regardent plus les pages jusqu’à la prochaine ouverture de Forge.' });
  const eyes = (await openEyes()).map((x) => INFO[x].label);
  return { relay: [...eyes, 'IA locale de Forge'].join(' → '), checks };
}
