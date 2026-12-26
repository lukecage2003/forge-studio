import{n as e}from"./rolldown-runtime-XKyaHtl9.js";import{c as t,t as n}from"./hardware-CW7C7scJ.js";import{i as r,t as i}from"./hfModel-DfaHNxHW.js";import{i as a,t as o}from"./jobs-RYOqn8Jn.js";import{p as s,u as c}from"./media-C_FNaKBf.js";import{i as l,n as u,r as d}from"./modelWait-DxMUdv5o.js";var f=e({enlarge:()=>O,finePage:()=>k,pagesToEnlarge:()=>b}),p=`https://cdn.jsdelivr.net/npm/onnxruntime-web@1.22.0/dist/`,m=r(`deepghs/waifu2x_onnx`,`333b95cc88a6a9f39abb6426ab580f0d673f1185`,`20250502/onnx_models/cunet/art/noise1_scale2x.onnx`),h=256,g=18,_=220;function v(e,t){let n=[];for(let r=0;r<t;r+=_)for(let i=0;i<e;i+=_)n.push({x:i,y:r,w:Math.min(_,e-i),h:Math.min(_,t-r)});return n}function y(e,t,n=1080){let r=0;for(let i of e.shots)i.pageId===t&&!i.diagram&&(r=Math.max(r,n/Math.max(1,(i.stage?.aim??i.rect).w)));return r}function b(e,t=8){return e.pages.filter(e=>!e.skip&&!e.fine&&e.width<1800).map(t=>({g:t,z:Math.min(2.2,y(e,t.id))})).filter(e=>e.z>1.15).sort((e,t)=>t.z-e.z).slice(0,t>=8?40:t>=4?12:4).map(e=>e.g)}var x=`
import * as ort from '${p}ort.webgpu.min.mjs';
ort.env.wasm.wasmPaths = '${p}';
ort.env.wasm.numThreads = ${n};
${i}
let sess = null, device = 'wasm';
const load = async () => {
  const buf = await (await hfFile('${m}', () => self.postMessage({ alive: true }))).arrayBuffer();
  let gpu = null;
  try { gpu = navigator.gpu && await navigator.gpu.requestAdapter(); } catch {}
  // a graphics card made of software is slower than the processor
  if (gpu && !gpu.isFallbackAdapter && !(gpu.info && /swiftshader|llvmpipe/i.test(gpu.info.architecture + gpu.info.description))) { try { sess = await ort.InferenceSession.create(buf, { executionProviders: ['webgpu'] }); device = 'webgpu'; return; } catch {} }
  sess = await ort.InferenceSession.create(buf, { executionProviders: ['wasm'] });
};
self.onmessage = async (ev) => {
  const { id, rgba } = ev.data, P = ${h*h};
  try {
    if (!sess) await load();
    const t = new Float32Array(3 * P);
    for (let i = 0; i < P; i++) for (let c = 0; c < 3; c++) t[c * P + i] = rgba[i * 4 + c] / 255;
    const o = await sess.run({ [sess.inputNames[0]]: new ort.Tensor('float32', t, [1, 3, ${h}, ${h}]) });
    const d = o[sess.outputNames[0]].data, Q = ${880*_}, out = new Uint8ClampedArray(Q * 4);
    if (d.length !== 3 * Q) throw new Error('taille inattendue');
    for (let i = 0; i < Q; i++) { for (let c = 0; c < 3; c++) { const v = d[c * Q + i]; if (!Number.isFinite(v)) throw new Error('résultat invalide'); out[i * 4 + c] = v * 255; } out[i * 4 + 3] = 255; }
    self.postMessage({ id, ok: true, out, device }, [out.buffer]);
  } catch (e) { self.postMessage({ id, ok: false, message: String(e && e.message || e) }); }
};`,S=[],C=0,w=()=>{for(let e of S)e.terminate();S.length=0};a(`upscale`,w);var T=()=>{let e=new Worker(URL.createObjectURL(new Blob([x],{type:`text/javascript`})),{type:`module`});return S.push(e),e},E=(e,t)=>l((n,r)=>new Promise((i,a)=>{let o=++C,s=d(e,r);e.onmessage=e=>{n(),e.data.id===o&&(s.done(),e.data.ok?i(e.data):a(Error(e.data.message)))},e.postMessage({id:o,rgba:t},[t.buffer])}),u),D=(e=2,t=8,n=!1)=>n?1:Math.max(1,Math.min(4,Math.floor(e/2),Math.floor(t/2)));async function O(e,n,r,i,a){let s=document.createElement(`canvas`);s.width=n+36+_,s.height=r+36+_;let c=s.getContext(`2d`,{willReadFrequently:!0});c.fillStyle=`#fff`,c.fillRect(0,0,s.width,s.height);let l=s.width-g-n,u=s.height-g-r;c.drawImage(e,0,0,1,r,0,g,g,r),c.drawImage(e,n-1,0,1,r,g+n,g,l,r),c.drawImage(e,0,0,n,1,g,0,n,g),c.drawImage(e,0,r-1,n,1,g,g+r,n,u),c.drawImage(e,0,0,n,r,g,g,n,r);let d=document.createElement(`canvas`);d.width=n*2,d.height=r*2;let f=d.getContext(`2d`);f.imageSmoothingQuality=`high`,f.drawImage(e,0,0,n*2,r*2);let p=v(n,r),m=a?.length?p.filter(e=>a.some(t=>e.x<t.x+t.w&&e.x+e.w>t.x&&e.y<t.y+t.h&&e.y+e.h>t.y)):p;return o(`upscale`,async()=>{try{let e=0,n=m.length,r=async(t,n)=>{let r=await E(t,c.getImageData(n.x,n.y,h,h).data);return f.putImageData(new ImageData(r.out,440,440),n.x*2,n.y*2,0,0,n.w*2,n.h*2),e++,r.device};if(!m.length)return d;let a=await r(S[0]??T(),m[0]);t(`Pages agrandies (waifu2x)`,a);let o=a===`webgpu`,s=o?p.filter(e=>e!==m[0]):m.slice(1);n=s.length+1;let l=o?1:Math.min(s.length,D(navigator.hardwareConcurrency,navigator.deviceMemory,self.crossOriginIsolated));for(;S.length<l;)T();let u=null;if(await Promise.all(S.slice(0,Math.max(1,l)).map(async(t,a)=>{try{for(let o=s.shift();o&&!u;o=s.shift())await r(t,o),a||await i?.(e,n)}catch(e){u??=e}})),u)throw u;return d}catch(e){throw w(),e}})}async function k(e,t,n){let r=c(t.mediaId);if(!r)return null;let i=await O(r.img,r.width,r.height,n,e.shots.filter(e=>e.pageId===t.id&&!e.diagram).map(e=>e.rect)),a=await new Promise(e=>i.toBlob(e,`image/webp`,.94));return i.width=i.height=1,a?(await s(a)).id:null}function A(e,t){let n=e?.fine?c(e.fine):void 0;return n?{img:n.img,k:n.width/t.width}:{img:t.img,k:1}}export{f as n,A as t};