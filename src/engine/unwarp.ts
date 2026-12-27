import { noteDevice } from './hardware';
import { heavy, onRelease } from './jobs';
import { LOAD_LIMIT_MS, watchWorker, withQuietLimit } from './modelWait';
import { ORT_CPU, UNWARP } from './aiLibs';
import { HF_FILE, hfUrl } from './hfModel';

/**
 * A PAGE PHOTOGRAPHED IN THE HAND — bent, askew, on a table: made flat again, with its own proportions. UVDoc
 * (Verhoeven et al., MIT, 32 MB), on this computer, says where the page lies in the photo; Forge smooths that surface
 * (its lines come back straight) and lays the photo's own pixels flat. Nothing is drawn; the photo is kept (`page.photo`).
 * Measured on 12 bends made on purpose: proportions right within 1 % (15 % out in the photo), what is left of the bend
 * 2 % of the height. For a photo, not for a scan that is already flat.
 */
const GW = 31, GH = 45, IW = 496, IH = 720, TERMS = 10;
const terms = (u: number, v: number) => [1, u, v, u * u, u * v, v * v, u * u * u, u * u * v, u * v * v, v * v * v];

/** pure: the smooth surface (a cubic) nearest to the network's grid, for x then y; coordinates and places from -1 to 1 */
export function smoothSheet(grid: ArrayLike<number>): [number[], number[]] {
  const n = GW * GH, fit = (from: number) => {
    const A = Array.from({ length: TERMS }, () => new Float64Array(TERMS + 1));
    for (let k = 0; k < n; k++) {
      const t = terms((k % GW) / (GW - 1) * 2 - 1, Math.floor(k / GW) / (GH - 1) * 2 - 1), z = grid[from + k];
      for (let i = 0; i < TERMS; i++) { for (let j = 0; j < TERMS; j++) A[i][j] += t[i] * t[j]; A[i][TERMS] += t[i] * z; }
    }
    for (let i = 0; i < TERMS; i++) {
      let p = i; for (let r = i + 1; r < TERMS; r++) if (Math.abs(A[r][i]) > Math.abs(A[p][i])) p = r;
      [A[i], A[p]] = [A[p], A[i]];
      for (let r = 0; r < TERMS; r++) if (r !== i) { const f = A[r][i] / A[i][i]; for (let c = i; c <= TERMS; c++) A[r][c] -= f * A[i][c]; }
    }
    return A.map((r, i) => r[TERMS] / r[i]);
  };
  return [fit(0), fit(n)];
}
const at = (c: number[], u: number, v: number) => { const t = terms(u, v); let z = 0; for (let i = 0; i < TERMS; i++) z += c[i] * t[i]; return z; };
/** pure: the size of the flat page, one pixel of the photo for one of the page: the usual length of its lines */
export function sheetSize([cx, cy]: [number[], number[]], w: number, h: number): { w: number; h: number } {
  const N = 24, long = (f: (k: number) => [number, number]) => { let d = 0, a: [number, number] | null = null; for (let k = 0; k <= N; k++) { const [u, v] = f((k / N) * 2 - 1), b: [number, number] = [(at(cx, u, v) / 2) * w, (at(cy, u, v) / 2) * h]; if (a) d += Math.hypot(b[0] - a[0], b[1] - a[1]); a = b; } return d; };
  const mid = (l: number[]) => l.sort((a, b) => a - b)[Math.floor(l.length / 2)], line = Array.from({ length: 9 }, (_, i) => i / 4 - 1);
  return { w: Math.max(1, Math.round(mid(line.map((v) => long((k) => [k, v]))))), h: Math.max(1, Math.round(mid(line.map((u) => long((k) => [u, k]))))) };
}
/** pure: the photo laid flat */
export function layFlat(src: Uint8ClampedArray, w: number, h: number, sheet: [number[], number[]]): { out: Uint8ClampedArray; w: number; h: number } {
  const { w: W, h: H } = sheetSize(sheet, w, h), out = new Uint8ClampedArray(W * H * 4), [a, b] = sheet;
  for (let y = 0; y < H; y++) {
    const v = ((y + 0.5) / H) * 2 - 1;
    // along a line, a cubic of u alone
    const [a0, a1, a2] = [a[0] + v * (a[2] + v * (a[5] + v * a[9])), a[1] + v * (a[4] + v * a[8]), a[3] + v * a[7]], [b0, b1, b2] = [b[0] + v * (b[2] + v * (b[5] + v * b[9])), b[1] + v * (b[4] + v * b[8]), b[3] + v * b[7]];
    for (let x = 0; x < W; x++) {
      const u = ((x + 0.5) / W) * 2 - 1, X = Math.min(w - 1.001, Math.max(0, ((a0 + u * (a1 + u * (a2 + u * a[6])) + 1) / 2) * (w - 1))), Y = Math.min(h - 1.001, Math.max(0, ((b0 + u * (b1 + u * (b2 + u * b[6])) + 1) / 2) * (h - 1)));
      const i = Math.floor(X), j = Math.floor(Y), fx = X - i, fy = Y - j, p = (j * w + i) * 4, q = p + w * 4, o = (y * W + x) * 4;
      for (let c = 0; c < 3; c++) out[o + c] = (src[p + c] * (1 - fx) + src[p + 4 + c] * fx) * (1 - fy) + (src[q + c] * (1 - fx) + src[q + 4 + c] * fx) * fy;
      out[o + 3] = 255;
    }
  }
  return { out, w: W, h: H };
}

const code = `
${ORT_CPU}
${HF_FILE}
let sess = null;
self.onmessage = async (ev) => {
  const { id, urls, rgba } = ev.data, P = ${IW * IH}, bytes = async (u, tell) => new Uint8Array(await (await hfFile(u, tell)).arrayBuffer());
  try {
    sess ??= await ort.InferenceSession.create(await bytes(urls.net), { executionProviders: ['wasm'], externalData: [{ path: 'UVDoc_grid.onnx.data', data: await bytes(urls.data, (d, n) => self.postMessage({ id, load: n ? d / n : 0 })) }] });
    self.postMessage({ id, load: 1 });
    const t = new Float32Array(3 * P);
    for (let i = 0; i < P; i++) for (let c = 0; c < 3; c++) t[c * P + i] = rgba[i * 4 + c] / 255;
    const g = Object.values(await sess.run({ image: new ort.Tensor('float32', t, [1, 3, ${IH}, ${IW}]) }))[0].data;
    self.postMessage({ id, ok: true, grid: g.slice() });
  } catch (e) { self.postMessage({ id, ok: false, message: String(e && e.message || e) }); }
};`;
let worker: Worker | null = null, seq = 0;
const stop = () => { worker?.terminate(); worker = null; };
onRelease('unwarp', stop);

/** the size worked on: a phone's photo is far larger than a page needs */
export const unwarpSize = (w: number, h: number, most = 2800) => { const k = Math.min(1, most / Math.max(w, h)); return { w: Math.round(w * k), h: Math.round(h * k) }; };

export async function unwarp(img: CanvasImageSource, width: number, height: number, onLoad?: (k: number) => void): Promise<HTMLCanvasElement> {
  const pixels = (w: number, h: number) => { const c = document.createElement('canvas'); c.width = w; c.height = h; const x = c.getContext('2d', { willReadFrequently: true })!; x.imageSmoothingQuality = 'high'; x.drawImage(img, 0, 0, w, h); return x.getImageData(0, 0, w, h).data; };
  const small = pixels(IW, IH);
  const grid = await heavy('unwarp', () => withQuietLimit<Float32Array>((alive, fail) => new Promise((resolve, reject) => {
    const wk = (worker ??= new Worker(URL.createObjectURL(new Blob([code], { type: 'text/javascript' })), { type: 'module' })), id = ++seq, watch = watchWorker(wk, fail);
    wk.onmessage = (ev) => {
      alive();
      if (ev.data.id !== id) return;
      if (ev.data.load !== undefined) { onLoad?.(ev.data.load); return; }
      watch.done();
      if (ev.data.ok) resolve(ev.data.grid); else reject(new Error(ev.data.message));
    };
    wk.postMessage({ id, urls: { net: hfUrl(UNWARP.repo, UNWARP.rev, UNWARP.file), data: hfUrl(UNWARP.repo, UNWARP.rev, UNWARP.data) }, rgba: small }, [small.buffer]);
  }), LOAD_LIMIT_MS).catch((e) => { stop(); throw e; }));
  if (!grid.every(Number.isFinite)) throw new Error('résultat invalide');
  noteDevice('Photo redressée', 'wasm');
  const { w, h } = unwarpSize(width, height), r = layFlat(pixels(w, h), w, h, smoothSheet(grid)), c = document.createElement('canvas');
  c.width = r.w; c.height = r.h; c.getContext('2d')!.putImageData(new ImageData(r.out as Uint8ClampedArray<ArrayBuffer>, r.w, r.h), 0, 0);
  return c;
}
