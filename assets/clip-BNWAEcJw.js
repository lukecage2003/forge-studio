import{n as e}from"./rolldown-runtime-XKyaHtl9.js";import{i as t,t as n}from"./jobs-RYOqn8Jn.js";import{n as r}from"./hfModel-BbZGjzjj.js";import{f as i,i as a,n as o}from"./hardware-Cd7d1Ozr.js";import{n as s,r as c}from"./modelWait-Dvuw5AGF.js";var l=e({dot:()=>b,embedImages:()=>g,embedTexts:()=>_,packVec:()=>v,unpackVec:()=>y}),u=`https://cdn.jsdelivr.net/npm/@huggingface/transformers@3.5.1`,d=`Xenova/clip-vit-base-patch32`,f=`
import { AutoProcessor, CLIPVisionModelWithProjection, AutoTokenizer, CLIPTextModelWithProjection, RawImage, env } from '${u}';
env.allowLocalModels = false;
${r}
${a}
let proc = null, vision = null, tok = null, text = null, dev = 'wasm';
${o}
// on the graphics card when it can (fp16/fp32), else the compact model on the processor
const load = async (Cls, what, id) => { const g = await gpuPick(); if (g) { try { const m = await Cls.from_pretrained('${d}', { ...g, progress_callback: prog(id, what) }); dev = 'webgpu'; return m; } catch {} } dev = 'wasm'; return Cls.from_pretrained('${d}', { dtype: 'q8', progress_callback: prog(id, what) }); };
const norm = (d, dim) => { const out = []; for (let k = 0; k < d.length / dim; k++) { const v = d.slice(k * dim, (k + 1) * dim); let n = 0; for (const x of v) n += x * x; n = Math.sqrt(n) || 1; out.push(Array.from(v, (x) => x / n)); } return out; };
const prog = (id, what) => (p) => { if (p.status === 'progress') self.postMessage({ id, type: 'load', what, p: (p.progress || 0) / 100 }); };
self.onmessage = async (ev) => {
  const { id, kind, items } = ev.data;
  try {
    if (kind === 'image') {
      proc ??= await AutoProcessor.from_pretrained('${d}');
      vision ??= await load(CLIPVisionModelWithProjection, 'image', id);
      const out = [];
      for (let i = 0; i < items.length; i++) {
        const img = await RawImage.fromBlob(items[i]);
        const { image_embeds } = await vision(await proc(img));
        out.push(...norm(image_embeds.data, image_embeds.dims.at(-1)));
        self.postMessage({ id, type: 'step', p: (i + 1) / items.length });
      }
      self.postMessage({ id, type: 'done', out, device: dev });
    } else {
      tok ??= await AutoTokenizer.from_pretrained('${d}');
      text ??= await load(CLIPTextModelWithProjection, 'texte', id);
      const { text_embeds } = await text(tok(items, { padding: true, truncation: true }));
      self.postMessage({ id, type: 'done', out: norm(text_embeds.data, text_embeds.dims.at(-1)), device: dev });
    }
  } catch (e) { self.postMessage({ id, type: 'error', message: String(e && e.message || e) }); }
};`,p=null,m=0;t(`clip`,()=>{p?.terminate(),p=null});function h(e,t,r){return n(`clip`,()=>new Promise((n,a)=>{p??=new Worker(URL.createObjectURL(new Blob([f],{type:`text/javascript`})),{type:`module`});let o=++m,l=p,u=e=>{d.done(),l.removeEventListener(`message`,h),a(Error(`Modèle image ↔ texte : `+e))},d=c(l,e=>{l.terminate(),p===l&&(p=null),u(e.message)},s),h=e=>{let t=e.data;t.id===o&&(d.alive(),t.type===`load`&&r?.(`Chargement du modèle image ↔ texte (${t.what})…`,t.p),t.type===`step`&&r?.(`Analyse des images…`,t.p),t.type===`error`&&u(t.message),t.type===`done`&&(d.done(),l.removeEventListener(`message`,h),t.device&&i(`Recherche visuelle (CLIP)`,t.device),n(t.out)))};l.addEventListener(`message`,h),l.postMessage({id:o,kind:e,items:t})}))}async function g(e,t){return h(`image`,await Promise.all(e.map(async e=>{try{let t=await createImageBitmap(e,{resizeWidth:336,resizeQuality:`medium`}),n=new OffscreenCanvas(t.width,t.height);return n.getContext(`2d`).drawImage(t,0,0),t.close(),await n.convertToBlob({type:`image/jpeg`,quality:.9})}catch{return e}})),t)}var _=(e,t)=>h(`text`,e,t),v=e=>{let t=Float32Array.from(e),n=``,r=new Uint8Array(t.buffer);for(let e=0;e<r.length;e++)n+=String.fromCharCode(r[e]);return btoa(n)},y=e=>{let t=atob(e),n=new Uint8Array(t.length);for(let e=0;e<t.length;e++)n[e]=t.charCodeAt(e);return new Float32Array(n.buffer)},b=(e,t)=>{let n=0;for(let r=0;r<Math.min(e.length,t.length);r++)n+=e[r]*t[r];return n};export{b as n,g as r,l as t};