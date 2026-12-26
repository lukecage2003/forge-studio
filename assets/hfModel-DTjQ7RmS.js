import{n as e}from"./rolldown-runtime-XKyaHtl9.js";var t=e({hfKept:()=>a}),n=(e,t,n)=>`https://huggingface.co/${e}/resolve/${t}/${n}`,r=`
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
};`,i=(e,t)=>Function(`${r}; return hfFile;`)()(e,t);async function a(e){try{return!!await(await caches.open(`transformers-cache`)).match(e)}catch{return!1}}export{n as a,t as i,i as n,a as r,r as t};