import{t as e}from"./hardware-CW7C7scJ.js";import{i as t,t as n}from"./hfModel-DfaHNxHW.js";import{i as r,t as i}from"./jobs-RYOqn8Jn.js";import{i as a,n as o,r as s}from"./modelWait-DxMUdv5o.js";var c=`https://cdn.jsdelivr.net/npm/onnxruntime-web@1.22.0/dist/`,l=t(`deepghs/anime_face_detection`,`784dc4c0bb692351ddcdbe6131a050b17d3025d5`,`face_detect_v1.4_n/model.onnx`),u=1216,d=.35;function f(e,t,n=u){let r=Math.min(n/e,n/t),i=e=>Math.max(32,Math.round(e*r/32)*32);return{w:i(e),h:i(t)}}function p(e,t,n,r,i=d){let a=[],o=[];for(let o=0;o<t;o++){let s=e[4*t+o];if(!(s>=i))continue;let c=e[2*t+o]*n,l=e[3*t+o]*r;a.push({n:1,x:e[o]*n-c/2,y:e[t+o]*r-l/2,w:c,h:l,s})}for(let e of a.sort((e,t)=>t.s-e.s))o.some(t=>{let n=Math.min(t.x+t.w,e.x+e.w)-Math.max(t.x,e.x),r=Math.min(t.y+t.h,e.y+e.h)-Math.max(t.y,e.y);return n>0&&r>0&&n*r/(t.w*t.h+e.w*e.h-n*r)>.5})||o.push(e);return o}var m=`
import * as ort from '${c}ort.wasm.min.mjs';
ort.env.wasm.wasmPaths = '${c}';
ort.env.wasm.numThreads = ${e};
${n}
let sess = null;
self.onmessage = async (ev) => {
  const { id, rgba, w, h } = ev.data, P = w * h;
  try {
    sess ??= await ort.InferenceSession.create(await (await hfFile('${l}', () => self.postMessage({ alive: true }))).arrayBuffer(), { executionProviders: ['wasm'] });
    const t = new Float32Array(3 * P);
    for (let i = 0; i < P; i++) for (let c = 0; c < 3; c++) t[c * P + i] = rgba[i * 4 + c] / 255;
    const o = await sess.run({ [sess.inputNames[0]]: new ort.Tensor('float32', t, [1, 3, h, w]) });
    const r = o[sess.outputNames[0]], out = r.data.slice();
    self.postMessage({ id, ok: true, out, n: r.dims[2] }, [out.buffer]);
  } catch (e) { self.postMessage({ id, ok: false, message: String(e && e.message || e) }); }
};`,h=null,g=0,_=()=>{h?.terminate(),h=null};r(`faces`,_);async function v(e,t,n){let{w:r,h:c}=f(t,n),l=document.createElement(`canvas`);l.width=r,l.height=c;let u=l.getContext(`2d`,{willReadFrequently:!0});u.fillStyle=`#fff`,u.fillRect(0,0,r,c),u.imageSmoothingQuality=`high`,u.drawImage(e,0,0,r,c);let d=u.getImageData(0,0,r,c).data,v=await i(`faces`,()=>a((e,t)=>new Promise((n,i)=>{h??=new Worker(URL.createObjectURL(new Blob([m],{type:`text/javascript`})),{type:`module`});let a=h,o=++g,l=s(a,t);a.onmessage=t=>{e(),t.data.id===o&&(l.done(),t.data.ok?n(t.data):i(Error(t.data.message)))},a.postMessage({id:o,rgba:d,w:r,h:c},[d.buffer])}),o)).catch(e=>{throw _(),e});return p(v.out,v.n,t/r,n/c)}export{v as drawnFaces};