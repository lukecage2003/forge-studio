import{n as e}from"./rolldown-runtime-XKyaHtl9.js";import{i as t,t as n}from"./jobs-RYOqn8Jn.js";import{c as r,n as i}from"./hardware-CW7C7scJ.js";import{n as a,r as o}from"./modelWait-DxMUdv5o.js";var s=e({dot:()=>v,embedImages:()=>m,embedTexts:()=>h,packVec:()=>g,unpackVec:()=>_}),c=`https://cdn.jsdelivr.net/npm/@huggingface/transformers@3.5.1`,l=`Xenova/clip-vit-base-patch32`,u=`
import { AutoProcessor, CLIPVisionModelWithProjection, AutoTokenizer, CLIPTextModelWithProjection, RawImage, env } from '${c}';
env.allowLocalModels = false;
let proc = null, vision = null, tok = null, text = null, dev = 'wasm';
${i}
// on the graphics card when it can (fp16/fp32), else the compact model on the processor
const load = async (Cls, what, id) => { const g = await gpuPick(); if (g) { try { const m = await Cls.from_pretrained('${l}', { ...g, progress_callback: prog(id, what) }); dev = 'webgpu'; return m; } catch {} } dev = 'wasm'; return Cls.from_pretrained('${l}', { dtype: 'q8', progress_callback: prog(id, what) }); };
const norm = (d, dim) => { const out = []; for (let k = 0; k < d.length / dim; k++) { const v = d.slice(k * dim, (k + 1) * dim); let n = 0; for (const x of v) n += x * x; n = Math.sqrt(n) || 1; out.push(Array.from(v, (x) => x / n)); } return out; };
const prog = (id, what) => (p) => { if (p.status === 'progress') self.postMessage({ id, type: 'load', what, p: (p.progress || 0) / 100 }); };
self.onmessage = async (ev) => {
  const { id, kind, items } = ev.data;
  try {
    if (kind === 'image') {
      proc ??= await AutoProcessor.from_pretrained('${l}');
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
      tok ??= await AutoTokenizer.from_pretrained('${l}');
      text ??= await load(CLIPTextModelWithProjection, 'texte', id);
      const { text_embeds } = await text(tok(items, { padding: true, truncation: true }));
      self.postMessage({ id, type: 'done', out: norm(text_embeds.data, text_embeds.dims.at(-1)), device: dev });
    }
  } catch (e) { self.postMessage({ id, type: 'error', message: String(e && e.message || e) }); }
};`,d=null,f=0;t(`clip`,()=>{d?.terminate(),d=null});function p(e,t,i){return n(`clip`,()=>new Promise((n,s)=>{d??=new Worker(URL.createObjectURL(new Blob([u],{type:`text/javascript`})),{type:`module`});let c=++f,l=d,p=e=>{m.done(),l.removeEventListener(`message`,h),s(Error(`Modèle image ↔ texte : `+e))},m=o(l,e=>{l.terminate(),d===l&&(d=null),p(e.message)},a),h=e=>{let t=e.data;t.id===c&&(m.alive(),t.type===`load`&&i?.(`Chargement du modèle image ↔ texte (${t.what})…`,t.p),t.type===`step`&&i?.(`Analyse des images…`,t.p),t.type===`error`&&p(t.message),t.type===`done`&&(m.done(),l.removeEventListener(`message`,h),t.device&&r(`Recherche visuelle (CLIP)`,t.device),n(t.out)))};l.addEventListener(`message`,h),l.postMessage({id:c,kind:e,items:t})}))}async function m(e,t){return p(`image`,await Promise.all(e.map(async e=>{try{let t=await createImageBitmap(e,{resizeWidth:336,resizeQuality:`medium`}),n=new OffscreenCanvas(t.width,t.height);return n.getContext(`2d`).drawImage(t,0,0),t.close(),await n.convertToBlob({type:`image/jpeg`,quality:.9})}catch{return e}})),t)}var h=(e,t)=>p(`text`,e,t),g=e=>{let t=Float32Array.from(e),n=``,r=new Uint8Array(t.buffer);for(let e=0;e<r.length;e++)n+=String.fromCharCode(r[e]);return btoa(n)},_=e=>{let t=atob(e),n=new Uint8Array(t.length);for(let e=0;e<t.length;e++)n[e]=t.charCodeAt(e);return new Float32Array(n.buffer)},v=(e,t)=>{let n=0;for(let r=0;r<Math.min(e.length,t.length);r++)n+=e[r]*t[r];return n};export{v as n,m as r,s as t};