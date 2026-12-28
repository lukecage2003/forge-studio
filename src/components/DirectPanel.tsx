import { pickFiles } from '../lib/util';
import { PAGE_ACCEPT } from '../engine/importers';
import { framingMode, withFramingMode, type FramingMode } from '../engine/pageMoves';
import { useMemo, useState, useSyncExternalStore } from 'react';
import { AudioLines, BookOpen, Check, Loader2, Mic, Wand2, AlertTriangle, FileText, Scissors, Play, X, ChevronDown, Clapperboard, Sparkles } from 'lucide-react';
import { buttonMenu } from '../lib/menu';
import { getState, setUI, update, useStore } from '../store';
import { toast } from './Toast';
import { onRawVoice, rawVoicePreview } from '../engine/audio';
import { play, seek, voiceAB } from '../engine/transport';
import { tightPoints, withTightening } from '../engine/tighten';
import { voiceCuts, voiceLevel, voicesMeasured } from '../engine/voiceClean';
import { isOpeningId, OPENING_IDS, OPENINGS, openingsFor } from '../engine/identity';
import { ANGLE_IDS, ANGLES, type AngleId } from '../engine/angle';
import { canStage, openedOn, STAGING_IDS, STAGINGS } from '../engine/staging';
import { canTake } from '../engine/cuts';
import { isSubjectId, SUBJECT_IDS, SUBJECTS, subjectOf } from '../engine/subject';
import { setEffects, setGrands, setMoments } from '../actions';
import { looksSimple } from '../engine/alternate';
import { noteAngle, rememberStaging, withAngle, withStagingChoice, withSubject, type StagingChoice } from '../lib/stagingChoice';
import type { Project } from '../types';

const heardOf = (p: Project) => (voicesMeasured(p) ? voiceCuts(p) : undefined);
import { canRestore, directEdit, directState, importAudioAuto, maybeDirect, onDirect, restoreCleaned, STEPS } from '../lib/direct';
import { importPages } from '../actions';
import { NeuralOrb } from './NeuralOrb';
import { claudeState, onClaude } from '../claude/link';
import { ASK_CLAUDE, copyAsk } from '../claude/ask';
import { installText, useInstall } from '../lib/autoInstall';

/**
 * The direct edit, in plain sight: the two things the user gives (their voice, their comics), what is still
 * missing, and the steps while Forge edits. Shown on the welcome screen and over the editor.
 */
export const chooseVoice = () => pickFiles('audio/*,.wav,.WAV,.mp3,.m4a', true, (f) => void importAudioAuto(f).then(maybeDirect));
export const choosePages = () => pickFiles(PAGE_ACCEPT, true, (f) => void importPages(f).then(maybeDirect));

function useDirect() { return useSyncExternalStore(onDirect, directState); }

/** the steps of a direct edit (running, done or failed) */
function DirectSteps() {
  const d = useDirect();
  if (!d.step && !d.error) return null;
  const at = STEPS.findIndex((s) => s.id === d.step);
  return (
    <div className="direct-work">
    {d.running && <NeuralOrb beat={`${d.step} ${d.detail}`} size={92} />}
    <div className="direct-steps" role="status">
      {STEPS.map((s, i) => (
        <div key={s.id} className={`ds ${i < at || d.step === 'fini' ? 'done' : i === at ? (d.error ? 'err' : 'now') : ''}`}>
          <span>{i < at || d.step === 'fini' ? <Check size={13} /> : i === at && d.running ? <Loader2 size={13} className="spin" /> : i === at && d.error ? <AlertTriangle size={13} /> : i + 1}</span>
          <b>{s.label}</b>{i === at && d.detail && <small>{d.detail}</small>}
          {i === at && d.waitPages && <button className="btn primary sm" onClick={choosePages}>Choisir mes planches</button>}
        </div>
      ))}
      {d.error && <p className="err">{d.error} <button className="btn sm" onClick={() => void directEdit()}>Réessayer</button></p>}
    </div>
    </div>
  );
}

/** over the editor: the steps while Forge edits, then the finishing touches. What is missing is the main button's job (lib/next). */
export function DirectPanel() {
  const d = useDirect();
  const hasVoice = useStore((s) => s.project.audio.some((a) => a.kind === 'voice') || !!s.project.aroll);
  const edited = useStore((s) => s.project.shots.some((x) => x.auto && x.match));
  const claude = useSyncExternalStore(onClaude, claudeState);
  const busy = claude.doing && <div className="direct-panel claude-line" role="status"><Sparkles size={14} /> Claude {claude.doing}…</div>;
  if (d.running || d.error) return <><div className="direct-panel"><DirectSteps /></div>{busy}</>;
  if (busy) return busy;
  if (d.forClaude && !edited && claude.link === 'on') return <div className="direct-panel claude-line" role="status"><Sparkles size={14} /> Tout est prêt. Écris à Claude : « {ASK_CLAUDE} » <button className="btn sm" onClick={() => void copyAsk()}>Copier</button></div>;
  return edited && hasVoice ? <Finishing /> : null;
}

/** the first screen: give your voice and your comics, Forge edits */
export function Welcome({ mark }: { mark: React.ReactNode }) {
  const hasVoice = useStore((s) => s.project.audio.some((a) => a.kind === 'voice'));
  const voiceName = useStore((s) => s.project.audio.find((a) => a.kind === 'voice')?.name.replace(/^Ma voix · /, ''));
  const voiceSec = useStore((s) => s.project.audio.filter((a) => a.kind === 'voice').reduce((n, a) => n + a.duration, 0));
  return (
    <div className="stage welcome">
      <div className="welcome-card">
        {mark}
        <h1>Ta voix + tes planches = ta vidéo.</h1>
        <p>Donne ta voix et tes comics : Forge écoute, choisit la bonne case pour chaque phrase, sous-titre avec tes mots et traite ta voix comme à la radio.</p>
        <div className="welcome-slots">
          <button className={`wslot ${hasVoice ? 'ok' : ''}`} onClick={chooseVoice}>
            <span className="wn">{hasVoice ? <Check size={18} /> : '1'}</span>
            <AudioLines size={26} />
            <b>Ta voix</b>
            <small>{hasVoice ? `${voiceName} · ${Math.round(voiceSec)} s` : 'Fichier du DJI Mic, du téléphone… (WAV, MP3, M4A)'}</small>
          </button>
          <button className="wslot" onClick={choosePages}>
            <span className="wn">2</span>
            <BookOpen size={26} />
            <b>Tes planches</b>
            <small>PDF, CBZ, CBR ou images · ou rien : celles de ton script de l’Encyclopédie</small>
          </button>
        </div>
        <ScriptBox compact />
        <div className="welcome-actions">
          <button className="btn ghost" onClick={() => setUI({ recordOpen: true })}><Mic size={15} /> Pas encore de voix ? M’enregistrer au prompteur</button>
          <button className="btn ghost" aria-haspopup="menu" onClick={(e) => buttonMenu(e, [
            { label: 'Mes projets', run: () => setUI({ projectsOpen: true }) },
            { label: 'Depuis l’Encyclopédie Comics', title: 'Le dernier script envoyé depuis son Studio vidéo, avec ses pages', run: () => void import('../lib/encyclopedie').then((m) => m.importFromEncyclopedie()) },
            { label: 'Rush face caméra', run: () => pickFiles('video/*', false, (f) => f[0] && void import('../rush').then((m) => m.importRush(f[0]))) },
          ])}>Autre départ <ChevronDown size={13} /></button>
        </div>
        <span className="muted">ou glisse les deux d’un coup n’importe où dans la fenêtre · le montage démarre dès que les deux sont là</span>
        <InstallLine />
        <DirectSteps />
      </div>
    </div>
  );
}

const nrm = (w: string) => w.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]/g, '');

/** your text, optional: the subtitles then take its exact words on your voice's timing (engine/align) */
function ScriptBox({ compact }: { compact?: boolean }) {
  const script = useStore((s) => s.project.script ?? '');
  const [open, setOpen] = useState(false);
  const [txt, setTxt] = useState('');
  if (!open) return script.trim()
    ? <button className="link-btn script-ok" onClick={() => { setTxt(script); setOpen(true); }}><Check size={13} /> Sous-titres sur ton texte ({script.trim().split(/\s+/).length} mots) · modifier</button>
    : <button className={compact ? 'link-btn' : 'btn sm'} onClick={() => { setTxt(''); setOpen(true); }}><FileText size={13} /> {compact ? 'Ajouter ton texte (facultatif) : sous-titres exacts, sans faute d’écoute' : 'Coller mon texte'}</button>;
  const apply = async () => {
    const before = getState().project.subtitles.flatMap((x) => x.words.map((w) => nrm(w.w)));
    const { narration } = await import('../engine/narration');
    const oldS = narration(getState().project).sentences.map((x) => x.text);
    update((p) => {
      const x = { ...p, script: txt.trim() };
      // the sentences shown with each picture (review list, « Correction express ») read your text too
      const newS = narration(x).sentences.map((y) => y.text);
      if (newS.length !== oldS.length) return x;
      const map = new Map(oldS.map((o, i) => [o, newS[i]]));
      return { ...x, shots: x.shots.map((sh) => (sh.match && map.has(sh.match.sentence) ? { ...sh, match: { ...sh.match, sentence: map.get(sh.match.sentence)! } } : sh)) };
    });
    let fixed = 0;
    if (getState().project.subtitles.length) {
      const { rebuildSubtitles } = await import('../rush');
      rebuildSubtitles({ voice: true });
      const after = getState().project.subtitles.flatMap((x) => x.words.map((w) => nrm(w.w)));
      const pool = new Map<string, number>(); before.forEach((w) => pool.set(w, (pool.get(w) ?? 0) + 1));
      for (const w of after) { const n = pool.get(w) ?? 0; if (n > 0) pool.set(w, n - 1); else fixed++; }
    }
    setOpen(false);
    toast(getState().project.subtitles.length
      ? `Sous-titres recalés sur ton texte : ${fixed} mot${fixed > 1 ? 's' : ''} corrigé${fixed > 1 ? 's' : ''} (Ctrl+Z pour revenir).`
      : 'Ton texte est gardé : les sous-titres prendront ses mots exacts.');
  };
  return (
    <div className="script-box">
      <textarea autoFocus value={txt} onChange={(e) => setTxt(e.target.value)} rows={compact ? 4 : 5} placeholder="Colle ici le texte que tu as lu. Les sous-titres prendront tes mots exacts (noms, orthographe), calés sur ta voix. Ce que tu as improvisé reste sous-titré." />
      <div className="row"><button className="btn primary sm" disabled={!txt.trim()} onClick={() => void apply()}>Utiliser mon texte</button><button className="btn sm ghost" onClick={() => setOpen(false)}>Annuler</button></div>
    </div>
  );
}

/** after the edit: your text, the blanks, and your voice before / after, in one line */
function Finishing() {
  const d = useDirect();
  useStore((s) => s.past.length);
  const pid = useStore((s) => s.project.id);
  const project = useStore((s) => s.project);
  const raw = useSyncExternalStore(onRawVoice, rawVoicePreview);
  const [closed, setClosed] = useState<string | null>(null);
  const [tight, setTight] = useState(false);
  const [style, setStyle] = useState(false);
  const [off, setOff] = useState<Set<number>>(new Set());
  const hidden = closed === pid || !!project.aroll;
  // every hook runs before the early return: closing the bar must not change their number (React error #300)
  const pts = useMemo(() => (hidden ? [] : tightPoints(project, heardOf(project), voiceLevel(project))), [project, hidden]);
  const openings = useMemo(() => (hidden || !style || !project.staging ? [] : openingsFor(project)), [project, hidden, style]);
  if (hidden) return null;
  const kept = pts.filter((_, i) => !off.has(i));
  const gain = kept.reduce((n, q) => n + q.d, 0);
  const listen = (t: number) => { seek(Math.max(0, t - 1.6)); if (!getState().ui.playing) play(); };
  return (
    <div className="direct-panel finishing">
      <div className="fin-row">
        <b>Finitions</b>
        {d.cleaned && <span className="cleaned"><Check size={13} /> Voix nettoyée : {[d.cleaned.reps ? `${d.cleaned.reps} répétition${d.cleaned.reps > 1 ? 's' : ''}` : '', d.cleaned.hes ? `${d.cleaned.hes} hésitation${d.cleaned.hes > 1 ? 's' : ''}` : '', d.cleaned.blanks ? `${d.cleaned.blanks} blanc${d.cleaned.blanks > 1 ? 's' : ''}` : ''].filter(Boolean).join(', ')} retirés (−{d.cleaned.seconds.toFixed(1)} s)
          {canRestore() && <button className="link-btn" onClick={() => void restoreCleaned().then((ok) => toast(ok ? 'Ta voix est remise telle qu’enregistrée (répétitions et blancs compris).' : 'Impossible : tu as modifié le montage depuis (Ctrl+Z plusieurs fois).'))}>Remettre</button>}</span>}
        <ScriptBox />
        {pts.length > 0 && <button className="btn sm" onClick={() => setTight((v) => !v)}><Scissors size={13} /> Resserrer {pts.length} passage{pts.length > 1 ? 's' : ''} (−{pts.reduce((n, q) => n + q.d, 0).toFixed(1)} s)</button>}
        <button className="btn sm" aria-expanded={style} onClick={() => setStyle((v) => !v)} title="Mise en scène et cadrage"><Wand2 size={13} /> Style</button>
        {project.staging && canTake(project) && <button className="btn sm" onClick={() => setUI({ takesOpen: true })} title="Le même récit monté de trois façons : garde le meilleur passage de chacune"><Clapperboard size={13} /> Trois versions</button>}
        {style && project.staging && <label className="alone" title={SUBJECTS[subjectOf(project)].hint}>Sujet <select value={project.subject ?? ''} onChange={(e) => {
          const s = isSubjectId(e.target.value) ? e.target.value : undefined;
          update((p) => withSubject(p, s)); const now = getState().project; noteAngle(now);
          toast(`Montage adapté : ${SUBJECTS[subjectOf(now)].label.toLowerCase()} (Ctrl+Z pour revenir).`);
        }}>
          <option value="">Reconnu : {SUBJECTS[subjectOf({ ...project, subject: undefined })].label}</option>
          {SUBJECT_IDS.map((s) => <option key={s} value={s} title={SUBJECTS[s].hint}>{SUBJECTS[s].label}</option>)}
        </select></label>}
        {style && <label className="alone" title="La façon de mettre chaque idée à l’écran. Tes plans modifiés à la main ne bougent pas.">Mise en scène <select value={project.staging ?? 'classique'} onChange={(e) => {
          const v = e.target.value as StagingChoice;
          rememberStaging(v);
          update((p) => withStagingChoice(p, v));
          const now = getState().project;
          if (v !== 'classique' && now.staging !== v) { toast('Ce montage garde sa propre mise en scène (face caméra ou montage décidé dans l’Encyclopédie).'); return; }
          toast(v === 'classique' ? 'Mise en scène classique (Ctrl+Z pour revenir).' : `Mise en scène « ${STAGINGS[v].label} » : ${now.shots.length} plans (Ctrl+Z pour revenir).`);
        }}>
          {STAGING_IDS.filter((v) => v === 'cases' || v === project.staging || canStage(project)).map((v) => <option key={v} value={v} title={STAGINGS[v].hint}>{STAGINGS[v].label}</option>)}
          <option value="classique">Classique</option>
        </select></label>}
        {style && project.staging === 'cases' && <label className="alone" title="Simple : une case encadrée, une case en plein écran, des grands moments, et des cases qui prennent vie. C’est le choix de Forge pour raconter une histoire.">Effets <select value={looksSimple(project) ? 'simple' : 'riches'} onChange={(e) => void setEffects(e.target.value as 'simple' | 'riches')}>
          <option value="simple">Simple : encadré et plein écran</option><option value="riches">Tous les effets</option>
        </select></label>}
        {style && project.staging === 'cases' && looksSimple(project) && <label className="alone" title="Sur les mots forts, la case s’ouvre en plein écran et le dessin bouge. Entre deux, des cases prennent vie : cheveux, cape, regard. « Avec lumière » ajoute des éclats, des rayons et des étincelles. Clic droit sur une case > Moment fort pour en poser un toi-même.">Grands moments <select value={project.grands ? (project.grandLight ? 'lumiere' : 'oui') : 'non'} onChange={(e) => void setGrands(e.target.value !== 'non', e.target.value === 'lumiere')}>
          <option value="oui">Oui (conseillé)</option><option value="lumiere">Avec lumière</option><option value="non">Aucun</option>
        </select></label>}
        {style && project.staging === 'cases' && !looksSimple(project) && <label className="alone" title="Le héros qui sort de sa case, la case qui vole en éclats… Forge les garde pour les grands instants. Clic droit sur une case pour en choisir un toi-même.">Moments forts <select value={project.moments ?? 1} onChange={(e) => void setMoments(+e.target.value as 0 | 1 | 2)}>
          <option value={0}>Aucun</option><option value={1}>Rares (conseillé)</option><option value={2}>Plus souvent</option>
        </select></label>}
        {style && project.staging && <button className="btn sm ghost" onClick={() => setUI({ sceneOpen: true })} title="Dis en français ce que tu veux voir et entendre à chaque moment">Écrire la mise en scène</button>}
        {style && project.staging && <label className="alone" title="Ce qui distingue cette vidéo des autres. Choisi selon l’histoire, jamais le même que la vidéo d’avant.">Parti pris <select value={project.angle ?? ''} onChange={(e) => {
          const a = (e.target.value || undefined) as AngleId | undefined;
          update((p) => withAngle(p, a));
          const now = getState().project; noteAngle(now);
          toast(a ? `Parti pris « ${ANGLES[a].label} » : ${ANGLES[a].hint} (Ctrl+Z pour revenir).` : 'Sans parti pris (Ctrl+Z pour revenir).');
        }}>
          {ANGLE_IDS.map((a) => <option key={a} value={a} title={ANGLES[a].hint}>{ANGLES[a].label}</option>)}
          <option value="">Aucun</option>
        </select></label>}
        {style && project.staging && <label className="alone" title="Ce qu’on voit dans la première seconde. Un récit s’ouvre sur la plus grande planche du numéro ; sinon Forge évite les ouvertures de tes deux dernières vidéos.">Ouverture <select value={project.opening ?? 'direct'} onChange={(e) => {
          const o = e.target.value; if (!isOpeningId(o)) return;
          update((p) => openedOn(p, o)); toast(`Ouverture « ${OPENINGS[o].label} » : ${OPENINGS[o].hint} (Ctrl+Z pour revenir).`);
        }}>
          {OPENING_IDS.map((o) => <option key={o} value={o} title={OPENINGS[o].hint} disabled={!openings.includes(o)}>{OPENINGS[o].label}</option>)}
        </select></label>}
        {style && !project.staging && <label className="alone" title="Selon l’histoire : la case seule, et la caméra qui voyage dans la page quand le récit s’y prête">Cadrage <select value={framingMode(project)} onChange={(e) => { const m = e.target.value as FramingMode; update((p) => withFramingMode(p, m)); }}>
          <option value="story">Selon l’histoire</option><option value="alone">Case seule</option><option value="page">Dans la page</option>
        </select></label>}
        <span className="ab" role="group" aria-label="Ta voix avant ou après le traitement">
          <span>Ta voix :</span>
          <button className={raw ? 'on' : ''} onClick={() => voiceAB(true)} title="Ta voix telle qu’enregistrée (dans l’aperçu seulement)">Avant</button>
          <button className={!raw ? 'on' : ''} onClick={() => voiceAB(false)} title="Ta voix traitée : c’est elle qui part à l’export">Après</button>
          {!project.audio.length ? null : <button className="ic" title="Écouter" onClick={() => { if (!getState().ui.playing) play(); }}><Play size={12} /></button>}
        </span>
        <button className="ic close" title="Fermer" onClick={() => { voiceAB(false); setClosed(pid); }}><X size={14} /></button>
      </div>
      {tight && pts.length > 0 && (
        <div className="tight-list">
          {pts.map((q, i) => (
            <label key={q.t} className={off.has(i) ? 'off' : ''}>
              <input type="checkbox" checked={!off.has(i)} onChange={() => setOff((o) => { const n = new Set(o); if (n.has(i)) n.delete(i); else n.add(i); return n; })} />
              <span className="tq">… {q.before} <em>⟨−{q.d.toFixed(1)} s⟩</em> {q.after} …</span>
              <small>{q.why}</small>
              <button className="ic" title="Écouter ce passage" onClick={(e) => { e.preventDefault(); listen(q.t); }}><Play size={12} /></button>
            </label>
          ))}
          <div className="row">
            <button className="btn primary sm" disabled={!kept.length} onClick={() => { update((p) => withTightening(p, tightPoints(p, heardOf(p), voiceLevel(p)).filter((_, i) => !off.has(i))), 'tighten'); toast(`${kept.length} passage${kept.length > 1 ? 's' : ''} resserré${kept.length > 1 ? 's' : ''} : vidéo plus courte de ${gain.toFixed(1)} s. Aucun mot coupé · Ctrl+Z pour annuler.`); setTight(false); setOff(new Set()); }}>Resserrer ({kept.length}) · −{gain.toFixed(1)} s</button>
            <small className="muted">Aucun mot gardé n’est coupé : une répétition perd sa première prise, chaque blanc garde un temps (une respiration, un battement entre deux phrases). La musique ne bouge pas.</small>
          </div>
        </div>
      )}
    </div>
  );
}

/** the tools being installed, said where the user lands; nothing once they are there */
function InstallLine() {
  const it = useInstall();
  if (!['installing', 'waiting', 'full', 'private', 'metered', 'offline', 'failed'].includes(it.state)) return null;
  return <p className="muted" role="status">{installText(it)}</p>;
}
