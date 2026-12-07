import { useEffect, useRef, useState } from 'react';
import { Mic, Square, RotateCcw, SkipForward, X, Loader2, Scissors } from 'lucide-react';
import { getState, setUI, update, useStore } from '../store';
import { toast } from './Toast';
import { sentencesOf, retryCuts, keptSegments, clipsFromTake, cutSummary, shouldAdvance, type Mark } from '../engine/takes';
import { langOf } from '../engine/lang';
import { uid } from '../lib/util';
import type { Word } from '../types';

/**
 * VOICE-OVER STUDIO — the voice recorded in Forge with a prompter. The script scrolls
 * sentence by sentence (on by itself after a real pause, or Space), « Reprendre » marks a
 * failed take; while the speaker reads, each finished sentence is already transcribed in
 * the background. On stop, silences, « uh / um », held sounds and retakes are cut and the
 * clean voice is laid on the voice track, in pieces of the one untouched recording.
 */
type Phase = 'ready' | 'rec' | 'clean';

export function RecordModal() {
  const projectScript = useStore((s) => s.project.script ?? '');
  const [script, setScript] = useState(projectScript);
  const lines = sentencesOf(script);
  const [cur, setCur] = useState(0);
  const [phase, setPhase] = useState<Phase>('ready');
  const [auto, setAuto] = useState(true);
  const [size, setSize] = useState(34);
  const [level, setLevel] = useState(0);
  const [elapsed, setElapsed] = useState(0);
  const [stats, setStats] = useState({ silences: 0, done: 0, sent: 0 });
  const [busy, setBusy] = useState('');
  const close = () => { if (phase === 'ready') setUI({ recordOpen: false }); };

  // live state (refs: the audio callback runs outside React)
  const R = useRef<{
    ctx?: AudioContext; stream?: MediaStream; proc?: ScriptProcessorNode; sr: number; chunks: Float32Array[]; n: number;
    floor: number; spoken: number; silent: number; silences: number; marks: Mark[]; cur: number; auto: boolean; lines: string[];
    chain: Promise<void>; words: Word[]; done: number; sent: number; segStart: number;
  }>({ sr: 48000, chunks: [], n: 0, floor: -60, spoken: 0, silent: 0, silences: 0, marks: [], cur: 0, auto: true, lines: [], chain: Promise.resolve(), words: [], done: 0, sent: 0, segStart: 0 });
  R.current.auto = auto; R.current.lines = lines;

  /** samples [a, b) of the recording, at 16 kHz mono for the transcription */
  const slice16 = async (a: number, b: number) => {
    const r = R.current, len = Math.max(1, b - a), out = new Float32Array(len);
    let pos = 0, k = 0;
    for (const c of r.chunks) { const s = Math.max(0, a - pos), e = Math.min(c.length, b - pos); if (e > s) { out.set(c.subarray(s, e), k); k += e - s; } pos += c.length; if (pos >= b) break; }
    const off = new OfflineAudioContext(1, Math.ceil((len * 16000) / r.sr), 16000);
    const buf = off.createBuffer(1, len, r.sr); buf.copyToChannel(out, 0);
    const src = off.createBufferSource(); src.buffer = buf; src.connect(off.destination); src.start();
    return (await off.startRendering()).getChannelData(0);
  };
  /** a finished sentence goes to the transcription while the speaker carries on */
  const transcribeLater = (a: number, b: number) => {
    const r = R.current;
    if (b - a < r.sr * 0.3) return;
    r.sent++; setStats((x) => ({ ...x, sent: r.sent }));
    r.chain = r.chain.then(async () => {
      try {
        const pcm = await slice16(a, b);
        const lang = langOf(getState().project);
        const { aiTranscribe } = await import('../ai/tasks');
        const { whisperTranscribe } = await import('../engine/whisper');
        const { words } = await aiTranscribe(pcm, lang, () => whisperTranscribe(pcm, 'base', lang, () => {}));
        const t0 = a / r.sr;
        r.words.push(...words.map((w) => ({ ...w, s: w.s + t0, e: w.e + t0 })));
      } catch { /* this sentence stays without words: the acoustic cuts still apply */ }
      r.done++; setStats((x) => ({ ...x, done: r.done }));
    });
  };
  const next = () => {
    const r = R.current, t = r.n / r.sr;
    transcribeLater(r.segStart, r.n);
    r.segStart = r.n;
    const i = Math.min(r.lines.length - 1, r.cur + 1);
    if (i !== r.cur) { r.cur = i; setCur(i); }
    r.marks.push({ t, i: r.cur, kind: 'start' });
    r.spoken = 0; r.silent = 0;
  };
  const retry = () => {
    const r = R.current;
    // nothing said yet of the sentence shown: the prompter moved on too early, the failed take is the one before
    // (a « uh » or a breath is not the sentence: under 40 % of its expected length, it was not started)
    const expected = Math.max(0.8, (r.lines[r.cur] ?? '').split(/\s+/).length * 0.3);
    const back = r.spoken < expected * 0.4 && r.cur > 0;
    const i = back ? r.cur - 1 : r.cur;
    r.marks.push({ t: r.n / r.sr, i, kind: 'retry' });
    if (back) { r.cur = i; setCur(i); }
    r.segStart = r.n; r.spoken = 0; r.silent = 0;
    toast(`Phrase ${i + 1} reprise : la prise ratée sera coupée, relis-la.`);
  };

  const start = async () => {
    try {
      // the raw voice: Forge cleans it itself (the browser's processing smears consonants)
      const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false, channelCount: 1 } });
      const ctx = new AudioContext();
      const src = ctx.createMediaStreamSource(stream);
      const proc = ctx.createScriptProcessor(2048, 1, 1);
      const r = R.current;
      Object.assign(r, { ctx, stream, proc, sr: ctx.sampleRate, chunks: [], n: 0, floor: -60, spoken: 0, silent: 0, silences: 0, marks: [{ t: 0, i: 0, kind: 'start' }], cur: 0, chain: Promise.resolve(), words: [], done: 0, sent: 0, segStart: 0 });
      setCur(0); setStats({ silences: 0, done: 0, sent: 0 });
      proc.onaudioprocess = (ev) => {
        const x = ev.inputBuffer.getChannelData(0);
        r.chunks.push(new Float32Array(x)); r.n += x.length;
        let s = 0; for (let i = 0; i < x.length; i++) s += x[i] * x[i];
        const db = 10 * Math.log10(s / x.length + 1e-12), dt = x.length / r.sr;
        // the room's noise floor, followed slowly; voice = well above it
        r.floor = db < r.floor + 3 ? r.floor * 0.95 + db * 0.05 : r.floor + 0.02;
        const voice = db > r.floor + 12 && db > -52;
        if (voice) { r.spoken += dt; if (r.silent > 0.6) { r.silences++; setStats((v) => ({ ...v, silences: r.silences })); } r.silent = 0; } else r.silent += dt;
        setLevel(Math.max(0, Math.min(1, (db + 60) / 50)));
        if (r.auto && r.cur < r.lines.length - 1 && shouldAdvance(r.spoken, r.silent, r.lines[r.cur] ?? '')) next();
      };
      src.connect(proc); proc.connect(ctx.destination);
      setPhase('rec');
      const t0 = performance.now();
      const iv = setInterval(() => { if (!R.current.proc) clearInterval(iv); else setElapsed((performance.now() - t0) / 1000); }, 250);
    } catch {
      toast('Micro inaccessible : autorise-le dans ton navigateur.', 'error');
    }
  };

  const stop = async () => {
    const r = R.current;
    if (!r.proc) return;
    r.proc.disconnect(); r.proc.onaudioprocess = null; r.stream?.getTracks().forEach((t) => t.stop()); void r.ctx?.close();
    r.proc = undefined;
    transcribeLater(r.segStart, r.n);
    // development builds: the marks, for the end-to-end test
    if (import.meta.env.DEV) (globalThis as unknown as { __forgeRec: unknown }).__forgeRec = { marks: r.marks, sr: r.sr, n: r.n };
    setPhase('clean');
    try {
      // the one recording, lossless, kept as it is
      const pcm = new Float32Array(r.n); let k = 0; for (const c of r.chunks) { pcm.set(c, k); k += c.length; }
      const { wav } = await import('../ai/providers/http');
      const { importAudio } = await import('../engine/media');
      setBusy('Enregistrement de la prise…');
      const { id, buffer } = await importAudio(wav(pcm, r.sr));
      setBusy(`Transcription des dernières phrases (${r.done}/${r.sent})…`);
      await r.chain;
      setBusy('Découpe des silences, « uh », sons tenus et reprises…');
      const { toMono16k, analyse, proposeCuts, defaultRoughCut } = await import('../engine/speech');
      const { comicNames, correctNames } = await import('../engine/lexicon');
      const words = correctNames([...r.words].sort((a, b) => a.s - b.s), comicNames(getState().project)).words;
      const an = analyse(await toMono16k(buffer));
      const cuts = [...proposeCuts(an, words, defaultRoughCut()), ...retryCuts(r.marks)];
      const segs = keptSegments(cuts, buffer.duration);
      const p = getState().project;
      const after = p.audio.filter((c) => c.kind === 'voice').reduce((m, c) => Math.max(m, c.start + c.duration), -1);
      const at = after >= 0 ? after : getState().ui.playhead;
      const name = `Voix ${new Date().toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}`;
      const clips = clipsFromTake(id, name, segs, at, buffer.duration, words, () => uid('a_'));
      const { narrationWords } = await import('../engine/narration');
      const { buildSubtitles } = await import('../engine/auto');
      update((x) => {
        const withVoice = { ...x, script: x.script?.trim() ? x.script : script, audio: [...x.audio, ...clips] };
        // subtitles from the script laid on the voice (exact words), unless the user already has some
        return x.subtitles.length ? withVoice : { ...withVoice, subtitles: buildSubtitles(narrationWords(withVoice), x.subtitleStyle.maxWords || 3) };
      });
      const s = cutSummary(cuts);
      toast(`Voix posée : ${clips.length} morceau(x) · ${s.silence} blancs, ${s.filler} « uh/um », ${s.hesitation} sons tenus, ${s.retake} reprises coupés (${s.seconds.toFixed(1)} s). L’original est intact ; tout s’annule avec Ctrl+Z.`);
      setUI({ recordOpen: false });
    } catch (e) {
      toast('Voix off : ' + (e as Error).message, 'error');
      setPhase('ready');
    } finally { setBusy(''); }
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
  return (
    <div className="modal-back" onMouseDown={(e) => e.target === e.currentTarget && close()}>
      <div className="modal rec-modal" role="dialog" aria-label="Studio voix off">
        <header className="modal-head">
          <div className="modal-title">
            <span className="modal-ico"><Mic size={18} /></span>
            <div><h2>Studio voix off</h2><p>Lis ton script au prompteur ; Forge coupe les blancs, les « uh/um » et les reprises pendant que tu parles.</p></div>
          </div>
          <button className="icon-btn ghost" onClick={close} disabled={phase !== 'ready'} aria-label="Fermer"><X size={18} /></button>
        </header>

        {phase === 'ready' && !projectScript.trim() && (
          <textarea className="input rec-script" placeholder="Colle ici ton script (une phrase après l’autre)…" value={script} onChange={(e) => setScript(e.target.value)} />
        )}

        <div className="prompter" style={{ fontSize: size }}>
          {lines.length ? lines.map((l, i) => (
            <p key={i} className={i === cur ? 'now' : i < cur ? 'past' : 'next'} ref={(el) => { if (i === cur && el) el.scrollIntoView({ block: 'center', behavior: 'smooth' }); }}>{l}</p>
          )) : <p className="next">Pas de script : enregistrement libre, Forge nettoie quand même la prise.</p>}
        </div>

        <div className="rec-bar">
          {phase === 'ready' && <button className="btn primary lg" onClick={() => void start()}><Mic size={17} /> Démarrer</button>}
          {phase === 'rec' && <>
            <button className="btn lg rec-stop" onClick={() => void stop()}><Square size={15} fill="currentColor" /> Terminer</button>
            <button className="btn" onClick={retry} title="Touche R"><RotateCcw size={15} /> Reprendre la phrase</button>
            <button className="btn" onClick={next} title="Espace"><SkipForward size={15} /> Phrase suivante</button>
          </>}
          {phase === 'clean' && <span className="rec-busy"><Loader2 size={16} className="spin" /> {busy}</span>}
          <div className="rec-meter" aria-label="Niveau du micro"><div style={{ width: `${level * 100}%` }} /></div>
          {phase === 'rec' && <span className="rec-dot">REC</span>}
          <span className="mono">{fmt(elapsed)}</span>
        </div>
        <div className="rec-foot">
          <label className="toggle-line"><input type="checkbox" checked={auto} onChange={(e) => setAuto(e.target.checked)} /> Avance seule après une pause</label>
          <label className="toggle-line">Taille <input type="range" min={22} max={56} value={size} onChange={(e) => setSize(+e.target.value)} /></label>
          {phase !== 'ready' && <span className="muted"><Scissors size={13} /> {stats.silences} blancs repérés · {stats.done}/{stats.sent} phrases transcrites</span>}
          <span className="muted">Phrase {Math.min(cur + 1, Math.max(1, lines.length))}/{Math.max(1, lines.length)} · Espace : suivante · R : reprendre</span>
        </div>
      </div>
    </div>
  );
}
