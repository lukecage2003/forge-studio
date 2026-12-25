import { useRef } from 'react';
import { AudioLines, BookOpen, ChevronDown, Download, ListTodo, Loader2, Redo2, Undo2, Wand2 } from 'lucide-react';
import { Wordmark } from '../brand/Logo';
import { FORMATS, type Format } from '../types';
import { getState, loadProject, newProject, redo, setUI, undo, update, useHistory, useStore } from '../store';
import { download } from '../lib/util';
import { buttonMenu } from '../lib/menu';
import { downloadPcApp } from '../lib/commands';
import { inPcApp } from '../lib/pcApp';
import { toast } from './Toast';
import { lazy, Suspense, useSyncExternalStore } from 'react';
import { PAGE_ACCEPT } from '../engine/importers';
import { importPages } from '../actions';
import { StepBar } from './StepBar';
import { nextAction, type NextId } from '../lib/next';
import { choosePages, chooseVoice } from './DirectPanel';
import { directEdit, directState, onDirect } from '../lib/direct';
import { withFormat } from '../engine/staging';
/** only while tasks are running; the queue is otherwise in the « Fichier » menu */
const TaskButton = lazy(() => import('./TasksPanel').then((m) => ({ default: () => {
  const n = m.useActiveTasks();
  return n ? <button className="icon-btn badge-host" title="File de tâches : progression, pause, relance" aria-label="File de tâches" onClick={() => setUI({ tasksOpen: !getState().ui.tasksOpen })}><ListTodo size={17} /><span className="task-badge">{n}</span></button> : null;
} })));

const NEXT: Record<NextId, { icon: typeof Wand2; run: () => void }> = {
  voice: { icon: AudioLines, run: chooseVoice },
  pages: { icon: BookOpen, run: choosePages },
  edit: { icon: Wand2, run: () => void directEdit() },
  export: { icon: Download, run: () => setUI({ exportOpen: true }) },
};
/** the only orange button: what comes next. Its arrow opens every step, in order, so none is ever out of reach. */
function NextButton() {
  const next = useStore((s) => nextAction(s.project)?.id), label = useStore((s) => nextAction(s.project)?.label), why = useStore((s) => nextAction(s.project)?.why);
  const running = useSyncExternalStore(onDirect, directState).running;
  if (!next) return null;
  const { icon: Icon, run } = NEXT[next];
  return (
    <span className="next-btn">
      <button className="btn primary" disabled={running} title={why} onClick={run}>{running ? <Loader2 size={16} className="spin" /> : <Icon size={16} />} {running ? 'Montage en cours…' : label}</button>
      <button className="btn primary next-more" title="Les autres étapes" aria-label="Les autres étapes" aria-haspopup="menu" onClick={(e) => buttonMenu(e, [
        { label: 'Ajouter ma voix', run: chooseVoice },
        { label: 'M’enregistrer au prompteur', run: () => setUI({ recordOpen: true }) },
        { label: 'Ajouter mes planches', run: choosePages },
        '-',
        { label: 'Montage auto, avec réglages', keys: 'A', title: 'Rythme, style, musique : tu choisis avant de lancer', run: () => setUI({ autoOpen: true }) },
        '-',
        { label: 'Prêt à publier', title: 'Contrôle, export TikTok + Reels, accroches, deux parties, autre langue', run: () => setUI({ publishOpen: true }) },
        { label: 'Exporter la vidéo', run: () => setUI({ exportOpen: true }) },
      ])}><ChevronDown size={14} /></button>
    </span>
  );
}

export function TopBar() {
  const name = useStore((s) => s.project.name);
  const format = useStore((s) => s.project.format);
  const hasFilm = useStore((s) => s.project.shots.length > 0 || !!s.project.aroll);
  const saved = useStore((s) => s.ui.saved);
  const { canUndo, canRedo } = useHistory();
  const openRef = useRef<HTMLInputElement>(null);

  const saveFile = async () => {
    const p = getState().project;
    const { exportForge } = await import('../lib/studio');
    const { blob, versions } = await exportForge();
    download(blob, `${p.name || 'projet'}.forge`);
    toast(`Projet enregistré sur ton ordinateur${versions ? ` avec ${versions} version${versions > 1 ? 's' : ''}` : ''}`);
  };
  const openFile = async (f?: File) => { if (f) await (await import('../lib/incoming')).openProjectFile(f); };
  const where = useStore((s) => s.ui.where);
  const whereName = useStore((s) => s.ui.whereName);
  const fresh = async () => {
    // with a project workspace the current project is saved first, nothing to confirm
    const S = await import('../lib/studio');
    if (S.workspace()) { await S.createProject('Nouveau projet'); toast('Nouveau projet créé (le précédent est dans Projets)'); return; }
    if (getState().project.shots.length && !confirm('Créer un nouveau projet ? Pense à enregistrer le projet actuel (.forge).')) return;
    loadProject(newProject());
  };
  const reconnect = async () => {
    const S = await import('../lib/studio');
    toast((await S.reconnectFolder()) ? 'Dossier de projets reconnecté' : 'Accès au dossier refusé', 'info');
  };
  const savedTitle = saved !== 'saved' ? 'Sauvegarde…' : where === 'folder' ? `Enregistré dans le dossier « ${whereName} »` : where === 'reconnect' ? 'Gardé dans le navigateur : dossier à reconnecter' : where === 'browser' ? 'Enregistré dans ce navigateur' : 'Sauvegardé localement';

  return (
    <header className="topbar">
      <Wordmark size={30} />
      <div className="topbar-sep" />
      <div className="file-actions">
        <button className="btn ghost sm menu-btn" aria-haspopup="menu" onClick={(e) => buttonMenu(e, [
          { label: 'Projets', title: 'Liste, avancement, versions', run: () => setUI({ projectsOpen: true }) },
          { label: 'Nouveau projet', run: () => void fresh() },
          { label: 'Ouvrir un projet .forge', run: () => openRef.current?.click() },
          { label: 'Enregistrer le projet (.forge)', run: () => void saveFile() },
          '-',
          { label: `Format : ${format}`, items: (Object.keys(FORMATS) as Format[]).map((f) => ({ label: `${f} · ${FORMATS[f].hint}`, checked: format === f, run: () => update((p) => withFormat(p, f)) })) },
          ...(hasFilm ? [{ label: 'Voir sur mon téléphone', title: 'Un code à scanner, la vidéo joue comme dans TikTok', run: () => setUI({ phoneOpen: true }) }] : []),
          { label: 'Storyboard', title: 'Une image par phrase, à corriger avant le montage', run: () => setUI({ storyboardOpen: true }) },
          { label: 'Médiathèque', title: 'Pages, voix et rushes de tous tes projets', run: () => setUI({ mediaOpen: true }) },
          { label: 'File de tâches', title: 'Progression, pause, relance', run: () => setUI({ tasksOpen: true }) },
          ...(inPcApp() ? [] : ['-' as const, { label: 'Télécharger Forge pour PC', title: 'L’application Windows : sa propre fenêtre, sans internet', run: downloadPcApp }]),
        ])}>Fichier <ChevronDown size={13} /></button>
        <Suspense fallback={null}><TaskButton /></Suspense>
        {/* always there: « Ajouter » opens it, whatever is on screen */}
        <input id="import-pages" type="file" accept={PAGE_ACCEPT} multiple hidden onChange={(e) => { void importPages([...(e.target.files ?? [])]); e.target.value = ''; }} />
        <input ref={openRef} type="file" accept=".forge,application/json,application/zip" hidden onChange={(e) => { void openFile(e.target.files?.[0]); e.target.value = ''; }} />
      </div>
      <input
        className="project-name"
        value={name}
        aria-label="Nom du projet"
        onChange={(e) => update((p) => ({ ...p, name: e.target.value }), 'name')}
      />
      <span className={`save-dot ${where === 'reconnect' && saved === 'saved' ? 'reconnect' : saved}`} title={savedTitle} aria-label={savedTitle} role="status" />
      {where === 'reconnect' && <button className="btn sm topbar-reconnect" onClick={() => void reconnect()}>Reconnecter le dossier</button>}

      <div className="topbar-center"><StepBar /></div>

      <div className="topbar-right">
        <button className="icon-btn" disabled={!canUndo} onClick={undo} title="Annuler (Ctrl+Z)"><Undo2 size={17} /></button>
        <button className="icon-btn" disabled={!canRedo} onClick={redo} title="Rétablir (Ctrl+Maj+Z)"><Redo2 size={17} /></button>
        <button className="btn ghost sm menu-btn" aria-haspopup="menu" onClick={(e) => buttonMenu(e, [
          { label: 'Toutes les commandes', keys: 'Ctrl K', run: () => setUI({ paletteOpen: true }) },
          { label: 'Monter avec Claude', title: 'Avec ton abonnement : Claude regarde tes pages et choisit les cases', run: () => setUI({ claudeOpen: true }) },
          { label: 'Assistant de montage', title: 'Tu demandes, il propose, tu valides', run: () => setUI({ assistantOpen: true }) },
          { label: 'Centre de contrôle IA', title: 'Fournisseurs, clés, coûts, confidentialité', run: () => setUI({ aiOpen: true }) },
          '-',
          { label: 'Ma chaîne', title: 'Nom, décor derrière les cases, miniatures, intro, fin', run: () => setUI({ channelOpen: true }) },
          { label: 'Réglages', title: 'Google AI, apprentissage', run: () => setUI({ settingsOpen: true }) },
        ])}>Outils <ChevronDown size={13} /></button>
        <NextButton />
      </div>
    </header>
  );
}
