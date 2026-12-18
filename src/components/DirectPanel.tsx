import { useSyncExternalStore } from 'react';
import { AudioLines, BookOpen, Check, Loader2, Mic, Wand2, AlertTriangle } from 'lucide-react';
import { setUI, useStore } from '../store';
import { directEdit, directState, importAudioAuto, maybeDirect, onDirect, STEPS } from '../lib/direct';
import { importPages } from '../actions';

/**
 * The direct edit, in plain sight: the two things the user gives (their voice, their comics), what is still
 * missing, and the steps while Forge edits. Shown on the welcome screen and over the editor.
 */
export const pickFiles = (accept: string, multiple: boolean, fn: (f: File[]) => void) => {
  const i = document.createElement('input');
  i.type = 'file'; i.accept = accept; i.multiple = multiple;
  i.onchange = () => fn([...(i.files ?? [])]);
  i.click();
};
export const chooseVoice = () => pickFiles('audio/*,.wav,.WAV,.mp3,.m4a', true, (f) => void importAudioAuto(f).then(maybeDirect));
export const choosePages = () => pickFiles('image/*,.pdf,.cbz,.zip,application/pdf', true, (f) => void importPages(f).then(maybeDirect));

function useDirect() { return useSyncExternalStore(onDirect, directState); }

/** the steps of a direct edit (running, done or failed) */
export function DirectSteps() {
  const d = useDirect();
  if (!d.step && !d.error) return null;
  const at = STEPS.findIndex((s) => s.id === d.step);
  return (
    <div className="direct-steps" role="status">
      {STEPS.map((s, i) => (
        <div key={s.id} className={`ds ${i < at || d.step === 'fini' ? 'done' : i === at ? (d.error ? 'err' : 'now') : ''}`}>
          <span>{i < at || d.step === 'fini' ? <Check size={13} /> : i === at && d.running ? <Loader2 size={13} className="spin" /> : i === at && d.error ? <AlertTriangle size={13} /> : i + 1}</span>
          <b>{s.label}</b>{i === at && d.detail && <small>{d.detail}</small>}
        </div>
      ))}
      {d.error && <p className="err">{d.error} <button className="btn sm" onClick={() => void directEdit()}>Réessayer</button></p>}
    </div>
  );
}

/** over the editor: what is missing for the direct edit, or its steps */
export function DirectPanel() {
  const d = useDirect();
  const hasVoice = useStore((s) => s.project.audio.some((a) => a.kind === 'voice') || !!s.project.aroll);
  const hasPages = useStore((s) => s.project.pages.some((pg) => !pg.skip));
  const edited = useStore((s) => s.project.shots.some((x) => x.auto && x.match));
  const show = d.running || !!d.error || (!edited && hasPages !== hasVoice) || (!edited && hasPages && hasVoice);
  if (!show || (!hasPages && !hasVoice)) return null;
  return (
    <div className="direct-panel">
      {d.running || d.error ? <DirectSteps /> : !hasVoice ? (
        <div className="dp-ask"><AudioLines size={18} /><span><b>Il manque ta voix.</b> Dépose ton fichier (DJI, téléphone…) ou enregistre-toi : le montage se fait tout seul.</span>
          <button className="btn primary sm" onClick={chooseVoice}>Choisir ma voix</button>
          <button className="btn sm" onClick={() => setUI({ recordOpen: true })}><Mic size={13} /> M’enregistrer</button></div>
      ) : !hasPages ? (
        <div className="dp-ask"><BookOpen size={18} /><span><b>Il manque tes planches.</b> Dépose ton PDF, CBZ ou tes images : le montage se fait tout seul.</span>
          <button className="btn primary sm" onClick={choosePages}>Choisir mes planches</button></div>
      ) : (
        <div className="dp-ask"><Wand2 size={18} /><span><b>Ta voix et tes planches sont là.</b></span>
          <button className="btn primary sm" onClick={() => void directEdit()}>Faire le montage</button></div>
      )}
    </div>
  );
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
            <small>PDF, CBZ ou images</small>
          </button>
        </div>
        <div className="welcome-actions">
          <button className="btn ghost" onClick={() => setUI({ recordOpen: true })}><Mic size={15} /> Pas encore de voix ? M’enregistrer au prompteur</button>
        </div>
        <span className="muted">ou glisse les deux d’un coup n’importe où dans la fenêtre · le montage démarre dès que les deux sont là</span>
        <DirectSteps />
      </div>
    </div>
  );
}
