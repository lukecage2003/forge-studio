import { useRef, useState } from 'react';
import { useChannel } from '../lib/channel';
import { ImagePlus, Mic, Music2, Square, Volume2, AudioLines, FileVideo, Eye, EyeOff, MoreHorizontal, Plus, ScanText } from 'lucide-react';
import { PAGE_ACCEPT } from '../engine/importers';
import { getImage } from '../engine/media';
import { useMediaVersion } from '../lib/hooks';
import { setUI, useStore } from '../store';
import { importAudioFiles, importPages, setPageKind, togglePageSkip } from '../actions';
import { buttonMenu, contextMenu } from '../lib/menu';
import { addMenu, pageMenu, readMenu } from '../lib/menus';
import { PAGE_KINDS, type PageKind } from '../types';
import { importRush } from '../rush';
import { keepSegments, segsDuration } from '../engine/speech';
import type { AudioKind } from '../types';
import { toast } from './Toast';

export function Sidebar() {
  useMediaVersion();
  const pages = useStore((s) => s.project.pages);
  const shots = useStore((s) => s.project.shots);
  const active = useStore((s) => s.ui.activePageId);
  const pageRef = useRef<HTMLInputElement>(null);
  const audioRef = useRef<HTMLInputElement>(null);
  const [audioKind, setAudioKind] = useState<AudioKind>('music');

  const pickAudio = (k: AudioKind) => {
    setAudioKind(k);
    setTimeout(() => audioRef.current?.click());
  };

  return (
    <aside className="sidebar">
      <RushCard />
      <section className="side-section grow">
        <div className="side-head">
          <h2>Planches</h2>
          <span className="count">{pages.length}</span>
        </div>
        <button className="btn block" onClick={() => pageRef.current?.click()}>
          <ImagePlus size={16} /> Importer des planches
        </button>
        <button className="link-btn" onClick={() => void import('../lib/encyclopedie').then((m) => m.importFromEncyclopedie())} title="Le dernier script envoyé depuis le Studio vidéo de l’Encyclopédie Comics, avec ses pages">Depuis l’Encyclopédie Comics</button>
        <input ref={pageRef} type="file" accept={PAGE_ACCEPT} multiple hidden
          onChange={(e) => { void importPages([...(e.target.files ?? [])]); e.target.value = ''; }} />
        <div className="page-list">
          {pages.map((pg, i) => {
            const a = getImage(pg.mediaId);
            const n = shots.filter((s) => s.pageId === pg.id).length;
            return (
              <div
                key={pg.id}
                role="button"
                tabIndex={0}
                className={`page-item ${active === pg.id ? 'on' : ''} ${pg.skip ? 'skipped' : ''}`}
                onClick={() => setUI({ activePageId: pg.id, mode: 'cut', selection: { kind: 'page', id: pg.id } })}
                onContextMenu={(e) => contextMenu(e, pageMenu(pg.id), pg.name)}
                onKeyDown={(e) => e.key === 'Enter' && setUI({ activePageId: pg.id, mode: 'cut' })}
              >
                <div className="page-thumb">{a && <img src={a.thumb ?? a.url} alt="" draggable={false} />}</div>
                <div className="page-meta">
                  <span className="page-num">P.{String(i + 1).padStart(2, '0')}</span>
                  <span className="page-name" title={pg.name}>{pg.name}</span>
                  {pg.kind && (
                    <select className={`kind-chip k-${pg.kind}`} value={pg.kind} title={`Type de page${pg.kindWhy ? ' · ' + pg.kindWhy : ''}`}
                      onClick={(e) => e.stopPropagation()} onChange={(e) => setPageKind(pg.id, e.target.value as PageKind)}>
                      {(Object.keys(PAGE_KINDS) as PageKind[]).map((k) => <option key={k} value={k}>{PAGE_KINDS[k].label}</option>)}
                    </select>
                  )}
                  <span className="page-shots">{pg.fine && <b title="Agrandie deux fois, traits nets (clic droit pour revenir au scan)">×2 · </b>}{pg.skip ? 'exclue du montage' : `${n} ${pg.cut === 'zones' ? 'zones' : pg.cut === 'splash' ? 'pleine page' : n > 1 ? 'cases' : 'case'}`}</span>
                </div>
                <button className="icon-btn ghost sm" title={pg.skip ? 'Inclure dans le montage' : 'Exclure du montage (pub, crédits…)'}
                  onClick={(e) => { e.stopPropagation(); togglePageSkip(pg.id); }}>
                  {pg.skip ? <EyeOff size={14} /> : <Eye size={14} />}
                </button>
                <button className="icon-btn ghost sm" title="Actions sur la planche (ou clic droit)" aria-label="Actions sur la planche" aria-haspopup="menu"
                  onClick={(e) => { e.stopPropagation(); buttonMenu(e, pageMenu(pg.id), pg.name); }}>
                  <MoreHorizontal size={14} />
                </button>
              </div>
            );
          })}
          {!pages.length && <p className="empty-hint">Glisse tes planches (PDF, CBZ, CBR, JPG, PNG) n’importe où dans la fenêtre.</p>}
        </div>
        <div className="two-btns">
          <button className="btn ghost" aria-haspopup="menu" disabled={!pages.length} onClick={(e) => buttonMenu(e, readMenu())} title="Texte des bulles, personnages, numéro"><ScanText size={15} /> Lire les pages</button>
          <button className="btn ghost" aria-haspopup="menu" onClick={(e) => buttonMenu(e, addMenu())} title="Carton titre, schéma, scène 3D, visuels du script"><Plus size={15} /> Ajouter</button>
        </div>
      </section>

      <section className="side-section">
        <div className="side-head"><h2>Audio</h2></div>
        <div className="audio-grid">
          <button className="tile sm" onClick={() => setUI({ libraryOpen: true })} title="Bibliothèque musicale : tes morceaux, mixés au bon niveau"><Music2 size={16} /><span>Musique</span></button>
          <button className="tile sm" onClick={() => pickAudio('voice')}><AudioLines size={16} /><span>Voix off</span></button>
          <button className="tile sm" onClick={() => pickAudio('sfx')}><Volume2 size={16} /><span>Bruitage</span></button>
          <Recorder />
        </div>
        <input ref={audioRef} type="file" accept="audio/*,video/mp4" multiple hidden
          onChange={(e) => { void importAudioFiles(audioKind, [...(e.target.files ?? [])]).catch((er) => toast('Audio illisible : ' + er.message, 'error')); e.target.value = ''; }} />
      </section>
    </aside>
  );
}

function Recorder() {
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
  return rec ? (
    <button className="tile sm rec" onClick={() => rec.stop()}>
      <Square size={16} fill="currentColor" /><span>{t.toFixed(1)} s</span>
    </button>
  ) : (
    <button className="tile sm" onClick={() => setUI({ recordOpen: true })} onContextMenu={(e) => { e.preventDefault(); void start(); }} title="Studio voix off : prompteur et nettoyage automatique (clic droit : enregistrement rapide sans prompteur)">
      <Mic size={16} /><span>Enregistrer</span>
    </button>
  );
}

function RushCard() {
  const ar = useStore((s) => s.project.aroll);
  const ref = useRef<HTMLInputElement>(null);
  const { faceless } = useChannel();
  const [show, setShow] = useState(false);
  // a faceless channel: the face camera folds away (still one click away, nothing removed)
  if (faceless && !ar && !show) return (
    <section className="side-section last">
      <div className="side-head"><h2>Face caméra</h2></div>
      <p className="help">Chaîne faceless : pas de visage. <button className="linkish" onClick={() => setShow(true)}>Importer un rush quand même</button></p>
    </section>
  );
  const kept = ar ? segsDuration(keepSegments(ar)) : 0;
  const fmt = (x: number) => `${Math.floor(x / 60)}:${String(Math.round(x % 60)).padStart(2, '0')}`;
  return (
    <section className="side-section">
      <div className="side-head"><h2>Rush face caméra</h2></div>
      {ar ? (
        <button className="rush-card" onClick={() => setUI({ mode: 'rush', selection: { kind: 'aroll' } })}>
          <span className="rush-ico"><FileVideo size={18} /></span>
          <span className="page-meta">
            <span className="page-name" title={ar.name}>{ar.name}</span>
            <span className="page-shots">{fmt(ar.duration)} → <b>{fmt(kept)}</b> · {ar.cuts.filter((c) => c.on).length} coupes</span>
          </span>
        </button>
      ) : (
        <button className="btn block" onClick={() => ref.current?.click()}><FileVideo size={16} /> Importer le rush</button>
      )}
      <input ref={ref} type="file" accept="video/*" hidden onChange={(e) => { const f = e.target.files?.[0]; if (f) void importRush(f); e.target.value = ''; }} />
    </section>
  );
}
