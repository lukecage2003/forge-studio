import{i as e,n as t,r as n,t as r}from"./hardware-Cf3RLF2_.js";import{n as i}from"./hfModel-BbZGjzjj.js";var a=`https://cdn.jsdelivr.net/npm/onnxruntime-web@1.31.1/dist/`,o=`https://cdn.jsdelivr.net/npm/@huggingface/transformers@4.4.0-next.2`,s=e=>[`mjs`,`wasm`].map(t=>`${a}ort-wasm-simd-threaded${e?`.asyncify`:``}.${t}`),c=`
import * as ort from '${a}ort.wasm.min.mjs';
ort.env.wasm.wasmPaths = '${a}';
ort.env.wasm.numThreads = ${r};`,l=`
${t}
let ort = null, starting = null;
const engine = () => (starting ??= (async () => {
  const o = await import(await gpuPick() ? '${a}ort.webgpu.min.mjs' : '${a}ort.wasm.min.mjs');
  o.env.wasm.wasmPaths = '${a}';
  o.env.wasm.numThreads = ${r};
  ort = o;
  ${n}
})().catch((e) => { starting = null; throw e; }));`,u=n=>`
import { ${n}, env } from '${o}';
env.allowLocalModels = false;
// Forge keeps the engine itself (public/sw-models.js): once is enough
env.useWasmCache = false;
env.backends.onnx.wasm.numThreads = ${r};
${i}
${e}
${t}
const engine = async (card = true) => {
  const [mjs, wasm] = card && await gpuPick() ? ${JSON.stringify(s(!0))} : ${JSON.stringify(s(!1))};
  env.backends.onnx.wasm.wasmPaths = { mjs, wasm };
};`,d={repo:`onnx-community/grounding-dino-tiny-ONNX`,rev:`ff690b0a8050566c290287545bd059350f3e9096`,files:[`config.json`,`preprocessor_config.json`,`tokenizer_config.json`,`tokenizer.json`,`onnx/model_quantized.onnx`],mb:205},f={repo:`fredcallagan/uvdoc-grid-onnx`,rev:`39c8284d324446cfbbba3fd0695c2b3358fefaca`,file:`UVDoc_grid.onnx`,data:`UVDoc_grid.onnx.data`,mb:32},p={repo:`onnx-community/dinov2-base-ONNX`,rev:`9a1732c724ef0847dcedf00d3d5a93f61dea0370`,file:`onnx/model_q4.onnx`,mb:64};export{l as a,o as c,a as i,f as l,d as n,c as o,p as r,u as s,s as t};