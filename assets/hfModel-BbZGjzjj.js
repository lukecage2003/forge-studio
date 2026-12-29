import{n as e}from"./rolldown-runtime-XKyaHtl9.js";var t=e({hfKept:()=>s}),n=(e,t,n)=>`https://huggingface.co/${e}/resolve/${t}/${n}`,r=`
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
};`,i=`${r}
{ const plain = self.fetch.bind(self); self.fetch = (u, init) => patient(u, init, () => self.postMessage({ id: 0, waiting: true }), plain); }`,a=`${r}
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
};`,o=(e,t)=>Function(`${a}; return hfFile;`)()(e,t);async function s(e){try{return!!await(await caches.open(`transformers-cache`)).match(e)}catch{return!1}}export{t as a,s as i,i as n,n as o,o as r,a as t};