import { useMemo, useState } from 'react';
import { Clapperboard, Pause, Play, X } from 'lucide-react';
import { getState, setUI, update } from '../store';
import { adviseTakes, handSet, makeTake, mixTakes, partsOf, TAKE_IDS, TAKES, type TakeId } from '../engine/cuts';
import { noteTakes, takesTaste } from '../lib/takes';
import { fmtTime } from '../lib/util';
import { toast } from './Toast';
import { usePassage } from './usePassage';

/** the same story edited three ways, side by side: each part comes from the one that tells it best */
export function TakesModal() {
  // made once from the edit as it was when the window opened: nothing changes underneath while comparing
  const [src] = useState(() => getState().project);
  const parts = useMemo(() => partsOf(src), [src]);
  const takes = useMemo(() => Object.fromEntries(TAKE_IDS.map((id) => [id, makeTake(src, id)])) as Record<TakeId, ReturnType<typeof makeTake>>, [src]);
  const advised = useMemo(() => adviseTakes(src, takesTaste(src.id)), [src]);
  const [pick, setPick] = useState<TakeId[]>(() => (src.takes?.pick.length === parts.length ? src.takes.pick : advised));
  const [cur, setCur] = useState(0);
  const part = parts[cur], list = useMemo(() => TAKE_IDS.map((id) => ({ id, p: takes[id] })), [takes]);
  const { playing, setPlaying, W, H, canvas } = usePassage(list, part, pick[cur]);
  const close = () => setUI({ takesOpen: false });

  const choose = (i: number, id: TakeId) => setPick((l) => l.map((x, k) => (k === i ? id : x)));
  const apply = () => {
    const x = mixTakes(takes, parts, pick);
    noteTakes(src.id, pick, advised);
    // an analysis that ended while the window was open keeps its result
    update((p) => ({ ...x, pages: p.pages }));
    const n = new Set(pick).size;
    toast(n > 1 ? `Montage assemblé avec ${n} versions (Ctrl+Z pour revenir).` : `Version « ${TAKES[pick[0]].label} » appliquée (Ctrl+Z pour revenir).`);
    close();
  };
  if (!part) return null;
  return (
    <div className="modal-back" onClick={close}>
      <div className="modal takes-modal" role="dialog" aria-label="Trois versions" onClick={(e) => e.stopPropagation()}>
        <div className="modal-head">
          <div className="modal-title"><span className="modal-ico"><Clapperboard size={18} /></span><div><h2>Trois versions</h2><p>Même voix, mêmes cases. Clique sur l’image que tu préfères pour chaque passage : Forge retient tes goûts pour la suite.</p></div></div>
          <button className="icon-btn ghost" onClick={close} aria-label="Fermer"><X size={16} /></button>
        </div>
        <div className="takes-row" role="radiogroup" aria-label={`Passage ${cur + 1}`}>
          {TAKE_IDS.map((id) => (
            <button key={id} role="radio" aria-checked={pick[cur] === id} className={`take${pick[cur] === id ? ' on' : ''}`} title={TAKES[id].hint} onClick={() => choose(cur, id)}>
              <canvas ref={canvas(id)} width={W} height={H} />
              <b>{TAKES[id].label}</b>{advised[cur] === id && <small>conseillée ici</small>}
            </button>
          ))}
        </div>
        <div className="takes-say">
          <button className="icon-btn" onClick={() => setPlaying((v) => !v)} aria-label={playing ? 'Pause' : 'Lire le passage'}>{playing ? <Pause size={16} /> : <Play size={16} />}</button>
          <p>« {part.text} »{handSet(src, part) && <small> Tu as réglé ce passage à la main : il reste le même dans les trois versions.</small>}</p>
        </div>
        <div className="takes-parts" role="tablist" aria-label="Passages">
          {parts.map((q, i) => (
            <button key={q.s} role="tab" aria-selected={i === cur} className={`tk-${pick[i]}${i === cur ? ' on' : ''}`} style={{ flexGrow: q.e - q.s }} title={`${fmtTime(q.s)} · ${TAKES[pick[i]].label}`} onClick={() => { setPlaying(false); setCur(i); }}>{TAKES[pick[i]].label}</button>
          ))}
        </div>
        <div className="modal-foot">
          <button className="btn ghost sm" disabled={pick.every((t) => t === pick[cur])} onClick={() => setPick(parts.map(() => pick[cur]))}>« {TAKES[pick[cur]].label} » partout</button>
          <button className="btn primary" onClick={apply}>Garder ce montage</button>
        </div>
      </div>
    </div>
  );
}
