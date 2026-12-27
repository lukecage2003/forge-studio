/**
 * The files each local tool needs on THIS computer: a real graphics card takes the full-precision version of a
 * model, the processor its compact one. Same addresses as the engines themselves (a test compares them), so an
 * installed file is the one the engine finds in the cache.
 */
import { ENGINE, FINDER, GAZE, ORT, TRANSFORMERS, UNWARP } from '../engine/aiLibs';
import { hfUrl } from '../engine/hfModel';
import { SFX_FILES } from '../engine/sfxPack';

export interface Machine { gpu: boolean; f16: boolean; memoryGb: number | null }
export interface ToolPack { id: string; label: string; mb: number; files: string[]; /** what this one takes the place of: forgotten once it is here (it comes back if it is asked for) */ old?: RegExp }

const MP = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14/';
const TESS = 'https://cdn.jsdelivr.net/npm/';
const TASKS = 'https://storage.googleapis.com/mediapipe-models/';
const CPU = [`${ORT}ort.wasm.min.mjs`, ...ENGINE(false)];
const MP_LIB = [`${MP}vision_bundle.mjs`, `${MP}wasm/vision_wasm_internal.js`, `${MP}wasm/vision_wasm_internal.wasm`];
const from = (repo: string, rev: string, names: string[]) => names.map((n) => hfUrl(repo, rev, n));

/** in the order an edit needs them; `base` is the address of Forge itself */
export function toolPacks(m: Machine, base: string): ToolPack[] {
  const own = (...n: string[]) => n.map((x) => base + x);
  const v = m.gpu ? (m.f16 ? '_fp16' : '') : '_quantized', small = (m.memoryGb ?? 8) >= 4, large = (m.memoryGb ?? 8) >= 8;
  const w = m.gpu ? '' : '_quantized';
  // (the models that stay on the processor use its engine, whatever the machine)
  const CARD = m.gpu ? [`${ORT}ort.webgpu.min.mjs`, ...ENGINE(true)] : CPU, HF_LIB = [TRANSFORMERS, ...ENGINE(false), ...(m.gpu ? ENGINE(true) : [])];
  const packs: ToolPack[] = [
    { id: 'panels', label: 'Cases et bulles', mb: m.gpu ? 50 : 36, files: [...CARD, ...own('models/forge-panels-1024.onnx', 'models/comic-balloons-640.onnx')] },
    { id: 'whisper', label: 'Transcription de ta voix', ...(large ? { old: /\/onnx-community\/whisper-[\w.-]+_timestamped\// } : {}), mb: large ? 545 : small ? (m.gpu ? 995 : 275) : m.gpu ? 317 : 103,
      files: large ? [...HF_LIB, ...from('onnx-community/cohere-transcribe-2.0-nano-ONNX', '772ddbc4c50b683b944afd58dc48e1bbc9040797', ['tokenizer_config.json', 'preprocessor_config.json', 'processor_config.json', 'config.json', 'tokenizer.json', 'generation_config.json', 'alignment_tokenizer/tokenizer.json', 'alignment_tokenizer/tokenizer_config.json', ...['encoder_model', 'decoder_model_merged'].flatMap((x) => [`onnx/${x}_q4.onnx`, `onnx/${x}_q4.onnx_data`])])]
        : [...HF_LIB, ...from(`onnx-community/whisper-${small ? 'small' : 'base'}_timestamped`, 'main', ['tokenizer_config.json', 'preprocessor_config.json', 'config.json', 'tokenizer.json', 'generation_config.json', `onnx/encoder_model${w}.onnx`, `onnx/decoder_model_merged${w}.onnx`])] },
    { id: 'vad', label: 'Détection de ta voix', mb: 14, files: [...CPU, ...own('models/silero-vad-v5.onnx')] },
    { id: 'ocr', label: 'Lecture du texte', mb: 24, files: [...CARD, ...own('models/ocr-det-v3.onnx', 'models/ocr-rec-en-v5.onnx', 'models/ocr-rec-en-v5.txt')] },
    { id: 'faces', label: 'Visages dessinés', mb: 22, files: [...CARD, ...MP_LIB, `${TASKS}face_detector/blaze_face_short_range/float16/1/blaze_face_short_range.tflite`, hfUrl('deepghs/anime_face_detection', '784dc4c0bb692351ddcdbe6131a050b17d3025d5', 'face_detect_v1.4_n/model.onnx')] },
    { id: 'bodies', label: 'Personnages entiers', mb: 38, files: [...CPU, ...own('models/comic-bodies-576.onnx')] },
    ...(small ? [{ id: 'gaze', label: 'Regard des personnages', mb: GAZE.mb, files: [...CARD, hfUrl(GAZE.repo, GAZE.rev, GAZE.file), ...own('models/gaze-head.onnx')] }] : []),
    ...(large ? [{ id: 'things', label: 'Détails que ta voix montre', mb: FINDER.mb, files: [...HF_LIB, ...from(FINDER.repo, FINDER.rev, FINDER.files)] }] : []),
    { id: 'sfx', label: 'Bruitages', mb: 1, files: own(...SFX_FILES.map((n) => `sfx/${n}.mp3`)) },
    // the word aligner holds about 1 GB while it runs: not offered to a computer that can't
    ...(small ? [{ id: 'align', label: 'Calage des mots', mb: 355, files: [...CPU, hfUrl('XDcobra/wav2vec2-large-xlsr-53-french-ONNX', '3c0b587393628693a0188aef25d29d6212dc8130', 'onnx/model_int8.onnx')] }] : []),
    { id: 'meaning', label: 'La bonne image pour chaque phrase', mb: (large ? 570 : 135) + 135 + (m.gpu ? (m.f16 ? 303 : 606) : 154), files: [...HF_LIB,
      ...(large ? from('Xenova/bge-m3', '4de13258303883538bd53b696b452bf8099f0858', ['tokenizer_config.json', 'config.json', 'tokenizer.json', 'onnx/model_quantized.onnx'])
        : from('Xenova/multilingual-e5-small', '761b726dd34fb83930e26aab4e9ac3899aa1fa78', ['tokenizer_config.json', 'config.json', 'tokenizer.json', 'onnx/model_quantized.onnx'])),
      ...from('sentence-transformers/clip-ViT-B-32-multilingual-v1', '58edf8cada9e398793dca955574a48cbb7f18be2', ['2_Dense/model.safetensors', 'tokenizer_config.json', 'config.json', 'tokenizer.json', 'onnx/model_quint8_avx2.onnx']),
      ...from('Xenova/clip-vit-base-patch32', 'main', ['preprocessor_config.json', 'config.json', 'tokenizer.json', 'tokenizer_config.json', `onnx/vision_model${v}.onnx`, `onnx/text_model${v}.onnx`])] },
    { id: 'depth', label: 'Relief 2.5D', mb: m.gpu ? (m.f16 ? 50 : 99) : 27, files: [...HF_LIB, ...from('onnx-community/depth-anything-v2-small', 'main', ['config.json', 'preprocessor_config.json', `onnx/model${v}.onnx`])] },
    { id: 'denoise', label: 'Bruit autour de la voix', mb: 9, files: [...CPU, hfUrl('soniqo/DeepFilterNet3-ONNX', '63d8ba442ba900143c468b798e94a04009b2f0c9', 'deepfilter.onnx')] },
    { id: 'enlarge', label: 'Petites pages agrandies', mb: 5, files: [...CARD, hfUrl('deepghs/waifu2x_onnx', '333b95cc88a6a9f39abb6426ab580f0d673f1185', '20250502/onnx_models/cunet/art/noise1_scale2x.onnx')] },
    { id: 'cutout', label: 'Détourage', mb: 10, files: [...MP_LIB, `${TASKS}image_segmenter/selfie_segmenter/float16/latest/selfie_segmenter.tflite`] },
    { id: 'lama', label: 'Décor derrière les personnages', mb: 52, files: [...CARD, ...own('models/lama-512.onnx')] },
    { id: 'tesseract', label: 'Lecture de secours', mb: 15, files: [`${TESS}tesseract.js@5.1.1/dist/tesseract.esm.min.js`, `${TESS}tesseract.js@5.1.1/dist/worker.min.js`, `${TESS}tesseract.js-core@5.1.1/tesseract-core-simd-lstm.wasm.js`, `${TESS}@tesseract.js-data/eng/4.0.0_best_int/eng.traineddata.gz`, `${TESS}@tesseract.js-data/fra/4.0.0_best_int/fra.traineddata.gz`] },
    // minutes per picture on a processor: installed where a graphics card runs it
    ...(m.gpu ? [{ id: 'cutfine', label: 'Détourage précis', mb: m.f16 ? 115 : 224, files: [...HF_LIB, ...from('onnx-community/BiRefNet_lite-ONNX', 'main', ['config.json', 'preprocessor_config.json', `onnx/model${m.f16 ? '_fp16' : ''}.onnx`])] }] : []),
    { id: 'media', label: 'Analyse de vidéos et de musiques', mb: 81, files: [...CPU,
      hfUrl('elya5/transnetv2', 'e1cfcb717af91e41ffb84b5fd851505682c576ee', 'transnetv2.onnx'), hfUrl('tuneperfect/beat-this-onnx', '93b53ffd41d7c69044b658a298b12278318c614d', 'logmel.onnx'),
      hfUrl('jenila-ai/beat-this-small0-onnx', 'a1e1e4a99a55e167f4a7dc2df254ae404c2729ec', 'beat_this_small0.onnx'), hfUrl('Xenova/clap-htsat-unfused', 'c28f2883575e590e04d3146ff0713c2448d691ba', 'onnx/audio_model_quantized.onnx')] },
    ...(small ? [{ id: 'unwarp', label: 'Pages prises en photo, redressées', mb: UNWARP.mb, files: [...CPU, ...from(UNWARP.repo, UNWARP.rev, [UNWARP.file, UNWARP.data])] }] : []),
    { id: 'sam', label: 'Détourage à la main', mb: 62, files: [...CPU, ...from('onnx-community/sam2.1-hiera-tiny-ONNX', 'b9034919d2d898944252ac8984061e0efa48ed21', ['vision_encoder_uint8.onnx', 'vision_encoder_uint8.onnx_data', 'prompt_encoder_mask_decoder_uint8.onnx', 'prompt_encoder_mask_decoder_uint8.onnx_data'].map((x) => `onnx/${x}`))] },
  ];
  return packs;
}

/** which cache the engines read a file from */
/** the name a file is kept under: transformers.js 4 keeps this one under a version, and asks the network again for the plain one */
export const keyOf = (url: string) => (/^https:\/\/huggingface\.co\/[^/]+\/[^/]+\/resolve\/[^/]+\/tokenizer_config\.json$/.test(url) ? `${url}?__transformersjs_cache_version=1` : url);
export const cacheOf = (url: string) => (url.startsWith('https://huggingface.co/') ? 'transformers-cache' : 'forge-models-v1');
