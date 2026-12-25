/**
 * Large model files from Hugging Face, downloaded once: pinned to an exact revision (the file can never
 * change under us) and kept in the same browser cache as Whisper, so « Modèles hors ligne » counts and
 * clears them too. The text is also used as is inside the workers, hence plain JavaScript.
 */
export const hfUrl = (repo: string, rev: string, file: string) => `https://huggingface.co/${repo}/resolve/${rev}/${file}`;

/**
 * worker snippet: `patient(url, init, tick)` is `fetch` that does not give up at the first refusal. The server of the
 * models answers « too many requests » for a few minutes when many are asked at once: giving up there would leave the
 * edit without the model that understands the balloons. `tick` is called while waiting (a silent worker is stopped).
 */
export const PATIENT = `
const patient = async (url, init, tick, ask = fetch.bind(globalThis), pause = 1000) => {
  const waits = [5, 10, 20, 40, 60, 60, 60, 60];
  let cut = 0;
  for (let i = 0; ; i++) {
    let r = null;
    try { r = await ask(url, init); } catch (e) { if (init && init.signal && init.signal.aborted || globalThis.navigator && navigator.onLine === false || ++cut > 2) throw e; }
    if (r && r.status !== 429 && r.status !== 502 && r.status !== 503 && r.status !== 504 || i >= waits.length) return r;
    const said = r ? Number(r.headers.get('retry-after')) : 3;
    for (let s = said > 0 && said <= 60 ? said : waits[i]; s > 0; s -= 10) { tick && tick(); await new Promise((ok) => setTimeout(ok, Math.min(10, s) * pause)); }
  }
};`;
/** the same for a worker whose library downloads by itself: its own `fetch` becomes the patient one */
export const PATIENT_WORKER = `${PATIENT}
{ const plain = self.fetch.bind(self); self.fetch = (u, init) => patient(u, init, () => self.postMessage({ id: 0, waiting: true }), plain); }`;

/** worker snippet: `hfFile(url, onBytes)` → Blob, from the cache or downloaded with its progress */
export const HF_FILE = `${PATIENT}
const hfFile = async (url, onBytes) => {
  const cache = await caches.open('transformers-cache').catch(() => null);
  const hit = cache && await cache.match(url).catch(() => null);
  if (hit) return hit.blob();
  const r = await patient(url, undefined, () => onBytes && onBytes(0, 1));
  if (!r.ok) throw new Error('téléchargement refusé (' + r.status + ')');
  const total = Number(r.headers.get('content-length')) || 0;
  let done = 0, last = 0;
  const body = r.body.pipeThrough(new TransformStream({ transform(c, k) { done += c.length; if (done - last > 2e6 || done === total) { last = done; onBytes && onBytes(done, total); } k.enqueue(c); } }));
  const blob = await new Response(body).blob();
  // a cut connection must not leave half a model behind
  if (total && blob.size !== total) throw new Error('téléchargement incomplet');
  if (cache) await cache.put(url, new Response(blob, { headers: { 'content-type': 'application/octet-stream', 'content-length': String(blob.size) } })).catch(() => {});
  return blob;
};`;

/** the same, for the page itself */
export const hfFile = (url: string, onBytes?: (done: number, total: number) => void): Promise<Blob> =>
  (new Function(`${HF_FILE}; return hfFile;`)() as (u: string, f?: (d: number, t: number) => void) => Promise<Blob>)(url, onBytes);

export async function hfKept(url: string): Promise<boolean> {
  try { return !!(await (await caches.open('transformers-cache')).match(url)); } catch { return false; }
}
