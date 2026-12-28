/**
 * DIRECT EDIT — the user's whole job is to give their voice and their comics: Forge does the rest in one go.
 * A dropped recording is recognised as the voice (never filed as music), the chest-mic EQ is set when it
 * comes from one, the voice is transcribed, the pages are read, the edit is made sentence by sentence with
 * the pro finish, subtitles on the user's words, the voice through the radio chain. Each step is shown;
 * the result is one undoable change (Ctrl+Z) and the state before stays in the project's versions.
 */
import { simplyTold } from '../engine/alternate';
import { amend, getState, setUI, update } from '../store';
import { toast } from '../components/Toast';
import { claudeState } from '../claude/link';
import { rest } from './rest';

export type DirectStep = 'transcription' | 'planches' | 'montage' | 'voix' | 'fini';
export interface DirectState { running: boolean; step: DirectStep | null; detail: string; error?: string;
  /** voice and pages are ready and Claude is linked: it chooses the panels (src/claude) */ forClaude?: boolean;
  /** the voice is there, the pages not yet: the edit waits for them */ waitPages?: boolean;
  /** what the edit took out of the voice by itself (repetitions, hesitations, long blanks), undoable with « Remettre » */
  cleaned?: { reps: number; hes: number; blanks: number; seconds: number };
  /** where the text came from */ scriptFrom?: 'encyclopedie' }

let state: DirectState = { running: false, step: null, detail: '' };
/** the project just before the cleaning: « Remettre » only while it is still the last undo step */
let beforeClean: import('../types').Project | null = null;
/** the last undo step is the voice's own (a page made sharper in the background since does not count) */
const voiceStepLast = () => { const l = getState().past.at(-1); return !!l && !!beforeClean && l.shots === beforeClean.shots && l.audio === beforeClean.audio; };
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
  // the voice alone is enough to start: it is transcribed while the pages come (dropped, or from the Encyclopédie)
  if (m.voice || state.running || edited()) return;
  // linked to the user's own Claude: it looks at the pages and chooses, Forge only gets everything ready
  void directEdit({ prepareOnly: claudeState().link === 'on' });
}

/**
 * The text of this voice from the Encyclopédie Comics (its last « Envoyer à Forge »): taken only when it is
 * what was said (the words line up with the voice), with the pages it cites, i.e. the right issue.
 */
async function fromEncyclopedie(): Promise<boolean> {
  const p = getState().project;
  if (p.script?.trim()) return false;
  try {
    const E = await import('./encyclopedie');
    const pkg = await Promise.race([E.fetchEncyclopedie(), new Promise<never>((_, no) => setTimeout(() => no(new Error('délai')), 4000))]);
    const { alignScript } = await import('../engine/align');
    const heard = p.audio.filter((a) => a.kind === 'voice').flatMap((a) => (a.words ?? []).map((w) => ({ ...w, s: a.start + w.s - a.offset, e: a.start + w.e - a.offset })));
    if (heard.length && alignScript(pkg.narration, heard).coverage < 0.35) return false;
    set({ detail: `Ton texte et tes pages depuis l’Encyclopédie (${pkg.title || pkg.topic})…`, scriptFrom: 'encyclopedie' });
    await E.applyEncyclopedie(pkg, E.encycloImage, { prompter: false });
    toast(`Texte et pages pris dans l’Encyclopédie : « ${pkg.title || pkg.topic} ». Les sous-titres suivent tes mots exacts.`);
    return true;
  } catch { return false; }
}

/** names of the balloons, written as the comic writes them, in the words of the voice clips */
async function spellNames() {
  const { balloonNames, hearNames, hearPeoples } = await import('../engine/lexicon');
  const p = getState().project, texts = p.shots.map((s) => s.text ?? ''), names = balloonNames(texts);
  let n = 0;
  const audio = p.audio.map((a) => { if (a.kind !== 'voice' || !a.words?.length) return a; const r = hearNames(a.words, names), q = hearPeoples(r.words, texts); n += r.fixed + q.fixed; return r.fixed + q.fixed ? { ...a, words: q.words } : a; });
  if (n) { update((x) => ({ ...x, audio })); toast(`${n} nom${n > 1 ? 's' : ''} écrit${n > 1 ? 's' : ''} comme dans les bulles${names.length ? ` (${names.slice(0, 3).join(', ')})` : ''}.`); }
  // then the French itself: accents and plurals the transcription missed
  const { spellVoice } = await import('./frenchWords'), spelled = await spellVoice(names).catch(() => []);
  if (spelled.length) toast(`Orthographe corrigée dans les sous-titres : ${spelled.slice(0, 4).join(', ')}${spelled.length > 4 ? '…' : ''}.`);
  return n + spelled.length;
}

/** give back what the edit took out of the voice (one step back, only while nothing else was changed since) */
export async function restoreCleaned() {
  const c = state.cleaned;
  const { undo } = await import('../store');
  if (!c || !voiceStepLast()) return false;
  undo();
  set({ cleaned: undefined });
  return true;
}

/** the voice without its repetitions, hesitations and long blanks, as the edit will use it (heard once, then remembered) */
export async function cleanVoice(p: import('../types').Project) {
  const T = await import('../engine/tighten'), V = await import('../engine/voiceClean');
  await V.analyseVoices(p).catch(() => undefined);
  const pts = T.tightPoints(p, V.voicesMeasured(p) ? V.voiceCuts(p) : undefined, V.voiceLevel(p));
  // only the voice is cut here: the panels waiting to be edited have no time yet
  return { pts, audio: pts.length ? T.withTightening({ ...p, shots: [] }, pts).audio : p.audio };
}

/** `prepareOnly`: the voice and the pages made ready, the edit left to whoever chooses the panels */
export async function directEdit({ prepareOnly = false }: { prepareOnly?: boolean } = {}): Promise<boolean> {
  if (state.running) return false;
  const m = missing();
  if (m.voice) { toast('Il manque ta voix : dépose ton fichier audio ou enregistre-toi au prompteur.', 'error'); return false; }
  set({ running: true, step: 'transcription', detail: '', error: undefined, waitPages: false, cleaned: undefined, scriptFrom: undefined, forClaude: false });
  try {
    const K = await import('../production/kinds');
    const { queue, startOrchestrator } = await import('../production/orchestrator');
    await startOrchestrator();
    // 1. the voice, word by word (each voice clip without words)
    const todo = getState().project.audio.filter((a) => a.kind === 'voice' && !a.words?.length);
    if (todo.length) {
      const { transcribeClip } = await import('../rush');
      const ids: string[] = [];
      for (const c of todo) { const t = await transcribeClip(c.id, 'whisper', undefined, true); if (t) ids.push(t.id); }
      set({ detail: 'La première fois, le modèle de transcription se télécharge (une seule fois).' });
      if (ids.length) await queue.idle(ids);
      // the words are written into the project just after the task ends (its commit): wait for them
      const count = () => getState().project.audio.filter((a) => a.kind === 'voice').reduce((n, a) => n + (a.words?.length ?? 0), 0);
      for (let k = 0; k < 40 && !count() && ids.some((id) => queue.get(id)?.state === 'done'); k++) await rest(250);
      const words = count();
      if (!words && !getState().project.script?.trim()) throw new Error('la transcription de ta voix a échoué (réseau ?) : colle ton script dans « Script » et relance, le montage suivra ton texte');
    }
    // 2. your text and the pages it cites, from the Encyclopédie when it is what you said
    set({ step: 'planches', detail: '' });
    await fromEncyclopedie();
    // no pages yet: wait for them (dropped, chosen) instead of failing
    for (let k = 0; missing().pages; k++) {
      if (k > 3600) throw new Error('il manque tes planches : dépose ton PDF, CBZ, CBR ou tes images, puis « Réessayer »');
      set({ waitPages: true, detail: 'Il manque tes planches : dépose le PDF du bon numéro (ou envoie-le depuis l’Encyclopédie). Ta voix est déjà écoutée.' });
      await rest(500);
    }
    set({ waitPages: false, detail: '' });
    const pid = getState().project.id;
    // a slow computer is waited for as long as its reading moves on (the last task finds the faces the camera aims at);
    // only a reading that has stopped for three minutes is left behind
    let moved = performance.now(), was = '';
    while (performance.now() - moved < 180_000) {
      // (small pages being drawn larger after a first edit change nothing to this one: not waited for)
      const active = queue.active(pid).filter((t) => (t.kind.startsWith('pages.') && t.kind !== 'pages.enlarge') || t.kind === 'comics.read');
      const now = active.map((t) => `${t.id}${t.state}${t.progress ?? 0}`).join(); if (now !== was) { was = now; moved = performance.now(); }
      if (!active.length && !getState().project.pages.some((pg) => pg.analysing)) break;
      set({ detail: `${active.length} tâche${active.length > 1 ? 's' : ''} en cours` });
      await rest(500);
    }
    // 3. the edit, sentence by sentence (the same as « Montage auto » with its best settings)
    set({ step: 'montage', detail: '' });
    const { analyzeComics, withAutoOverlays, alignMusicOnReveal, skipNonComics } = await import('../actions');
    const notComics = await skipNonComics((i, n) => set({ detail: `Vérification des pages ${i + 1}/${n}…` }));
    if (notComics.length) toast(`${notComics.length} page${notComics.length > 1 ? 's' : ''} hors récit écartée${notComics.length > 1 ? 's' : ''} : ${notComics.join(', ')}.`);
    if (!getState().project.shots.some((x) => x.desc || x.text)) { set({ detail: 'Lecture des bulles…' }); await analyzeComics('local', true); }
    // the names the balloons spell (with their apostrophes) put right in what was heard: the picture found by its name, and the subtitles exact
    await spellNames();
    // the voice cleaned by itself BEFORE the edit: repetitions (first take out), hesitations and long blanks shortened. A sentence
    // tried four times would otherwise get four pictures and push the ones around it away from what is said.
    // Heard in the sound itself: real silences, held « euuuh », restarts (the transcription smooths them away)
    set({ detail: 'Ta voix : répétitions, hésitations, blancs…' });
    const asRecorded = getState().project, { pts, audio: spoken } = await cleanVoice(asRecorded);
    if (prepareOnly) { set({ running: false, step: null, detail: '', forClaude: true }); return true; }
    const T = await import('../engine/tighten');
    const { autoMontage, BALLOONS_UNREAD, HALF_SEEN } = await import('../engine/auto');
    const { withProFinish } = await import('../engine/pro');
    // a story, a concept, a theory or a portrait: read in the voice, it leans the whole edit
    const { SUBJECTS, subjectOf } = await import('../engine/subject');
    let profile: import('../engine/direction').ProfileId = 'premium';
    try { const v = localStorage.getItem('forge.profile'); if (v && v !== 'none') profile = v as typeof profile; } catch { /* storage off */ }
    // the user's choice: the panel being told alone, moves over the page where the story asks for one, and no page too small to be sharp
    const { withoutBlurryPages } = await import('../engine/alone');
    const U = await import('../engine/upscale'), enlargeable = await U.canEnlarge().catch(() => false);
    const { project: ready, out: blurry, kept: allBlurry } = withoutBlurryPages({ ...getState().project, audio: spoken, alone: getState().project.alone ?? true }, enlargeable);
    // how the ideas are put on screen: the variant the user chose last (« Case par case » at first), else the classic finish
    const { angleFor, noteAngle, stagingFor } = await import('./stagingChoice'), choice = stagingFor(ready);
    const { project, report } = await autoMontage(ready, { style: 'dynamic', cutOut: choice === 'cases', profile, length: 'voice', hook: '', redetect: false, beatSync: true, captionStyle: true, subtitles: true, story: 'auto', visuals: SUBJECTS[subjectOf(ready)].visuals, onProgress: (l, x) => set({ detail: `${l} ${Math.round(x * 100)} %` }) });
    try { const { takeVersion } = await import('./studio'); await takeVersion('Avant le montage direct', true); } catch { /* no workspace: undo still works */ }
    // what the voice describes and no panel shows (two worlds, a journey, a duel): the scene laid on the very words
    // In a story told over its own pages the drawings show it: only two worlds that collide get their scene there
    const { ownVisuals } = await import('../engine/spokenVisuals');
    const seen = ownVisuals(project);
    // where the pages have lettering, read before the staging: a panel is cropped on its balloon, the subtitles keep off it (engine/capPlace)
    const { withLetters } = await import('./letters');
    const reading = (i: number, n: number) => set({ detail: `Bulles et textes des pages ${i + 1} / ${n}…` });
    const dressed = await withAutoOverlays(await withLetters(seen.project, reading).catch(() => seen.project));
    // « regarde sa main », « tu vois ce symbole »: found in the panel, a hand draws on it at that word
    const { withPointed } = await import('../engine/findThing'), pointed = await withPointed(dressed, (i, n, load) => set({ detail: load !== undefined && load < 1 ? `Repérage des détails : téléchargement ${Math.round(load * 100)} %` : `Repérage des détails que tu montres ${i + 1} / ${n}…` })).catch(() => ({ project: dressed, drawn: 0 }));
    const { frameOf, withStagedFinish } = await import('../engine/staging');
    pointed.project = (await import('../engine/tooEarly')).notTooEarly(pointed.project).project;
    // a panel an earlier video has shown gives way to another one meant for the same sentence
    const old = (await import('./seenPanels')).seenBefore(pointed.project), fresh = old.filter((r) => r.instead);
    if (fresh.length) { pointed.project = (await import('../engine/seenPanels')).renewed(pointed.project, old); toast(`${fresh.length} case${fresh.length > 1 ? 's' : ''} déjà montrée${fresh.length > 1 ? 's' : ''} dans « ${fresh[0].name} » : Forge en a pris ${fresh.length > 1 ? 'd’autres' : 'une autre'} (clic droit, « Essayer une autre case », pour y revenir).`); }
    // where the characters look: the camera goes from the face to what it sees (engine/gaze)
    if (choice === 'cases') { const f = frameOf(pointed.project), { withLooks } = await import('../engine/gaze'); pointed.project = await withLooks(pointed.project, f.aspect, f.tight, (i, n, load) => set({ detail: load !== undefined && load < 1 ? `Regard des personnages : téléchargement ${Math.round(load * 100)} %` : `Ce que les personnages regardent ${i + 1} / ${n}…` })).catch(() => pointed.project); }
    const staged = choice === 'classique' || dressed.alone === 'always' ? pointed.project : withStagedFinish({ ...pointed.project, angle: angleFor(dressed) }, choice);
    const dressedUp = staged.staging ? staged : withProFinish(pointed.project), cut = { ...dressedUp, ambience: dressedUp.ambience ?? { on: !simplyTold(dressedUp) } };
    // the radio voice goes further on a take given as it is (engine/radio); a choice already made stays
    const finished = (cut.mix?.voice ?? 'radio') === 'radio' ? { ...cut, mix: { voiceClean: true, target: -14, ...(cut.mix ?? {}), rich: cut.mix?.rich ?? true, air: cut.mix?.air ?? true } } : cut;
    // what makes this video its own: opening, colour and movement of the words, silences of the music
    const { withIdentity, noteVideo } = await import('./identity');
    // the music laid on the story (engine/musicMap); a track too even for that is moved so that a bar falls on the revelation
    const { musicOnStory } = await import('./musicStory');
    // (a page the staging or an overlay brought in is read too)
    const own = withIdentity(await withLetters(finished, reading).catch(() => finished)), aligned = (await musicOnStory(own).catch(() => null)) ?? await alignMusicOnReveal(own);
    // the edit read again before it is shown: time to read the silent panels, then what can be put right without a doubt
    set({ detail: 'Relecture du montage…' });
    const { correctByItself, withReadingTime } = await import('../engine/selfCheck'), made = aligned?.project ?? own;
    await (await import('../engine/viz')).ensureViz(made.shots).catch(() => false);
    const read = withReadingTime(made), better = correctByItself(read.project);
    if (pts.length) {
      // its own undo step: « Remettre » in the Finitions bar gives the voice back as recorded, the edit laid on it
      update(() => T.withSpansBack(better.project, asRecorded.audio, pts));
      beforeClean = getState().project;
      const reps = pts.filter((q) => q.kind === 'répétition').length, hes = pts.filter((q) => q.kind === 'hésitation').length;
      set({ cleaned: { reps, hes, blanks: pts.length - reps - hes, seconds: pts.reduce((n, q) => n + q.d, 0) } });
    }
    // a page drawn larger while the edit was being made keeps its larger drawing
    update((x) => ({ ...better.project, pages: better.project.pages.map((g) => { const now = x.pages.find((q) => q.id === g.id); return now?.fine && !g.fine ? { ...g, fine: now.fine, closer: now.closer } : g; }) }));
    noteAngle(own);
    setUI({ mode: 'preview', playhead: 0, selection: null });
    // 4. the voice through the radio chain now, so the first listen already sounds finished
    set({ step: 'voix', detail: 'Plosives (« p », « b » soufflés)…' });
    const fixedN = await repairVoices(['plosive']).catch(() => 0);
    if (fixedN) toast(`${fixedN} plosive${fixedN > 1 ? 's' : ''} atténuée${fixedN > 1 ? 's' : ''} dans ta voix (l’original reste dans le projet ; Ctrl+Z).`);
    set({ detail: 'Volume, netteté, bruit…' });
    const { prepareVoices } = await import('../engine/audio');
    await prepareVoices(getState().project);
    const { soundFinish } = await import('./soundFinish'), heard = await soundFinish(getState().project);
    amend((x) => (x.id === heard.project.id ? { ...x, audio: heard.project.audio, musicCurve: heard.project.musicCurve, autoSfx: heard.project.autoSfx, mix: x.mix && { ...x.mix, room: heard.project.mix?.room } } : x));
    const fin = getState().project, n = fin.shots.length, many = (k: number, one: string, more: string) => (k ? [`${k} ${k > 1 ? more : one}`] : []);
    // small pages the camera comes close to, drawn twice as large: a task in the background, the edit can be watched meanwhile
    const small = enlargeable ? U.pagesToEnlarge(fin, (navigator as Navigator & { deviceMemory?: number }).deviceMemory).slice(0, (await (await import('../engine/hardware')).detectHardware().catch(() => null))?.webgpu ? 40 : 12) : [];
    const helped = [...many(seen.placed.length, 'schéma posé sur ta voix', 'schémas posés sur ta voix'), ...many(pointed.drawn, 'détail montré à la main', 'détails montrés à la main'), ...many(read.longer, 'case tenue plus longtemps pour être lue', 'cases tenues plus longtemps pour être lues'), ...better.done, ...heard.notes, ...many(small.length, 'petite page en cours d’agrandissement', 'petites pages en cours d’agrandissement')];
    if (helped.length) toast(`Forge a aussi fait : ${helped.join(', ')}.`);
    if (small.length) void import('../production/kinds').then((K) => K.runTask('pages.enlarge', { pageIds: small.map((x) => x.id), quiet: true }, true)).then((t) => { if (t.state === 'failed') toast('Les petites pages n’ont pas pu être agrandies : elles restent un peu floues. Clic droit sur une page → Agrandir pour réessayer.', 'error'); }).catch(() => undefined);
    noteVideo(fin);
    set({ step: 'fini', running: false, detail: `${n} plans · ${report.duration.toFixed(0)} s · ${fin.subtitles.length} sous-titres` });
    toast(`Montage prêt : ${n} plans sur ta voix, ${report.duration.toFixed(0)} s. Appuie sur Espace pour regarder ; Ctrl+Z revient en arrière.`);
    if (blurry.length) toast(`${blurry.length > 1 ? `${blurry.length} pages floues écartées` : '1 page floue écartée'} du montage (${blurry.slice(0, 3).map((x) => x.name).join(', ')}${blurry.length > 3 ? '…' : ''}). L’œil à côté de la page la remet.`, 'error');
    if (allBlurry && !small.length) toast('Tes pages sont en basse définition : je les ai gardées, mais vise des scans d’au moins 2000 px de large.', 'error');
    if (report.notes.includes(BALLOONS_UNREAD)) toast(BALLOONS_UNREAD, 'error');
    for (const n of report.notes) if (n.startsWith(HALF_SEEN)) toast(n, 'error');
    void K.runTask('motion.prepare', { shots: getState().project.shots.length }, false).catch(() => undefined);
    return true;
  } catch (e) {
    set({ running: false, error: (e as Error).message });
    toast(`Montage direct : ${(e as Error).message}`, 'error');
    return false;
  }
}

/** true while « Remettre » can still give the voice back as recorded */
export const canRestore = () => !!state.cleaned && voiceStepLast();
