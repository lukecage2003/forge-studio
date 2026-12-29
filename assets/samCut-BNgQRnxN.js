import{n as e}from"./rolldown-runtime-XKyaHtl9.js";import{t}from"./hardware-CW7C7scJ.js";import{i as n,t as r}from"./hfModel-DfaHNxHW.js";import{i,t as a}from"./jobs-9VAj1MPT.js";import{i as o,n as s,r as c}from"./modelWait-DxMUdv5o.js";var l=e({samReady:()=>x}),u=`https://cdn.jsdelivr.net/npm/onnxruntime-web@1.22.0/dist/`,d=e=>n(`onnx-community/sam2.1-hiera-tiny-ONNX`,`b9034919d2d898944252ac8984061e0efa48ed21`,`onnx/${e}`),f=[`vision_encoder_uint8.onnx`,`vision_encoder_uint8.onnx_data`,`prompt_encoder_mask_decoder_uint8.onnx`,`prompt_encoder_mask_decoder_uint8.onnx_data`],p=1024,m=`
import * as ort from '${u}ort.wasm.min.mjs';
ort.env.wasm.wasmPaths = '${u}';
ort.env.wasm.numThreads = ${t};
${r}
let enc = null, dec = null, emb = null, embKey = '';
const load = async (urls) => {
  const got = [0, 0, 0, 0], all = [0, 0, 0, 0], buf = [];
  for (let i = 0; i < 4; i++) buf.push(await (await hfFile(urls[i], (d, t) => self.postMessage({ load: (i + (t ? d / t : 0)) / 4 }))).arrayBuffer());
  const names = urls.map((u) => u.split('/').pop());
  const o = (k) => ({ executionProviders: ['wasm'], externalData: [{ path: names[k], data: new Uint8Array(buf[k]) }] });
  enc = await ort.InferenceSession.create(buf[0], o(1));
  dec = await ort.InferenceSession.create(buf[2], o(3));
};
self.onmessage = async (ev) => {
  const { id, urls, key, rgba, box, points } = ev.data;
  try {
    if (!dec) await load(urls);
    if (rgba) {
      const n = ${p*p}, x = new Float32Array(n * 3), M = [0.485, 0.456, 0.406], D = [0.229, 0.224, 0.225];
      for (let i = 0; i < n; i++) for (let c = 0; c < 3; c++) x[c * n + i] = (rgba[i * 4 + c] / 255 - M[c]) / D[c];
      emb = await enc.run({ pixel_values: new ort.Tensor('float32', x, [1, 3, ${p}, ${p}]) }); embKey = key;
    }
    if (embKey !== key) { self.postMessage({ id, again: true }); return; }
    if (!box && !points.length) { self.postMessage({ id, ready: true }); return; }
    const k = points.length, feeds = {
      input_points: new ort.Tensor('float32', Float32Array.from(points.flatMap((p) => [p.x * ${p}, p.y * ${p}])), [1, 1, k, 2]),
      input_labels: new ort.Tensor('int64', BigInt64Array.from(points.map((p) => (p.keep ? 1n : 0n))), [1, 1, k]),
      input_boxes: new ort.Tensor('float32', Float32Array.from(box || []), [1, box ? 1 : 0, 4]),
    };
    for (let i = 0; i < 3; i++) feeds['image_embeddings.' + i] = emb['image_embeddings.' + i];
    const r = await dec.run(feeds);
    self.postMessage({ id, iou: Array.from(r.iou_scores.data), masks: new Float32Array(r.pred_masks.data) });
  } catch (e) { self.postMessage({ id, error: String(e && e.message || e) }); }
};`;function h(e,t,n){let r=Math.max(...e),i=e.indexOf(r);return n&&e.forEach((e,n)=>{e>=Math.max(.6,r-.2)&&t[n]>t[i]&&(i=n)}),i}function g(e,t=256){let n=[.05448868,.24420134,.40261996,.24420134,.05448868],r=new Float32Array(t*t),i=new Float32Array(t*t),a=e=>Math.max(0,Math.min(t-1,e));for(let i=0;i<t;i++)for(let o=0;o<t;o++){let s=0;for(let r=-2;r<=2;r++)s+=n[r+2]*Math.max(-8,Math.min(8,e[i*t+a(o+r)]));r[i*t+o]=s}for(let e=0;e<t;e++)for(let o=0;o<t;o++){let s=0;for(let i=-2;i<=2;i++)s+=n[i+2]*r[a(e+i)*t+o];i[e*t+o]=s}let o=e=>{let n=new Int32Array(t*t),r=[0],i=[!1],a=[];for(let o=0;o<t*t;o++){if(n[o]||!e(o))continue;let s=r.length;for(r.push(0),i.push(!1),n[o]=s,a.push(o);a.length;){let o=a.pop(),c=o%t,l=(o-c)/t;r[s]++,c&&l&&c!==t-1&&l!==t-1||(i[s]=!0);for(let r of[c?o-1:-1,c<t-1?o+1:-1,l?o-t:-1,l<t-1?o+t:-1])r>=0&&!n[r]&&e(r)&&(n[r]=s,a.push(r))}}return{lab:n,size:r,edge:i}},s=o(e=>i[e]>0),c=Math.max(0,...s.size);for(let e=0;e<i.length;e++)i[e]>0&&s.size[s.lab[e]]<c*.05&&(i[e]=-8);let l=o(e=>i[e]<=0);for(let e=0;e<i.length;e++)i[e]<=0&&!l.edge[l.lab[e]]&&l.size[l.lab[e]]<Math.max(12,c*.004)&&(i[e]=1);return i.map(e=>Math.max(0,Math.min(1,e+.5)))}var _=null,v=0,y=``;i(`sam`,()=>{_?.terminate(),_=null,y=``});function b(e,t,n,r){return a(`sam`,()=>o((i,a)=>new Promise((o,s)=>{_??=new Worker(URL.createObjectURL(new Blob([m],{type:`text/javascript`})),{type:`module`});let l=_,u=++v,h=c(l,a);l.onmessage=t=>{i(),t.data.load==null?t.data.id===u&&(h.done(),t.data.error?s(Error(t.data.error)):(y=e,o(t.data))):r(t.data.load)};let g=null;if(y!==e){let e=document.createElement(`canvas`);e.width=p,e.height=p;let n=e.getContext(`2d`,{willReadFrequently:!0});n.imageSmoothingQuality=`high`,n.drawImage(t,0,0,p,p),g=n.getImageData(0,0,p,p).data}let b=n.box;l.postMessage({id:u,urls:f.map(d),key:e,rgba:g,box:b?[b.x*p,b.y*p,(b.x+b.w)*p,(b.y+b.h)*p]:null,points:n.points},g?[g.buffer]:[])}),s)).catch(e=>{throw _?.terminate(),_=null,y=``,e})}var x=(e,t,n=()=>{})=>b(e,t,{box:null,points:[]},n).then(()=>{});async function S(e,t,n){if(!n.box&&!n.points.some(e=>e.keep))return null;let r=await b(e,t,n,()=>{});if(!r.masks||!r.iou)return null;let i=65536,a=r.iou.map((e,t)=>{let n=0;for(let e=t*i;e<(t+1)*i;e++)r.masks[e]>0&&n++;return n}),o=h(r.iou,a,!n.box&&n.points.length===1);return a[o]?g(r.masks.subarray(o*i,(o+1)*i)):null}function C(e,t){let n=document.createElement(`canvas`);n.width=256,n.height=256;let r=n.getContext(`2d`),i=r.createImageData(256,256);for(let e=0;e<t.length;e++)i.data[e*4+3]=Math.round(t[e]*255);r.putImageData(i,0,0);let a=document.createElement(`canvas`);a.width=e.width,a.height=e.height;let o=a.getContext(`2d`,{willReadFrequently:!0});o.imageSmoothingQuality=`high`,o.drawImage(n,0,0,a.width,a.height);let s=o.getImageData(0,0,a.width,a.height),c=Math.max(1,Math.max(a.width,a.height)/256/2);for(let e=3;e<s.data.length;e+=4)s.data[e]=Math.max(0,Math.min(255,(s.data[e]-128)*c+128));return o.putImageData(s,0,0),o.globalCompositeOperation=`source-in`,o.drawImage(e,0,0),a}export{x as i,l as n,S as r,C as t};