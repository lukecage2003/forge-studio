import { useState, useSyncExternalStore } from 'react';
import { onTab, tabState, goOnHere } from '../lib/oneTab';

/** Forge open twice: which tab goes on? (lib/oneTab) */
export function TwoTabs() {
  const st = useSyncExternalStore(onTab, tabState), [busy, setBusy] = useState(false);
  const go = () => { setBusy(true); void goOnHere().finally(() => setBusy(false)); };
  if (st === 'asleep') return (
    <div className="modal-back stale-back" role="alertdialog" aria-labelledby="tabs-title">
      <div className="modal stale-modal">
        <h2 id="tabs-title">Tu continues dans l’autre onglet</h2>
        <p>Pour que rien ne s’efface, cet onglet n’enregistre plus. Ton travail est dans l’autre.</p>
        <div className="stale-actions"><button className="btn primary" disabled={busy} onClick={go}>Reprendre ici</button></div>
      </div>
    </div>
  );
  if (st === 'two') return (
    <div className="update-bar" role="status">
      <span>Forge est déjà ouvert dans un autre onglet : les deux écriraient sur le même projet.</span>
      <button className="btn sm primary" disabled={busy} onClick={go}>Continuer ici</button>
    </div>
  );
  return null;
}
