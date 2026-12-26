import{n as e}from"./rolldown-runtime-XKyaHtl9.js";import{c as t,t as n}from"./hardware-CW7C7scJ.js";import{a as r,r as i,t as a}from"./hfModel-DTjQ7RmS.js";import{i as o,t as s}from"./jobs-RYOqn8Jn.js";import{p as c,u as l}from"./media-0PM4IqIF.js";import{i as u,n as d,r as f}from"./modelWait-DxMUdv5o.js";var p=e({canEnlarge:()=>x,enlarge:()=>A,finePage:()=>j,lanes:()=>k,pagesToEnlarge:()=>S,sharpest:()=>M,tilesOf:()=>y,zoomOf:()=>b}),m=`https://cdn.jsdelivr.net/npm/onnxruntime-web@1.22.0/dist/`,h=r(`deepghs/waifu2x_onnx`,`333b95cc88a6a9f39abb6426ab580f0d673f1185`,`20250502/onnx_models/cunet/art/noise1_scale2x.onnx`),g=256,_=18,v=220;function y(e,t){let n=[];for(let r=0;r<t;r+=v)for(let i=0;i<e;i+=v)n.push({x:i,y:r,w:Math.min(v,e-i),h:Math.min(v,t-r)});return n}function b(e,t,n=1080){let r=0;for(let i of e.shots)i.pageId===t&&!i.diagram&&(r=Math.max(r,n/Math.max(1,(i.stage?.aim??i.rect).w)));return r}var x=async()=>navigator.onLine||i(h);function S(e,t=8){return e.pages.filter(e=>!e.skip&&!e.fine&&e.width<1800).map(t=>({g:t,z:Math.min(2.2,b(e,t.id))})).filter(e=>e.z>1.15).sort((e,t)=>t.z-e.z).slice(0,t>=8?40:t>=4?12:4).map(e=>e.g)}var C=`
import * as ort from '${m}ort.webgpu.min.mjs';
ort.env.wasm.wasmPaths = '${m}';
ort.env.wasm.numThreads = ${n};
${a}
let sess = null, device = 'wasm';
const load = async () => {
  const buf = await (await hfFile('${h}', () => self.postMessage({ alive: true }))).arrayBuffer();
  let gpu = null;
  try { gpu = navigator.gpu && await navigator.gpu.requestAdapter(); } catch {}
  // a graphics card made of software is slower than the processor
  if (gpu && !gpu.isFallbackAdapter && !(gpu.info && /swiftshader|llvmpipe/i.test(gpu.info.architecture + gpu.info.description))) { try { sess = await ort.InferenceSession.create(buf, { executionProviders: ['webgpu'] }); device = 'webgpu'; return; } catch {} }
  sess = await ort.InferenceSession.create(buf, { executionProviders: ['wasm'] });
};
self.onmessage = async (ev) => {
  const { id, rgba } = ev.data, P = ${g*g};
  try {
    if (!sess) await load();
    const t = new Float32Array(3 * P);
    for (let i = 0; i < P; i++) for (let c = 0; c < 3; c++) t[c * P + i] = rgba[i * 4 + c] / 255;
    const o = await sess.run({ [sess.inputNames[0]]: new ort.Tensor('float32', t, [1, 3, ${g}, ${g}]) });
    const d = o[sess.outputNames[0]].data, Q = ${880*v}, out = new Uint8ClampedArray(Q * 4);
    if (d.length !== 3 * Q) throw new Error('taille inattendue');
    for (let i = 0; i < Q; i++) { for (let c = 0; c < 3; c++) { const v = d[c * Q + i]; if (!Number.isFinite(v)) throw new Error('résultat invalide'); out[i * 4 + c] = v * 255; } out[i * 4 + 3] = 255; }
    self.postMessage({ id, ok: true, out, device }, [out.buffer]);
  } catch (e) { self.postMessage({ id, ok: false, message: String(e && e.message || e) }); }
};`,w=[],T=0,E=()=>{for(let e of w)e.terminate();w.length=0};o(`upscale`,E);var D=()=>{let e=new Worker(URL.createObjectURL(new Blob([C],{type:`text/javascript`})),{type:`module`});return w.push(e),e},O=(e,t)=>u((n,r)=>new Promise((i,a)=>{let o=++T,s=f(e,r);e.onmessage=e=>{n(),e.data.id===o&&(s.done(),e.data.ok?i(e.data):a(Error(e.data.message)))},e.postMessage({id:o,rgba:t},[t.buffer])}),d),k=(e=2,t=8,n=!1)=>n?1:Math.max(1,Math.min(4,Math.floor(e/2),Math.floor(t/2)));async function A(e,n,r,i,a){let o=document.createElement(`canvas`);o.width=n+36+v,o.height=r+36+v;let c=o.getContext(`2d`,{willReadFrequently:!0});c.fillStyle=`#fff`,c.fillRect(0,0,o.width,o.height);let l=o.width-_-n,u=o.height-_-r;c.drawImage(e,0,0,1,r,0,_,_,r),c.drawImage(e,n-1,0,1,r,_+n,_,l,r),c.drawImage(e,0,0,n,1,_,0,n,_),c.drawImage(e,0,r-1,n,1,_,_+r,n,u),c.drawImage(e,0,0,n,r,_,_,n,r);let d=document.createElement(`canvas`);d.width=n*2,d.height=r*2;let f=d.getContext(`2d`);f.imageSmoothingQuality=`high`,f.drawImage(e,0,0,n*2,r*2);let p=y(n,r),m=a?.length?p.filter(e=>a.some(t=>e.x<t.x+t.w&&e.x+e.w>t.x&&e.y<t.y+t.h&&e.y+e.h>t.y)):p;return s(`upscale`,async()=>{try{let e=0,n=m.length,r=async(t,n)=>{let r=await O(t,c.getImageData(n.x,n.y,g,g).data);return f.putImageData(new ImageData(r.out,440,440),n.x*2,n.y*2,0,0,n.w*2,n.h*2),e++,r.device};if(!m.length)return d;let a=await r(w[0]??D(),m[0]);t(`Pages agrandies (waifu2x)`,a);let o=a===`webgpu`,s=o?p.filter(e=>e!==m[0]):m.slice(1);n=s.length+1;let l=o?1:Math.min(s.length,k(navigator.hardwareConcurrency,navigator.deviceMemory,self.crossOriginIsolated));for(;w.length<l;)D();let u=null;if(await Promise.all(w.slice(0,Math.max(1,l)).map(async(t,a)=>{try{for(let o=s.shift();o&&!u;o=s.shift())await r(t,o),a||await i?.(e,n)}catch(e){u??=e}})),u)throw u;return d}catch(e){throw E(),e}})}async function j(e,t,n){let r=l(t.mediaId);if(!r)return null;let i=await A(r.img,r.width,r.height,n,e.shots.filter(e=>e.pageId===t.id&&!e.diagram).map(e=>e.rect)),a=await new Promise(e=>i.toBlob(e,`image/webp`,.94));return i.width=i.height=1,a?(await c(a)).id:null}function M(e,t){let n=e?.fine?l(e.fine):void 0;return n?{img:n.img,k:n.width/t.width}:{img:t.img,k:1}}export{p as n,M as t};