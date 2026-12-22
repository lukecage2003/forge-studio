import { useEffect, useRef, useState } from 'react';
import { Mic, Square, RotateCcw, SkipForward, X, Loader2, Scissors, Play, Gauge, Wand2, Clapperboard, Check } from 'lucide-react';
import { getState, setUI, update, useStore } from '../store';
import { toast } from './Toast';
import { sentencesOf, keptSegments, cutSummary, shouldAdvance, takesFromMarks, type Mark } from '../engine/takes';
import { bestTake, breathRegions, hookAdvice, measureMic, micAdvice, missedWords, paceAdvice, paceWpm, prepSentence, takeScore, type MicMeasure } from '../engine/voiceCoach';
import { detectLang, langOf } from '../engine/lang';
import { uid } from '../lib/util';
import { listMics, micId, micsHidden, openMic, revealMics, setMicId, type MicInfo } from '../lib/mic';
import { isLavalier } from '../engine/voicepro';
import { LAV_TEXT, LavWatch, levelMatch, speechLevel, type LavAlert } from '../engine/lavWatch';
import { saveSeriesVoice, seriesVoice, seriesVoiceBlob, type SeriesPart } from '../lib/channel';
import { voiceSpeedOf, withVoiceSpeed } from '../engine/voiceSpeed';
import type { AudioClip, Cut, Word } from '../types';

/**
 * VOICE-OVER STUDIO — the voice recorded in Forge with a prompter (never a synthetic voice).
 * Before: mic check, script prepared for reading aloud, opening line. While reading: the
 * prompter moves on after a real pause, « Reprendre » marks a failed take, each finished
 * sentence is transcribed in the background, the pace is shown. After: every sentence with
 * its takes (best one chosen), the words the transcription misheard, one sentence recorded
 * again on its own; the clean voice is laid on the voice track in pieces of the untouched
 * recordings (breaths softened, not cut), subtitles on the script's exact words.
 */
type Phase = 'ready' | 'test' | 'rec' | 'clean' | 'review';
interface Take { mediaId: string; s: number; e: number; cuts: Cut[]; words: Word[]; breaths: { s: number; e: number }[]; score: number; failed: boolean; /** what the mic watch heard during it */ alerts?: LavAlert[] }
interface Line { text: string; takes: Take[]; chosen: number; missed: string[]; /** level of a take recorded again, matched to its neighbours */ gain?: number }
interface Session { id: string; at: number; lines: Line[]; subsAuto: boolean }

/* ---------------------------------------------------------------- live recording (no React) */
class LiveRec {
  ctx?: AudioContext; stream?: MediaStream; proc?: ScriptProcessorNode; label = '';
  sr = 48000; chunks: Float32Array[] = []; n = 0; floor = -60; spoken = 0; silent = 0; silences = 0;
  onFrame: (db: number, voice: boolean, dt: number) => void = () => {};
  /** the chest-mic watch (clipping, plosives, rubbing, distance), heard live */
  watch?: LavWatch; onAlert: (a: LavAlert, t: number) => void = () => {};
  async start() {
    // the raw voice: Forge cleans it itself (the browser's processing smears consonants)
    this.stream = await openMic({ echoCancellation: false, noiseSuppression: false, autoGainControl: false, channelCount: 1, sampleRate: 48000 });
    this.label = this.stream.getAudioTracks()[0]?.label ?? '';
    lavCheck(this.label);
    this.ctx = new AudioContext(); this.sr = this.ctx.sampleRate;
    const src = this.ctx.createMediaStreamSource(this.stream);
    this.proc = this.ctx.createScriptProcessor(2048, 1, 1);
    this.proc.onaudioprocess = (ev) => {
      const x = ev.inputBuffer.getChannelData(0);
      this.chunks.push(new Float32Array(x)); this.n += x.length;
      let s = 0; for (let i = 0; i < x.length; i++) s += x[i] * x[i];
      const db = 10 * Math.log10(s / x.length + 1e-12), dt = x.length / this.sr;
      // the room's noise floor, followed slowly; voice = well above it
      this.floor = db < this.floor + 3 ? this.floor * 0.95 + db * 0.05 : this.floor + 0.02;
      const voice = db > this.floor + 12 && db > -52;
      if (voice) { this.spoken += dt; if (this.silent > 0.6) this.silences++; this.silent = 0; } else this.silent += dt;
      this.onFrame(db, voice, dt);
      const a = this.watch?.feed(x, this.t - dt);
      if (a) this.onAlert(a, this.t - dt);
    };
    src.connect(this.proc); this.proc.connect(this.ctx.destination);
  }
  stop() { this.proc?.disconnect(); if (this.proc) this.proc.onaudioprocess = null; this.stream?.getTracks().forEach((t) => t.stop()); void this.ctx?.close(); this.proc = undefined; }
  get t() { return this.n / this.sr; }
  pcm() { const p = new Float32Array(this.n); let k = 0; for (const c of this.chunks) { p.set(c, k); k += c.length; } return p; }
  /** samples [a, b) at 16 kHz mono, for the transcription */
  async slice16(a: number, b: number) {
    const len = Math.max(1, b - a), out = new Float32Array(len);
    let pos = 0, k = 0;
    for (const c of this.chunks) { const s = Math.max(0, a - pos), e = Math.min(c.length, b - pos); if (e > s) { out.set(c.subarray(s, e), k); k += e - s; } pos += c.length; if (pos >= b) break; }
    const off = new OfflineAudioContext(1, Math.ceil((len * 16000) / this.sr), 16000);
    const buf = off.createBuffer(1, len, this.sr); buf.copyToChannel(out, 0);
    const src = off.createBufferSource(); src.buffer = buf; src.connect(off.destination); src.start();
    return (await off.startRendering()).getChannelData(0);
  }
}

/** a lavalier (DJI Mic…) recognised by its name: the radio chain takes its EQ (presence and body put back) */
function lavCheck(label: string) {
  if (!label || !isLavalier(label)) return;
  const p = getState().project;
  if (p.mix?.mic === 'lav') return;
  update((x) => ({ ...x, mix: { voiceClean: true, target: -14, ...(x.mix ?? {}), mic: 'lav' } }));
  toast(`${label} reconnu : la voix radio est réglée pour un micro-cravate (présence et corps rendus). Modifiable à l’export.`);
}

async function transcribe(pcm: Float32Array): Promise<Word[]> {
  const lang = langOf(getState().project);
  const { aiTranscribe } = await import('../ai/tasks');
  const { whisperTranscribe } = await import('../engine/whisper');
  const { bestWhisper } = await import('../engine/hardware');
  const model = await bestWhisper();
  return (await aiTranscribe(pcm, lang, () => whisperTranscribe(pcm, model, lang, () => {}))).words;
}

/** a finished recording → its media, analysis, words (given) and automatic cuts */
async function cleanRecording(rec: LiveRec, words: Word[]) {
  const { wav } = await import('../ai/providers/http');
  const { importAudio } = await import('../engine/media');
  const { id, buffer } = await importAudio(wav(rec.pcm(), rec.sr));
  const { toMono16k, analyseVoice, proposeCuts, defaultRoughCut } = await import('../engine/speech');
  const { comicNames, correctNames } = await import('../engine/lexicon');
  const fixed = correctNames([...words].sort((a, b) => a.s - b.s), comicNames(getState().project)).words;
  const an = await analyseVoice(await toMono16k(buffer));
  return { mediaId: id, duration: buffer.duration, an, words: fixed, cuts: proposeCuts(an, fixed, defaultRoughCut()) };
}

/** the clips of a session: each sentence's chosen take, cut, breaths softened, back to back */
function clipsOf(se: Session): AudioClip[] {
  const out: AudioClip[] = [];
  let t = se.at;
  se.lines.forEach((l, i) => {
    const tk = l.takes[l.chosen];
    if (!tk) return;
    const rel = tk.cuts.map((c) => ({ ...c, s: c.s - tk.s, e: c.e - tk.s }));
    for (const g of keptSegments(rel, tk.e - tk.s).map((g) => ({ s: g.s + tk.s, e: g.e + tk.s }))) {
      // split around the breaths inside: those pieces play softer
      const inside = tk.breaths.filter((b) => b.s > g.s && b.e < g.e);
      const pieces: { s: number; e: number; v: number }[] = [];
      let c = g.s;
      for (const b of inside) { if (b.s - c > 0.03) pieces.push({ s: c, e: b.s, v: 1 }); pieces.push({ s: b.s, e: b.e, v: 0.3 }); c = b.e; }
      if (g.e - c > 0.03) pieces.push({ s: c, e: g.e, v: 1 });
      for (const pc of pieces) {
        out.push({ id: uid('a_'), kind: 'voice', name: `Voix · phrase ${i + 1}${pc.v < 1 ? ' (respiration)' : ''}`, mediaId: tk.mediaId, start: +t.toFixed(3), offset: +pc.s.toFixed(3), duration: +(pc.e - pc.s).toFixed(3), sourceDuration: tk.e + 60, volume: +(pc.v * (l.gain ?? 1)).toFixed(3), fadeIn: 0.01, fadeOut: 0.02, words: tk.words.filter((w) => w.s >= pc.s - 0.02 && w.e <= pc.e + 0.02), rec: se.id, sentence: i });
        t += pc.e - pc.s;
      }
    }
  });
  return out;
}

/** a take from `from` to its end; resolves when it has played */
async function play(tk: Take, from: number): Promise<void> {
  const { ensureMedia, getAudio } = await import('../engine/media');
  await ensureMedia(tk.mediaId, 'audio');
  const buf = getAudio(tk.mediaId); if (!buf) return;
  const ctx = new AudioContext(), src = ctx.createBufferSource(); src.buffer = buf; src.connect(ctx.destination);
  await new Promise<void>((res) => { src.onended = () => { void ctx.close(); res(); }; src.start(0, from, Math.max(0.05, tk.e - from)); });
}

/** the gain that puts sentence i's chosen take at the level of its neighbours' (null: already there) */
async function matchLevel(se: Session, i: number): Promise<number | null> {
  const { ensureMedia, getAudio } = await import('../engine/media');
  const level = async (l?: Line) => {
    const tk = l?.takes[l.chosen];
    if (!tk) return null;
    await ensureMedia(tk.mediaId, 'audio');
    const b = getAudio(tk.mediaId);
    const v = b ? speechLevel(b.getChannelData(0), b.sampleRate, tk.s, tk.e) : null;
    return v == null ? null : v + 20 * Math.log10(l!.gain ?? 1);
  };
  const own = se.lines[i]?.takes[se.lines[i].chosen];
  if (!own) return null;
  await ensureMedia(own.mediaId, 'audio');
  const b = getAudio(own.mediaId);
  const mine = b ? speechLevel(b.getChannelData(0), b.sampleRate, own.s, own.e) : null;
  return levelMatch(mine, [await level(se.lines[i - 1]), await level(se.lines[i + 1])]);
}

async function place(se: Session) {
  // the takes are at their recorded speed: the edit goes back to it, the new take is laid, then the speed returns
  const speed = voiceSpeedOf(getState().project);
  if (speed !== 1) update((p) => withVoiceSpeed(p, 1, new Map()));
  const clips = clipsOf(se);
  const { narrationWords } = await import('../engine/narration');
  const { buildSubtitles } = await import('../engine/auto');
  update((x) => {
    const p = { ...x, audio: [...x.audio.filter((c) => c.rec !== se.id), ...clips] };
    // subtitles on the script laid on the voice; only rebuilt when Forge made them (yours stay)
    if (!x.subtitles.length || se.subsAuto) { se.subsAuto = true; return { ...p, subtitles: buildSubtitles(narrationWords(p), x.subtitleStyle.maxWords || 3) }; }
    return p;
  });
  if (speed !== 1) await import('../lib/voiceSpeed').then((m) => m.setVoiceSpeed(speed));
}

export function RecordModal() {
  const project = useStore((s) => s.project);
  const [script, setScript] = useState(project.script ?? '');
  const lines = sentencesOf(script);
  const lang = langOf(project);
  const [cur, setCur] = useState(0);
  const [phase, setPhase] = useState<Phase>('ready');
  const [auto, setAuto] = useState(true);
  const [size, setSize] = useState(34);
  const [level, setLevel] = useState(0);
  const [elapsed, setElapsed] = useState(0);
  const [stats, setStats] = useState({ silences: 0, done: 0, sent: 0, wpm: 0 });
  const [busy, setBusy] = useState('');
  const [mic, setMic] = useState<{ m: MicMeasure; tips: string[] } | null>(null);
  const [session, setSession] = useState<Session | null>(null);
  const [redo, setRedo] = useState<number | null>(null);
  const [alert, setAlert] = useState<{ kind: LavAlert; n: number } | null>(null);
  const [preroll, setPreroll] = useState(false);
  const [, bump] = useState(0);
  const close = () => { if (phase === 'ready' || phase === 'review') setUI({ recordOpen: false }); };

  // live state (the audio callback runs outside React)
  const R = useRef<{ rec?: LiveRec; marks: Mark[]; cur: number; auto: boolean; lines: string[]; chain: Promise<void>; words: Word[]; done: number; sent: number; segStart: number; readWords: number; readSec: number; sentSpoken: number; redo: number | null; alerts: { t: number; kind: LavAlert }[]; queue: number[] }>(
    { marks: [], cur: 0, auto: true, lines: [], chain: Promise.resolve(), words: [], done: 0, sent: 0, segStart: 0, readWords: 0, readSec: 0, sentSpoken: 0, redo: null, alerts: [], queue: [] });
  R.current.auto = auto; R.current.lines = lines;
  const secPerWord = () => { const r = R.current; return r.readWords >= 8 ? r.readSec / r.readWords : 0.3; };

  // a script that arrives while the prompter waits (Encyclopédie, storyboard) replaces the one shown
  useEffect(() => { if (phase === 'ready' && project.script != null && project.script !== script) setScript(project.script); }, [project.script]); // eslint-disable-line react-hooks/exhaustive-deps

  const syncScript = (s: string) => {
    setScript(s);
    // a script pasted in the other language switches the video's language (transcription, subtitles, publication)
    const l = detectLang(s);
    const switched = l && l !== langOf(getState().project);
    update((x) => ({ ...x, script: s, ...(switched ? { lang: l } : {}) }));
    if (switched) toast(l === 'en' ? 'Script en anglais : la vidéo passe en anglais (transcription, sous-titres, publication). Modifiable dans Réglages.' : 'Script en français : la vidéo passe en français (transcription, sous-titres, publication). Modifiable dans Réglages.');
  };
  // 7. how long the video will be at the speaker's pace (TikTok / Reels: 45–75 s hold best)
  const wordCount = script.split(/\s+/).filter(Boolean).length;
  const wpm = stats.wpm > 60 ? stats.wpm : lang === 'fr' ? 165 : 155;
  const estSec = Math.round((wordCount / wpm) * 60);

  /* ---- 6. mic check: 5 s reading the first sentence */
  const testMic = async () => {
    const rec = new LiveRec();
    try { await rec.start(); } catch { toast('Micro inaccessible : autorise-le dans ton navigateur.', 'error'); return; }
    setPhase('test');
    rec.onFrame = (db) => setLevel(Math.max(0, Math.min(1, (db + 60) / 50)));
    await new Promise((r) => setTimeout(r, 5000));
    rec.stop();
    const m = measureMic(rec.pcm(), rec.sr);
    setMic({ m, tips: micAdvice(m).tips });
    // 6. the mic profile: the room's noise sets the cleaning, the same on every take of the channel
    const { setChannel, denoiseFor } = await import('../lib/channel');
    const dn = denoiseFor(m.floor);
    setChannel({ mic: { floor: m.floor, speech: m.speech, denoise: dn, at: new Date().toISOString() } });
    update((x) => ({ ...x, mix: { ...x.mix, voiceClean: x.mix?.voiceClean ?? true, denoise: dn, voice: x.mix?.voice ?? 'radio', target: x.mix?.target ?? -14 } }));
    setPhase('ready');
  };

  /* ---- recording (the whole script, or one sentence again) */
  const transcribeLater = (a: number, b: number) => {
    const r = R.current, rec = r.rec!;
    if (b - a < rec.sr * 0.3) return;
    r.sent++; setStats((x) => ({ ...x, sent: r.sent }));
    r.chain = r.chain.then(async () => {
      try { const t0 = a / rec.sr; const w = await transcribe(await rec.slice16(a, b)); r.words.push(...w.map((x) => ({ ...x, s: x.s + t0, e: x.e + t0 }))); } catch { /* no words for this sentence: acoustic cuts still apply */ }
      r.done++; setStats((x) => ({ ...x, done: r.done }));
    });
  };
  const next = () => {
    const r = R.current, rec = r.rec!;
    if (r.redo != null) return;
    transcribeLater(r.segStart, rec.n);
    // 4. the speaker's own pace, on what was really read
    if (r.sentSpoken > 0.5) { r.readWords += (r.lines[r.cur] ?? '').split(/\s+/).length; r.readSec += r.sentSpoken; setStats((x) => ({ ...x, wpm: paceWpm(r.readWords, r.readSec) })); }
    r.segStart = rec.n; r.sentSpoken = 0;
    const i = Math.min(r.lines.length - 1, r.cur + 1);
    if (i !== r.cur) { r.cur = i; setCur(i); }
    r.marks.push({ t: rec.t, i: r.cur, kind: 'start' });
    rec.spoken = 0; rec.silent = 0;
  };
  const retry = () => {
    const r = R.current, rec = r.rec!;
    // nothing said yet of the sentence shown (a « uh », a breath): the failed take is the one before
    const expected = Math.max(0.8, (r.lines[r.cur] ?? '').split(/\s+/).length * secPerWord());
    const back = r.redo == null && rec.spoken < expected * 0.4 && r.cur > 0;
    const i = back ? r.cur - 1 : r.cur;
    r.marks.push({ t: rec.t, i, kind: 'retry' });
    if (back) { r.cur = i; setCur(i); }
    r.segStart = rec.n; rec.spoken = 0; rec.silent = 0; r.sentSpoken = 0;
    toast(`Phrase ${i + 1} reprise : la prise ratée sera écartée, relis-la.`);
  };

  const start = async (only?: number) => {
    const rec = new LiveRec();
    try { await rec.start(); } catch { toast('Micro inaccessible : autorise-le dans ton navigateur.', 'error'); return; }
    const first = only ?? 0;
    Object.assign(R.current, { rec, marks: [{ t: 0, i: first, kind: 'start' }], cur: first, chain: Promise.resolve(), words: [], done: 0, sent: 0, segStart: 0, sentSpoken: 0, redo: only ?? null, alerts: [] });
    // the mic watch: said live, once, then quiet a few seconds (engine/lavWatch)
    rec.watch = new LavWatch(rec.sr);
    let shown = 0;
    rec.onAlert = (kind, t) => {
      R.current.alerts.push({ t, kind });
      const n = ++shown; setAlert({ kind, n });
      setTimeout(() => setAlert((a) => (a?.n === n ? null : a)), 4500);
    };
    setAlert(null);
    setCur(first); setRedo(only ?? null); setStats((x) => ({ ...x, silences: 0, done: 0, sent: 0 })); setElapsed(0);
    rec.onFrame = (db, voice, dt) => {
      const r = R.current;
      if (voice) r.sentSpoken += dt;
      setLevel(Math.max(0, Math.min(1, (db + 60) / 50)));
      setStats((x) => (x.silences === rec.silences ? x : { ...x, silences: rec.silences }));
      if (r.redo == null && r.auto && r.cur < r.lines.length - 1 && shouldAdvance(rec.spoken, rec.silent, r.lines[r.cur] ?? '', secPerWord())) next();
    };
    setPhase('rec');
    const t0 = performance.now();
    const iv = setInterval(() => { if (!R.current.rec?.proc) clearInterval(iv); else setElapsed((performance.now() - t0) / 1000); }, 250);
  };

  const stop = async () => {
    const r = R.current, rec = r.rec!;
    rec.stop();
    transcribeLater(r.segStart, rec.n);
    if (import.meta.env.DEV) (globalThis as unknown as { __forgeRec: unknown }).__forgeRec = { marks: r.marks, sr: rec.sr, n: rec.n };
    setPhase('clean');
    const only = r.redo;
    try {
      setBusy(`Transcription des dernières phrases (${r.done}/${r.sent})…`);
      await r.chain;
      setBusy('Découpe des blancs, « uh », sons tenus et reprises…');
      const c = await cleanRecording(rec, r.words);
      // the takes of each sentence, from the marks left while reading
      const marks = r.marks;
      const takesOf = new Map<number, Take[]>();
      for (const m of takesFromMarks(marks, c.duration)) {
        const words = c.words.filter((w) => w.s >= m.s - 0.05 && w.e <= m.e + 0.05);
        const cuts = c.cuts.filter((x) => x.e > m.s && x.s < m.e).map((x) => ({ ...x, s: Math.max(x.s, m.s), e: Math.min(x.e, m.e) }));
        const tk: Take = { mediaId: c.mediaId, s: m.s, e: m.e, cuts, words, breaths: breathRegions(c.an, c.words, m.s, m.e), score: takeScore(lines[m.i] ?? '', words, cuts) - (m.failed ? 1 : 0), failed: m.failed,
          alerts: [...new Set(r.alerts.filter((a) => a.t >= m.s && a.t < m.e).map((a) => a.kind))] };
        takesOf.set(m.i, [...(takesOf.get(m.i) ?? []), tk]);
      }
      if (only != null && session) {
        // 2. one sentence again: its new take joins the others and is chosen
        const se: Session = { ...session, lines: session.lines.map((l, i) => {
          if (i !== only) return l;
          // a new take that kept no voice (silence, mic off) never replaces a good one
          const nt = (takesOf.get(only) ?? []).filter((t) => !t.failed && keptSegments(t.cuts.map((c) => ({ ...c, s: c.s - t.s, e: c.e - t.s })), t.e - t.s).reduce((a, g) => a + g.e - g.s, 0) >= 0.4);
          if (!nt.length) toast('La nouvelle prise ne contient pas de voix : l’ancienne est gardée.', 'error');
          const takes = [...l.takes, ...nt];
          const chosen = nt.length ? takes.length - 1 : l.chosen;
          return { ...l, takes, chosen, missed: takes[chosen] ? missedWords(l.text, takes[chosen].words) : l.missed };
        }) };
        // the new take at the level of the sentences around it (another day, another distance to the mic)
        const g = await matchLevel(se, only);
        if (g) se.lines[only] = { ...se.lines[only], gain: g };
        setSession(se); await place(se);
        R.current.redo = null; setRedo(null);
        // the weak sentences recorded one after the other: the next one starts by itself
        const nx = R.current.queue.shift();
        if (nx != null) setTimeout(() => void redoLine(nx), 700);
        toast(`Phrase ${only + 1} remplacée par la nouvelle prise (les anciennes restent au choix)${g ? `, remise au niveau des phrases voisines (${g > 1 ? '+' : ''}${(20 * Math.log10(g)).toFixed(1)} dB)` : ''}.`);
      } else {
        const p = getState().project;
        const after = p.audio.filter((x) => x.kind === 'voice').reduce((m, x) => Math.max(m, x.start + x.duration), -1);
        const se: Session = { id: uid('rec_'), at: after >= 0 ? after : getState().ui.playhead, subsAuto: false, lines: lines.map((text, i) => {
          const takes = takesOf.get(i) ?? [];
          const chosen = bestTake(takes.map((t) => t.score));
          return { text, takes, chosen, missed: chosen >= 0 ? missedWords(text, takes[chosen].words) : [] };
        }) };
        if (!lines.length) {
          // free recording (no script): the whole take
          se.lines = [{ text: '', takes: [{ mediaId: c.mediaId, s: 0, e: c.duration, cuts: c.cuts, words: c.words, breaths: breathRegions(c.an, c.words), score: 1, failed: false }], chosen: 0, missed: [] }];
        }
        setSession(se); await place(se);
        // the speaker's own voice: measured on this take (20 s or more), kept for the channel
        if (rec.n / rec.sr >= 20) {
          const { matchVoice, describeEq } = await import('../engine/voiceMatch');
          const m = matchVoice(rec.pcm(), rec.sr);
          if (m) {
            update((x) => ({ ...x, mix: { voiceClean: true, target: -14, ...(x.mix ?? {}), voice: x.mix?.voice ?? 'radio', voiceEq: m.eq } }));
            const { setChannel } = await import('../lib/channel');
            setChannel({ voiceEq: m.eq });
            toast(`Voix radio réglée sur ta voix : ${describeEq(m.eq)}.`);
          }
        } else {
          // a short take: the correction measured on an earlier take of the channel
          const { getChannel } = await import('../lib/channel');
          const eq = getChannel().voiceEq;
          if (eq && !getState().project.mix?.voiceEq) update((x) => ({ ...x, mix: { voiceClean: true, target: -14, ...(x.mix ?? {}), voiceEq: eq } }));
        }
        const s = cutSummary(c.cuts);
        const heard = [...new Set(r.alerts.map((a) => a.kind))];
        if (heard.length) toast(`Pendant la prise : ${heard.map((k) => ({ saturation: 'saturation', plosive: 'plosives', frottement: 'frottements', distance: 'voix qui s’éloigne' })[k]).join(', ')}. Les phrases concernées sont marquées : réécoute-les.`);
        toast(`Voix posée · ${s.silence} blancs, ${s.filler} « uh/um », ${s.hesitation} sons tenus, ${s.retake + marks.filter((m) => m.kind === 'retry').length} reprises écartés. L’original est intact ; Ctrl+Z annule.`);
      }
      setPhase('review');
    } catch (e) {
      toast('Voix off : ' + (e as Error).message, 'error');
      setPhase(session ? 'review' : 'ready');
    } finally { setBusy(''); }
  };

  /* ---- one sentence again: hear the end of the one before (same tone, same distance), then the mic opens */
  const redoLine = async (i: number) => {
    const prev = session?.lines[i - 1], tk = prev?.takes[prev.chosen];
    if (tk) {
      setPreroll(true);
      try { await play(tk, Math.max(tk.s, tk.e - 2.5)); } catch { /* no preview: record anyway */ } finally { setPreroll(false); }
    }
    await start(i);
  };

  /* ---- the weak sentences: misheard words, a mic alert, a low mark — taken again in one go */
  const weak = session ? session.lines.map((l, i) => ({ l, i })).filter(({ l }) => {
    const tk = l.takes[l.chosen];
    return !!l.text && (!tk || l.missed.length > 0 || !!tk.alerts?.length || tk.score < 0.5);
  }).map(({ i }) => i).slice(0, 5) : [];
  const redoWeak = () => { if (!weak.length) return; R.current.queue = weak.slice(1); void redoLine(weak[0]); };
  const repairLine = async (i: number) => {
    const ids = getState().project.audio.filter((a) => a.rec === session?.id && a.sentence === i).map((a) => a.id);
    const { repairVoices } = await import('../lib/direct');
    const n = await repairVoices(['plosive', 'frottement'], ids);
    toast(n ? `Phrase ${i + 1} : ${n} moment${n > 1 ? 's' : ''} réparé${n > 1 ? 's' : ''} (plosive : grave sous 120 Hz retiré ; frottement : −12 dB). Ctrl+Z revient à l’original.` : `Phrase ${i + 1} : rien de net à réparer ; réenregistre-la si le défaut s’entend.`, n ? undefined : 'error');
  };

  /* ---- review: listen, switch takes, record one sentence again */
  const listen = (tk: Take) => play(tk, tk.s);
  const choose = async (i: number, k: number) => {
    if (!session) return;
    const se = { ...session, lines: session.lines.map((l, j) => (j === i ? { ...l, chosen: k, missed: missedWords(l.text, l.takes[k].words), gain: undefined } : l)) };
    const g = await matchLevel(se, i);
    if (g) se.lines[i] = { ...se.lines[i], gain: g };
    setSession(se); await place(se);
  };
  /* ---- 8. the edit on the voice, right away */
  const editNow = async () => {
    setBusy('Montage sur ta voix…');
    try {
      const { autoMontage } = await import('../engine/auto');
      const { withProFinish } = await import('../engine/pro');
      const { project: p } = await autoMontage(getState().project, { style: 'dynamic', length: 'voice', hook: '', redetect: false, beatSync: false, captionStyle: true, subtitles: true, story: 'local' });
      update(() => withProFinish(p));
      toast('Montage fait sur ta voix : chaque phrase a sa case. Tout s’annule avec Ctrl+Z.');
      setUI({ recordOpen: false, mode: 'preview', playhead: 0, publishOpen: true });
    } catch (e) { toast('Montage : ' + (e as Error).message, 'error'); } finally { setBusy(''); }
  };
  /* ---- 10. series intro / outro */
  const keepAs = async (k: SeriesPart) => {
    if (!session) return;
    const clips = clipsOf(session);
    if (!clips.length) return;
    // the chosen pieces (from one or several recordings) joined into one clean file
    const { ensureMedia, getAudio } = await import('../engine/media');
    const { wav } = await import('../ai/providers/http');
    const total = clips.reduce((a, c) => a + c.duration, 0), sr = 48000;
    const off = new OfflineAudioContext(1, Math.ceil(total * sr), sr);
    let t = 0;
    for (const c of clips) {
      await ensureMedia(c.mediaId, 'audio');
      const buf = getAudio(c.mediaId); if (!buf) continue;
      const src = off.createBufferSource(), g = off.createGain(); src.buffer = buf; g.gain.value = c.volume;
      src.connect(g); g.connect(off.destination); src.start(t, c.offset, c.duration); t += c.duration;
    }
    const blob = wav((await off.startRendering()).getChannelData(0), sr);
    await saveSeriesVoice(k, blob, { pieces: [{ offset: 0, duration: total, volume: 1 }], text: session.lines.map((l) => l.text).join(' '), seconds: total });
    toast(k === 'intro' ? 'Intro de la série gardée : un clic l’ajoute au début de chaque épisode.' : 'Conclusion de la série gardée : un clic l’ajoute à la fin de chaque épisode.');
    bump((x) => x + 1);
  };
  const addPart = async (k: SeriesPart) => {
    const v = seriesVoice(k), blob = await seriesVoiceBlob(k);
    if (!v || !blob) return;
    const { importAudio } = await import('../engine/media');
    const { id } = await importAudio(blob);
    update((x) => {
      const end = x.audio.filter((c) => c.kind === 'voice').reduce((m, c) => Math.max(m, c.start + c.duration), 0);
      let t = k === 'intro' ? 0 : end;
      const clips: AudioClip[] = v.pieces.map((pc) => { const c: AudioClip = { id: uid('a_'), kind: 'voice', name: k === 'intro' ? 'Intro de la série' : 'Conclusion de la série', mediaId: id, start: +t.toFixed(3), offset: pc.offset, duration: pc.duration, sourceDuration: pc.offset + pc.duration + 60, volume: pc.volume, fadeIn: 0.01, fadeOut: 0.02 }; t += pc.duration; return c; });
      // the intro goes first: the rest of the voice moves after it
      const audio = k === 'intro' ? x.audio.map((c) => (c.kind === 'voice' ? { ...c, start: +(c.start + v.seconds).toFixed(3) } : c)) : x.audio;
      return { ...x, audio: [...audio, ...clips] };
    });
    toast(k === 'intro' ? `Intro ajoutée au début (${v.seconds.toFixed(1)} s).` : `Conclusion ajoutée à la fin (${v.seconds.toFixed(1)} s).`);
  };

  // keyboard: Space = next sentence, R = start this sentence again, Escape closes when idle
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement)?.tagName === 'TEXTAREA') return;
      if (phase === 'rec' && e.code === 'Space') { e.preventDefault(); next(); }
      else if (phase === 'rec' && e.key.toLowerCase() === 'r') { e.preventDefault(); retry(); }
      else if (e.key === 'Escape') close();
    };
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  });

  const fmt = (x: number) => `${Math.floor(x / 60)}:${String(Math.floor(x % 60)).padStart(2, '0')}`;
  const spw = Math.max(0.3, secPerWord());
  const preps = lines.map((l) => prepSentence(l, spw));
  const hook = hookAdvice(lines, spw);
  const pace = paceAdvice(stats.wpm, lang);
  const parts = { intro: seriesVoice('intro'), outro: seriesVoice('outro') };
  const shown = redo != null ? [redo] : lines.map((_, i) => i);
  const clean = (w: string) => w.replace(/[.,!?;:«»"“”()]/g, '');

  return (
    <div className="modal-back" onMouseDown={(e) => e.target === e.currentTarget && close()}>
      <div className="modal rec-modal" role="dialog" aria-label="Studio voix off">
        <header className="modal-head">
          <div className="modal-title">
            <span className="modal-ico"><Mic size={18} /></span>
            <div><h2>Studio voix off</h2><p>Ta voix, au prompteur. Forge coupe les blancs, les « uh/um » et les reprises pendant que tu lis.</p></div>
          </div>
          <button className="icon-btn ghost" onClick={close} disabled={phase !== 'ready' && phase !== 'review'} aria-label="Fermer"><X size={18} /></button>
        </header>

        {phase === 'ready' && <>
          {!project.script?.trim() && <textarea className="input rec-script" placeholder="Colle ici ton script (une phrase après l’autre)…" value={script} onChange={(e) => setScript(e.target.value)} onBlur={() => script.trim() && syncScript(script)} />}
          <div className="rec-coach">
            <MicPicker refreshKey={mic} />
            <button className="btn sm" onClick={() => void testMic()}><Gauge size={14} /> Tester le micro (5 s)</button>
            {mic && <span className={mic.tips.length ? 'warn' : 'ok'}>{mic.tips.length ? mic.tips.join(' ') : `Micro OK : voix ${mic.m.speech} dB, bruit ${mic.m.floor} dB, pas de saturation.`}</span>}
            {project.mix?.mic === 'lav' && <span className="mic-tips" title="Réglages conseillés pour un micro-cravate sans fil">Micro-cravate : réduction de bruit de l’émetteur <b>coupée</b> (Forge nettoie mieux), émetteur au centre de la poitrine à 15–20 cm sous la bouche, loin des vêtements qui frottent.</span>}
            {wordCount > 0 && <span className={estSec > 90 || estSec < 20 ? 'warn' : 'ok'} title={stats.wpm > 60 ? 'À ton rythme mesuré' : 'À un rythme de narration habituel'}>
              ≈ {Math.floor(estSec / 60) ? `${Math.floor(estSec / 60)} min ${String(estSec % 60).padStart(2, '0')}` : `${estSec} s`} à voix haute{estSec > 90 ? ' : long pour TikTok et Reels (vise 45 à 75 s), coupe ou fais-en deux parties' : estSec < 20 ? ' : très court, ajoute une phrase de contexte' : ''} · {lang === 'fr' ? 'français' : 'anglais'}
            </span>}
            {parts.intro && <button className="btn sm ghost" onClick={() => void addPart('intro')}>+ Mon intro ({parts.intro.seconds.toFixed(0)} s)</button>}
            {parts.outro && <button className="btn sm ghost" onClick={() => void addPart('outro')}>+ Ma conclusion ({parts.outro.seconds.toFixed(0)} s)</button>}
          </div>
          {!!hook.tips.length && (
            <div className="rec-hook"><Wand2 size={14} /> <span><b>Accroche :</b> {hook.tips.join(' ')}</span>
              {hook.better != null && <button className="btn sm" onClick={() => { const l = [...lines]; const [b] = l.splice(hook.better!, 1); syncScript([b, ...l].join(' ')); }}>Mettre en premier</button>}
            </div>
          )}
        </>}

        {phase !== 'review' && (
          <div className="prompter" style={{ fontSize: size }}>
            {lines.length ? shown.map((i) => (
              <div key={i} className={`pline ${i === cur ? 'now' : i < cur ? 'past' : 'next'}`} ref={(el) => { if (i === cur && el && phase === 'rec') el.scrollIntoView({ block: 'center', behavior: 'smooth' }); }}>
                <p>{lines[i].split(/(\s+)/).map((w, k) => (preps[i].hard.includes(clean(w)) ? <u key={k} title="mot à bien articuler">{w}</u> : w))}</p>
                {phase === 'ready' && preps[i].long && (
                  <small className="pnote">≈ {preps[i].seconds} s d’une traite : longue à dire. {preps[i].split && <button className="linkish" onClick={() => syncScript(lines.map((l, j) => (j === i ? preps[i].split!.join(' ') : l)).join(' '))}>Couper en deux</button>}</small>
                )}
              </div>
            )) : <p className="next">Pas de script : enregistrement libre, Forge nettoie quand même la prise.</p>}
          </div>
        )}

        {phase === 'review' && session && (
          <div className="rec-review">
            {session.lines.map((l, i) => (
              <div key={i} className={`rv-line ${l.missed.length ? 'warn' : ''}`}>
                <span className="rv-n">{i + 1}</span>
                <p>{l.text ? l.text.split(/(\s+)/).map((w, k) => (l.missed.includes(clean(w)) ? <mark key={k} title="mal compris par la transcription : à mieux articuler ?">{w}</mark> : w)) : 'Enregistrement libre'}
                  {!l.takes.length && <em className="muted"> — pas enregistrée</em>}</p>
                <span className="rv-takes">
                  {l.takes.map((t, k) => (
                    <button key={k} className={`chip ${k === l.chosen ? 'on' : ''}`} title={t.failed ? 'prise écartée (Reprendre)' : `note ${Math.round(Math.max(0, t.score) * 100)}`} onClick={() => void choose(i, k)}>{k === l.chosen && <Check size={11} />} Prise {k + 1}{t.failed ? ' ✗' : ''}</button>
                  ))}
                  {l.takes[l.chosen] && <button className="icon-btn ghost sm" title="Écouter la prise choisie" onClick={() => void listen(l.takes[l.chosen])}><Play size={13} /></button>}
                  {!!l.takes[l.chosen]?.alerts?.length && <span className="chip warn" title={l.takes[l.chosen].alerts!.map((k) => LAV_TEXT[k]).join(' ')}>⚠ {l.takes[l.chosen].alerts!.join(', ')}</span>}
                  {!!l.takes[l.chosen]?.alerts?.some((k) => k === 'plosive' || k === 'frottement') && <button className="btn sm" onClick={() => void repairLine(i)}>Réparer</button>}
                  {l.text && <button className="btn sm" disabled={preroll} title="Tu entends d’abord la fin de la phrase d’avant, pour garder le même ton" onClick={() => void redoLine(i)}><RotateCcw size={13} /> Réenregistrer</button>}
                </span>
              </div>
            ))}
            <p className="help">{session.lines.some((l) => l.missed.length) ? 'Les mots surlignés n’ont pas été compris par la transcription : souvent là où la prononciation accroche. Réenregistre ces phrases si besoin.' : 'Toutes les phrases ont été bien comprises par la transcription.'}</p>
          </div>
        )}

        <div className="rec-bar">
          {phase === 'ready' && <button className="btn primary lg" onClick={() => void start()}><Mic size={17} /> Démarrer</button>}
          {phase === 'test' && <span className="rec-busy"><Loader2 size={16} className="spin" /> Lis ta première phrase à voix normale…</span>}
          {phase === 'rec' && <>
            <button className="btn lg rec-stop" onClick={() => void stop()}><Square size={15} fill="currentColor" /> Terminer</button>
            <button className="btn" onClick={retry} title="Touche R"><RotateCcw size={15} /> Reprendre la phrase</button>
            {redo == null && <button className="btn" onClick={next} title="Espace"><SkipForward size={15} /> Phrase suivante</button>}
          </>}
          {(phase === 'clean' || busy) && <span className="rec-busy"><Loader2 size={16} className="spin" /> {busy}</span>}
          {phase === 'review' && !busy && <>
            {weak.length > 0 && <button className="btn" disabled={preroll} title="Mots mal compris, alerte micro ou prise faible : enregistrées l’une après l’autre, la fin de la phrase d’avant jouée avant chacune" onClick={redoWeak}><RotateCcw size={15} /> Reprendre les {weak.length} phrase{weak.length > 1 ? 's' : ''} faible{weak.length > 1 ? 's' : ''}</button>}
            <button className="btn primary" onClick={() => void editNow()} disabled={!project.pages.length} title={project.pages.length ? '' : 'Importe d’abord tes planches'}><Clapperboard size={15} /> Monter maintenant sur ma voix</button>
            <button className="btn sm ghost" onClick={() => void keepAs('intro')}>Garder comme intro de série</button>
            <button className="btn sm ghost" onClick={() => void keepAs('outro')}>Garder comme conclusion</button>
            <button className="btn" onClick={() => setUI({ recordOpen: false })}>Terminer</button>
          </>}
          {phase !== 'review' && <div className="rec-meter" aria-label="Niveau du micro"><div style={{ width: `${level * 100}%` }} /></div>}
          {phase === 'rec' && <span className="rec-dot">REC</span>}
          {phase === 'rec' && alert && <span className="rec-alert" role="status">⚠ {LAV_TEXT[alert.kind]}</span>}
          {preroll && <span className="rec-busy"><Play size={14} /> Fin de la phrase d’avant… le micro s’ouvre juste après.</span>}
          {phase !== 'review' && <span className="mono">{fmt(elapsed)}</span>}
        </div>
        <div className="rec-foot">
          {phase !== 'review' && <>
            <label className="toggle-line"><input type="checkbox" checked={auto} onChange={(e) => setAuto(e.target.checked)} /> Avance seule après une pause</label>
            <label className="toggle-line">Taille <input type="range" min={22} max={56} value={size} onChange={(e) => setSize(+e.target.value)} /></label>
          </>}
          {phase === 'rec' && pace.state !== 'none' && <span className={`pace ${pace.state}`}>{pace.text}</span>}
          {phase === 'rec' && <span className="muted"><Scissors size={13} /> {stats.silences} blancs repérés · {stats.done}/{stats.sent} phrases transcrites</span>}
          {phase !== 'review' && <span className="muted">Phrase {Math.min(cur + 1, Math.max(1, lines.length))}/{Math.max(1, lines.length)} · Espace : suivante · R : reprendre</span>}
        </div>
      </div>
    </div>
  );
}

/** the mic used by every recording; the list fills with real names once the browser allowed the mic */
function MicPicker({ refreshKey }: { refreshKey: unknown }) {
  const [mics, setMics] = useState<MicInfo[]>([]);
  const [id, setId] = useState(micId());
  const [hidden, setHidden] = useState(false);
  useEffect(() => {
    const load = () => { void listMics().then(setMics); void micsHidden().then(setHidden); };
    load();
    navigator.mediaDevices?.addEventListener?.('devicechange', load);
    return () => navigator.mediaDevices?.removeEventListener?.('devicechange', load);
  }, [refreshKey]);
  const known = !id || mics.some((m) => m.id === id);
  return (
    <label className="mic-pick" title="Le micro utilisé pour enregistrer ta voix (retenu sur cet ordinateur)">
      <Mic size={14} />
      <select className="input sm" value={known ? id : ''} onChange={(e) => { setId(e.target.value); setMicId(e.target.value); lavCheck(mics.find((m) => m.id === e.target.value)?.label ?? ''); }} aria-label="Micro">
        <option value="">Micro par défaut du système</option>
        {mics.map((m) => <option key={m.id} value={m.id}>{m.label}</option>)}
      </select>
      {/* before the first permission the browser hides the mics: a DJI Mic or any USB mic only shows after it */}
      <button type="button" className="btn sm ghost" title="Autorise le micro une fois : tous tes micros apparaissent avec leur nom (DJI Mic, USB…)"
        onClick={() => void revealMics().then((l) => {
          if (!l.length) return;
          setMics(l); setHidden(false);
          const lav = l.find((m) => isLavalier(m.label));
          if (lav && !id) { setId(lav.id); setMicId(lav.id); lavCheck(lav.label); }
          toast(lav ? `${lav.label} trouvé et choisi.` : `${l.length} micro${l.length > 1 ? 's' : ''} trouvé${l.length > 1 ? 's' : ''}. Choisis le tien dans la liste.`);
        })}>{hidden ? 'Afficher mes micros' : 'Rafraîchir'}</button>
    </label>
  );
}
