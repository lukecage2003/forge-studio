import { useEffect, useState } from 'react';
import { Layers3, X, Loader2, Play, CheckCircle2, AlertTriangle } from 'lucide-react';
import { getState, setUI, update } from '../store';
import { toast } from './Toast';
import type { ProjectMeta } from '../lib/workspace';

/**
 * SERIES PRODUCTION — several projects made one after the other (overnight): each is
 * opened; when it has pages but no edit yet, the auto edit and the pro finish run (an
 * edit already there is never redone); then the render and the publication kit go to
 * the workspace's exports. A report is shown and saved next to the videos. The screen
 * is kept awake while it runs (the tab must stay open).
 */
interface Row { id: string; name: string; state: 'wait' | 'run' | 'ok' | 'error'; note: string }

export function BatchModal() {
  const [list, setList] = useState<ProjectMeta[]>([]);
  const [pick, setPick] = useState<Set<string>>(new Set());
  const [rows, setRows] = useState<Row[]>([]);
  const [busy, setBusy] = useState(false);
  useEffect(() => { void import('../lib/studio').then((S) => S.listProjects()).then((l) => setList(l.filter((x) => x.pages > 0))); }, []);
  const close = () => { if (!busy) setUI({ batchOpen: false }); };
  const set = (id: string, patch: Partial<Row>) => setRows((r) => r.map((x) => (x.id === id ? { ...x, ...patch } : x)));

  const go = async () => {
    const todo = list.filter((x) => pick.has(x.id));
    if (!todo.length) return;
    setBusy(true);
    setRows(todo.map((x) => ({ id: x.id, name: x.name, state: 'wait', note: '' })));
    let lock: { release: () => Promise<void> } | null = null;
    try { lock = await (navigator as unknown as { wakeLock?: { request: (t: string) => Promise<{ release: () => Promise<void> }> } }).wakeLock?.request('screen') ?? null; } catch { /* not allowed: the PC's own sleep settings apply */ }
    const S = await import('../lib/studio');
    const K = await import('../production/kinds');
    const { queue } = await import('../production/orchestrator');
    const lines: string[] = [`FORGE — PRODUCTION EN SÉRIE — ${new Date().toLocaleString('fr-FR')}`, ''];
    for (const m of todo) {
      set(m.id, { state: 'run', note: 'ouverture…' });
      try {
        if (!(await S.openProject(m.id))) throw new Error('projet introuvable');
        let p = getState().project;
        // no edit yet (neither the auto edit nor the director ever ran): the auto edit; an existing edit is never redone
        if (!p.direction && !p.shots.some((s) => s.auto)) {
          set(m.id, { note: 'montage automatique…' });
          const { autoMontage } = await import('../engine/auto');
          const { withProFinish } = await import('../engine/pro');
          const hasVoice = p.audio.some((c) => c.kind === 'voice') || !!p.aroll;
          const { project } = await autoMontage(p, { style: 'dynamic', length: hasVoice ? 'voice' : 'auto', hook: '', redetect: false, beatSync: false, captionStyle: true, subtitles: true, story: p.script?.trim() || hasVoice ? 'local' : false });
          update(() => withProFinish(project));
          p = getState().project;
        }
        const { checkProject } = await import('../engine/qc');
        const issues = checkProject(p);
        const errors = issues.filter((i) => i.level === 'error');
        if (errors.length) throw new Error(errors.map((e) => e.text).join(' · '));
        set(m.id, { note: 'rendu et kit de publication…' });
        const name = `${p.name.replace(/[\\/:*?"<>|]/g, '_')}.mp4`;
        const { render, kit } = await K.deliver({ name, quality: 'high', fps: 30, burn: true, platforms: ['tiktok', 'shorts', 'reels'] });
        await queue.idle([render.id, kit.id]);
        const R = queue.get(render.id);
        if (R?.state !== 'done') throw new Error(R?.error?.message ?? 'rendu interrompu');
        const res = R.result as { saved: boolean; report: { duration: number; lufs: number | null } | null };
        const note = `${res.report ? `${res.report.duration.toFixed(0)} s, ${res.report.lufs != null ? res.report.lufs.toFixed(1) + ' LUFS' : 'sans son'}` : 'vidéo faite'} · ${issues.length} remarque(s) de la revue${res.saved ? ' · dans « exports »' : ' · à télécharger depuis la file de tâches'}`;
        set(m.id, { state: 'ok', note });
        lines.push(`OK     ${p.name} — ${note}`);
      } catch (e) {
        const msg = (e as Error).message;
        set(m.id, { state: 'error', note: msg });
        lines.push(`ÉCHEC  ${m.name} — ${msg}`);
      }
    }
    try { await lock?.release(); } catch { /* already released */ }
    try { const ws = S.workspace(); if (ws) await ws.putExport(`rapport-serie-${new Date().toISOString().slice(0, 10)}.txt`, new Blob([lines.join('\n') + '\n'], { type: 'text/plain' })); } catch { /* the report stays on screen */ }
    setBusy(false);
    toast('Production en série terminée : rapport à l’écran et dans « exports ».');
  };

  return (
    <div className="modal-back" onMouseDown={(e) => e.target === e.currentTarget && close()}>
      <div className="modal batch-modal" role="dialog" aria-label="Production en série">
        <header className="modal-head">
          <div className="modal-title">
            <span className="modal-ico"><Layers3 size={18} /></span>
            <div><h2>Production en série</h2><p>Coche les projets : Forge les monte (s’ils n’ont pas encore de montage), vérifie et exporte, l’un après l’autre. Laisse l’onglet ouvert.</p></div>
          </div>
          <button className="icon-btn ghost" onClick={close} disabled={busy} aria-label="Fermer"><X size={18} /></button>
        </header>
        {!rows.length ? (
          <div className="batch-list">
            {list.length ? list.map((x) => (
              <label key={x.id} className="toggle-line"><input type="checkbox" checked={pick.has(x.id)} onChange={(e) => setPick((s) => { const n = new Set(s); if (e.target.checked) n.add(x.id); else n.delete(x.id); return n; })} /> {x.name} <span className="muted">· {x.pages} pages · {x.shots ? `${x.shots} plans` : 'pas encore monté'}</span></label>
            )) : <p className="help">Aucun projet avec des planches dans ton dossier de projets.</p>}
          </div>
        ) : (
          <div className="batch-list">
            {rows.map((r) => (
              <div key={r.id} className={`batch-row ${r.state}`}>
                {r.state === 'run' ? <Loader2 size={14} className="spin" /> : r.state === 'ok' ? <CheckCircle2 size={14} /> : r.state === 'error' ? <AlertTriangle size={14} /> : <span className="dot" />}
                <b>{r.name}</b> <span className="muted">{r.note}</span>
              </div>
            ))}
          </div>
        )}
        <div className="rec-bar">
          {!rows.length && <button className="btn primary" disabled={!pick.size} onClick={() => void go()}><Play size={15} /> Lancer ({pick.size})</button>}
          {rows.length > 0 && !busy && <button className="btn" onClick={() => setUI({ batchOpen: false })}>Fermer</button>}
          {busy && <span className="muted">En cours… garde l’onglet ouvert et le PC branché.</span>}
        </div>
      </div>
    </div>
  );
}
