import { useRef } from 'react';
import { ChevronDown, Download, FolderKanban, ListTodo, Redo2, Rocket, Undo2, Wand2 } from 'lucide-react';
import { Wordmark } from '../brand/Logo';
import { FORMATS, type Format } from '../types';
import { getState, loadProject, newProject, redo, setUI, undo, update, useHistory, useStore } from '../store';
import { download } from '../lib/util';
import { buttonMenu } from '../lib/menu';
import { downloadPcApp, inPcApp } from '../lib/commands';
import { toast } from './Toast';
import { lazy, Suspense } from 'react';
/** only while tasks are running; the queue is otherwise in the « Fichier » menu */
const TaskButton = lazy(() => import('./TasksPanel').then((m) => ({ default: () => {
  const n = m.useActiveTasks();
  return n ? <button className="icon-btn badge-host" title="File de tâches : progression, pause, relance" aria-label="File de tâches" onClick={() => setUI({ tasksOpen: !getState().ui.tasksOpen })}><ListTodo size={17} /><span className="task-badge">{n}</span></button> : null;
} })));

export function TopBar() {
  const name = useStore((s) => s.project.name);
  const format = useStore((s) => s.project.format);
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
  const openFile = async (f?: File) => {
    if (!f) return;
    try {
      const { importForge } = await import('../lib/studio');
      const r = await importForge(f);
      toast(`Projet « ${r.name} » ouvert${r.versionsAdded ? ` avec ${r.versionsAdded} version${r.versionsAdded > 1 ? 's' : ''}` : ''}${r.keptBefore ? ' — l’état précédent est gardé dans les versions' : ''}`);
      if (r.manifest?.missing.length) toast(`${r.manifest.missing.length} média manquait déjà dans ce fichier`, 'error');
    } catch (e) {
      toast((e as Error).message, 'error');
    }
  };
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
        <button className="icon-btn" title="Projets : liste, avancement, versions" aria-label="Projets" onClick={() => setUI({ projectsOpen: true })}><FolderKanban size={17} /></button>
        <button className="btn ghost sm menu-btn" aria-haspopup="menu" onClick={(e) => buttonMenu(e, [
          { label: 'Nouveau projet', run: () => void fresh() },
          { label: 'Ouvrir un projet .forge', run: () => openRef.current?.click() },
          { label: 'Enregistrer le projet (.forge)', run: () => void saveFile() },
          '-',
          { label: 'Storyboard', title: 'Une image par phrase, à corriger avant le montage', run: () => setUI({ storyboardOpen: true }) },
          { label: 'Médiathèque', title: 'Pages, voix et rushes de tous tes projets', run: () => setUI({ mediaOpen: true }) },
          { label: 'File de tâches', title: 'Progression, pause, relance', run: () => setUI({ tasksOpen: true }) },
          ...(inPcApp() ? [] : ['-' as const, { label: 'Télécharger Forge pour PC', title: 'L’application Windows : sa propre fenêtre, sans internet', run: downloadPcApp }]),
        ])}>Fichier <ChevronDown size={13} /></button>
        <Suspense fallback={null}><TaskButton /></Suspense>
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

      <div className="topbar-center">
        <button className="btn ghost sm menu-btn" aria-haspopup="menu" aria-label={`Format ${format}`} title={FORMATS[format].hint} onClick={(e) => buttonMenu(e, (Object.keys(FORMATS) as Format[]).map((f) => ({ label: `${f} · ${FORMATS[f].hint}`, checked: format === f, run: () => update((p) => ({ ...p, format: f })) })))}>
          <span className={`ratio-ico r${format.replace(':', '-')}`} /> {format} <ChevronDown size={13} />
        </button>
        <span className="format-hint">{FORMATS[format].hint} · {FORMATS[format].w}×{FORMATS[format].h}</span>
      </div>

      <div className="topbar-right">
        <button className="icon-btn" disabled={!canUndo} onClick={undo} title="Annuler (Ctrl+Z)"><Undo2 size={17} /></button>
        <button className="icon-btn" disabled={!canRedo} onClick={redo} title="Rétablir (Ctrl+Maj+Z)"><Redo2 size={17} /></button>
        <button className="cmd-btn" onClick={() => setUI({ paletteOpen: true })} title="Toutes les commandes">
          <span>Commandes</span><kbd>Ctrl K</kbd>
        </button>
        <button className="btn ghost sm menu-btn" aria-haspopup="menu" onClick={(e) => buttonMenu(e, [
          { label: 'Assistant de montage', title: 'Tu demandes, il propose, tu valides', run: () => setUI({ assistantOpen: true }) },
          { label: 'Centre de contrôle IA', title: 'Fournisseurs, clés, coûts, confidentialité', run: () => setUI({ aiOpen: true }) },
          '-',
          { label: 'Ma chaîne', title: 'Identité, intro, fin, miniatures', run: () => setUI({ channelOpen: true }) },
          { label: 'Réglages', title: 'Google AI, apprentissage', run: () => setUI({ settingsOpen: true }) },
        ])}>Outils <ChevronDown size={13} /></button>
        <button className="btn accent-outline" onClick={() => setUI({ autoOpen: true })} title="Montage automatique (A)">
          <Wand2 size={16} /> Montage auto
        </button>
        <button className="btn accent-outline" onClick={() => setUI({ publishOpen: true })} title="Prêt à publier : contrôle, export TikTok + Reels, accroches, deux parties, autre langue">
          <Rocket size={16} /> Publier
        </button>
        <button className="btn primary" onClick={() => setUI({ exportOpen: true })}>
          <Download size={16} /> Exporter
        </button>
      </div>
    </header>
  );
}
