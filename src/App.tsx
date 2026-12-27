import { lazy, Suspense, useEffect, useState } from 'react';
import { Scissors, MonitorPlay, Upload, FileVideo } from 'lucide-react';
import { TopBar } from './components/TopBar';
import { Sidebar } from './components/Sidebar';
import { PageEditor } from './components/PageEditor';
import { Preview } from './components/Preview';
import { Inspector } from './components/Inspector';
import { Timeline } from './components/Timeline';
const ExportModal = lazy(() => import('./components/ExportModal').then((m) => ({ default: m.ExportModal })));
const AutoModal = lazy(() => import('./components/AutoModal').then((m) => ({ default: m.AutoModal })));
const SettingsModal = lazy(() => import('./components/SettingsModal').then((m) => ({ default: m.SettingsModal })));
import { CommandPalette } from './components/CommandPalette';
const ChannelModal = lazy(() => import('./components/ChannelModal').then((m) => ({ default: m.ChannelModal })));
const CalendarModal = lazy(() => import('./components/CalendarModal').then((m) => ({ default: m.CalendarModal })));
const TwoLangsModal = lazy(() => import('./components/TwoLangsModal').then((m) => ({ default: m.TwoLangsModal })));
const ScriptModal = lazy(() => import('./components/ScriptModal').then((m) => ({ default: m.ScriptModal })));
const TwoCutsModal = lazy(() => import('./components/TwoCutsModal').then((m) => ({ default: m.TwoCutsModal })));
const TakesModal = lazy(() => import('./components/TakesModal').then((m) => ({ default: m.TakesModal })));
const SceneModal = lazy(() => import('./components/SceneModal').then((m) => ({ default: m.SceneModal })));
const WatchModal = lazy(() => import('./components/WatchModal').then((m) => ({ default: m.WatchModal })));
const AiCenter = lazy(() => import('./components/AiCenter').then((m) => ({ default: m.AiCenter })));
const AssistantModal = lazy(() => import('./components/AssistantModal').then((m) => ({ default: m.AssistantModal })));
import { ContextMenu } from './components/ContextMenu';
import { ConsentDialog } from './components/ConsentDialog';
const LibraryModal = lazy(() => import('./components/LibraryModal').then((m) => ({ default: m.LibraryModal })));
const LiveModal = lazy(() => import('./components/LiveModal').then((m) => ({ default: m.LiveModal })));
const MediaLibraryModal = lazy(() => import('./components/MediaLibraryModal').then((m) => ({ default: m.MediaLibraryModal })));
const BatchModal = lazy(() => import('./components/BatchModal').then((m) => ({ default: m.BatchModal })));
const PublishModal = lazy(() => import('./components/PublishModal').then((m) => ({ default: m.PublishModal })));
const RecordModal = lazy(() => import('./components/RecordModal').then((m) => ({ default: m.RecordModal })));
const StoryboardModal = lazy(() => import('./components/StoryboardModal').then((m) => ({ default: m.StoryboardModal })));
const TasksPanel = lazy(() => import('./components/TasksPanel').then((m) => ({ default: m.TasksPanel })));
const ProjectsModal = lazy(() => import('./components/ProjectsModal').then((m) => ({ default: m.ProjectsModal })));
const PhoneModal = lazy(() => import('./components/PhoneModal').then((m) => ({ default: m.PhoneModal })));
const ClaudeModal = lazy(() => import('./components/ClaudeModal').then((m) => ({ default: m.ClaudeModal })));
const ReviewModal = lazy(() => import('./components/ReviewModal').then((m) => ({ default: m.ReviewModal })));
const LiveLog = lazy(() => import('./components/LiveModal').then((m) => ({ default: m.LiveLog })));
import { RushEditor } from './components/RushEditor';
import { analysisOf } from './rush';
import { Working } from './components/NeuralOrb';
import { AskModal } from './components/AskModal';
import { EarPill } from './components/EarPill';
import { Toasts, toast } from './components/Toast';
import { StaleVersion } from './components/StaleVersion';
import { installStaleHandlers } from './lib/staleVersion';
import { onSchemaNotice } from './lib/schema';
import { getState, loadProject, redo, restoreHistory, setUI, undo, useStore } from './store';
import { deleteSelection, splitAtPlayhead, trimToPlayhead } from './actions';
import { idb } from './lib/db';
import { ensureMedia, ensureVideo } from './engine/media';
import { pause, play, seek, toggle } from './engine/transport';
import type { Project } from './types';
import { Mark } from './brand/Logo';
import { DirectPanel, Welcome } from './components/DirectPanel';
import { installLaunch, pastedFiles, takeFiles } from './lib/incoming';
import { installOneTab } from './lib/oneTab';
import { opened, opening } from './lib/opening';
import { Opening } from './components/Opening';
import { installLiveness } from './lib/liveness';
import { installClaude } from './claude/link';
import { TwoTabs } from './components/TwoTabs';
import { EncycloPanel } from './components/EncycloPanel';
import { ShortcutSheet } from './components/Shortcuts';
import { ErrorBoundary } from './components/ErrorBoundary';
import { installGlobalHandlers } from './lib/errors';

export default function App() {
  const mode = useStore((s) => s.ui.mode);
  const exportOpen = useStore((s) => s.ui.exportOpen);
  const autoOpen = useStore((s) => s.ui.autoOpen);
  const settingsOpen = useStore((s) => s.ui.settingsOpen);
  const paletteOpen = useStore((s) => s.ui.paletteOpen);
  const keysOpen = useStore((s) => !!s.ui.keysOpen);
  const channelOpen = useStore((s) => s.ui.channelOpen);
  const langsOpen = useStore((s) => s.ui.langsOpen);
  const calendarOpen = useStore((s) => s.ui.calendarOpen);
  const scriptOpen = useStore((s) => !!s.ui.scriptOpen);
  const aiOpen = useStore((s) => !!s.ui.aiOpen);
  const assistantOpen = useStore((s) => !!s.ui.assistantOpen);
  const claudeOpen = useStore((s) => !!s.ui.claudeOpen);
  const phoneOpen = useStore((s) => !!s.ui.phoneOpen);
  const libraryOpen = useStore((s) => !!s.ui.libraryOpen);
  const sceneOpen = useStore((s) => !!s.ui.sceneOpen);
  const takesOpen = useStore((s) => !!s.ui.takesOpen);
  const twoCuts = useStore((s) => s.ui.twoCuts);
  const watchOpen = useStore((s) => !!s.ui.watchOpen);
  const liveOpen = useStore((s) => !!s.ui.liveOpen);
  const reviewOpen = useStore((s) => !!s.ui.reviewOpen);
  const projectsOpen = useStore((s) => !!s.ui.projectsOpen);
  const tasksOpen = useStore((s) => !!s.ui.tasksOpen);
  const storyboardOpen = useStore((s) => !!s.ui.storyboardOpen);
  const recordOpen = useStore((s) => !!s.ui.recordOpen);
  const batchOpen = useStore((s) => !!s.ui.batchOpen);
  const publishOpen = useStore((s) => !!s.ui.publishOpen);
  const mediaOpen = useStore((s) => !!s.ui.mediaOpen);
  const liveLog = useStore((s) => !!s.ui.liveLog);
  const busy = useStore((s) => s.ui.busy);
  const hasPages = useStore((s) => s.project.pages.length > 0);
  const hasRush = useStore((s) => !!s.project.aroll);
  const hasElse = useStore((s) => s.project.shots.length > 0 || !!s.ui.selection);
  const [dragging, setDragging] = useState(false);
  const [booted, setBooted] = useState(false);

  useEffect(() => { installGlobalHandlers((m) => toast(m, 'error')); installStaleHandlers(); return onSchemaNotice((m, k) => (k === 'info' ? toast(m) : toast(m, 'error'))); }, []);

  // restore last session
  useEffect(() => {
    (async () => {
      try {
        // the project itself is always waited for: opening without it could write an empty one over it
        const p = await opening('lecture de ton projet', () => idb.get<Project>('projects', 'current'));
        if (p?.pages) {
          await opening('images et sons du projet', () => Promise.allSettled([
            ...p.pages.map((x) => ensureMedia(x.mediaId, 'image')),
            // the enlarged copy may be gone: the page itself is then drawn
            ...p.pages.flatMap((x) => (x.fine ? [ensureMedia(x.fine, 'image').catch(() => null)] : [])),
            ...p.audio.map((x) => ensureMedia(x.mediaId, 'audio')),
            ...(p.aroll ? [ensureVideo(p.aroll.mediaId)] : []),
          ]), 60000);
          loadProject(p);
          // Ctrl+Z works across sessions: the undo history of this project is put back
          void restoreHistory();
          if (p.aroll) void analysisOf(p.aroll).catch(() => {});
        }
      } catch { /* first run */ }
      // project workspace (folder on disk or browser): crash recovery, then autosave and versions
      try {
        const { initStudio } = await import('./lib/studio');
        const r = await opening('dossier de tes projets', initStudio, 20000);
        // the workspace may have reopened its own copy of the project: the undo history goes back after it
        await opening('historique', () => restoreHistory(), 5000);
        // the toast area exists once the app is shown: tell it on the next frame
        const msg = r?.recovered ? 'Dernières modifications récupérées après une fermeture inattendue' : r?.loadedFromDisk ? 'Version plus récente du projet ouverte depuis le dossier' : '';
        if (msg) window.setTimeout(() => toast(msg), 300);
      } catch (e) { console.warn('Espace de projets indisponible :', e); }
      // production orchestrator: resumes the tasks a previous session left unfinished
      try { const { startOrchestrator } = await import('./production/orchestrator'); await opening('tâches en attente', startOrchestrator, 10000); } catch (e) { console.warn('File de tâches indisponible :', e); }
      setBooted(true); opened();
      installOneTab(); installLaunch(); installLiveness(); installClaude();
      // opened by « Envoyer à Forge » in the Encyclopédie Comics: its script and pages come in
      // the tools install themselves in the background, a moment after the opening
      void Promise.all([import('./lib/autoInstall'), import('./production/orchestrator')]).then(([a, o]) => a.installSoon(o.forgeBusy, (t) => toast(t))).catch(() => {});
      try { const { importFromLaunchUrl, watchEncyclopedie } = await import('./lib/encyclopedie'); await importFromLaunchUrl(); watchEncyclopedie(); } catch (e) { console.warn('Encyclopédie :', e); }
    })();
  }, []);

  // keyboard
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if (t.closest('input, textarea, select, [contenteditable]')) return;
      const { ui, project } = getState();
      if (ui.exportOpen || ui.autoOpen || ui.settingsOpen || ui.paletteOpen || ui.keysOpen || ui.channelOpen || ui.langsOpen || ui.calendarOpen || ui.scriptOpen || ui.aiOpen || ui.assistantOpen || ui.claudeOpen || ui.phoneOpen || ui.libraryOpen || ui.watchOpen || ui.sceneOpen || ui.takesOpen || ui.twoCuts !== undefined || ui.liveOpen || ui.reviewOpen || ui.projectsOpen || ui.storyboardOpen || ui.mediaOpen || ui.recordOpen || ui.batchOpen || ui.publishOpen) return;
      const mod = e.ctrlKey || e.metaKey;
      if (mod && e.key.toLowerCase() === 'k') { e.preventDefault(); setUI({ paletteOpen: true }); return; }
      if (mod && e.key.toLowerCase() === 'z') { e.preventDefault(); e.shiftKey ? redo() : undo(); return; }
      if (mod && e.key.toLowerCase() === 'y') { e.preventDefault(); redo(); return; }
      if (e.code === 'Space') { e.preventDefault(); toggle(); return; }
      if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); deleteSelection(); return; }
      if (e.key === 'ArrowLeft') { e.preventDefault(); seek(ui.playhead - (e.shiftKey ? 1 : 1 / project.fps)); return; }
      if (e.key === 'ArrowRight') { e.preventDefault(); seek(ui.playhead + (e.shiftKey ? 1 : 1 / project.fps)); return; }
      // J / K / L: back 2 s and play, pause, play (Maj+J / Maj+L: one frame)
      if (!mod && e.key.toLowerCase() === 'k') { e.preventDefault(); pause(); return; }
      if (!mod && e.key.toLowerCase() === 'l') { e.preventDefault(); if (e.shiftKey) { pause(); seek(ui.playhead + 1 / project.fps); } else if (!ui.playing) play(); return; }
      if (!mod && e.key.toLowerCase() === 'j') { e.preventDefault(); if (e.shiftKey) { pause(); seek(ui.playhead - 1 / project.fps); } else { pause(); seek(ui.playhead - 2); play(); } return; }
      if (e.key === '?') { e.preventDefault(); setUI({ keysOpen: true }); return; }
      if (e.key === 'Escape') setUI({ selection: null });
      if (e.key.toLowerCase() === 'a' && !mod) setUI({ autoOpen: true });
      // precise editing at the playhead: S cuts the selection in two, [ and ] trim its start or end
      if (e.key.toLowerCase() === 's' && !mod) { e.preventDefault(); splitAtPlayhead(); return; }
      if (e.key === '[' && !mod) { e.preventDefault(); trimToPlayhead('start'); return; }
      if (e.key === ']' && !mod) { e.preventDefault(); trimToPlayhead('end'); return; }
      if (e.key === '1') setUI({ mode: 'rush' });
      if (e.key === '2') setUI({ mode: 'cut' });
      if (e.key === '3') setUI({ mode: 'preview' });
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  // drag & drop anywhere
  useEffect(() => {
    let depth = 0;
    const enter = (e: DragEvent) => { if (e.dataTransfer?.types.includes('Files')) { depth++; setDragging(true); } };
    const leave = () => { depth = Math.max(0, depth - 1); if (!depth) setDragging(false); };
    const over = (e: DragEvent) => e.preventDefault();
    const dropH = async (e: DragEvent) => {
      e.preventDefault();
      depth = 0;
      setDragging(false);
      await takeFiles([...(e.dataTransfer?.files ?? [])]);
    };
    // Ctrl+V: a page copied in a browser or a file copied on the computer (typing fields and the thumbnail keep their own paste)
    const paste = (e: ClipboardEvent) => {
      const { ui } = getState();
      if ((e.target as HTMLElement).closest?.('input, textarea, select, [contenteditable]') || ui.channelOpen) return;
      const files = pastedFiles(e.clipboardData);
      if (files.length) { e.preventDefault(); void takeFiles(files); }
    };
    window.addEventListener('paste', paste);
    window.addEventListener('dragenter', enter);
    window.addEventListener('dragleave', leave);
    window.addEventListener('dragover', over);
    window.addEventListener('drop', dropH);
    return () => {
      window.removeEventListener('dragenter', enter);
      window.removeEventListener('dragleave', leave);
      window.removeEventListener('dragover', over);
      window.removeEventListener('drop', dropH);
      window.removeEventListener('paste', paste);
    };
  }, []);

  // an empty project: the welcome screen alone, no panel with nothing to act on
  const bare = !hasPages && !hasRush && !hasElse;
  if (!booted) {
    return <Opening />;
  }

  return (
    <div className="app">
      <TopBar />
      <div className={`workspace${bare ? ' bare' : ''}`}>
        {!bare && <ErrorBoundary area="planches"><Sidebar /></ErrorBoundary>}
        <main className="center">
          {!bare && <div className="mode-tabs" role="tablist">
            {(hasRush || mode === 'rush') && <button role="tab" aria-selected={mode === 'rush'} className={mode === 'rush' ? 'on' : ''} onClick={() => setUI({ mode: 'rush' })}>
              <FileVideo size={15} /> Rush
            </button>}
            <button role="tab" aria-selected={mode === 'cut'} className={mode === 'cut' ? 'on' : ''} onClick={() => setUI({ mode: 'cut' })}>
              <Scissors size={15} /> Découpe
            </button>
            <button role="tab" aria-selected={mode === 'preview'} className={mode === 'preview' ? 'on' : ''} onClick={() => setUI({ mode: 'preview' })}>
              <MonitorPlay size={15} /> Aperçu
            </button>
          </div>}
          {(hasPages || hasRush) && <ErrorBoundary area="montage direct"><DirectPanel /></ErrorBoundary>}
          <ErrorBoundary area={mode}>{mode === 'rush' ? <RushEditor /> : !hasPages && !hasRush ? <Welcome mark={<Mark size={64} />} /> : mode === 'cut' ? <PageEditor /> : <Preview />}</ErrorBoundary>
        </main>
        {!bare && <ErrorBoundary area="inspecteur"><Inspector /></ErrorBoundary>}
      </div>
      <ErrorBoundary area="timeline"><Timeline /></ErrorBoundary>
      <Suspense fallback={null}>
      {exportOpen && <ErrorBoundary area="fenêtre"><ExportModal /></ErrorBoundary>}
      {autoOpen && <ErrorBoundary area="fenêtre"><AutoModal onClose={() => setUI({ autoOpen: false })} /></ErrorBoundary>}
      {settingsOpen && <ErrorBoundary area="fenêtre"><SettingsModal /></ErrorBoundary>}
      {paletteOpen && <CommandPalette onClose={() => setUI({ paletteOpen: false })} />}
      {keysOpen && <ShortcutSheet onClose={() => setUI({ keysOpen: false })} />}
      {calendarOpen && <ErrorBoundary area="fenêtre"><CalendarModal /></ErrorBoundary>}
      {langsOpen && <ErrorBoundary area="fenêtre"><TwoLangsModal /></ErrorBoundary>}
      {channelOpen && <ErrorBoundary area="fenêtre"><ChannelModal /></ErrorBoundary>}
      {scriptOpen && <ErrorBoundary area="fenêtre"><ScriptModal /></ErrorBoundary>}
      {aiOpen && <ErrorBoundary area="fenêtre"><AiCenter /></ErrorBoundary>}
      {assistantOpen && <ErrorBoundary area="fenêtre"><AssistantModal /></ErrorBoundary>}
      {phoneOpen && <ErrorBoundary area="fenêtre"><PhoneModal /></ErrorBoundary>}
      {claudeOpen && <ErrorBoundary area="fenêtre"><ClaudeModal /></ErrorBoundary>}
      {takesOpen && <ErrorBoundary area="fenêtre"><TakesModal /></ErrorBoundary>}
      {twoCuts !== undefined && <ErrorBoundary area="fenêtre"><TwoCutsModal at={twoCuts} /></ErrorBoundary>}
      {sceneOpen && <ErrorBoundary area="fenêtre"><SceneModal /></ErrorBoundary>}
      {watchOpen && <ErrorBoundary area="fenêtre"><WatchModal /></ErrorBoundary>}
      {libraryOpen && <ErrorBoundary area="fenêtre"><LibraryModal /></ErrorBoundary>}
      {liveOpen && <ErrorBoundary area="fenêtre"><LiveModal /></ErrorBoundary>}
      {reviewOpen && <ErrorBoundary area="fenêtre"><ReviewModal /></ErrorBoundary>}
      {projectsOpen && <ErrorBoundary area="fenêtre"><ProjectsModal /></ErrorBoundary>}
      {tasksOpen && <ErrorBoundary area="fenêtre"><TasksPanel /></ErrorBoundary>}
      {storyboardOpen && <ErrorBoundary area="fenêtre"><StoryboardModal /></ErrorBoundary>}
      {recordOpen && <ErrorBoundary area="fenêtre"><RecordModal /></ErrorBoundary>}
      {batchOpen && <ErrorBoundary area="fenêtre"><BatchModal /></ErrorBoundary>}
      {publishOpen && <ErrorBoundary area="fenêtre"><PublishModal /></ErrorBoundary>}
      {mediaOpen && <ErrorBoundary area="fenêtre"><MediaLibraryModal /></ErrorBoundary>}
      {liveLog && !liveOpen && <ErrorBoundary area="journal"><LiveLog /></ErrorBoundary>}
      </Suspense>
      <ConsentDialog />
      <ContextMenu />
      {busy && <Working text={busy} />}
      {dragging && (
        <div className="drop-overlay">
          <div><Upload size={36} /><strong>Dépose tes fichiers</strong><span>Ta voix (audio) + tes planches (PDF, CBZ, CBR, images) : le montage se fait tout seul</span></div>
        </div>
      )}
      <EarPill />
      <AskModal />
      <Toasts />
      <StaleVersion />
      <TwoTabs />
      <EncycloPanel />
    </div>
  );
}

