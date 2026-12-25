/**
 * What this computer can do, read from the browser (no benchmark needed):
 * processor cores, memory, graphics card through WebGPU (name, 16-bit
 * shaders, largest buffer). Forge uses it to pick sizes that fit: Whisper
 * model, local language model, preview resolution, motion-blur samples.
 * The performance check (Réglages) refines it with measured times.
 */
export interface Hardware {
  cores: number;
  memoryGb: number | null;
  webgpu: boolean;
  gpu: string;
  f16: boolean;
  /** largest GPU buffer (MB): bounds the local model size */
  maxBufferMb: number;
  tier: 'low' | 'mid' | 'high';
}
let cached: Promise<Hardware> | null = null;
/** last detection, for synchronous checks (null until the first detection ends) */
export let lastHardware: Hardware | null = null;

export function detectHardware(): Promise<Hardware> {
  cached ??= (async () => {
    const nav = navigator as Navigator & { deviceMemory?: number; gpu?: { requestAdapter: (o?: unknown) => Promise<null | { features: Set<string>; limits: Record<string, number>; info?: { vendor?: string; architecture?: string; description?: string } }> } };
    const cores = navigator.hardwareConcurrency || 2;
    const memoryGb = nav.deviceMemory ?? null;
    let webgpu = false, gpu = 'inconnue', f16 = false, maxBufferMb = 0;
    try {
      const a = await nav.gpu?.requestAdapter({ powerPreference: 'high-performance' });
      if (a) {
        webgpu = true;
        f16 = a.features.has('shader-f16');
        maxBufferMb = Math.round((a.limits.maxBufferSize ?? 0) / 1048576);
        gpu = [a.info?.vendor, a.info?.architecture, a.info?.description].filter(Boolean).join(' ') || 'carte graphique WebGPU';
      }
    } catch { /* no WebGPU */ }
    const soft = /swiftshader|llvmpipe|software/i.test(gpu);
    const score = (webgpu && !soft ? 2 : 0) + (cores >= 8 ? 1 : 0) + ((memoryGb ?? 4) >= 8 ? 1 : 0) + (maxBufferMb >= 2048 ? 1 : 0);
    lastHardware = { cores, memoryGb, webgpu: webgpu && !soft, gpu, f16, maxBufferMb, tier: score >= 4 ? 'high' : score >= 2 ? 'mid' : 'low' };
    return lastHardware;
  })();
  return cached;
}

export interface Advice { whisper: 'tiny' | 'base' | 'small' | 'turbo' | 'nano'; llm: string | null; previewScale: number; blurSamples: number; text: string[] }

/**
 * The transcription model of this computer: the most accurate one it can HOLD. A slow machine waits longer,
 * its subtitles are as good. Only a computer short of memory gets the lighter model; « tiny » is never
 * chosen for the user (measured on French speech: it loops and writes more wrong words than right ones).
 */
export const whisperFor = (h: Pick<Hardware, 'memoryGb'>): 'base' | 'small' | 'nano' => ((h.memoryGb ?? 8) >= 8 ? 'nano' : h.memoryGb! >= 4 ? 'small' : 'base');
export const bestWhisper = () => detectHardware().then(whisperFor, () => 'base' as const);

/** sizes that fit this computer */
export function advise(h: Hardware): Advice {
  const llm = !h.webgpu ? null : h.maxBufferMb >= 4096 && (h.memoryGb ?? 8) >= 16 ? 'Qwen2.5-7B-Instruct-q4f16_1-MLC' : h.maxBufferMb >= 2048 ? 'Qwen2.5-3B-Instruct-q4f16_1-MLC' : 'Qwen2.5-1.5B-Instruct-q4f16_1-MLC';
  const a: Advice = {
    whisper: whisperFor(h),
    llm,
    previewScale: h.tier === 'low' ? 0.5 : h.tier === 'mid' ? 0.75 : 1,
    blurSamples: h.tier === 'low' ? 2 : 4,
    text: [],
  };
  a.text.push(`${h.cores} cœurs${h.memoryGb ? `, ${h.memoryGb} Go de mémoire (ou plus)` : ''}, carte graphique : ${h.webgpu ? h.gpu : 'non accessible (WebGPU)'}.`);
  a.text.push(`Transcription : ${a.whisper === 'nano' ? 'Cohere Transcribe' : `Whisper « ${a.whisper} »`}, le plus précis que cette machine peut porter${h.webgpu ? '' : ' (plus lent sans carte graphique, mais aussi exact)'}.`);
  a.text.push(llm ? `IA locale sur la carte graphique possible : ${llm.replace(/-q4f16_1-MLC$/, '')}.` : 'Pas d’IA locale sur la carte graphique ici : Ollama, LM Studio ou les IA gratuites en ligne prennent le relais.');
  a.text.push(`Aperçu en ${Math.round(a.previewScale * 100)} % de la définition (l’export reste en pleine définition).`);
  return a;
}


/*
 * WHERE EACH LOCAL MODEL RUNS — every engine that can use the graphics card says
 * what it actually got (a card can refuse a model: it then falls back to the
 * processor). Shown in the « mon PC » report; nothing leaves the computer.
 */
const gpuUses = new Map<string, string>();
export const noteDevice = (engine: string, device: string) => { gpuUses.set(engine, device); };
export const devicesInUse = () => [...gpuUses.entries()];

/**
 * worker snippet: how many processor cores an onnxruntime session may use. Several only where the page is
 * isolated: the PC app is, and so is the website from its second opening (public/sw-models.js), in a browser
 * that knows how. Half of them stay free for the rest.
 */
export const CPU_THREADS = 'self.crossOriginIsolated ? Math.max(1, Math.min(8, Math.ceil((navigator.hardwareConcurrency || 2) / 2))) : 1';

/** cores one local model uses here (same rule as CPU_THREADS) */
export const modelCores = (cores = navigator.hardwareConcurrency || 2, isolated = self.crossOriginIsolated) => (isolated ? Math.max(1, Math.min(8, Math.ceil(cores / 2))) : 1);

/** the card that really draws the preview and the export, as the browser names it ('' when it won't say) */
export function drawingCard(): string {
  try {
    const gl = document.createElement('canvas').getContext('webgl2', { powerPreference: 'high-performance' }), x = gl?.getExtension('WEBGL_debug_renderer_info');
    const name = gl ? String(gl.getParameter(x ? x.UNMASKED_RENDERER_WEBGL : gl.RENDERER)) : '';
    gl?.getExtension('WEBGL_lose_context')?.loseContext();
    return cardName(name);
  } catch { return ''; }
}
/** « ANGLE (Intel, Intel(R) Iris(R) Xe Graphics (0x9A49) Direct3D11 vs_5_0…, D3D11) » → « Intel(R) Iris(R) Xe Graphics » */
export const cardName = (s: string) => (/^ANGLE \([^,]+, (.+)$/.exec(s)?.[1] ?? s).replace(/ \(0x[\da-f]+\).*$/i, '').replace(/ (Direct3D|OpenGL|Vulkan).*$/i, '').trim();
/** the small chip inside a processor: a laptop that also has a real card can be told to use that one */
export const smallCard = (name: string) => /\b(iris|uhd|hd graphics|vega \d|radeon(\(tm\))? graphics)\b/i.test(name);

/** worker snippets: a laptop often has two graphics chips; the real card, not the one of the processor (onnxruntime alone, then through transformers.js) */
export const STRONG_CARD = "try { ort.env.webgpu.powerPreference = 'high-performance'; } catch {}";
export const STRONG_CARD_TR = "try { env.backends.onnx.webgpu.powerPreference = 'high-performance'; } catch {}";

/** worker snippet: the WebGPU settings for transformers.js when a real card answers, else null */
export const GPU_PICK = `
const gpuPick = async () => {
  try {
    const a = self.navigator && navigator.gpu && await navigator.gpu.requestAdapter({ powerPreference: 'high-performance' });
    // a software adapter (no real card) is slower than the processor path: not used
    const soft = !a || a.isFallbackAdapter || (a.info && (a.info.isFallbackAdapter || /swiftshader|llvmpipe|software/i.test((a.info.vendor || '') + ' ' + (a.info.architecture || '') + ' ' + (a.info.description || ''))));
    return soft ? null : { device: 'webgpu', dtype: a.features.has('shader-f16') ? 'fp16' : 'fp32' };
  } catch { return null; }
};`;
