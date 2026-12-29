import{n as e}from"./rolldown-runtime-XKyaHtl9.js";import{f as t,r as n,t as r}from"./hardware-LUsgYBMW.js";import{a as i,r as a,t as o}from"./hfModel-DTjQ7RmS.js";import{i as s,t as c}from"./jobs-RYOqn8Jn.js";import{p as l,u}from"./media-Ds6k1ddu.js";import{i as d,n as f,r as p}from"./modelWait-DxMUdv5o.js";var m=e({canEnlarge:()=>S,enlarge:()=>j,finePage:()=>M,lanes:()=>A,pagesToEnlarge:()=>C,sharpest:()=>N,tilesOf:()=>b,zoomOf:()=>x}),h=`https://cdn.jsdelivr.net/npm/onnxruntime-web@1.22.0/dist/`,g=i(`deepghs/waifu2x_onnx`,`333b95cc88a6a9f39abb6426ab580f0d673f1185`,`20250502/onnx_models/cunet/art/noise1_scale2x.onnx`),_=256,v=18,y=220;function b(e,t){let n=[];for(let r=0;r<t;r+=y)for(let i=0;i<e;i+=y)n.push({x:i,y:r,w:Math.min(y,e-i),h:Math.min(y,t-r)});return n}function x(e,t,n=1080){let r=0;for(let i of e.shots)i.pageId===t&&!i.diagram&&(r=Math.max(r,n/Math.max(1,(i.stage?.aim??i.rect).w)));return r}var S=async()=>navigator.onLine||a(g);function C(e,t=8){return e.pages.filter(e=>!e.skip&&!e.fine&&e.width<1800).map(t=>({g:t,z:Math.min(2.2,x(e,t.id))})).filter(e=>e.z>1.15).sort((e,t)=>t.z-e.z).slice(0,t>=8?40:t>=4?12:4).map(e=>e.g)}var w=`
import * as ort from '${h}ort.webgpu.min.mjs';
ort.env.wasm.wasmPaths = '${h}';
ort.env.wasm.numThreads = ${r};
${n}
${o}
let sess = null, device = 'wasm';
const load = async () => {
  const buf = await (await hfFile('${g}', () => self.postMessage({ alive: true }))).arrayBuffer();
  let gpu = null;
  try { gpu = navigator.gpu && await navigator.gpu.requestAdapter({ powerPreference: 'high-performance' }); } catch {}
  // a graphics card made of software is slower than the processor
  if (gpu && !gpu.isFallbackAdapter && !(gpu.info && /swiftshader|llvmpipe/i.test(gpu.info.architecture + gpu.info.description))) { try { sess = await ort.InferenceSession.create(buf, { executionProviders: ['webgpu'] }); device = 'webgpu'; return; } catch {} }
  sess = await ort.InferenceSession.create(buf, { executionProviders: ['wasm'] });
};
self.onmessage = async (ev) => {
  const { id, rgba } = ev.data, P = ${_*_};
  try {
    if (!sess) await load();
    const t = new Float32Array(3 * P);
    for (let i = 0; i < P; i++) for (let c = 0; c < 3; c++) t[c * P + i] = rgba[i * 4 + c] / 255;
    const o = await sess.run({ [sess.inputNames[0]]: new ort.Tensor('float32', t, [1, 3, ${_}, ${_}]) });
    const d = o[sess.outputNames[0]].data, Q = ${880*y}, out = new Uint8ClampedArray(Q * 4);
    if (d.length !== 3 * Q) throw new Error('taille inattendue');
    for (let i = 0; i < Q; i++) { for (let c = 0; c < 3; c++) { const v = d[c * Q + i]; if (!Number.isFinite(v)) throw new Error('résultat invalide'); out[i * 4 + c] = v * 255; } out[i * 4 + 3] = 255; }
    self.postMessage({ id, ok: true, out, device }, [out.buffer]);
  } catch (e) { self.postMessage({ id, ok: false, message: String(e && e.message || e) }); }
};`,T=[],E=0,D=()=>{for(let e of T)e.terminate();T.length=0};s(`upscale`,D);var O=()=>{let e=new Worker(URL.createObjectURL(new Blob([w],{type:`text/javascript`})),{type:`module`});return T.push(e),e},k=(e,t)=>d((n,r)=>new Promise((i,a)=>{let o=++E,s=p(e,r);e.onmessage=e=>{n(),e.data.id===o&&(s.done(),e.data.ok?i(e.data):a(Error(e.data.message)))},e.postMessage({id:o,rgba:t},[t.buffer])}),f),A=(e=2,t=8,n=!1)=>n?1:Math.max(1,Math.min(4,Math.floor(e/2),Math.floor(t/2)));async function j(e,n,r,i,a){let o=document.createElement(`canvas`);o.width=n+36+y,o.height=r+36+y;let s=o.getContext(`2d`,{willReadFrequently:!0});s.fillStyle=`#fff`,s.fillRect(0,0,o.width,o.height);let l=o.width-v-n,u=o.height-v-r;s.drawImage(e,0,0,1,r,0,v,v,r),s.drawImage(e,n-1,0,1,r,v+n,v,l,r),s.drawImage(e,0,0,n,1,v,0,n,v),s.drawImage(e,0,r-1,n,1,v,v+r,n,u),s.drawImage(e,0,0,n,r,v,v,n,r);let d=document.createElement(`canvas`);d.width=n*2,d.height=r*2;let f=d.getContext(`2d`);f.imageSmoothingQuality=`high`,f.drawImage(e,0,0,n*2,r*2);let p=b(n,r),m=a?.length?p.filter(e=>a.some(t=>e.x<t.x+t.w&&e.x+e.w>t.x&&e.y<t.y+t.h&&e.y+e.h>t.y)):p;return c(`upscale`,async()=>{try{let e=0,n=m.length,r=async(t,n)=>{let r=await k(t,s.getImageData(n.x,n.y,_,_).data);return f.putImageData(new ImageData(r.out,440,440),n.x*2,n.y*2,0,0,n.w*2,n.h*2),e++,r.device};if(!m.length)return d;let a=await r(T[0]??O(),m[0]);t(`Pages agrandies (waifu2x)`,a);let o=a===`webgpu`,c=o?p.filter(e=>e!==m[0]):m.slice(1);n=c.length+1;let l=o?1:Math.min(c.length,A(navigator.hardwareConcurrency,navigator.deviceMemory,self.crossOriginIsolated));for(;T.length<l;)O();let u=null;if(await Promise.all(T.slice(0,Math.max(1,l)).map(async(t,a)=>{try{for(let o=c.shift();o&&!u;o=c.shift())await r(t,o),a||await i?.(e,n)}catch(e){u??=e}})),u)throw u;return d}catch(e){throw D(),e}})}async function M(e,t,n){let r=u(t.mediaId);if(!r)return null;let i=await j(r.img,r.width,r.height,n,e.shots.filter(e=>e.pageId===t.id&&!e.diagram).map(e=>e.rect)),a=await new Promise(e=>i.toBlob(e,`image/webp`,.94));return i.width=i.height=1,a?(await l(a)).id:null}function N(e,t){let n=e?.fine?u(e.fine):void 0;return n?{img:n.img,k:n.width/t.width}:{img:t.img,k:1}}export{m as n,N as t};