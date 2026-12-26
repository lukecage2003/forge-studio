import{n as e}from"./rolldown-runtime-XKyaHtl9.js";import{o as t,t as n}from"./hardware-DBvaZWCb.js";import{i as r,t as i}from"./jobs-13sp0Z_z.js";import{r as a,t as o}from"./modelWait-DxMUdv5o.js";var s=`
import { pipeline, RawImage, env } from 'https://cdn.jsdelivr.net/npm/@huggingface/transformers@3.5.1';
env.allowLocalModels = false;
${n}
const pipes = {}, devices = {};
async function get(task) {
  if (pipes[task]) return pipes[task];
  let device = 'wasm';
  if (await gpuPick()) device = 'webgpu';
  const prog = (p) => { if (p.status === 'progress') self.postMessage({ type: 'load', task, p: (p.progress || 0) / 100 }); };
  // on the graphics card: fp16 when it has it (q8 is a processor format, slow on a card); refused → processor
  let f16 = false;
  try { const a = device === 'webgpu' && await navigator.gpu.requestAdapter(); f16 = !!a && a.features.has('shader-f16'); } catch {}
  const make = (dev) => task === 'depth'
    ? pipeline('depth-estimation', 'onnx-community/depth-anything-v2-small', { device: dev, dtype: dev === 'webgpu' ? (f16 ? 'fp16' : 'fp32') : 'q8', progress_callback: prog })
    : pipeline('background-removal', 'onnx-community/BiRefNet_lite-ONNX', { device: dev, dtype: dev === 'webgpu' ? (f16 ? 'fp16' : 'fp32') : 'fp32', progress_callback: prog });
  try { pipes[task] = await make(device); } catch (e) { if (device !== 'webgpu') throw e; device = 'wasm'; pipes[task] = await make('wasm'); }
  devices[task] = device;
  return pipes[task];
}
self.onmessage = async (ev) => {
  const { id, task, blob } = ev.data;
  try {
    const p = await get(task);
    const img = await RawImage.fromBlob(blob);
    if (task === 'depth') {
      const out = await p(img);
      const d = out.depth;
      self.postMessage({ id, type: 'done', width: d.width, height: d.height, data: d.data, device: devices[task] }, [d.data.buffer]);
    } else {
      const out = await p(img);
      const r = Array.isArray(out) ? out[0] : out;
      const rgba = r.channels === 4 ? r : r.rgba();
      self.postMessage({ id, type: 'done', width: rgba.width, height: rgba.height, data: rgba.data, device: devices[task] }, [rgba.data.buffer]);
    }
  } catch (e) { self.postMessage({ id, type: 'error', message: String(e && e.message || e) }); }
};`,c=null,l=0;r(`vision`,()=>{c?.terminate(),c=null});function u(e,t,n){return i(`vision`,()=>d(e,t,n))}function d(e,n,r){c??=new Worker(URL.createObjectURL(new Blob([s],{type:`text/javascript`})),{type:`module`});let i=++l;return new Promise((o,s)=>{let l=c,u=a(l,e=>{l.removeEventListener(`message`,d),l.terminate(),c===l&&(c=null),s(e)}),d=n=>{let a=n.data;a.type===`load`&&a.task===e&&r?.(a.p),a.id===i&&(u.done(),l.removeEventListener(`message`,d),a.type===`error`?s(Error(a.message)):(a.device&&t(e===`depth`?`Relief 2.5D (profondeur)`:`Détourage`,a.device),o(a)))};l.addEventListener(`message`,d),l.postMessage({id:i,task:e,blob:n})})}var f=e=>new Promise(t=>e.toBlob(e=>t(e),`image/jpeg`,.9));async function p(e,t,n){let r=document.createElement(`canvas`),i=Math.min(1,518/Math.max(t.w,t.h));r.width=Math.round(t.w*i),r.height=Math.round(t.h*i),r.getContext(`2d`).drawImage(e,t.x,t.y,t.w,t.h,0,0,r.width,r.height);let a=await u(`depth`,await f(r),n),o=document.createElement(`canvas`);o.width=a.width,o.height=a.height;let s=o.getContext(`2d`),c=s.createImageData(a.width,a.height);for(let e=0;e<a.width*a.height;e++){let t=a.data[e];c.data[e*4]=c.data[e*4+1]=c.data[e*4+2]=t,c.data[e*4+3]=255}return s.putImageData(c,0,0),o}async function m(e,t,n){let r=document.createElement(`canvas`),i=Math.min(1,1024/Math.max(t.w,t.h));r.width=Math.round(t.w*i),r.height=Math.round(t.h*i),r.getContext(`2d`).drawImage(e,t.x,t.y,t.w,t.h,0,0,r.width,r.height);let a=await u(`cutout`,await f(r),n),o=document.createElement(`canvas`);return o.width=a.width,o.height=a.height,o.getContext(`2d`).putImageData(new ImageData(new Uint8ClampedArray(a.data),a.width,a.height),0,0),o}async function h(){try{return!!navigator.gpu&&!!await navigator.gpu.requestAdapter()}catch{return!1}}async function g(e,t,n){let r=await p(e,t,n),i=Math.min(1,1024/Math.max(t.w,t.h)),a=Math.round(t.w*i),o=Math.round(t.h*i),s=document.createElement(`canvas`);s.width=a,s.height=o;let c=s.getContext(`2d`,{willReadFrequently:!0});c.drawImage(r,0,0,a,o);let l=c.getImageData(0,0,a,o),u=[];for(let e=0;e<a*o;e+=9)u.push(l.data[e*4]);u.sort((e,t)=>e-t);let d=u[Math.floor(u.length*.6)],f=new Uint8Array(a*o);for(let e=0;e<a*o;e++)f[e]=+(l.data[e*4]>d);let m=new Int32Array(a*o),h=new Int32Array(a*o),g=0,v=0,y=0;for(let e=0;e<a*o;e++){if(!f[e]||m[e])continue;y++;let t=0,n=0;for(h[t++]=e,m[e]=y;t;){let e=h[--t],r=e/a|0,i=e-r*a;n+=l.data[e*4],i>0&&f[e-1]&&!m[e-1]&&(m[e-1]=y,h[t++]=e-1),i<a-1&&f[e+1]&&!m[e+1]&&(m[e+1]=y,h[t++]=e+1),r>0&&f[e-a]&&!m[e-a]&&(m[e-a]=y,h[t++]=e-a),r<o-1&&f[e+a]&&!m[e+a]&&(m[e+a]=y,h[t++]=e+a)}n>v&&(v=n,g=y)}for(let e=0;e<o;e++){let t=-1,n=-1;for(let r=0;r<a;r++)m[e*a+r]===g&&(t<0&&(t=r),n=r);for(let r=0;r<a;r++)l.data[(e*a+r)*4+3]=t>=0&&r>=t&&r<=n&&(m[e*a+r]===g||r>t&&r<n&&_(m,a,o,r,e,g))?255:0}c.putImageData(l,0,0);let b=document.createElement(`canvas`);b.width=a,b.height=o;let x=b.getContext(`2d`);x.filter=`blur(${Math.max(1,a/400)}px)`,x.drawImage(s,0,0);let S=document.createElement(`canvas`);S.width=a,S.height=o;let C=S.getContext(`2d`);return C.drawImage(e,t.x,t.y,t.w,t.h,0,0,a,o),C.globalCompositeOperation=`destination-in`,C.drawImage(b,0,0),S}function _(e,t,n,r,i,a){let o=!1,s=!1;for(let n=i-1;n>=0&&!o;n--)e[n*t+r]===a&&(o=!0);for(let o=i+1;o<n&&!s;o++)e[o*t+r]===a&&(s=!0);return o&&s}var v=e({fillHole:()=>k}),y=`https://cdn.jsdelivr.net/npm/onnxruntime-web@1.22.0/dist/`,b=512,x=`
import * as ort from '${y}ort.webgpu.min.mjs';
ort.env.wasm.wasmPaths = '${y}';
ort.env.wasm.numThreads = self.crossOriginIsolated ? Math.min(4, navigator.hardwareConcurrency || 2) : 1;
let sess = null, device = 'wasm';
async function load(url) {
  if (sess) return sess;
  const res = await fetch(url);
  if (!res.ok) throw new Error('modèle introuvable (' + res.status + ')');
  const buf = await res.arrayBuffer();
  let gpu = false;
  try { gpu = !!(navigator.gpu && await navigator.gpu.requestAdapter()); } catch {}
  if (gpu) { try { sess = await ort.InferenceSession.create(buf, { executionProviders: ['webgpu'] }); device = 'webgpu'; return sess; } catch {} }
  sess = await ort.InferenceSession.create(buf, { executionProviders: ['wasm'] });
  return sess;
}
self.onmessage = async (ev) => {
  const { id, url, rgba, hole } = ev.data, P = ${b*b};
  try {
    const s = await load(url);
    self.postMessage({ id, loaded: true });
    const t = new Float32Array(3 * P);
    for (let i = 0; i < P; i++) for (let c = 0; c < 3; c++) t[c * P + i] = rgba[i * 4 + c] / 255;
    const o = await s.run({ image: new ort.Tensor('float32', t, [1, 3, ${b}, ${b}]), mask: new ort.Tensor('float32', hole, [1, 1, ${b}, ${b}]) });
    const d = o.output.data, out = new Uint8ClampedArray(P * 4);
    for (let i = 0; i < P; i++) { for (let c = 0; c < 3; c++) { const v = d[c * P + i]; if (!Number.isFinite(v)) throw new Error('résultat invalide'); out[i * 4 + c] = v * 255; } out[i * 4 + 3] = 255; }
    self.postMessage({ id, ok: true, out, device }, [out.buffer]);
  } catch (e) { self.postMessage({ id, ok: false, message: String(e && e.message || e) }); }
};`,S=null,C=0,w=!1;r(`lama`,()=>{S?.terminate(),S=null});async function T(e=`auto`){return e===`blur`||w||typeof Worker>`u`?!1:e===`lama`||h()}function E(){return new URL(`./models/lama-512.onnx`,location.href).href}function D(e,t,n){let r=Math.max(24,.45*Math.max(e.w,e.h)),i=Math.max(0,Math.floor(e.x-r)),a=Math.max(0,Math.floor(e.y-r));return{x:i,y:a,w:Math.min(t,Math.ceil(e.x+e.w+r))-i,h:Math.min(n,Math.ceil(e.y+e.h+r))-a}}function O(e){let t=Math.min(1,256/Math.max(e.width,e.height)),n=document.createElement(`canvas`);n.width=Math.max(1,Math.round(e.width*t)),n.height=Math.max(1,Math.round(e.height*t));let r=n.getContext(`2d`,{willReadFrequently:!0});r.drawImage(e,0,0,n.width,n.height);let i=r.getImageData(0,0,n.width,n.height).data,a=n.width,o=n.height,s=-1,c=-1;for(let e=0;e<n.height;e++)for(let t=0;t<n.width;t++)i[(e*n.width+t)*4+3]>8&&(a=Math.min(a,t),s=Math.max(s,t),o=Math.min(o,e),c=Math.max(c,e));return s<0?null:D({x:a/t,y:o/t,w:(s-a+1)/t,h:(c-o+1)/t},e.width,e.height)}async function k(e,n,r,a,s){if(w)return null;let c=document.createElement(`canvas`);c.width=c.height=b;let l=c.getContext(`2d`,{willReadFrequently:!0});l.imageSmoothingQuality=`high`,l.drawImage(e,n.x+s.x/r,n.y+s.y/r,s.w/r,s.h/r,0,0,b,b);let u=l.getImageData(0,0,b,b).data;l.clearRect(0,0,b,b),l.drawImage(a,s.x,s.y,s.w,s.h,0,0,b,b);let d=l.getImageData(0,0,b,b).data,f=new Float32Array(b*b);for(let e=0;e<f.length;e++)f[e]=+(d[e*4+3]>8);let p=await i(`lama`,()=>new Promise(e=>{if(w){e(null);return}let n=S??=new Worker(URL.createObjectURL(new Blob([x],{type:`text/javascript`})),{type:`module`}),r=++C,i,a=(t,r)=>{clearTimeout(i),r&&(w=!0,n.terminate(),S=null,console.warn(`Décor redessiné indisponible :`,r)),e(t)};i=setTimeout(()=>a(null,`aucune réponse`),o),n.onerror=e=>a(null,e.message||`moteur non chargé`),n.onmessage=e=>{let n=e.data;n.id===r&&(n.loaded?(clearTimeout(i),i=setTimeout(()=>a(null,`trop long`),24e4)):n.ok?(t(`Décor derrière les personnages (LaMa)`,n.device),a(n.out)):a(null,n.message))},n.postMessage({id:r,url:E(),rgba:u,hole:f},[u.buffer,f.buffer])}));return p?(l.putImageData(new ImageData(p,b,b),0,0),c):null}export{m as a,h as c,v as i,O as n,g as o,T as r,p as s,k as t};