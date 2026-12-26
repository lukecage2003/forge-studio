import { memo, useMemo, useState } from 'react';
import { ChevronDown, FileVideo, MoreHorizontal, Plus, ScanText, Square } from 'lucide-react';
import { getImage } from '../engine/media';
import { useMediaVersion } from '../lib/hooks';
import { setUI, useStore } from '../store';
import { importAudioFiles, setPageKind } from '../actions';
import { buttonMenu, contextMenu } from '../lib/menu';
import { addAnyMenu, pageMenu, readMenu } from '../lib/menus';
import { PAGE_KINDS, type Page, type PageKind } from '../types';
import { keepSegments, segsDuration } from '../engine/speech';
import { toast } from './Toast';

export function Sidebar() {
  useMediaVersion();
  const pages = useStore((s) => s.project.pages);
  const shots = useStore((s) => s.project.shots);
  const active = useStore((s) => s.ui.activePageId);
  const { rec, t, start } = useQuickRecord();
  const counts = useMemo(() => { const m = new Map<string, number>(); for (const x of shots) if (x.pageId) m.set(x.pageId, (m.get(x.pageId) ?? 0) + 1); return m; }, [shots]);

  return (
    <aside className="sidebar" aria-label="Planches">
      <RushCard />
      <section className="side-section grow">
        <div className="side-head">
          <h2>Planches</h2>
          <span className="count">{pages.length}</span>
          <button className="icon-btn sm" aria-haspopup="menu" disabled={!pages.length} onClick={(e) => buttonMenu(e, readMenu())} title="Lire les pages : texte des bulles, personnages, numéro" aria-label="Lire les pages"><ScanText size={15} /></button>
        </div>
        {rec ? <button className="btn block rec" onClick={() => rec.stop()}><Square size={14} fill="currentColor" /> Arrêter · {t.toFixed(1)} s</button>
          : <button className="btn block" aria-haspopup="menu" onClick={(e) => buttonMenu(e, addAnyMenu(() => void start()))}><Plus size={16} /> Ajouter <ChevronDown size={13} /></button>}
        <div className="page-list">
          {pages.map((pg, i) => { const a = getImage(pg.mediaId); return <PageItem key={pg.id} pg={pg} i={i} on={active === pg.id} n={counts.get(pg.id) ?? 0} src={a ? a.thumb ?? a.url : undefined} />; })}
          {!pages.length && <p className="empty-hint">Glisse tes planches (PDF, CBZ, CBR, JPG, PNG) n’importe où dans la fenêtre.</p>}
        </div>
      </section>
    </aside>
  );
}

/** one page of the list: drawn again only when it changes itself (a long video has hundreds of them) */
const PageItem = memo(function PageItem({ pg, i, on, n, src }: { pg: Page; i: number; on: boolean; n: number; src?: string }) {
  return (
    <div
      role="button"
      tabIndex={0}
      className={`page-item ${on ? 'on' : ''} ${pg.skip ? 'skipped' : ''}`}
      onClick={() => setUI({ activePageId: pg.id, mode: 'cut', selection: { kind: 'page', id: pg.id } })}
      onContextMenu={(e) => contextMenu(e, pageMenu(pg.id), pg.name)}
      onKeyDown={(e) => e.key === 'Enter' && setUI({ activePageId: pg.id, mode: 'cut' })}
    >
      <div className="page-thumb">{src && <img src={src} alt="" loading="lazy" draggable={false} />}</div>
      <div className="page-meta">
        <span className="page-num">P.{String(i + 1).padStart(2, '0')}</span>
        <span className="page-name" title={pg.name}>{pg.name}</span>
        {pg.kind && pg.kind !== 'story' && (
          <select className={`kind-chip k-${pg.kind}`} value={pg.kind} title={`Type de page${pg.kindWhy ? ' · ' + pg.kindWhy : ''}`}
            onClick={(e) => e.stopPropagation()} onChange={(e) => setPageKind(pg.id, e.target.value as PageKind)}>
            {(Object.keys(PAGE_KINDS) as PageKind[]).map((k) => <option key={k} value={k}>{PAGE_KINDS[k].label}</option>)}
          </select>
        )}
        <span className="page-shots">{pg.fine && <b title="Agrandie deux fois, traits nets (clic droit pour revenir au scan)">×2 · </b>}{pg.skip ? 'exclue du montage' : `${n} ${pg.cut === 'zones' ? 'zones' : pg.cut === 'splash' ? 'pleine page' : n > 1 ? 'cases' : 'case'}`}</span>
      </div>
      <button className="icon-btn ghost sm" title="Actions sur la planche (ou clic droit)" aria-label="Actions sur la planche" aria-haspopup="menu"
        onClick={(e) => { e.stopPropagation(); buttonMenu(e, pageMenu(pg.id), pg.name); }}>
        <MoreHorizontal size={14} />
      </button>
    </div>
  );
});

/** a take without the prompter, laid at the playhead */
function useQuickRecord() {
  const [rec, setRec] = useState<MediaRecorder | null>(null);
  const [t, setT] = useState(0);
  const start = async () => {
    try {
      const { openMic } = await import('../lib/mic');
      const stream = await openMic({ echoCancellation: true, noiseSuppression: true });
      const r = new MediaRecorder(stream);
      const chunks: Blob[] = [];
      const t0 = Date.now();
      const iv = setInterval(() => setT((Date.now() - t0) / 1000), 200);
      r.ondataavailable = (e) => chunks.push(e.data);
      r.onstop = async () => {
        clearInterval(iv);
        stream.getTracks().forEach((x) => x.stop());
        setRec(null);
        setT(0);
        const blob = new Blob(chunks, { type: r.mimeType });
        await importAudioFiles('voice', [blob], [`Voix ${new Date().toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}`]);
        toast('Voix off ajoutée à la tête de lecture');
      };
      r.start();
      setRec(r);
    } catch {
      toast('Micro inaccessible : autorise-le dans ton navigateur.', 'error');
    }
  };
  return { rec, t, start };
}

/** the face-camera rush, once there is one (« Ajouter » brings it in) */
function RushCard() {
  const ar = useStore((s) => s.project.aroll);
  if (!ar) return null;
  const kept = segsDuration(keepSegments(ar));
  const fmt = (x: number) => `${Math.floor(x / 60)}:${String(Math.round(x % 60)).padStart(2, '0')}`;
  return (
    <section className="side-section">
      <div className="side-head"><h2>Rush face caméra</h2></div>
      <button className="rush-card" onClick={() => setUI({ mode: 'rush', selection: { kind: 'aroll' } })}>
        <span className="rush-ico"><FileVideo size={18} /></span>
        <span className="page-meta">
          <span className="page-name" title={ar.name}>{ar.name}</span>
          <span className="page-shots">{fmt(ar.duration)} → <b>{fmt(kept)}</b> · {ar.cuts.filter((c) => c.on).length} coupes</span>
        </span>
      </button>
    </section>
  );
}
