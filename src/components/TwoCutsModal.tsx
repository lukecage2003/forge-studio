import { useMemo, useState } from 'react';
import { Columns2, Pause, Play, Shuffle, X } from 'lucide-react';
import { getState, setUI, update } from '../store';
import { handSet, otherCuts, partAt, withPart } from '../engine/cuts';
import { toast } from './Toast';
import { usePassage } from './usePassage';

/** one passage of the edit beside another way to show it: the same voice, one click keeps the best */
export function TwoCutsModal({ at }: { at: number }) {
  const [src] = useState(() => getState().project);
  const { parts, i } = useMemo(() => partAt(src, at), [src, at]), part = parts[i];
  const others = useMemo(() => (part ? otherCuts(src, part) : []), [src, part]);
  const [n, setN] = useState(0), [pick, setPick] = useState<'mine' | 'other'>('mine');
  const other = others[n % Math.max(1, others.length)], made = useMemo(() => other?.make(), [other]);
  const list = useMemo(() => [{ id: 'mine', p: src }, ...(made ? [{ id: 'other', p: made }] : [])], [src, made]);
  const { playing, setPlaying, W, H, canvas } = usePassage(list, part, pick);
  const close = () => setUI({ twoCuts: undefined });
  const keep = () => {
    if (pick === 'other' && made) {
      const x = withPart(src, made, parts, i);
      // an analysis that ended while the window was open keeps its result
      update((p) => ({ ...x, pages: p.pages }));
      toast('Ce passage est remplacé, le reste du montage n’a pas bougé (Ctrl+Z pour revenir).');
    }
    close();
  };
  return (
    <div className="modal-back" onClick={close}>
      <div className="modal takes-modal two" role="dialog" aria-label="Deux montages de ce passage" onClick={(e) => e.stopPropagation()}>
        <div className="modal-head">
          <div className="modal-title"><span className="modal-ico"><Columns2 size={18} /></span><div><h2>Deux montages de ce passage</h2><p>Même voix. Clique sur celui que tu préfères.</p></div></div>
          <button className="icon-btn ghost" onClick={close} aria-label="Fermer"><X size={16} /></button>
        </div>
        {!part || !made ? <p className="takes-none">Rien d’autre à proposer ici : tu as réglé ce passage à la main, ou il n’a pas encore de voix.</p> : <>
          <div className="takes-row" role="radiogroup" aria-label="Montages">
            {([['mine', 'Ton montage', ''], ['other', other.label, other.hint]] as const).map(([id, label, hint]) => (
              <button key={id} role="radio" aria-checked={pick === id} className={`take${pick === id ? ' on' : ''}`} title={hint} onClick={() => setPick(id)}>
                <canvas ref={canvas(id)} width={W} height={H} /><b>{label}</b>
              </button>
            ))}
          </div>
          <div className="takes-say">
            <button className="icon-btn" onClick={() => setPlaying((v) => !v)} aria-label={playing ? 'Pause' : 'Lire le passage'}>{playing ? <Pause size={16} /> : <Play size={16} />}</button>
            <p>« {part.text} »{handSet(src, part) && <small> Tu as réglé ce passage à la main : ce que tu as choisi reste.</small>}</p>
          </div>
        </>}
        <div className="modal-foot">
          {others.length > 1 && <button className="btn ghost sm" onClick={() => { setPlaying(false); setN((v) => v + 1); setPick('mine'); }}><Shuffle size={14} /> Une autre proposition</button>}
          <button className="btn primary" onClick={keep}>{pick === 'other' ? 'Garder celui-ci' : 'Garder le mien'}</button>
        </div>
      </div>
    </div>
  );
}
