import{n as e}from"./rolldown-runtime-XKyaHtl9.js";import{i as t,t as n}from"./jobs-RYOqn8Jn.js";import{i as r,n as i}from"./hfModel-DfaHNxHW.js";import{n as a,r as o}from"./modelWait-DxMUdv5o.js";var s=e({MODELS_ON_DISK:()=>f,embed:()=>b,meaningFor:()=>d}),c=`https://cdn.jsdelivr.net/npm/@huggingface/transformers@3.5.1`,l=`sentence-transformers/clip-ViT-B-32-multilingual-v1`,u={large:{repo:`Xenova/bge-m3`,rev:`4de13258303883538bd53b696b452bf8099f0858`,pooling:`cls`,options:{dtype:`q8`},label:`compréhension du récit`},small:{repo:`Xenova/multilingual-e5-small`,rev:`761b726dd34fb83930e26aab4e9ac3899aa1fa78`,pooling:`mean`,options:{dtype:`q8`},label:`compréhension du récit`},picture:{repo:l,rev:`58edf8cada9e398793dca955574a48cbb7f18be2`,pooling:`mean`,options:{dtype:`fp32`,model_file_name:`model_quint8_avx2`},label:`phrases ↔ dessins`}},d=e=>(e??8)>=8?`large`:`small`,f=e=>[u[d(e)],u.picture],p=`
import { pipeline, env } from '${c}';
env.allowLocalModels = false;
let fe = null, loaded = '';
self.onmessage = async (ev) => {
  const { id, texts, model } = ev.data;
  try {
    if (loaded !== model.repo) {
      if (fe) await fe.dispose();
      fe = null; loaded = '';
      const progress_callback = (p) => { if (p.status === 'progress') self.postMessage({ id, type: 'load', p: (p.progress || 0) / 100 }); };
      fe = await pipeline('feature-extraction', model.repo, { ...model.options, revision: model.rev, device: 'wasm', progress_callback });
      loaded = model.repo;
    }
    const out = [];
    // one by one: a text padded to the longest of its batch does not give quite the same vector in a compact model
    for (let i = 0; i < texts.length; i++) {
      const t = await fe(texts[i], { pooling: model.pooling, normalize: true });
      out.push(Float32Array.from(t.data));
      self.postMessage({ id, type: 'step', p: (i + 1) / texts.length });
    }
    self.postMessage({ id, type: 'done', out });
  } catch (e) { self.postMessage({ id, type: 'error', message: String(e && e.message || e) }); }
};`,m=null,h=0,g=new Map;t(`meaning`,()=>{m?.terminate(),m=null});var _=null,v=()=>_??=(async()=>{let e=await(await i(r(l,u.picture.rev,`2_Dense/model.safetensors`))).arrayBuffer(),t=Number(new DataView(e).getBigUint64(0,!0)),[n,a]=JSON.parse(new TextDecoder().decode(new Uint8Array(e,8,t)))[`linear.weight`].data_offsets;return new Float32Array(e.slice(8+t+n,8+t+a))})().catch(e=>{throw _=null,e});function y(e,t){let n=e.length/t.length,r=new Float32Array(n),i=0;for(let a=0;a<n;a++){let n=0;for(let r=0;r<t.length;r++)n+=e[a*t.length+r]*t[r];r[a]=n,i+=n*n}return i=Math.sqrt(i)||1,r.map(e=>e/i)}async function b(e,t=`small`,r=`query`,i){let s=u[t],c=e=>`${t}|${t===`small`?r:``}|${e}`,l=[...new Set(e.filter(e=>e&&!g.has(c(e))))];return l.length&&await n(`meaning`,async()=>{let e=t===`picture`?await v():null;m??=new Worker(URL.createObjectURL(new Blob([p],{type:`text/javascript`})),{type:`module`});let n=++h,u=await new Promise((e,c)=>{let u=m,d=e=>{f.done(),u.removeEventListener(`message`,p),c(Error(`Modèle de compréhension : `+e))},f=o(u,e=>{u.terminate(),m===u&&(m=null),d(e.message)},a),p=r=>{let a=r.data;a.id===n&&(f.alive(),a.type===`load`&&i?.(`Chargement du modèle : ${s.label} (une seule fois)…`,a.p),a.type===`step`&&i?.(t===`picture`?`Tes phrases face aux dessins…`:`Compréhension du récit…`,a.p),a.type===`error`&&d(a.message),a.type===`done`&&(f.done(),u.removeEventListener(`message`,p),e(a.out)))};u.addEventListener(`message`,p),u.postMessage({id:n,texts:t===`small`?l.map(e=>`${r}: ${e}`):l,model:s})});l.forEach((t,n)=>g.set(c(t),e?y(e,u[n]):u[n]))}),e.map(e=>g.get(c(e))??new Float32Array)}export{s as n,d as r,b as t};