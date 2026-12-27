import { swapAlternative, mergeWithNext } from '../actions';
import { withMark } from '../engine/marks';
import { heldFor, orderOf, Phrases, shotNow, type Order } from '../engine/spoken';
import { layoutShots } from '../engine/timeline';
import { pause, play, seek } from '../engine/transport';
import { getState, redo, setUI, undo, update } from '../store';
import { openMic } from './mic';
import { uid } from './util';

export interface Ear { on: boolean; step: 'ouvre' | 'ecoute' | 'entend' | 'comprend' | 'lecture'; /** the last words heard, and what was done */ said?: string; did?: string; note?: string }
let state: Ear = { on: false, step: 'ecoute' };
const ears = new Set<() => void>();
export const ear = () => state;
export const onEar = (f: () => void) => { ears.add(f); return () => { ears.delete(f); }; };
const set = (s: Partial<Ear>) => { state = { ...state, ...s }; ears.forEach((f) => f()); };

/** one order carried out; what was done, in a few words */
export function obey(o: Order): string {
  const st = getState(), p = st.project, now = shotNow(p, st.ui.playhead), l = layoutShots(p), i = l.findIndex((x) => x.shot.id === now?.id), go = (k: number) => { const x = l[Math.min(l.length - 1, Math.max(0, k))]; if (!x) return ''; seek(x.start + 0.02); setUI({ selection: { kind: 'shot', id: x.shot.id } }); return `Plan ${Math.min(l.length, Math.max(1, k + 1))}`; };
  switch (o.do) {
    case 'swap': {
      if (!now) return 'Aucune case à cet endroit.';
      if (!now.match?.altPanels?.length) return 'Pas d’autre case proposée pour cette phrase.';
      setUI({ selection: { kind: 'shot', id: now.id } }); swapAlternative(); return 'Case changée. Dis « annule » pour la remettre.';
    }
    case 'hold': { const r = now && heldFor(p, now.id, o.by); if (!r) return o.by > 0 ? 'La case suivante est déjà au plus court.' : 'Cette case est déjà au plus court.'; update(() => r.project); return `${r.by > 0 ? '+' : '−'}${Math.abs(r.by).toLocaleString('fr-FR', { maximumFractionDigits: 1 })} s sur cette case.`; }
    case 'merge': if (!now || i < 0 || i >= l.length - 1) return 'Impossible ici.'; { const before = p, prev = l[i - 1]?.shot; if (prev) { update((x) => ({ ...x, shots: x.shots.filter((s) => s.id !== now.id).map((s) => (s.id === prev.id ? { ...s, duration: +(s.duration + now.duration).toFixed(3) } : s)) })); } else mergeWithNext(now.id); return getState().project === before ? 'Impossible ici.' : 'Case enlevée, la précédente reste à sa place.'; }
    case 'music': if (!p.audio.some((a) => a.kind === 'music')) return 'Cette vidéo n’a pas de musique.'; update((x) => ({ ...x, audio: x.audio.map((a) => (a.kind === 'music' ? { ...a, volume: Math.min(1.5, Math.max(0.05, a.volume * o.factor)) } : a)) })); return o.factor > 1 ? 'Musique plus forte.' : 'Musique moins forte.';
    case 'mark': { const x = withMark(p, st.ui.playhead, 'forge', uid('r_')); if (x === p) return 'Déjà noté.'; update(() => x); return 'Moment noté sur la timeline.'; }
    case 'undo': undo(); return 'Annulé.';
    case 'redo': redo(); return 'Rétabli.';
    case 'next': return go(i + 1);
    case 'prev': return go(i - 1);
    case 'shot': return o.n > l.length ? `Il y a ${l.length} plans.` : go(o.n - 1);
    case 'start': seek(0); return 'Au début.';
    case 'play': play(); return 'Lecture.';
    case 'pause': pause(); return 'Pause.';
    case 'stop': stopEar(); return '';
    case 'ask': setUI({ assistantOpen: true, assistantAsk: o.text }); return 'Je demande à l’assistant.';
  }
}

let close: (() => void) | null = null;
export function stopEar() { close?.(); close = null; set({ on: false, step: 'ecoute', said: undefined, did: undefined, note: undefined }); }
/** listens until told to stop: each phrase is written down on this computer, then done */
export async function startEar(): Promise<void> {
  if (state.on) return;
  set({ on: true, step: 'ouvre', said: undefined, did: undefined, note: undefined }); pause();
  let over = false, leave = () => {}; close = () => { over = true; leave(); };
  try {
    const mic = await openMic({ echoCancellation: true, noiseSuppression: true, autoGainControl: true, channelCount: 1 }), ctx = new AudioContext({ sampleRate: 16000 });
    leave = () => { mic.getTracks().forEach((t) => t.stop()); void ctx.close().catch(() => {}); }; if (over) { leave(); return; }
    const { whisperTranscribe } = await import('../engine/whisper'), { bestWhisper } = await import('../engine/hardware'), model = await bestWhisper();
    // the model is got ready at once: the first order is not kept waiting
    let queue: Promise<unknown> = whisperTranscribe(new Float32Array(16000), model, 'fr', (_, k) => { if (!over && k > 0 && k < 0.99) set({ note: `Je me prépare… ${Math.round(k * 100)} %` }); }).catch(() => {}).then(() => { if (!over) set({ note: undefined }); });
    const idle = () => { if (!over) set({ step: getState().ui.playing ? 'lecture' : 'ecoute' }); };
    const hear = (pcm: Float32Array) => { queue = queue.then(async () => {
      if (over) return; set({ step: 'comprend' });
      // a little silence around: a word at the very edge is swallowed
      const x = new Float32Array(pcm.length + 9600); x.set(pcm, 4800);
      try {
        const words = await whisperTranscribe(x, model, 'fr', () => {}), said = words.map((w) => w.w).join(' ').trim(), o = orderOf(said);
        if (over) return; set({ note: undefined });
        if (o) { const did = obey(o); if (!over && state.on) set({ said, did }); } else if (said) set({ said, did: 'Pas compris. Essaie « change cette case », « plus longtemps », « annule ».' });
      } catch (e) { if (!over) set({ note: (e as Error).message }); }
      idle();
    }); };
    const phrases = new Phrases(hear, (on) => { if (!over && state.step !== 'comprend') set({ step: on ? 'entend' : 'ecoute' }); });
    const code = 'class M extends AudioWorkletProcessor{constructor(){super();this.b=new Float32Array(512);this.n=0}process(i){const x=i[0][0];if(x)for(const v of x){this.b[this.n++]=v;if(this.n===512){this.port.postMessage(this.b.slice());this.n=0}}return true}}registerProcessor("forge-oreille",M)';
    const url = URL.createObjectURL(new Blob([code], { type: 'text/javascript' })); await ctx.audioWorklet.addModule(url); URL.revokeObjectURL(url); if (over) { leave(); return; }
    const node = new AudioWorkletNode(ctx, 'forge-oreille', { numberOfOutputs: 0 }); ctx.createMediaStreamSource(mic).connect(node);
    // while the video plays, the microphone hears the video: orders wait for the pause
    node.port.onmessage = (e) => { if (getState().ui.playing) { phrases.drop(); if (state.step === 'ecoute' || state.step === 'entend') set({ step: 'lecture' }); return; } if (state.step === 'lecture') set({ step: 'ecoute' }); phrases.push(e.data as Float32Array); };
    if (ctx.state === 'suspended') await ctx.resume();
    idle();
  } catch (e) {
    leave(); close = null; const refused = (e as Error).name === 'NotAllowedError'; set({ on: false }); const { toast } = await import('../components/Toast');
    toast(refused ? 'Le micro est refusé : autorise-le à gauche de l’adresse, puis recommence.' : `Le micro ne s’ouvre pas : ${(e as Error).message}`, 'error');
  }
}
export const toggleEar = () => (state.on ? stopEar() : void startEar());
