import{a as e}from"./aiLibs-BHIKN-Ti.js";import{i as t,t as n}from"./jobs-RYOqn8Jn.js";import{t as r}from"./modelWait-Dvuw5AGF.js";var i=`
${e}
ort.env.wasm.numThreads = 1; // too small a model for more
let sess = null;
self.onmessage = async (ev) => {
  const { id, url, pcm } = ev.data;
  try {
    if (!sess) sess = await ort.InferenceSession.create(await (await fetch(url)).arrayBuffer(), { executionProviders: ['wasm'] });
    const N = 512, C = 64, n = Math.ceil(pcm.length / N), out = new Float32Array(n), x = new Float32Array(C + N);
    let state = new ort.Tensor('float32', new Float32Array(256), [2, 1, 128]);
    const sr = new ort.Tensor('int64', BigInt64Array.from([16000n]), []);
    for (let i = 0; i < n; i++) {
      const f = pcm.subarray(i * N, (i + 1) * N);
      x.fill(0, C); x.set(f, C);
      const r = await sess.run({ input: new ort.Tensor('float32', x.slice(), [1, C + N]), state, sr });
      state = r.stateN; out[i] = r.output.data[0];
      x.copyWithin(0, N);
    }
    self.postMessage({ id, out }, [out.buffer]);
  } catch (e) { self.postMessage({ id, error: String(e && e.message || e) }); }
};`,a=null,o=0,s=!1,c=new Map,l=()=>{a?.terminate(),a=null;for(let e of c.values())e(null);c.clear()};t(`vad`,l);function u(e){return s||typeof Worker>`u`||!e.length?Promise.resolve(null):n(`vad`,()=>new Promise(t=>{if(s){t(null);return}let n=e=>{s=!0,console.warn(`Détection de la voix indisponible :`,e),l()};a||(a=new Worker(URL.createObjectURL(new Blob([i],{type:`text/javascript`})),{type:`module`}),a.onmessage=e=>{let{id:t,out:r,error:i}=e.data;if(i){n(i);return}let a=c.get(t);c.delete(t),a?.(r)},a.onerror=()=>n(`le module n’a pas pu se charger (connexion ?)`));let u=++o,d=setTimeout(()=>{c.has(u)&&n(`aucune réponse`)},r+e.length/16);c.set(u,e=>{clearTimeout(d),t(e)});let f=e.slice();a.postMessage({id:u,url:new URL(`./models/silero-vad-v5.onnx`,location.href).href,pcm:f},[f.buffer])}))}export{u as speechProbs};