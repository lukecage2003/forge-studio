import { useEffect, useRef, useState } from 'react';
import { Check, Eye, Loader2, Plus, Trash2, X } from 'lucide-react';
import { setUI, update, useStore } from '../store';
import { toast } from './Toast';
import { advice, cutsOnBeat, forgetWatched, onWatched, rhythmOfProject, watched, type Rhythm, type WatchedVideo } from '../engine/watch';
import { runTask, toWatch } from '../production/kinds';
import { queue } from '../production/orchestrator';
import { uid } from '../lib/util';

const s1 = (n: number) => `${n.toLocaleString('fr-FR', { minimumFractionDigits: 1, maximumFractionDigits: 1 })} s`;
const pc = (n: number) => `${Math.round(n * 100)} %`;

/** shot lengths over the time of the video: tall = long shot */
function Beats({ w }: { w: WatchedVideo }) {
  const t = [0, ...w.cuts.map((c) => c.t), w.duration], top = Math.max(...t.slice(1).map((x, i) => x - t[i]), 0.1);
  return (
    <svg className="watch-graph" viewBox={`0 0 ${w.duration} 10`} preserveAspectRatio="none" role="img" aria-label={`Durée des ${t.length - 1} plans au fil de la vidéo`}>
      {t.slice(1).map((x, i) => { const h = Math.max(0.6, ((x - t[i]) / top) * 10); return <rect key={i} x={t[i]} y={10 - h} width={Math.max(0.02, (x - t[i]) * 0.88)} height={h}><title>{`Plan ${i + 1} : ${s1(x - t[i])}`}</title></rect>; })}
    </svg>
  );
}

/** analyse a video the user likes: how it is cut, next to the open edit, and take its rhythm */
export function WatchModal() {
  const project = useStore((s) => s.project);
  const [list, setList] = useState(watched);
  const [open, setOpen] = useState<string | null>(null);
  const [run, setRun] = useState<{ id: string; label: string; p: number } | null>(null);
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => onWatched(() => setList(watched())), []);
  useEffect(() => {
    const read = () => {
      const t = queue.tasks.find((x) => x.kind === 'video.watch' && (x.state === 'running' || x.state === 'queued' || x.state === 'paused'));
      setRun(t ? { id: t.id, label: t.note || 'En attente…', p: t.progress ?? 0 } : null);
    };
    read();
    return queue.subscribe(read);
  }, []);
  const close = () => setUI({ watchOpen: false });
  const add = (files: File[]) => {
    for (const f of files) {
      const id = uid('v_');
      toWatch.set(id, f);
      void runTask('video.watch', { id, name: f.name.replace(/\.[^.]+$/, '') });
    }
  };
  const w = list.find((x) => x.id === open) ?? list[0];
  const mine = rhythmOfProject(project);
  const follow = (v: WatchedVideo) => {
    const { mid, short, long, open: o } = v.rhythm;
    update((p) => ({ ...p, rhythm: { name: v.name, mid, short, long, open: o } }));
    toast(`Rythme de « ${v.name} » choisi : le prochain montage auto le suit. Ctrl+Z pour annuler.`);
  };
  const row = (label: string, f: (r: Rhythm) => string) => <tr><td>{label}</td><td>{w && f(w.rhythm)}</td><td>{mine ? f(mine) : '—'}</td></tr>;

  return (
    <div className="modal-back" onMouseDown={(e) => e.target === e.currentTarget && close()}>
      <div className="modal library-modal" role="dialog" aria-labelledby="watch-title">
        <header className="modal-head">
          <div className="modal-title">
            <span className="modal-ico"><Eye size={18} /></span>
            <div><h2 id="watch-title">Analyser une vidéo modèle</h2><p>Forge mesure comment elle est montée, puis ton montage peut suivre son rythme. Rien n’est envoyé ni copié.</p></div>
          </div>
          <button className="icon-btn ghost" onClick={close} aria-label="Fermer"><X size={18} /></button>
        </header>
        <input ref={input} type="file" accept="video/*" multiple hidden aria-label="Vidéo à analyser" onChange={(e) => { add([...(e.target.files ?? [])]); e.target.value = ''; }} />
        <div className="row-btns gap">
          <button className="btn sm primary" onClick={() => input.current?.click()}><Plus size={14} /> Choisir une vidéo</button>
          {run && <><span className="muted"><Loader2 size={13} className="spin" /> {run.label}</span><button className="btn sm ghost" onClick={() => queue.cancel(run.id)}>Arrêter</button></>}
        </div>
        {!w ? <p className="muted">Une vidéo de ton ordinateur (MP4, MOV, WebM). L’analyse prend une à deux fois sa durée et continue si tu fermes cette fenêtre.</p> : (
          <div className="watch">
            {list.length > 1 && <div className="chips">{list.map((x) => <button key={x.id} className={`chip ${x.id === w.id ? 'on' : ''}`} onClick={() => setOpen(x.id)}>{x.name}</button>)}</div>}
            <h3>{w.name} <span className="muted">{s1(w.duration)} · {w.cuts.length + 1} plans</span></h3>
            <Beats w={w} />
            <table className="ai-table">
              <thead><tr><th></th><th>Modèle</th><th>Ton montage</th></tr></thead>
              <tbody>
                {row('Durée d’un plan', (r) => s1(r.mid))}
                {row('Plans courts · longs', (r) => `${s1(r.short)} · ${s1(r.long)}`)}
                {row('Première coupe', (r) => s1(r.first))}
                {row('Plans des 10 premières secondes', (r) => s1(r.open))}
                {row('Plans par minute', (r) => r.perMin.toLocaleString('fr-FR'))}
              </tbody>
            </table>
            <ul className="learned">
              {mine && advice(mine, w).map((a) => <li key={a}><b>{a}</b></li>)}
              <li>Caméra : elle avance {pc(w.camera.push)}, recule {pc(w.camera.pull)}, glisse {pc(w.camera.pan)}, fixe {pc(w.camera.still)} des plans.</li>
              <li>{w.by === 'transnet' ? `Transitions douces (fondus, glissés) : ${pc(w.soft)}.` : 'Modèle indisponible : seules les coupes franches ont été cherchées.'}</li>
              <li>{w.bpm ? `Musique : ${w.bpm} BPM. ${w.onBeat ? (cutsOnBeat(w) ? `Coupes sur le temps : ${pc(w.onBeat.share)}, active « Couper sur le beat ».` : 'Les coupes ne suivent pas le temps.') : ''}` : 'Pas de musique au tempo régulier.'}</li>
            </ul>
            <div className="row-btns gap">
              {project.rhythm?.name === w.name
                ? <><span className="pill"><Check size={13} /> Rythme suivi par ce projet</span><button className="btn sm ghost" onClick={() => update((p) => ({ ...p, rhythm: undefined }))}>Ne plus le suivre</button></>
                : <button className="btn sm primary" disabled={w.cuts.length < 3} title={w.cuts.length < 3 ? 'Trop peu de plans pour en tirer un rythme' : undefined} onClick={() => follow(w)}>Suivre ce rythme</button>}
              <button className="btn sm ghost danger" onClick={() => forgetWatched(w.id)}><Trash2 size={13} /> Oublier l’analyse</button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
