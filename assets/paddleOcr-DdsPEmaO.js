import{n as e}from"./rolldown-runtime-XKyaHtl9.js";import{i as t,t as n}from"./jobs-13sp0Z_z.js";import{o as r,t as i}from"./hardware-DBvaZWCb.js";import{t as a}from"./modelWait-DxMUdv5o.js";var o=e({readLines:()=>v}),s=`https://cdn.jsdelivr.net/npm/onnxruntime-web@1.22.0/dist/`,c=1280,l=2400,u=`
import * as ort from '${s}ort.webgpu.min.mjs';
ort.env.wasm.wasmPaths = '${s}';
ort.env.wasm.numThreads = self.crossOriginIsolated ? Math.min(4, navigator.hardwareConcurrency || 2) : 1;
let det = null, rec = null, chars = null;
${i}
let detDevice = 'wasm';
async function session(url, gpu) {
  const buf = await (await fetch(url)).arrayBuffer();
  // the line detector may run on the graphics card; the reader stays on the processor:
  // its input width changes on every line, which WebGPU recompiles each time
  if (gpu && await gpuPick()) { try { const s = await ort.InferenceSession.create(buf, { executionProviders: ['webgpu'] }); detDevice = 'webgpu'; return s; } catch {} }
  return ort.InferenceSession.create(buf, { executionProviders: ['wasm'] });
}
async function load(base) {
  if (!det) det = await session(base + 'ocr-det-v3.onnx', true);
  if (!rec) rec = await session(base + 'ocr-rec-en-v5.onnx');
  if (!chars) chars = ['', ...(await (await fetch(base + 'ocr-rec-en-v5.txt')).text()).split('\\n').filter((c, i, a) => i < a.length - 1 || c), ' '];
}
const MEAN = [0.485, 0.456, 0.406], STD = [0.229, 0.224, 0.225];
// bilinear sample of an RGBA buffer into a CHW float tensor
function sample(src, sw, sh, x0, y0, cw, ch, dw, dh, norm) {
  const t = new Float32Array(3 * dw * dh), P = dw * dh;
  for (let y = 0; y < dh; y++) {
    const fy = Math.min(sh - 1, Math.max(0, y0 + (y + 0.5) * ch / dh - 0.5)), iy = Math.floor(fy), ay = fy - iy, iy2 = Math.min(sh - 1, iy + 1);
    for (let x = 0; x < dw; x++) {
      const fx = Math.min(sw - 1, Math.max(0, x0 + (x + 0.5) * cw / dw - 0.5)), ix = Math.floor(fx), ax = fx - ix, ix2 = Math.min(sw - 1, ix + 1);
      for (let c = 0; c < 3; c++) {
        const a = src[(iy * sw + ix) * 4 + c], b = src[(iy * sw + ix2) * 4 + c], d = src[(iy2 * sw + ix) * 4 + c], e = src[(iy2 * sw + ix2) * 4 + c];
        const v = ((a * (1 - ax) + b * ax) * (1 - ay) + (d * (1 - ax) + e * ax) * ay) / 255;
        t[c * P + y * dw + x] = norm(v, c);
      }
    }
  }
  return t;
}
self.onmessage = async (ev) => {
  const { id, base, rgba, W, H } = ev.data;
  try {
    await load(base);
    // 1. text lines: probability map, connected regions, grown back to the full line (DB "unclip")
    const k = Math.min(1, ${c} / Math.max(W, H));
    const w = Math.max(32, Math.round(W * k / 32) * 32), h = Math.max(32, Math.round(H * k / 32) * 32);
    const inp = sample(rgba, W, H, 0, 0, W, H, w, h, (v, c) => (v - MEAN[c]) / STD[c]);
    const o = await det.run({ [det.inputNames[0]]: new ort.Tensor('float32', inp, [1, 3, h, w]) });
    const p = o[det.outputNames[0]].data;
    const seen = new Uint8Array(w * h), boxes = [], q = new Int32Array(w * h);
    for (let s = 0; s < w * h; s++) {
      if (seen[s] || p[s] <= 0.3) continue;
      let n = 0, head = 0, sum = 0, x0 = w, x1 = 0, y0 = h, y1 = 0;
      q[n++] = s; seen[s] = 1;
      while (head < n) {
        const i = q[head++], x = i % w, y = (i - x) / w;
        sum += p[i]; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
        if (x > 0 && !seen[i - 1] && p[i - 1] > 0.3) { seen[i - 1] = 1; q[n++] = i - 1; }
        if (x < w - 1 && !seen[i + 1] && p[i + 1] > 0.3) { seen[i + 1] = 1; q[n++] = i + 1; }
        if (y > 0 && !seen[i - w] && p[i - w] > 0.3) { seen[i - w] = 1; q[n++] = i - w; }
        if (y < h - 1 && !seen[i + w] && p[i + w] > 0.3) { seen[i + w] = 1; q[n++] = i + w; }
      }
      if (n < 10 || sum / n < 0.6) continue;
      const bw = x1 + 1 - x0, bh = y1 + 1 - y0, d = (bw * bh * 1.5) / (2 * (bw + bh));
      const sx = W / w, sy = H / h;
      const bx = Math.max(0, (x0 - d) * sx), by = Math.max(0, (y0 - d) * sy);
      boxes.push({ x: bx, y: by, w: Math.min(W, (x1 + 1 + d) * sx) - bx, h: Math.min(H, (y1 + 1 + d) * sy) - by });
    }
    // 2. read each line: height 48, width keeps the proportions, CTC greedy decoding
    const lines = [];
    for (const b of boxes) {
      if (b.w < 4 || b.h < 4) continue;
      const dw = Math.min(1600, Math.max(16, Math.round(48 * b.w / b.h)));
      const t = sample(rgba, W, H, b.x, b.y, b.w, b.h, dw, 48, (v) => (v - 0.5) / 0.5);
      const r = await rec.run({ [rec.inputNames[0]]: new ort.Tensor('float32', t, [1, 3, 48, dw]) });
      const out = r[rec.outputNames[0]], [, T, C] = out.dims, D = out.data;
      let text = '', last = 0, ps = 0, np = 0;
      for (let i = 0; i < T; i++) {
        let best = 0, bv = -Infinity;
        for (let c = 0; c < C; c++) { const v = D[i * C + c]; if (v > bv) { bv = v; best = c; } }
        if (best !== last && best !== 0) { text += chars[best] ?? ''; ps += bv; np++; }
        last = best;
      }
      if (np) lines.push({ text: text.trim(), conf: ps / np, ...b });
    }
    self.postMessage({ id, ok: true, lines, device: detDevice });
  } catch (e) { self.postMessage({ id, ok: false, message: String(e && e.message || e) }); }
};`,d=null,f=0,p=!1,m=new Map,h=new Map;t(`ocr`,()=>{d?.terminate(),d=null});function g(){return new URL(`./models/`,location.href).href}var _=e=>m.get(e)??null;async function v(e,t,i,o){if(p||typeof Worker>`u`)return null;let s=m.get(e);if(s)return s;let c=Math.min(1,l/Math.max(i,o)),_=Math.round(i*c),v=Math.round(o*c),y=document.createElement(`canvas`);y.width=_,y.height=v;let b=y.getContext(`2d`,{willReadFrequently:!0});b.imageSmoothingQuality=`high`,b.drawImage(t,0,0,i,o,0,0,_,v);let x=b.getImageData(0,0,_,v).data,S=await n(`ocr`,()=>new Promise(e=>{if(p){e(null);return}d||(d=new Worker(URL.createObjectURL(new Blob([u],{type:`text/javascript`})),{type:`module`}),d.onmessage=e=>{let t=e.data,n=h.get(t.id);h.delete(t.id),t.ok?(t.device&&r(`Lecture du texte (PaddleOCR, détection)`,t.device),n?.(t.lines)):(p=!0,console.warn(`Lecture PaddleOCR indisponible :`,t.message),n?.(null))},d.onerror=()=>{p=!0,d?.terminate(),d=null;for(let e of h.values())e(null);h.clear()});let t=++f,n=setTimeout(()=>{h.delete(t)&&(p=!0,d?.terminate(),d=null,console.warn(`lecture PaddleOCR : aucune réponse, abandon`),e(null))},a);h.set(t,t=>{clearTimeout(n),e(t)}),d.postMessage({id:t,base:g(),rgba:x,W:_,H:v},[x.buffer])}));if(!S)return null;let C=S.map(e=>({...e,x:e.x/c,y:e.y/c,w:e.w/c,h:e.h/c}));return m.set(e,C),C}export{o as n,v as r,_ as t};