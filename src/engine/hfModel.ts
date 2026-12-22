/**
 * Large model files from Hugging Face, downloaded once: pinned to an exact revision (the file can never
 * change under us) and kept in the same browser cache as Whisper, so « Modèles hors ligne » counts and
 * clears them too. The text is also used as is inside the workers, hence plain JavaScript.
 */
export const hfUrl = (repo: string, rev: string, file: string) => `https://huggingface.co/${repo}/resolve/${rev}/${file}`;

/** worker snippet: `hfFile(url, onBytes)` → Blob, from the cache or downloaded with its progress */
export const HF_FILE = `
const hfFile = async (url, onBytes) => {
  const cache = await caches.open('transformers-cache').catch(() => null);
  const hit = cache && await cache.match(url).catch(() => null);
  if (hit) return hit.blob();
  const r = await fetch(url);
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
