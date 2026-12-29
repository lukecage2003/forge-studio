import{n as e}from"./rolldown-runtime-XKyaHtl9.js";import{i as t,t as n}from"./jobs-RYOqn8Jn.js";import{c as r,n as i}from"./hardware-CW7C7scJ.js";var a=e({whisperTranscribe:()=>u}),o=`https://cdn.jsdelivr.net/npm/@huggingface/transformers@3.5.1`,s={tiny:{id:`onnx-community/whisper-tiny_timestamped`,label:`Rapide (tiny · ~40 Mo)`},base:{id:`onnx-community/whisper-base_timestamped`,label:`Équilibré (base · ~80 Mo)`},small:{id:`onnx-community/whisper-small_timestamped`,label:`Précis (small · ~250 Mo)`}},c=`
import { pipeline, env } from '${o}';
env.allowLocalModels = false;
// a laptop often has two graphics chips: the real card, not the one of the processor
try { env.backends.onnx.webgpu.powerPreference = 'high-performance'; } catch {}
${i}
let asr = null, loaded = '', dev = 'wasm';
self.onmessage = async (ev) => {
  const { pcm, model, language } = ev.data;
  try {
    if (!asr || loaded !== model) {
      let device = 'wasm';
      if (await gpuPick()) device = 'webgpu';
      const progress_callback = (p) => { if (p.status === 'progress') self.postMessage({ type: 'load', p: (p.progress || 0) / 100, file: p.file }); };
      // a card can refuse the model (driver, memory): then the processor takes over instead of failing
      try { asr = await pipeline('automatic-speech-recognition', model, { device, dtype: device === 'webgpu' ? 'fp32' : 'q8', progress_callback }); }
      catch (e) { if (device !== 'webgpu') throw e; device = 'wasm'; asr = await pipeline('automatic-speech-recognition', model, { device, dtype: 'q8', progress_callback }); }
      dev = device;
      loaded = model;
    }
    self.postMessage({ type: 'stage', stage: 'transcribe' });
    // the library's own 30 s chunking loses the first chunk when timestamps are per word:
    // windows are cut here (25 s, 4 s overlap) and merged on the main thread (mergeWindows)
    // 25 s, not 30: a window of exactly 30 s (the model's maximum) stops after a few words
    const SR = 16000, WIN = 25 * SR, HOP = 21 * SR;
    const windows = [];
    for (let o = 0; o < pcm.length; o += HOP) {
      const part = pcm.subarray(o, Math.min(pcm.length, o + WIN));
      if (part.length < SR * 0.3) break;
      const out = await asr(part, { language, task: 'transcribe', return_timestamps: 'word' });
      windows.push({ offset: o / SR, length: part.length / SR, chunks: out.chunks || [] });
      self.postMessage({ type: 'step', p: Math.min(1, (o + WIN) / pcm.length) });
      if (o + WIN >= pcm.length) break;
    }
    self.postMessage({ type: 'done', windows, device: dev });
  } catch (e) {
    self.postMessage({ type: 'error', message: String(e && e.message || e) });
  }
};`,l=null;t(`whisper`,()=>{l?.terminate(),l=null});function u(e,t,r,i){return n(`whisper`,()=>d(e,t,r,i).catch(n=>{if(t!==`small`||!/memory|alloc|out of bounds|bad_alloc|array buffer|device.*lost/i.test(String(n.message)))throw n;return l?.terminate(),l=null,i(`Pas assez de mémoire : modèle plus léger…`,-1),d(e,`base`,r,i)}))}function d(e,t,n,i){l??=new Worker(URL.createObjectURL(new Blob([c],{type:`text/javascript`})),{type:`module`});let a=l;return new Promise((o,c)=>{a.onmessage=e=>{let t=e.data;t.type===`load`&&i(`Téléchargement du modèle…`,t.p),t.type===`stage`&&i(`Transcription en cours…`,-1),t.type===`step`&&i(`Transcription en cours…`,t.p),t.type===`error`&&c(Error(`Whisper : `+t.message)),t.type===`done`&&(t.device&&r(`Transcription (Whisper)`,t.device),o(f(t.windows)))},a.onerror=e=>{a.terminate(),l===a&&(l=null),c(Error(`Whisper : `+(e.message||`le module n’a pas pu se charger (connexion ?)`)))};let u=new Float32Array(e);a.postMessage({pcm:u,model:s[t].id,language:n===`en`?`english`:`french`},[u.buffer])})}function f(e){let t=[];return e.forEach((n,r)=>{let i=e[r-1],a=e[r+1],o=i?(i.offset+i.length+n.offset)/2:-1/0,s=a?(n.offset+n.length+a.offset)/2:1/0;for(let e of n.chunks){let r=e.text.trim();if(!r)continue;let i=n.offset+e.timestamp[0],a=n.offset+(e.timestamp[1]??e.timestamp[0]+.3);i>=o&&i<s&&t.push({w:r,s:+i.toFixed(3),e:+Math.max(i+.05,a).toFixed(3)})}}),p(t)}function p(e){let t=[];for(let n of e){let e=t[t.length-1];e&&n.s-e.e<.35&&(/^['’-]/.test(n.w)||/['’-]$/.test(e.w)||/^[cdjlmnstq]$|^qu$|^jusqu$|^lorsqu$|^puisqu$/i.test(e.w)&&/^['’]/.test(n.w))?t[t.length-1]={...e,w:e.w+n.w,e:n.e}:t.push({...n})}return t}export{u as n,a as r,s as t};