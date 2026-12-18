/**
 * DIRECT EDIT — the user's whole job is to give their voice and their comics: Forge does the rest in one go.
 * A dropped recording is recognised as the voice (never filed as music), the chest-mic EQ is set when it
 * comes from one, the voice is transcribed, the pages are read, the edit is made sentence by sentence with
 * the pro finish, subtitles on the user's words, the voice through the radio chain. Each step is shown;
 * the result is one undoable change (Ctrl+Z) and the state before stays in the project's versions.
 */
import { getState, setUI, update } from '../store';
import { toast } from '../components/Toast';

export type DirectStep = 'transcription' | 'planches' | 'montage' | 'voix' | 'fini';
export interface DirectState { running: boolean; step: DirectStep | null; detail: string; error?: string }

let state: DirectState = { running: false, step: null, detail: '' };
const subs = new Set<() => void>();
const set = (s: Partial<DirectState>) => { state = { ...state, ...s }; subs.forEach((f) => f()); };
export const directState = () => state;
export const onDirect = (f: () => void) => { subs.add(f); return () => { subs.delete(f); }; };

export const STEPS: { id: DirectStep; label: string }[] = [
  { id: 'transcription', label: 'Écoute de ta voix (transcription)' },
  { id: 'planches', label: 'Lecture des planches et des cases' },
  { id: 'montage', label: 'Montage phrase par phrase' },
  { id: 'voix', label: 'Voix radio : volume, netteté, bruit' },
  { id: 'fini', label: 'Prêt' },
];

/** what the project still needs before the direct edit can run */
export function missing(): { voice: boolean; pages: boolean } {
  const p = getState().project;
  return { voice: !p.audio.some((a) => a.kind === 'voice') && !p.aroll, pages: !p.pages.some((pg) => !pg.skip) };
}
const edited = () => getState().project.shots.some((s) => s.auto && s.match);

/** dropped or chosen audio files: each one filed as voice or music by its name and its sound */
export async function importAudioAuto(files: File[]) {
  const { importAudio } = await import('../engine/media');
  const { audioKindOf } = await import('../engine/audioCheck');
  const { isLavalier } = await import('../engine/voicepro');
  const { uid } = await import('./util');
  for (const f of files) {
    const { id, buffer } = await importAudio(f);
    const name = f.name.replace(/\.[^.]+$/, '') || 'Audio';
    const kind = audioKindOf(f.name, buffer.getChannelData(0), buffer.sampleRate);
    update((p) => {
      // the voice goes after the voice already there (several takes in order), from 0 on an empty project
      const at = kind === 'voice' ? p.audio.filter((a) => a.kind === 'voice').reduce((m, a) => Math.max(m, a.start + a.duration), 0) : 0;
      const clip = { id: uid('a_'), kind, name: kind === 'voice' ? `Ma voix · ${name}` : name, mediaId: id, start: at, offset: 0, duration: buffer.duration, sourceDuration: buffer.duration,
        volume: kind === 'music' ? 0.7 : 1, fadeIn: kind === 'music' ? 0.5 : 0, fadeOut: kind === 'music' ? 1.5 : 0 };
      const lav = kind === 'voice' && isLavalier(f.name);
      return { ...p, audio: [...p.audio, clip], ...(kind === 'voice' ? { mix: { voiceClean: true, target: -14, ...(p.mix ?? {}), voice: p.mix?.voice ?? 'radio', ...(lav ? { mic: 'lav' as const } : {}) } } : {}) };
    });
    toast(kind === 'voice' ? `« ${name} » : reconnu comme ta voix${isLavalier(f.name) ? ' (micro-cravate DJI : réglage adapté)' : ''}.` : `« ${name} » : reconnu comme musique (sous la voix).`);
  }
}

/**
 * Repair the voice takes where the mic watch hears a fault (plosives by default: only their thump under
 * 120 Hz is removed, the voice is untouched). The repaired take is a new file; the original stays in the
 * project's media, and Ctrl+Z points the clips back to it. Returns how many moments were repaired.
 */
export async function repairVoices(kinds: import('../engine/lavWatch').LavAlert[] = ['plosive'], clipIds?: string[]): Promise<number> {
  const { ensureMedia, getAudio, importAudio } = await import('../engine/media');
  const { findRepairs, repairTake } = await import('../engine/lavWatch');
  const { wav } = await import('../ai/providers/http');
  const clips = getState().project.audio.filter((a) => a.kind === 'voice' && (!clipIds || clipIds.includes(a.id)));
  const swap = new Map<string, string>();
  let n = 0;
  for (const mediaId of [...new Set(clips.map((c) => c.mediaId))]) {
    await ensureMedia(mediaId, 'audio').catch(() => undefined);
    const buf = getAudio(mediaId);
    if (!buf) continue;
    const x = buf.getChannelData(0);
    // only inside the parts of the take the clips use
    const used = clips.filter((c) => c.mediaId === mediaId);
    const reps = findRepairs(x, buf.sampleRate).filter((r) => kinds.includes(r.kind) && used.some((c) => r.s >= c.offset && r.e <= c.offset + c.duration));
    if (!reps.length) continue;
    const { id } = await importAudio(wav(repairTake(x, buf.sampleRate, reps), buf.sampleRate));
    swap.set(mediaId, id); n += reps.length;
  }
  if (swap.size) update((p) => ({ ...p, audio: p.audio.map((a) => (swap.has(a.mediaId) && (!clipIds || clipIds.includes(a.id)) ? { ...a, mediaId: swap.get(a.mediaId)!, repairedFrom: a.repairedFrom ?? a.mediaId } : a)) }));
  return n;
}

/** run the direct edit when voice and pages are both there and nothing was edited yet */
export function maybeDirect() {
  const m = missing();
  if (m.voice || m.pages || state.running || edited()) return;
  void directEdit();
}

export async function directEdit(): Promise<boolean> {
  if (state.running) return false;
  const m = missing();
  if (m.voice || m.pages) { toast(m.voice ? 'Il manque ta voix : dépose ton fichier audio ou enregistre-toi au prompteur.' : 'Il manque tes planches : dépose ton PDF, CBZ ou tes images.', 'error'); return false; }
  set({ running: true, step: 'transcription', detail: '', error: undefined });
  try {
    const K = await import('../production/kinds');
    const { queue, startOrchestrator } = await import('../production/orchestrator');
    await startOrchestrator();
    // 1. the voice, word by word (each voice clip without words)
    const todo = getState().project.audio.filter((a) => a.kind === 'voice' && !a.words?.length);
    if (todo.length) {
      const { transcribeClip } = await import('../rush');
      // the precise model when the computer can run it fast (graphics card, or many cores): names and
      // short words (« il y a ») come out right far more often; else the balanced one
      const { detectHardware } = await import('../engine/hardware');
      const hw = await detectHardware().catch(() => null);
      const model = hw && (hw.webgpu || hw.cores >= 8) ? 'small' as const : 'base' as const;
      const ids: string[] = [];
      for (const c of todo) { const t = await transcribeClip(c.id, 'whisper', model, true); if (t) ids.push(t.id); }
      set({ detail: 'La première fois, le modèle de transcription se télécharge (une seule fois).' });
      if (ids.length) await queue.idle(ids);
      // the words are written into the project just after the task ends (its commit): wait for them
      const count = () => getState().project.audio.filter((a) => a.kind === 'voice').reduce((n, a) => n + (a.words?.length ?? 0), 0);
      for (let k = 0; k < 40 && !count() && ids.some((id) => queue.get(id)?.state === 'done'); k++) await new Promise((r) => setTimeout(r, 250));
      const words = count();
      if (!words && !getState().project.script?.trim()) throw new Error('la transcription de ta voix a échoué (réseau ?) : colle ton script dans « Script » et relance, le montage suivra ton texte');
    }
    // 2. the pages: every reading task of this project done
    set({ step: 'planches', detail: '' });
    const pid = getState().project.id;
    for (let k = 0; k < 600; k++) {
      const active = queue.active(pid).filter((t) => t.kind.startsWith('pages.') || t.kind === 'comics.read');
      if (!active.length && !getState().project.pages.some((pg) => pg.analysing)) break;
      set({ detail: `${active.length} tâche${active.length > 1 ? 's' : ''} en cours` });
      await new Promise((r) => setTimeout(r, 500));
    }
    // 3. the edit, sentence by sentence (the same as « Montage auto » with its best settings)
    set({ step: 'montage', detail: '' });
    const { analyzeComics, withAutoOverlays, alignMusicOnReveal } = await import('../actions');
    if (!getState().project.shots.some((x) => x.desc || x.text)) { set({ detail: 'Lecture des bulles…' }); await analyzeComics('local'); }
    const { autoMontage } = await import('../engine/auto');
    const { withProFinish } = await import('../engine/pro');
    let profile: import('../engine/direction').ProfileId = 'premium';
    try { const v = localStorage.getItem('forge.profile'); if (v && v !== 'none') profile = v as typeof profile; } catch { /* storage off */ }
    const { project, report } = await autoMontage(getState().project, { style: 'dynamic', profile, length: 'voice', hook: '', redetect: false, beatSync: true, captionStyle: true, subtitles: true, story: 'local', onProgress: (l, x) => set({ detail: `${l} ${Math.round(x * 100)} %` }) });
    try { const { takeVersion } = await import('./studio'); await takeVersion('Avant le montage direct', true); } catch { /* no workspace: undo still works */ }
    const finished = withProFinish(await withAutoOverlays(project));
    const aligned = await alignMusicOnReveal(finished);
    update(() => aligned?.project ?? finished);
    setUI({ mode: 'preview', playhead: 0, selection: null });
    // 4. the voice through the radio chain now, so the first listen already sounds finished
    set({ step: 'voix', detail: 'Plosives (« p », « b » soufflés)…' });
    const fixedN = await repairVoices(['plosive']).catch(() => 0);
    if (fixedN) toast(`${fixedN} plosive${fixedN > 1 ? 's' : ''} atténuée${fixedN > 1 ? 's' : ''} dans ta voix (l’original reste dans le projet ; Ctrl+Z).`);
    set({ detail: 'Volume, netteté, bruit…' });
    const { prepareVoices } = await import('../engine/audio');
    await prepareVoices(getState().project);
    const fin = getState().project, n = fin.shots.length;
    set({ step: 'fini', running: false, detail: `${n} plans · ${report.duration.toFixed(0)} s · ${fin.subtitles.length} sous-titres` });
    toast(`Montage prêt : ${n} plans sur ta voix, ${report.duration.toFixed(0)} s. Appuie sur Espace pour regarder ; Ctrl+Z revient en arrière.`);
    void K.runTask('motion.prepare', { shots: getState().project.shots.length }, false).catch(() => undefined);
    return true;
  } catch (e) {
    set({ running: false, error: (e as Error).message });
    toast(`Montage direct : ${(e as Error).message}`, 'error');
    return false;
  }
}
