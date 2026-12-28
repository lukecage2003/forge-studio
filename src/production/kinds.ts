import type { TaskQueue, TaskCtx } from '../engine/queue';
import type { ARoll, FaceKey, Project, Word } from '../types';
import type { PageCut } from '../engine/detect';
import type { PageText } from '../engine/classify';
import { amend, getState, update, updateSilently } from '../store';
import { ensureMedia, getImage, getVideo, ensureVideo } from '../engine/media';
import { cutPageSmart } from '../engine/panelAI';
import { classifyError } from '../engine/queue';
import { yieldToUI } from '../engine/resources';
import { toast } from '../components/Toast';
import { enqueue, startOrchestrator, queue } from './orchestrator';
import { hashSeed } from '../engine/rng';
import { uid } from '../lib/util';

type NotComics = { kind: import('../types').PageKind; why: string };

/**
 * The production tasks. Each one calls the engine that already does the work
 * (panel AI, OCR, Whisper or the AI orchestrator, face tracking, depth model,
 * MP4 export, quality review); the queue adds order, retries, persistence and
 * the protection of manual edits.
 *
 * Every guard starts with the project id: a result never lands in another
 * project, and a result computed before a manual change waits for the user.
 */
type Cut = PageCut & { by: 'ia' | 'algo'; bubbles: number };
const pid = () => getState().project.id;
const hashOf = (s: string) => { let h = 2166136261; for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619); return (h >>> 0).toString(36); };
const aroll = (mediaId: unknown): ARoll | null => { const a = getState().project.aroll; return a && a.mediaId === mediaId ? a : null; };
const wordsPrint = (w: Word[] | undefined) => hashOf((w ?? []).map((x) => `${x.w}@${x.s.toFixed(2)}`).join(' '));
/** finished renders of this session (the file also goes to the workspace's exports) */
export const renders = new Map<string, Blob>();
/** extra reports of a render the export window shows while open (encoder, sync check, loudness) */
export const renderHooks = new Map<string, { onCheck?: (c: import('../engine/export').SyncCheck) => void; onEncoder?: (e: { codec: string; mbps: number; hardware: boolean; audio: string | null }) => void; onMix?: (m: import('../engine/audio').MixInfo) => void }>();

/** videos chosen for analysis, in memory only: the file itself is never kept */
export const toWatch = new Map<string, Blob>();

export function registerKinds(q: TaskQueue) {
  /* ---------------------------------------------------- comics pages */
  q.register<{ pageId: string; mediaId: string; name: string; rtl: boolean; strip?: true }, { pageId: string; cut: Cut }>({
    kind: 'pages.detect', lane: 'heavy', family: 'panels', keepResult: true, priority: 60,
    label: (p) => `Lecture des cases · ${p.name}`,
    key: (p) => `${p.mediaId}|${p.rtl}${p.strip ? '|bande' : ''}`,
    guard: (p) => `${pid()}|${p.pageId}`,
    run: async (ctx, p) => {
      await ensureMedia(p.mediaId, 'image');
      const a = getImage(p.mediaId);
      if (!a) throw Object.assign(new Error('Image de la page introuvable'), { kind: 'input' });
      ctx.progress(0.2);
      // the same page seen before (another project, a re-import): its panels come back at once
      const { cachedAnalysis, pageSignature } = await import('../lib/analysisCache');
      return { pageId: p.pageId, cut: await cachedAnalysis('detect', pageSignature(a.img, a.width, a.height), p.strip ? 'bande' : p.rtl ? 'rtl' : '', () => cutPageSmart(p.mediaId, a.img, a.width, a.height, p.rtl, p.strip)) };
    },
  });

  // pages that may not be story pages (few balloons, first or last pages of a file): their text says what they are
  q.register<{ pageId: string; mediaId: string; srcIndex: number; srcCount: number; strip?: true }, { pageId: string; text: PageText | null; not?: NotComics; note?: string }>({
    kind: 'pages.text', lane: 'heavy', family: 'tesseract', keepResult: true, priority: 55, maxAttempts: 2,
    label: () => 'Lecture du texte de la page',
    key: (p) => p.mediaId,
    guard: (p) => `${pid()}|${p.pageId}`,
    run: async (ctx, p) => {
      // a stretch of a webtoon is always story: a few words on an empty stretch are its narration
      if (p.strip) return { pageId: p.pageId, text: null, note: 'bande verticale' };
      const det = ctx.input<{ cut: Cut }>('pages.detect')[0];
      const suspect = (det?.cut.bubbles ?? -1) <= 2 || p.srcIndex < 6 || p.srcIndex >= p.srcCount - 4;
      await ensureMedia(p.mediaId, 'image');
      const a = getImage(p.mediaId);
      if (!a) return { pageId: p.pageId, text: null };
      // where the text stands says at once that a page is not comics (letters, catalogue, logo). Reading takes seconds:
      // here only a page packed with small strokes, or nearly empty; the direct edit checks the others (skipNonComics)
      const { notComics, pageStats } = await import('../engine/classify');
      const st = pageStats(a.img, a.width, a.height);
      const lines = st.flat >= 0.8 || st.edges >= 0.3 ? await (await import('../engine/paddleOcr')).readLines(p.mediaId, a.img, a.width, a.height).catch(() => null) : null;
      const not = lines && notComics(lines, a.width, a.height, st.flat, det?.cut.bubbles ?? -1);
      if (not) return { pageId: p.pageId, text: null, not };
      if (!suspect) return { pageId: p.pageId, text: null, note: 'page de récit : pas besoin' };
      try {
        const { pageText } = await import('../engine/understand');
        const { readPageText } = await import('../engine/classify');
        const { cachedAnalysis, pageSignature } = await import('../lib/analysisCache');
        const r = await cachedAnalysis('text', pageSignature(a.img, a.width, a.height), '', () => pageText(a.img, a.width, a.height));
        return { pageId: p.pageId, text: readPageText(r.text, r.words) };
      } catch (e) {
        // the text only refines the page kind: after one retry, classify from the picture alone
        if (classifyError(e) === 'network' && ctx.task.attempts < 2) throw e;
        // the other reader is not there: what the built-in one read says as much about the kind (without its word boxes)
        if (lines?.length) { const { readPageText } = await import('../engine/classify'); return { pageId: p.pageId, text: readPageText(lines.map((l) => l.text).join('\n')) }; }
        return { pageId: p.pageId, text: null, note: 'lecture du texte indisponible : classement par l’image' };
      }
    },
  });

  q.register<{ pageIds: string[] }, { cuts: [string, Cut][]; texts: [string, PageText][]; nots?: [string, NotComics][] }>({
    kind: 'pages.classify', lane: 'light', priority: 58,
    label: (p) => `Classement et découpe de ${p.pageIds.length} page${p.pageIds.length > 1 ? 's' : ''}`,
    key: (p) => p.pageIds.join(','),
    guard: () => pid(),
    run: async (ctx) => ({
      cuts: ctx.input<{ pageId: string; cut: Cut }>('pages.detect').map((d) => [d.pageId, d.cut]),
      texts: ctx.input<{ pageId: string; text: PageText | null }>('pages.text').filter((t) => t.text).map((t) => [t.pageId, t.text!]),
      nots: ctx.input<{ pageId: string; not?: NotComics }>('pages.text').filter((t) => t.not).map((t) => [t.pageId, t.not!]),
    }),
    // per page, pages the user already cut by hand are left alone (actions.applyPageAnalysis)
    commit: (r, p) => { void import('../actions').then((A) => A.applyPageAnalysis(p.pageIds, new Map(r.cuts), new Map(r.texts), new Map(r.nots ?? []))); },
  });

  /* ---------------------------------------------------- face-cam rush */
  q.register<{ mediaId: string }, { ok: true }>({
    kind: 'rush.analyse', lane: 'light', priority: 70,
    label: () => 'Analyse de la voix et coupes du rush',
    key: (p) => p.mediaId,
    guard: (p) => `${pid()}|${p.mediaId}|${aroll(p.mediaId) ? 1 : 0}`,
    run: async (_ctx, p) => {
      const ar = aroll(p.mediaId);
      if (!ar) throw Object.assign(new Error('Rush retiré du projet'), { kind: 'input' });
      const { analysisOf } = await import('../rush');
      await analysisOf(ar);
      return { ok: true };
    },
    // roughCut keeps the manual cuts and recomputes the automatic ones from the current settings
    commit: () => { void import('../rush').then((R) => R.roughCut()); },
  });

  q.register<{ mediaId: string }, FaceKey[]>({
    kind: 'rush.face', lane: 'heavy', family: 'faces', keepResult: true, priority: 40,
    label: () => 'Suivi du visage dans le rush',
    key: (p) => p.mediaId,
    // centring on the face by hand meanwhile wins over the automatic track
    guard: (p) => { const a = aroll(p.mediaId); return `${pid()}|${p.mediaId}|${a ? `${a.focus.x},${a.focus.y}|${a.faceTrack?.length ?? 0}` : 'x'}`; },
    run: async (ctx, p) => {
      await ensureVideo(p.mediaId);
      const v = getVideo(p.mediaId), ar = aroll(p.mediaId);
      if (!v || !ar) throw Object.assign(new Error('Rush introuvable'), { kind: 'input' });
      const { trackFaces } = await import('../engine/faces');
      return trackFaces(v.url, ar.duration, (x) => ctx.progress(x));
    },
    commit: (track, p) => {
      if (!track.length) { toast('Aucun visage trouvé : clique sur ton visage avec « Centrer sur le visage ».', 'error'); return; }
      const xs = track.map((k) => k.x).sort((a, b) => a - b), ys = track.map((k) => k.y).sort((a, b) => a - b);
      update((pr) => (pr.aroll?.mediaId === p.mediaId ? { ...pr, aroll: { ...pr.aroll, faceTrack: track, focus: { x: xs[xs.length >> 1], y: ys[ys.length >> 1] } } } : pr));
      toast(`Visage suivi automatiquement (${track.length} repères)`);
    },
  });

  q.register<{ mediaId: string; width?: number; height?: number }, Blob>({
    kind: 'rush.proxy', lane: 'heavy', family: 'proxy', priority: 20,
    label: (p) => (p.width ? 'Aperçu léger d’une vidéo en calque (540p)' : 'Aperçu léger du rush (540p)'),
    key: (p) => p.mediaId,
    // a copy for the preview only: nothing the user edits depends on it
    guard: (p) => `${p.mediaId}`,
    run: async (ctx, p) => {
      // the rush, or a video overlay (its size comes with the task)
      const ar = aroll(p.mediaId);
      const w = p.width ?? ar?.width, h = p.height ?? ar?.height;
      const { mediaBlob } = await import('../engine/media');
      const blob = await mediaBlob(p.mediaId);
      if (!w || !h || !blob) throw Object.assign(new Error('Vidéo introuvable'), { kind: 'input' });
      const { makeProxy } = await import('../engine/proxy');
      return makeProxy(blob, w, h, (x) => ctx.progress(x), ctx.signal);
    },
    commit: (b, p) => { void import('../engine/media').then((M) => M.setProxy(p.mediaId, b)); },
  });

  q.register<{ mediaId: string; engine: 'whisper' | 'gemini' | 'ai'; model: string }, { words: Word[]; via: string }>({
    kind: 'rush.transcribe', lane: 'heavy', family: 'whisper', keepResult: true, priority: 75, maxAttempts: 4,
    label: (p) => `Transcription du rush (${p.engine === 'gemini' ? 'Google' : p.engine === 'ai' ? 'IA' : 'sur ton ordinateur'})`,
    key: (p) => `${p.mediaId}|${p.engine}|${p.model}`,
    // words corrected by hand during the transcription are never overwritten silently
    guard: (p) => { const a = aroll(p.mediaId); return `${pid()}|${p.mediaId}|${a ? wordsPrint(a.words) : 'x'}`; },
    run: async (ctx, p) => {
      const { computeTranscript } = await import('../rush');
      return computeTranscript(p.engine, p.model as never, (label, x) => ctx.progress(x < 0 ? 0 : x, label), ctx.signal);
    },
    commit: (r, p) => { void import('../rush').then((R) => R.applyTranscript(r.words, p.engine, r.via)); },
  });

  q.register<{ mediaId: string }, { ok: true }>({
    kind: 'subtitles.build', lane: 'light', priority: 65,
    label: () => 'Sous-titres mot à mot',
    key: (p) => `${p.mediaId}|${wordsPrint(aroll(p.mediaId)?.words)}`,
    guard: (p) => `${pid()}|${p.mediaId}`,
    run: async () => ({ ok: true }),
    commit: () => { void import('../rush').then((R) => R.rebuildSubtitles()); },
  });

  q.register<{ clipId: string; mediaId: string; engine: 'whisper' | 'gemini'; model: string }, { words: Word[] }>({
    kind: 'clip.transcribe', lane: 'heavy', family: 'whisper', keepResult: true, priority: 70, maxAttempts: 4,
    label: () => 'Transcription de la voix off',
    key: (p) => `${p.mediaId}|${p.engine}|${p.model}`,
    guard: (p) => `${pid()}|${p.clipId}|${wordsPrint(getState().project.audio.find((x) => x.id === p.clipId)?.words)}`,
    run: async (ctx, p) => {
      const { computeClipTranscript } = await import('../rush');
      return { words: await computeClipTranscript(p.clipId, p.engine, p.model as never, (label, x) => ctx.progress(Math.max(0, x), label)) };
    },
    commit: (r, p) => { void import('../rush').then((R) => R.applyClipTranscript(p.clipId, r.words)); },
  });

  /* ---------------------------------------------------- speed of the voice, same pitch */
  const voicePrint = () => hashOf(getState().project.audio.filter((a) => a.kind === 'voice').map((a) => `${a.mediaId}@${a.start}+${a.offset}+${a.duration}`).join('|'));
  q.register<{ speed: number }, { speed: number; made: [string, string][] }>({
    kind: 'voice.speed', lane: 'heavy', family: 'audio', keepResult: true, priority: 80, maxAttempts: 2,
    label: (p) => (p.speed === 1 ? 'Voix à sa vitesse d’origine' : `Voix à ×${p.speed.toLocaleString('fr-FR')}, même timbre`),
    key: (p) => `${pid()}|${p.speed}|${voicePrint()}`,
    // a voice changed meanwhile keeps the change: the copies would not match it any more
    guard: () => `${pid()}|${voicePrint()}`,
    run: async (ctx, p) => {
      const { makeSpedVoices } = await import('../lib/voiceSpeed');
      const made = await makeSpedVoices(p.speed, async (i, n) => { ctx.progress(i / n, `Prise ${i + 1} / ${n}`); await ctx.checkpoint(); });
      return { speed: p.speed, made: [...made] };
    },
    commit: async (r) => { const { applySpedVoices } = await import('../lib/voiceSpeed'); toast(applySpedVoices(r.speed, new Map(r.made))); },
  });

  /* ---------------------------------------------------- reading the balloons (local OCR) for the story match */
  q.register<{ n: number }, { texts: [string, string][]; before: [string, string][] }>({
    kind: 'comics.read', lane: 'heavy', family: 'ocr', keepResult: true, priority: 55,
    label: (p) => `Lecture des bulles (${p.n} pages)`,
    key: (p) => `${pid()}|${p.n}`,
    guard: () => pid(),
    run: async (ctx) => {
      const p0 = getState().project;
      const before: [string, string][] = p0.shots.map((s) => [s.id, s.text ?? '']);
      const { ocrPages } = await import('../engine/understand');
      const texts = await ocrPages(p0, (i, n) => { ctx.progress(n ? Math.max(0, i) / n : 0, i < 0 ? 'Chargement du lecteur' : `Page ${Math.min(i + 1, n)} / ${n}`); });
      return { texts: [...texts], before };
    },
    // only panels whose text nobody typed meanwhile get the reading
    commit: (r) => {
      const was = new Map(r.before), got = new Map(r.texts);
      let n = 0;
      void import('../engine/lexicon').then(({ tagCharacters }) => {
        update((p) => tagCharacters({ ...p, shots: p.shots.map((s) => (got.has(s.id) && (s.text ?? '') === (was.get(s.id) ?? '') ? (n++, { ...s, text: got.get(s.id) }) : s)) }));
        toast(`Bulles lues sur ${n} cases${got.size > n ? ` · ${got.size - n} case(s) modifiée(s) à la main laissée(s) telles quelles` : ''}`);
      });
    },
  });

  /* ---------------------------------------------------- a new piece of music (PC app, desktop/music.cjs) */
  q.register<{ mood: import('../engine/library').Mood; n: number; seconds: number; /** the parts of the piece, when it follows the story of the edit */ plan?: string[] }, { name: string; /** the mood asked for, and the one it has instead */ not?: string; but?: string }>({
    kind: 'music.make', lane: 'heavy', family: 'brain', keepResult: true, priority: 15, maxAttempts: 1,
    label: () => 'Création d’une musique',
    key: (p) => `${p.mood}|${p.n}|${p.seconds}|${p.plan?.join() ?? ''}`,
    guard: () => 'bibliotheque',
    run: async (ctx, p) => {
      const [{ wishFor, heardAs }, { evenBed }, { wavOf }, { makeMusic }, { addTrack }, { MOOD_FR, usefulPart }, { moodScores }] = await Promise.all([import('../engine/compose'), import('../engine/evenBed'), import('../engine/wav'), import('../lib/pcApp'), import('../lib/musicPack'), import('../engine/library'), import('../engine/mediaAI')]);
      const t0 = Date.now(); let step = 'écriture';
      const tick = setInterval(() => ctx.progress(0, `${step} · ${Math.round((Date.now() - t0) / 1000)} s`), 1000);
      try {
        // Forge listens to what it made: a piece that is not in the mood asked for is played again, twice at most, and the
        // closest one is kept, under the mood it really has
        let best: { sound: Blob; name: string; heard: ReturnType<typeof heardAs>; holes: number } | null = null;
        for (let again = 0; again < 3 && !(best?.heard.right && best.holes < 4); again++) {
          const { wish, name } = wishFor(p.mood, p.n, p.seconds, again, p.plan);
          step = again ? `nouvel essai (${again + 1} / 3)` : 'écriture';
          const made = await makeMusic(wish, ctx.signal);
          step = 'écoute';
          const raw = await new OfflineAudioContext(2, 1, 48000).decodeAudioData(await made.arrayBuffer());
          // the quiet parts brought up and the silent ends cut: heard under a voice from the first second to the last
          const even = evenBed(Array.from({ length: raw.numberOfChannels }, (_, i) => raw.getChannelData(i)), raw.sampleRate), sound = wavOf(even.channels, raw.sampleRate);
          const buf = new AudioBuffer({ length: even.channels[0].length, numberOfChannels: even.channels.length, sampleRate: raw.sampleRate }); even.channels.forEach((c, i) => buf.copyToChannel(new Float32Array(c), i));
          const part = usefulPart(buf.getChannelData(0), buf.sampleRate);
          // the listening model is not there (never installed, no connection): the piece is kept as it was asked
          const heard = await moodScores(buf, part.from, part.to).then((s) => heardAs(s, p.mood), () => ({ mood: p.mood, right: true, gap: 0 }));
          if (!best || (heard.right && !(best.heard.right && best.holes <= even.holes)) || (!best.heard.right && heard.gap > best.heard.gap)) best = { sound, name, heard, holes: even.holes };
          await ctx.checkpoint();
        }
        const { sound, name, heard } = best!;
        const t = await addTrack(new File([sound], `${p.plan ? 'Sur ton histoire · ' : ''}${MOOD_FR[heard.mood]} · ${name} ${p.n + 1}.wav`, { type: 'audio/wav' }), { mood: heard.mood, tags: ['créée par Forge', `demandée : ${p.mood}`] });
        return { name: t.name, ...(heard.right ? {} : { not: MOOD_FR[p.mood], but: MOOD_FR[heard.mood] }) };
      } finally { clearInterval(tick); }
    },
    commit: (r) => { window.dispatchEvent(new Event('forge-library')); toast(r.not ? `« ${r.name} » est dans ta bibliothèque, mais elle sonne plutôt « ${r.but} » que « ${r.not} » : réessaie pour en avoir une autre.` : `« ${r.name} » est dans ta bibliothèque musicale.`); },
  });

  /* ---------------------------------------------------- the sound of a panel, made on purpose (PC app) */
  q.register<{ list: import('../engine/soundWish').NoiseWish[]; again: number }, { shot: string; name: string; mediaId: string; length: number; offset: number; volume: number; hit: boolean }[]>({
    kind: 'sound.make', lane: 'heavy', family: 'brain', keepResult: true, priority: 15, maxAttempts: 1,
    label: (p) => (p.list.length > 1 ? `Bruitages sur mesure (${p.list.length})` : `Bruitage : ${p.list[0]?.name ?? ''}`),
    key: (p) => `${pid()}|${p.again}|${p.list.map((w) => w.shot + w.text).join('|')}`,
    guard: () => pid(),
    run: async (ctx, p) => {
      const [{ makeNoise }, { placeNoise }, { importAudio }] = await Promise.all([import('../lib/pcApp'), import('../lib/noises'), import('../engine/media')]), out = [];
      for (const [i, w] of p.list.entries()) {
        ctx.progress(i / p.list.length, `${w.name} · ${i + 1} / ${p.list.length}`);
        const sound = await makeNoise({ text: w.text, seconds: w.seconds, seed: (hashSeed(w.shot + w.text) + p.again) % 2147483647 }, ctx.signal);
        const { id, buffer } = await importAudio(new File([sound], `${w.name}.wav`, { type: 'audio/wav' }));
        out.push({ shot: w.shot, name: w.name, mediaId: id, length: buffer.duration, hit: w.hit, ...placeNoise(buffer, w) });
        await ctx.checkpoint();
      }
      return out;
    },
    commit: (r) => {
      let n = 0;
      void import('../engine/timeline').then(({ layoutShots }) => {
        update((p) => {
          const at = new Map(layoutShots(p).map((t) => [t.shot.id, t]));
          const clips = r.flatMap((x) => {
            const t = at.get(x.shot); if (!t) return [];
            n++; const left = x.length - x.offset, duration = Math.min(left, x.hit ? left : t.end - t.start + 0.3);
            return [{ id: uid('a_'), kind: 'sfx' as const, name: x.name, mediaId: x.mediaId, start: t.start, offset: x.offset, duration, sourceDuration: x.length, volume: x.volume, fadeIn: x.hit ? 0 : 0.2, fadeOut: Math.min(x.hit ? 0.4 : 0.35, duration / 3) }];
          });
          return { ...p, audio: [...p.audio, ...clips] };
        });
        toast(n > 1 ? `${n} bruitages posés sur leurs cases (piste « Bruitages »). Ctrl+Z pour annuler.` : n ? `« ${r[0].name} » posé sur sa case. Ctrl+Z pour annuler.` : 'La case de ce bruitage n’est plus dans le montage.');
      });
    },
  });

  /* ---------------------------------------------------- what each panel shows (a local model that sees) */
  q.register<{ n: number; /** by the PC app's own AI */ pc?: boolean }, [string, import('../engine/seePanels').Seen][]>({
    kind: 'comics.see', lane: 'heavy', family: 'llama', keepResult: true, priority: 18, maxAttempts: 2,
    label: (p) => `Description des cases (${p.n}, sur ${p.pc ? 'ta carte graphique' : 'le processeur'})`,
    key: (p) => `${pid()}|${p.n}|${Date.now()}`,
    guard: () => pid(),
    run: async (ctx, { pc }) => {
      const { lookerOf, seePanels } = await import('../engine/seePanels');
      const { onWllamaProgress } = await import('../ai/providers/wllama');
      const off = onWllamaProgress((x) => ctx.progress(0, x < 1 ? `Téléchargement du modèle : ${Math.round(x * 100)} %` : 'Démarrage du modèle'));
      return seePanels(getState().project, await lookerOf(!!pc), async (i, n, ms) => {
        ctx.progress(i / Math.max(1, n), `Case ${i + 1} / ${n}${ms ? ` · encore ${Math.max(1, Math.round((ms * (n - i)) / 60000))} min` : ''}`);
        await ctx.checkpoint();
      }).finally(off);
    },
    commit: (r) => {
      void import('../engine/seePanels').then(({ withSeen }) => {
        if (!r.length) { toast('Description des cases : rien de nouveau à décrire.'); return; }
        update((p) => withSeen(p, r));
        toast(`${r.length} cases décrites : le montage auto s’en sert pour choisir les images. Ctrl+Z pour annuler.`);
      });
    },
  });

  q.register<{ id: string; name: string }, import('../engine/watch').WatchedVideo>({
    kind: 'video.watch', lane: 'heavy', family: 'media', keepResult: true, priority: 60, maxAttempts: 2,
    label: (p) => `Analyse de « ${p.name} »`,
    key: (p) => p.id,
    run: async (ctx, p) => {
      const f = toWatch.get(p.id);
      if (!f) throw Object.assign(new Error('Vidéo à choisir de nouveau (elle n’est pas gardée)'), { kind: 'input' });
      return (await import('../engine/watch')).watchVideo(f, p.name, (l, x) => ctx.progress(x, l), () => ctx.checkpoint());
    },
    commit: (r, p) => {
      toWatch.delete(p.id);
      void import('../engine/watch').then((W) => { W.keepWatched(r); toast(`« ${r.name} » analysée : ${r.cuts.length + 1} plans, ${r.rhythm.mid.toLocaleString('fr-FR')} s par plan.`); });
    },
  });

  /* ---------------------------------------------------- script */
  q.register<{ hash: string }, { data: unknown; via: { provider: string; model: string } }>({
    kind: 'script.analyse', lane: 'network', keepResult: true, priority: 50,
    label: () => 'Analyse du script',
    key: (p) => p.hash,
    run: async () => {
      const { aiAnalyseScript } = await import('../ai/tasks');
      const r = await aiAnalyseScript(getState().project);
      return { data: r.data, via: { provider: r.via.provider, model: r.via.model } };
    },
  });

  /* ---------------------------------------------------- storyboard */
  q.register<{ engine: 'local' | 'google'; key: string }, import('../engine/storyboard').Board>({
    kind: 'storyboard.plan', lane: 'heavy', family: 'ocr', keepResult: true, priority: 65,
    label: () => 'Storyboard : une image par phrase',
    key: (p) => `${pid()}|${p.key}|${p.engine}`,
    // edits made in the storyboard while it is computed are never overwritten
    guard: () => `${pid()}|${JSON.stringify((getState().project.storyboard?.rows ?? []).map((r) => r.edited ? [r.shotId, r.mode, r.camera, r.sound] : 0))}`,
    run: async (ctx, p) => {
      const { narration } = await import('../engine/narration');
      const { planStory } = await import('../engine/story');
      const { buildBoard } = await import('../engine/storyboard');
      const { cachedDetection } = await import('../engine/panelAI');
      const project = getState().project;
      const sents = narration(project).sentences;
      if (!sents.length) throw Object.assign(new Error('Pas de narration : ajoute un script ou transcris le rush'), { kind: 'input' });
      const skip = new Set(project.pages.filter((pg) => pg.skip).map((pg) => pg.id));
      const panels = project.shots.filter((s) => s.pageId && !skip.has(s.pageId));
      if (!panels.length) throw Object.assign(new Error('Pas encore de cases : importe des planches'), { kind: 'input' });
      const plan = await planStory(project, panels, sents, p.engine, (label, x) => ctx.progress(x, label));
      const bubblesOf = (id: string) => {
        const s = project.shots.find((x) => x.id === id); const pg = s && project.pages.find((g) => g.id === s.pageId);
        const det = pg && cachedDetection(pg.mediaId);
        if (s?.balloons?.length) return s.balloons.length;
        return det && s ? det.bubbles.filter((b) => b.s >= 0.35 && b.x + b.w / 2 > s.rect.x && b.x + b.w / 2 < s.rect.x + s.rect.w && b.y + b.h / 2 > s.rect.y && b.y + b.h / 2 < s.rect.y + s.rect.h).length : 0;
      };
      return buildBoard(getState().project, sents, plan, { hasFace: !!project.aroll, bubblesOf, prev: getState().project.storyboard });
    },
    commit: (b) => { update((x) => ({ ...x, storyboard: b })); toast(`Storyboard prêt : ${b.rows.length} phrases`); },
  });

  /* ---------------------------------------------------- media library index */
  q.register<{ clip: boolean }, { hashed: number; embedded: number; total: number }>({
    kind: 'library.index', lane: 'heavy', family: 'clip', keepResult: true, priority: 20,
    label: (p) => p.clip ? 'Médiathèque : analyse visuelle des images' : 'Médiathèque : empreintes des images',
    key: (p) => `${p.clip}|${Date.now()}`,
    run: async (ctx, p) => {
      const { workspace } = await import('../lib/studio');
      const ws = workspace();
      if (!ws) throw Object.assign(new Error('Aucun espace de projets'), { kind: 'input' });
      const L = await import('../lib/mediaLibrary');
      const { pageHash } = await import('../engine/classify');
      const { entries, index } = await L.scanLibrary(ws);
      const imgs = entries.filter((e) => e.kind === 'image');
      let hashed = 0, embedded = 0, k = 0;
      const blobOf = async (id: string) => (await ws.getMedia(id)) ?? (await (await import('../engine/media')).mediaBlob(id)) ?? null;
      // fingerprints first (cheap), saved as they come: an interruption keeps what is done
      for (const e of imgs) {
        await ctx.checkpoint();
        if (!index.items[e.id]?.hash && !e.hash) {
          const b = await blobOf(e.id);
          if (b) { const bmp = await createImageBitmap(b, { resizeWidth: 64 }); index.items[e.id] = { ...index.items[e.id], hash: pageHash(bmp, bmp.width, bmp.height) }; bmp.close(); hashed++; }
        }
        if (++k % 20 === 0) { ctx.progress(0.3 * k / imgs.length, `Empreintes ${k} / ${imgs.length}`); await L.writeIndex(ws, index); }
      }
      await L.writeIndex(ws, index);
      if (p.clip) {
        const { embedImages, packVec } = await import('../engine/clip');
        const todo = imgs.filter((e) => !index.items[e.id]?.clip);
        for (let i = 0; i < todo.length; i += 6) {
          await ctx.checkpoint();
          const batch = todo.slice(i, i + 6);
          const blobs = (await Promise.all(batch.map((e) => blobOf(e.id)))) as (Blob | null)[];
          const ok = batch.filter((_, j) => blobs[j]);
          const vecs = await embedImages(blobs.filter((b): b is Blob => !!b), (label, x) => ctx.progress(0.3 + 0.7 * (i + x * batch.length) / todo.length, label));
          ok.forEach((e, j) => { index.items[e.id] = { ...index.items[e.id], clip: packVec(vecs[j]) }; });
          embedded += ok.length;
          await L.writeIndex(ws, index);
          ctx.progress(0.3 + 0.7 * Math.min(1, (i + 6) / todo.length), `Analyse visuelle ${Math.min(todo.length, i + 6)} / ${todo.length}`);
        }
      }
      return { hashed, embedded, total: imgs.length };
    },
  });

  /* ---------------------------------------------------- animation */
  q.register<{ shots: number }, { ok: true }>({
    kind: 'motion.prepare', lane: 'heavy', family: 'vision', priority: 30,
    label: () => 'Préparation des animations (bulles, relief 2.5D)',
    key: (p) => `${pid()}|${p.shots}`,
    run: async (ctx) => {
      const { prepareMotion } = await import('../actions');
      await prepareMotion({ quiet: true, step: async (i, n) => { ctx.progress(i / Math.max(1, n), `Plan ${i + 1} / ${n}`); await ctx.checkpoint(); } });
      return { ok: true };
    },
  });

  q.register<{ shots: number }, import('../engine/nameFocus').FocusPlan[]>({
    kind: 'camera.names', lane: 'heavy', family: 'clip', keepResult: true, priority: 25,
    label: () => 'Zoom sur les personnages nommés (CLIP, expérimental)',
    key: (p) => `${pid()}|${p.shots}`,
    // a camera the user set meanwhile is never replaced
    guard: () => { const pr = getState().project; return `${pr.id}|${pr.shots.map((s) => (s.path ? 'p' : '') + s.id).join(',')}`; },
    run: async (ctx) => {
      const { planNameFocus } = await import('../engine/nameFocus');
      return planNameFocus(getState().project, async (i, n) => { ctx.progress(i / Math.max(1, n), `Plan ${i} / ${n}`); await ctx.checkpoint(); });
    },
    commit: (plans) => {
      if (!plans.length) { toast('Zoom sur les personnages : aucun personnage reconnu nettement (rien n’a changé).'); return; }
      void import('../engine/nameFocus').then((F) => {
        update((pr) => ({ ...pr, shots: pr.shots.map((s) => { const f = plans.find((x) => x.shotId === s.id); return f && !s.path?.length ? { ...s, path: F.focusPath(s, f.crop), why: `${s.why ? s.why + ' · ' : ''}zoom sur ${f.name} (IA locale, à vérifier)` } : s; }) }));
        toast(`Zoom sur ${plans.length} personnage${plans.length > 1 ? 's' : ''} nommé${plans.length > 1 ? 's' : ''} : vérifie-les (raison dans l’inspecteur, Ctrl+Z pour annuler).`);
      });
    },
  });

  /* ---------------------------------------------------- characters found again (gallery) */
  q.register<{ refs: number }, import('../engine/cast').CastMatch[]>({
    kind: 'cast.find', lane: 'heavy', family: 'clip', keepResult: true, priority: 26,
    label: (p) => `Retrouver les personnages nommés (${p.refs} référence${p.refs > 1 ? 's' : ''}, CLIP)`,
    key: (p) => `${pid()}|${p.refs}|${Date.now()}`,
    guard: () => { const pr = getState().project; return `${pr.id}|${pr.shots.length}|${(pr.cast ?? []).length}`; },
    run: async (ctx) => {
      const { recognizeCast } = await import('../engine/cast');
      return recognizeCast(getState().project, async (i, n) => { ctx.progress(i / Math.max(1, n), `Case ${i} / ${n}`); await ctx.checkpoint(); });
    },
    commit: (m) => {
      if (!m.length) { toast('Galerie : aucun autre passage de ces personnages reconnu nettement.'); return; }
      update((pr) => ({ ...pr, shots: pr.shots.map((s) => { const add = m.filter((x) => x.shotId === s.id).map((x) => x.name); return add.length ? { ...s, chars: [...new Set([...(s.chars ?? []), ...add])], why: `${s.why ? s.why + ' · ' : ''}${add.join(', ')} reconnu (IA locale, à vérifier)` } : s; }) }));
      const names = [...new Set(m.map((x) => x.name))];
      toast(`Galerie : ${names.join(', ')} retrouvé${m.length > 1 ? 's' : ''} sur ${m.length} case${m.length > 1 ? 's' : ''} (à vérifier ; Ctrl+Z pour annuler).`);
    },
  });

  /* ---------------------------------------------------- drawn faces (the camera aims at them) */
  q.register<{ pageIds: string[] }, { pageId: string; faces: NonNullable<Project['pages'][number]['faces']>; bodies?: Project['pages'][number]['bodies'] }[]>({
    kind: 'pages.faces', lane: 'heavy', family: 'faces', keepResult: true, priority: 22, maxAttempts: 2,
    label: (p) => `Personnages et visages (${p.pageIds.length} page${p.pageIds.length > 1 ? 's' : ''}, sur ton ordinateur)`,
    key: (p) => `${pid()}|${p.pageIds.join(',')}`,
    guard: (p) => `${pid()}|${p.pageIds.join(',')}`,
    run: async (ctx, p) => {
      const { detectPageFaces } = await import('../engine/pageFaces');
      const out: { pageId: string; faces: NonNullable<Project['pages'][number]['faces']>; bodies?: Project['pages'][number]['bodies'] }[] = [];
      for (const [i, id] of p.pageIds.entries()) {
        const pg = getState().project.pages.find((x) => x.id === id);
        if (!pg) continue;
        await ensureMedia(pg.mediaId, 'image');
        const a = getImage(pg.mediaId);
        // no model here (offline, blocked): the camera simply keeps its usual aim
        try {
          if (a) {
            const { cachedAnalysis, pageSignature } = await import('../lib/analysisCache'), sig = pageSignature(a.img, a.width, a.height), cut = (pg.panels ?? []).map((r) => [r.x, r.y, r.w, r.h].map(Math.round).join()).join(';');
            const faces = await cachedAnalysis('faces', sig, 'near1:' + cut, () => detectPageFaces(a.img as HTMLImageElement, pg.panels));
            // whole characters: a page without them (the model can't run here) keeps its faces
            const bodies = await cachedAnalysis('bodies', sig, cut, async () => (await import('../engine/bodies')).pageBodies(a.img, a.width, a.height, pg.panels, yieldToUI)).catch((e) => { console.warn('Personnages entiers :', (e as Error).message); return undefined; });
            out.push({ pageId: id, faces, bodies });
          }
        } catch { return out; }
        ctx.progress((i + 1) / p.pageIds.length, `Page ${i + 1} / ${p.pageIds.length}`);
        await ctx.checkpoint();
      }
      return out;
    },
    commit: (res) => {
      const n = res.reduce((k, r) => k + r.faces.length, 0);
      void import('../engine/pro').then((P) => {
        update((pr) => P.withFaceAim({ ...pr, pages: pr.pages.map((pg) => { const r = res.find((x) => x.pageId === pg.id); return r ? { ...pg, faces: r.faces, ...(r.bodies ? { bodies: r.bodies } : {}) } : pg; }) }));
        const m = res.reduce((k, r) => k + (r.bodies?.length ?? 0), 0);
        if (n || m) toast(`Caméra : ${Math.max(n, m)} personnage${Math.max(n, m) > 1 ? 's' : ''} repéré${Math.max(n, m) > 1 ? 's' : ''}, la caméra les vise et les garde entiers (Ctrl+Z pour annuler).`);
      });
    },
  });

  /* ---------------------------------------------------- small scans enlarged (the page itself is kept) */
  q.register<{ pageIds: string[]; /** asked for by the automatic edit: no undo step of its own */ quiet?: boolean }, { pageId: string; fine: string; closer?: number }[]>({
    kind: 'pages.enlarge', lane: 'heavy', family: 'upscale', keepResult: true, priority: 24, maxAttempts: 1,
    label: (p) => `Agrandir ${p.pageIds.length} page${p.pageIds.length > 1 ? 's' : ''} ×2 (waifu2x, local)`,
    key: (p) => `${pid()}|${p.pageIds.join(',')}`,
    guard: () => pid(),
    run: async (ctx, p) => {
      const [{ finePage }, { smallPanels }] = await Promise.all([import('../engine/upscale'), import('../engine/staging')]);
      const out: { pageId: string; fine: string; closer?: number }[] = [], n = p.pageIds.length;
      for (const [i, id] of p.pageIds.entries()) {
        const pg = getState().project.pages.find((x) => x.id === id);
        if (!pg) continue;
        await ensureMedia(pg.mediaId, 'image');
        const now = getState().project, fine = await finePage(now, pg, async (a, b) => { ctx.progress((i + a / b) / n, `Page ${i + 1} / ${n}`); await ctx.checkpoint(); }, smallPanels(now, pg));
        if (fine) out.push({ pageId: id, fine: fine.id, closer: fine.closer });
      }
      return out;
    },
    commit: (res, t) => {
      if (!res.length) return;
      const drawn = (pr: Project): Project => ({ ...pr, pages: pr.pages.map((pg) => { const r = res.find((x) => x.pageId === pg.id); return r ? { ...pg, fine: r.fine, closer: r.closer } : pg; }) });
      const here = getState().project.id;
      (t.quiet ? updateSilently : update)(drawn);
      // sharp enough now to fill the screen: the panels alternate again (part of the same step)
      void import('../engine/staging').then(({ withLargerPages }) => {
        const p = getState().project, x = p.id === here ? withLargerPages(p) : null, s = res.length > 1 ? 's' : '';
        if (x) amend(() => x.project);
        const said = x ? [x.closer && `${x.closer} case${x.closer > 1 ? 's' : ''} plus grande${x.closer > 1 ? 's' : ''} à l’écran`, x.more && `${x.more} de plus en plein écran`].filter(Boolean).join(', ') : 'même cadrage';
        toast(`${res.length} page${s} agrandie${s} : traits plus nets, ${said}${t.quiet ? '' : ' (Ctrl+Z pour annuler)'}.`);
      });
    },
  });

  /* ---------------------------------------------------- render */
  q.register<{ name: string; quality: 'publish' | 'high' | 'max'; fps: number; scale: 1 | 2; burn: boolean; format: Project['format']; codec?: import('../engine/export').CodecPref }, { file: string; size: number; sec: number; saved: boolean; report: import('../engine/delivery').FileReport | null; times?: import('../engine/exportTimes').ExportTimes }>({
    kind: 'render', lane: 'render', keepResult: true, priority: 45, maxAttempts: 1,
    label: (p) => `Rendu ${p.format} · ${p.name}`,
    key: (p) => `${pid()}|${p.name}|${Date.now()}`,
    run: async (ctx, p) => {
      const { exportMp4 } = await import('../engine/export');
      const t0 = performance.now();
      // the project as it is when the render starts: later edits don't change a render in progress
      const snapshot = structuredClone(getState().project);
      // relaunched after a closed tab while another project is open: never that one under this name
      if (snapshot.id !== ctx.task.projectId) throw Object.assign(new Error('Cet export est celui d’un autre projet : ouvre ce projet, puis relance l’export.'), { kind: 'input' });
      if (ctx.task.interrupted) toast(`Export « ${p.name} » relancé : il reprend là où il s’était arrêté.`);
      let picture: import('../engine/export').PictureCheck | undefined, times: import('../engine/exportTimes').ExportTimes | undefined;
      const { withFormat } = await import('../engine/staging');
      const blob = await exportMp4(withFormat(snapshot, p.format), {
        quality: p.quality, fps: p.fps, scale: p.scale, burnSubtitles: p.burn, codec: p.codec, resume: true, signal: ctx.signal, ...renderHooks.get(ctx.task.id), onPicture: (c) => { picture = c; }, onTimes: (t) => { times = t; },
        onProgress: (x, label) => ctx.progress(x, label),
        // between frames: pause point, then a turn for the interface
        step: async () => { await ctx.checkpoint(); await yieldToUI(); },
      });
      renders.set(ctx.task.id, blob);
      // the edit's numbers, kept to compare the channel's videos (rhythm, voice share)
      void import('../actions').then((m) => m.saveStats(snapshot));
      const sec = (performance.now() - t0) / 1000;
      // the file itself is checked, not the project: format, cadence, black frames, loudness, true peak, clipping
      ctx.progress(0.99, 'Vérification technique du fichier…');
      let report: import('../engine/delivery').FileReport | null = null;
      try { const { analyzeFile } = await import('../engine/delivery'); report = await analyzeFile(blob); if (picture) report.picture = picture; } catch { /* reported as not checked */ }
      let saved = false;
      try { const { workspace } = await import('../lib/studio'); const ws = workspace(); if (ws) { await ws.putExport(p.name, blob); saved = true; } } catch { /* download stays possible */ }
      if (report) ctx.progress(1, `${report.width}×${report.height} · ${report.fps.toFixed(0)} i/s · ${report.lufs != null ? report.lufs.toFixed(1) + ' LUFS' : 'pas de son'}${report.black.length ? ` · ${report.black.length} passage(s) noir(s)` : ''}`);
      if (times) (await import('../engine/exportTimes')).keepTimes(times);
      return { file: p.name, size: blob.size, sec, saved, report, times };
    },
  });

  /* ---------------------------------------------------- the film for the phone (lib/phone) */
  q.register<{ at: number }, { size: number }>({
    kind: 'phone', lane: 'render', keepResult: true, priority: 60, maxAttempts: 1,
    label: () => 'Aperçu pour le téléphone',
    key: (p) => `${pid()}|${p.at}`,
    run: async (ctx) => {
      // after a closed tab nobody waits for it any more
      if (ctx.task.interrupted) return { size: 0 };
      const { exportMp4, PHONE_SCALE } = await import('../engine/export');
      const blob = await exportMp4(structuredClone(getState().project), {
        quality: 'publish', fps: 30, scale: PHONE_SCALE, signal: ctx.signal, onProgress: (x, label) => ctx.progress(x, label), step: async () => { await ctx.checkpoint(); await yieldToUI(); },
      });
      renders.set(ctx.task.id, blob);
      return { size: blob.size };
    },
  });

  /* ---------------------------------------------------- publication kit */
  q.register<{ platforms: import('../engine/delivery').PlatformId[]; name: string }, { file: string; size: number; checks: Record<string, import('../engine/delivery').DeliveryIssue[]>; saved: boolean }>({
    kind: 'deliver', lane: 'light', keepResult: true, priority: 44,
    label: (p) => `Kit de publication · ${p.platforms.length} plateforme${p.platforms.length > 1 ? 's' : ''}`,
    key: (p) => `${pid()}|${p.name}|${p.platforms.join(',')}|${Date.now()}`,
    run: async (ctx, p) => {
      const r = ctx.input<{ file: string; report: import('../engine/delivery').FileReport | null }>('render')[0];
      const dep = ctx.task.deps.map((d) => queue.get(d)).find((d) => d?.kind === 'render');
      let video = dep ? renders.get(dep.id) ?? null : null;
      const { workspace } = await import('../lib/studio');
      if (!video && r?.file) video = (await workspace()?.getExport(r.file)) ?? null;
      if (!video) throw Object.assign(new Error('Vidéo rendue introuvable : relance le rendu'), { kind: 'input' });
      const D = await import('../engine/delivery');
      const P = await import('../engine/publish');
      const { exportSrt, exportVtt } = await import('../engine/export');
      const { bigZip } = await import('../lib/bigZip');
      const project = getState().project;
      const report = r?.report ?? await D.analyzeFile(video);
      ctx.progress(0.4, 'Image de couverture');
      // the cover: the strongest panel of the video whose face stays inside the Instagram grid (engine/grid)
      const { coverAt } = await import('../engine/grid');
      const cAt = coverAt(project);
      cAt.t = await D.sharpNear(video, Math.max(0, Math.min(report.duration - 0.05, cAt.t))).catch(() => cAt.t);
      const cover = await D.frameAt(video, Math.max(0, Math.min(report.duration - 0.05, cAt.t)));
      const files: Record<string, Blob | string> = {};
      const base = p.name.replace(/\.mp4$/i, '');
      files[`${base}.mp4`] = video;
      if (cover) files['couverture.png'] = cover;
      // what the Instagram profile grid shows of it: the middle 3:4
      if (cover && typeof createImageBitmap === 'function' && typeof OffscreenCanvas !== 'undefined') {
        try {
          const bmp = await createImageBitmap(cover);
          const h = Math.min(bmp.height, Math.round((bmp.width * 4) / 3)), oc = new OffscreenCanvas(bmp.width, h);
          oc.getContext('2d')!.drawImage(bmp, 0, (bmp.height - h) / 2, bmp.width, h, 0, 0, bmp.width, h);
          files['couverture-grille-3x4.png'] = await oc.convertToBlob({ type: 'image/png' });
        } catch { /* the full cover is enough */ }
      }
      if (project.subtitles.length) { files[`${base}.srt`] = exportSrt(project); files[`${base}.vtt`] = exportVtt(project); }
      if (project.twoLangs) { const { secondSrt } = await import('../engine/twoLangs'), t = secondSrt(project); if (t) files[`${base}.${project.twoLangs.lang}.srt`] = t; }
      const checks: Record<string, import('../engine/delivery').DeliveryIssue[]> = {};
      const qcLines: string[] = [`Fichier : ${report.width}×${report.height}, ${report.fps.toFixed(2)} i/s, ${report.duration.toFixed(1)} s, ${report.sizeMB.toFixed(1)} Mo, ${report.mbps.toFixed(1)} Mb/s`, `Vidéo : ${report.videoCodec} · Son : ${report.audioCodec ?? 'aucun'}${report.sampleRate ? ` ${report.sampleRate} Hz` : ''}`, `Volume : ${report.lufs?.toFixed(1) ?? '—'} LUFS · crête ${report.truePeakDb?.toFixed(1) ?? '—'} dBTP · ${report.clipped} échantillon(s) saturé(s)`, ''];
      for (const id of p.platforms) {
        checks[id] = D.checkDelivery(report, D.PLATFORMS[id], project);
        files[`${id}.txt`] = P.postText(P.buildPost(project, id));
        qcLines.push(`${D.PLATFORMS[id].label} :`, ...checks[id].map((c) => `  ${c.level === 'error' ? '✗' : c.level === 'warn' ? '!' : '✓'} ${c.text}`), '');
      }
      { const { pinnedComments } = await import('../engine/pinned'), l = pinnedComments(project); if (l.length) files['commentaire-a-epingler.txt'] = `${l.map((c) => `${c.text}\n(d’après ${c.why})`).join('\n\n')}\n`; }
      qcLines.push(`Couverture : image à ${cAt.t.toFixed(1)} s (${cAt.why}).`);
      files['controle-technique.txt'] = qcLines.join('\n');
      ctx.progress(0.8, 'Archive');
      const zip = await bigZip(files);
      const file = `${base}-publication.zip`;
      renders.set(ctx.task.id, zip);
      let saved = false;
      try { const ws = workspace(); if (ws) { await ws.putExport(file, zip); saved = true; } } catch { /* download stays possible */ }
      const errs = Object.values(checks).flat().filter((c) => c.level === 'error').length;
      ctx.progress(1, errs ? `${errs} point(s) bloquant(s) à corriger avant de publier` : 'Prêt à publier (texte à relire)');
      return { file, size: zip.size, checks, saved };
    },
  });

  /* ---------------------------------------------------- quality control */
  q.register<{ at: number }, { issues: { level: string; text: string }[] }>({
    kind: 'qc', lane: 'light', keepResult: true, priority: 35,
    label: () => 'Contrôle qualité',
    key: (p) => `${pid()}|${p.at}`,
    run: async (ctx) => {
      const { checkProject } = await import('../engine/qc');
      const issues = checkProject(getState().project).map((i) => ({ level: i.level, text: i.text }));
      const err = issues.filter((i) => i.level === 'error').length, warn = issues.length - err;
      ctx.progress(1, issues.length ? `${err} problème${err > 1 ? 's' : ''}, ${warn} alerte${warn > 1 ? 's' : ''}${issues[0] ? ` · ${issues[0].text}` : ''}` : 'Aucun problème détecté');
      return { issues };
    },
  });
}

/* ---------------------------------------------------- entry points used by the app */

/** read and classify pages: one task per page (resumable), then the issue */
export async function analysePages(pageIds: string[]) {
  await startOrchestrator();
  const p = getState().project, rtl = p.readingOrder === 'rtl';
  const ids: string[] = [];
  for (const id of pageIds) {
    const pg = p.pages.find((x) => x.id === id);
    if (!pg) continue;
    const d = enqueue('pages.detect', { pageId: pg.id, mediaId: pg.mediaId, name: pg.name, rtl, ...(pg.strip ? { strip: true as const } : {}) }, { group: 'import' });
    const t = enqueue('pages.text', { pageId: pg.id, mediaId: pg.mediaId, srcIndex: pg.srcIndex ?? 0, srcCount: pg.srcCount ?? 1, ...(pg.strip ? { strip: true as const } : {}) }, { after: [d.id], group: 'import' });
    ids.push(d.id, t.id);
  }
  // drawn faces after the panels, in the background (local, free): the camera will aim at them
  enqueue('pages.faces', { pageIds }, { after: ids, group: 'import' });
  return enqueue('pages.classify', { pageIds }, { after: ids, group: 'import', force: true });
}

export async function analyseRush(mediaId: string) {
  await startOrchestrator();
  const a = enqueue('rush.analyse', { mediaId }, { group: 'rush', force: true });
  enqueue('rush.face', { mediaId }, { group: 'rush' });
  // a large rush gets a light copy for a fluid preview (the export keeps the original)
  const ar = getState().project.aroll;
  const { needsProxy } = await import('../engine/proxy');
  const { hasProxy, loadProxy } = await import('../engine/media');
  if (ar?.mediaId === mediaId && needsProxy(ar.width, ar.height) && !hasProxy(mediaId) && !(await loadProxy(mediaId))) enqueue('rush.proxy', { mediaId }, { group: 'rush' });
  return a;
}

/** a light preview copy of a video overlay (same task as the rush's) */
export async function proxyMedia(mediaId: string, width: number, height: number) {
  await startOrchestrator();
  const { hasProxy, loadProxy } = await import('../engine/media');
  if (hasProxy(mediaId) || (await loadProxy(mediaId))) return null;
  return enqueue('rush.proxy', { mediaId, width, height }, { group: 'media' });
}

export async function transcribeRush(engine: 'whisper' | 'gemini' | 'ai', model = 'base') {
  await startOrchestrator();
  const ar = getState().project.aroll;
  if (!ar) return null;
  const t = enqueue('rush.transcribe', { mediaId: ar.mediaId, engine, model }, { group: 'rush', force: true });
  const a = enqueue('rush.analyse', { mediaId: ar.mediaId }, { after: [t.id], group: 'rush', force: true });
  enqueue('subtitles.build', { mediaId: ar.mediaId }, { after: [a.id], group: 'rush', force: true });
  return t;
}

export async function trackFace() {
  await startOrchestrator();
  const ar = getState().project.aroll;
  return ar ? enqueue('rush.face', { mediaId: ar.mediaId }, { group: 'rush', force: true, priority: 80 }) : null;
}

export async function renderVideo(o: { name: string; quality: 'publish' | 'high' | 'max'; fps: number; scale: 1 | 2; burn: boolean; format?: Project['format']; codec?: import('../engine/export').CodecPref }) {
  await startOrchestrator();
  // the quality review of the project as it is rendered, kept with the render in the queue
  const qc = enqueue('qc', { at: Date.now() }, { group: 'render', priority: 90 });
  return enqueue('render', { ...o, format: o.format ?? getState().project.format }, { group: 'render', after: [qc.id] });
}

/** the film at the phone's size, once made; stopped with its signal */
export async function phoneFilm(signal: AbortSignal, tell: (x: number, note?: string) => void): Promise<Blob> {
  await startOrchestrator();
  const t = enqueue('phone', { at: Date.now() }, { group: 'render', force: true });
  return new Promise((ok, no) => {
    const end = (f: () => void) => { off(); signal.removeEventListener('abort', stop); f(); renders.delete(t.id); };
    const stop = () => { queue.cancel(t.id); end(() => no(new DOMException('Arrêté', 'AbortError'))); };
    const look = () => {
      const x = queue.get(t.id);
      if (!x) return;
      const blob = renders.get(t.id);
      if (x.state === 'done' && blob) end(() => ok(blob));
      else if (x.state === 'done' || x.state === 'failed' || x.state === 'cancelled') end(() => no(new Error(x.error?.message ?? 'La préparation de la vidéo s’est arrêtée.')));
      else tell(x.state === 'running' || x.state === 'paused' ? x.progress : 0, x.state === 'running' ? x.note : x.state === 'paused' ? 'En pause' : 'Attend la fin des autres tâches…');
    };
    const off = queue.subscribe(look);
    if (signal.aborted) stop(); else { signal.addEventListener('abort', stop); look(); }
  });
}

export const scriptHash = () => hashOf(getState().project.script ?? '');

/** render once (the three platforms share 1080×1920), then one kit with the text and checks of each platform */
export async function deliver(o: { name: string; quality: 'publish' | 'high' | 'max'; fps: number; burn: boolean; platforms: import('../engine/delivery').PlatformId[] }) {
  const r = await renderVideo({ name: o.name, quality: o.quality, fps: o.fps, scale: 1, burn: o.burn, format: '9:16' });
  return { render: r, kit: enqueue('deliver', { platforms: o.platforms, name: o.name }, { group: 'render', after: [r.id] }) };
}

/** the export and its kit, awaited (to export another project after this one) */
export async function deliverAndWait(o: Parameters<typeof deliver>[0]) {
  const d = await deliver(o);
  await queue.idle([d.kit.id]);
  const t = queue.get(d.kit.id);
  if (t?.state !== 'done') throw new Error(t?.error?.message ?? 'export interrompu');
  return t;
}

export async function planBoard(engine: 'local' | 'google' = 'local') {
  await startOrchestrator();
  const { narration } = await import('../engine/narration');
  const { sentenceKey } = await import('../engine/storyboard');
  return enqueue('storyboard.plan', { engine, key: sentenceKey(narration(getState().project).sentences) }, { force: true, priority: 85 });
}

export async function runTask(kind: string, params: Record<string, unknown>, force = true) {
  await startOrchestrator();
  const t = enqueue(kind, params, { force });
  await queue.idle([t.id]);
  return queue.get(t.id)!;
}

export type { TaskCtx };
