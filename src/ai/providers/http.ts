import { wavOf } from '../../engine/wav';
import { AiError } from '../types';
import { scrub } from '../vault';

/** fetch + uniform error classes: bad key, quota (with Retry-After), network, server, bad request */
export async function call(url: string, init: RequestInit, who: string): Promise<Response> {
  let res: Response;
  try { res = await fetch(url, init); }
  catch (e) {
    if ((e as Error).name === 'AbortError') throw e;
    throw new AiError('network', `${who} injoignable (réseau coupé, serveur arrêté ou appel bloqué par le navigateur).`);
  }
  if (res.ok) return res;
  let msg = res.statusText;
  try { const d = await res.clone().json(); msg = d?.error?.message ?? d?.error ?? d?.message ?? msg; if (typeof msg !== 'string') msg = JSON.stringify(msg); } catch { try { msg = (await res.text()).slice(0, 200) || msg; } catch { /* */ } }
  msg = scrub(String(msg));
  const ra = Number(res.headers.get('retry-after'));
  if (res.status === 401 || res.status === 403 || (res.status === 400 && /api[ _-]?key|unauthori[sz]ed|invalid.*key/i.test(msg))) throw new AiError('auth', `${who} : clé refusée (${msg}).`, { status: res.status });
  if (res.status === 429 || res.status === 402) throw new AiError('quota', `${who} : quota ou crédit épuisé (${msg}).`, { status: res.status, retryAfter: Number.isFinite(ra) && ra > 0 ? ra : 60 });
  if (res.status >= 500) throw new AiError('server', `${who} : service en panne (${res.status}).`, { status: res.status });
  throw new AiError('bad-request', `${who} : requête refusée (${msg}).`, { status: res.status });
}

/** 16 kHz mono PCM → WAV */
export const wav = (pcm: Float32Array, sr = 16000): Blob => wavOf([pcm], sr);
