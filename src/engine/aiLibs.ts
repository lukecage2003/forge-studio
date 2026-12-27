import { CPU_THREADS, GPU_PICK, STRONG_CARD, STRONG_CARD_TR } from './hardware';
import { PATIENT_WORKER } from './hfModel';

/**
 * The two libraries that run every local model, named once: a tool with a version of its own would download an
 * engine of its own (15 to 30 MB). The rest are worker snippets, plain JavaScript.
 */
export const ORT = 'https://cdn.jsdelivr.net/npm/onnxruntime-web@1.31.1/dist/';
/** built on that very version of the engine (its files only work together): change both at once. Measured on the same pictures, sentences and voice as 3.5.1: same answers, sentences understood twice as fast */
export const TRANSFORMERS = 'https://cdn.jsdelivr.net/npm/@huggingface/transformers@4.4.0-next.2';
/** the files of the engine: for the processor, and for a graphics card (twice as heavy) */
export const ENGINE = (card: boolean) => ['mjs', 'wasm'].map((x) => `${ORT}ort-wasm-simd-threaded${card ? '.asyncify' : ''}.${x}`);

/** a model that stays on the processor: `ort` */
export const ORT_CPU = `
import * as ort from '${ORT}ort.wasm.min.mjs';
ort.env.wasm.wasmPaths = '${ORT}';
ort.env.wasm.numThreads = ${CPU_THREADS};`;

/**
 * a model for the graphics card when there is one: `await engine()` first, then `ort`. The engine of the card is twice
 * as heavy as the other: only loaded where a real card answers. (Not awaited at the top of the worker: a message that
 * arrives meanwhile would be lost.)
 */
export const ORT_CARD = `
${GPU_PICK}
let ort = null, starting = null;
const engine = () => (starting ??= (async () => {
  const o = await import(await gpuPick() ? '${ORT}ort.webgpu.min.mjs' : '${ORT}ort.wasm.min.mjs');
  o.env.wasm.wasmPaths = '${ORT}';
  o.env.wasm.numThreads = ${CPU_THREADS};
  ort = o;
  ${STRONG_CARD}
})().catch((e) => { starting = null; throw e; }));`;

/** transformers.js (`names`: what the worker takes from it): `await engine()` before the first model */
export const TR = (names: string) => `
import { ${names}, env } from '${TRANSFORMERS}';
env.allowLocalModels = false;
// Forge keeps the engine itself (public/sw-models.js): once is enough
env.useWasmCache = false;
env.backends.onnx.wasm.numThreads = ${CPU_THREADS};
${PATIENT_WORKER}
${STRONG_CARD_TR}
${GPU_PICK}
const engine = async (card = true) => {
  const [mjs, wasm] = card && await gpuPick() ? ${JSON.stringify(ENGINE(true))} : ${JSON.stringify(ENGINE(false))};
  env.backends.onnx.wasm.wasmPaths = { mjs, wasm };
};`;

/** the detector that finds a thing by its name (engine/findThing) */
export const FINDER = { repo: 'onnx-community/grounding-dino-tiny-ONNX', rev: 'ff690b0a8050566c290287545bd059350f3e9096', files: ['config.json', 'preprocessor_config.json', 'tokenizer_config.json', 'tokenizer.json', 'onnx/model_quantized.onnx'], mb: 205 };
/** what sees where someone looks (engine/gaze): the picture's part, the rest ships with Forge */
/** a photographed page made flat (engine/unwarp) */
export const UNWARP = { repo: 'fredcallagan/uvdoc-grid-onnx', rev: '39c8284d324446cfbbba3fd0695c2b3358fefaca', file: 'UVDoc_grid.onnx', data: 'UVDoc_grid.onnx.data', mb: 32 };
export const GAZE = { repo: 'onnx-community/dinov2-base-ONNX', rev: '9a1732c724ef0847dcedf00d3d5a93f61dea0370', file: 'onnx/model_q4.onnx', mb: 64 };
