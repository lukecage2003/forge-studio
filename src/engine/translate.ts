/**
 * French ↔ English on this computer: Opus-MT (University of Helsinki, Apache-2.0), about 110 MB per direction, downloaded
 * once. Nothing is sent anywhere. Checked on spoken sentences; a name is put back as it was written.
 */
import { TR } from './aiLibs';
import { heavy, onRelease } from './jobs';
import type { VideoLang } from './lang';
import { QUIET_MS, watchWorker } from './modelWait';

export const TRANSLATORS: Record<VideoLang, { repo: string; rev: string }> = {
  en: { repo: 'Xenova/opus-mt-fr-en', rev: '6b166a182780e118c997879d0ad5be4b53671644' },
  fr: { repo: 'Xenova/opus-mt-en-fr', rev: '28726206f80896b90035bd99cccd5cc1e151f916' },
};
const code = `
${TR('pipeline')}
let tr = null, loaded = '';
self.onmessage = async (ev) => {
  const { id, texts, model } = ev.data;
  try {
    if (loaded !== model.repo) {
      await engine(false);
      if (tr) await tr.dispose();
      tr = null; loaded = '';
      const progress_callback = (p) => { if (p.status === 'progress') self.postMessage({ id, type: 'load', p: (p.progress || 0) / 100 }); };
      tr = await pipeline('translation', model.repo, { dtype: 'q8', revision: model.rev, device: 'wasm', progress_callback });
      loaded = model.repo;
    }
    const out = [];
    for (let i = 0; i < texts.length; i++) {
      const r = await tr(texts[i], { num_beams: 4, max_new_tokens: 160 });
      out.push(r[0].translation_text);
      self.postMessage({ id, type: 'step', p: (i + 1) / texts.length });
    }
    self.postMessage({ id, type: 'done', out });
  } catch (e) { self.postMessage({ id, type: 'error', message: String(e && e.message || e) }); }
};`;
/** a small model's known slips: a line that would read wrong to an English viewer */
export function tidy(text: string, to: VideoLang): string {
  let t = text.replace(/\s+/g, ' ').trim();
  if (to === 'en') t = t.replace(/\b(comes?|came) (?:up )?on (her|him|them)\b/gi, (_, v: string, o: string) => `${/^came/i.test(v) ? 'reached' : /s$/i.test(v) ? 'reaches' : 'reach'} ${o}`);
  // the same words over and over: a sentence the model lost itself in
  const w = t.split(' '); for (let n = 1; n <= 6; n++) for (let i = 0; i + n * 3 <= w.length; i++) { const k = (j: number) => w.slice(j, j + n).join(' ').toLowerCase(); if (k(i) === k(i + n) && k(i) === k(i + 2 * n)) return w.slice(0, i + n).join(' '); }
  return t;
}
let worker: Worker | null = null, seq = 0;
onRelease('translate', () => { worker?.terminate(); worker = null; });

export async function translate(texts: string[], to: VideoLang, on: (label: string, p: number) => void = () => {}): Promise<string[]> {
  if (!texts.length) return [];
  return heavy('translate', () => new Promise<string[]>((res, rej) => {
    const w = (worker ??= new Worker(URL.createObjectURL(new Blob([code], { type: 'text/javascript' })), { type: 'module' })), id = ++seq;
    const fail = (msg: string) => { watch.done(); w.removeEventListener('message', h); rej(new Error(`Traducteur : ${msg}`)); };
    const watch = watchWorker(w, (e) => { w.terminate(); if (worker === w) worker = null; fail(e.message); }, QUIET_MS);
    const h = (ev: MessageEvent) => {
      const d = ev.data; if (d.id !== id) return; watch.alive();
      if (d.type === 'load') on('Chargement du traducteur (une seule fois)', d.p);
      if (d.type === 'step') on('Traduction de tes phrases', d.p);
      if (d.type === 'error') fail(d.message);
      if (d.type === 'done') { watch.done(); w.removeEventListener('message', h); res((d.out as string[]).map((x) => tidy(x, to))); }
    };
    w.addEventListener('message', h); w.postMessage({ id, texts, model: TRANSLATORS[to] });
  }));
}
