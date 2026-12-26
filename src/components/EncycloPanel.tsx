import { useState } from 'react';
import { RefreshCw } from 'lucide-react';
import { setUI, useStore } from '../store';
import { inPcApp } from '../lib/pcApp';
import { toast } from './Toast';

const lib = () => import('../lib/encyclopedie');
const close = () => { setUI({ encyclo: undefined }); void lib().then((m) => m.forgetLaunch()); };

/** The script of the Encyclopédie Comics: on its way, just sent, or why it did not come and what to do (lib/encyclopedie) */
export function EncycloPanel() {
  const st = useStore((s) => s.ui.encyclo), [at, setAt] = useState('');
  if (!st) return null;
  const take = () => void lib().then((m) => m.importFromEncyclopedie());
  if (st.step === 'attente') return (
    <div className="update-bar encyclo-bar" role="status">
      <RefreshCw size={15} className="spin" />
      <span>Ton script arrive de l’Encyclopédie… {inPcApp() ? '' : 'Si le navigateur demande l’accès au réseau local, accepte.'}</span>
      <button className="btn sm ghost" onClick={close}>Masquer</button>
    </div>
  );
  if (st.step === 'propose') return (
    <div className="update-bar encyclo-bar" role="status">
      <span>L’Encyclopédie vient d’envoyer « {st.title} ».</span>
      <button className="btn sm primary" onClick={take}>Prendre ce script</button>
      <button className="btn sm ghost" onClick={() => { st.no(); setUI({ encyclo: undefined }); }}>Non merci</button>
    </div>
  );
  const retry = async () => {
    if (at.trim() && !(await lib()).setEncycloAddress(at)) { toast('Cette adresse n’est pas sur ton PC : elle commence par localhost ou 127.0.0.1.', 'error'); return; }
    take();
  };
  const elsewhere = st.why === 'absent' || st.why === 'adresse';
  return (
    <div className="modal-back stale-back" role="alertdialog" aria-labelledby="ency-title" aria-describedby="ency-text">
      <div className="modal stale-modal">
        <h2 id="ency-title">Ton script n’est pas arrivé</h2>
        <p id="ency-text">{st.why === 'rien' ? 'L’Encyclopédie répond, mais aucun script n’a été envoyé. Ouvre son Studio vidéo, puis clique « Envoyer à Forge ».'
          : st.why === 'vide' ? 'L’Encyclopédie a envoyé un script vide. Écris-le dans son Studio vidéo, puis renvoie-le.'
          : st.why === 'refus' ? 'Ton navigateur empêche ce site de parler à un programme de ton PC. Clique sur l’icône à gauche de l’adresse du site, autorise le réseau local, puis réessaie.'
          : st.why === 'adresse' ? 'L’Encyclopédie s’est ouverte à une adresse qui n’est pas celle de ton PC. Ouvre-la à son adresse habituelle, qui commence par localhost, puis renvoie le script.'
          : 'L’Encyclopédie ne répond pas. Laisse-la ouverte, puis réessaie.'}</p>
        {elsewhere && (
          <label className="encyclo-at">Son adresse a changé ? Copie-la ici depuis la barre d’adresse :
            <input value={at} placeholder="localhost:8777" spellCheck={false} onChange={(e) => setAt(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') void retry(); }} />
          </label>
        )}
        {!inPcApp() && (st.why === 'refus' || st.why === 'absent') && <p>L’application PC de Forge lit l’Encyclopédie directement, sans autorisation à donner.</p>}
        <div className="stale-actions">
          <button className="btn ghost" onClick={close}>Fermer</button>
          <button className="btn primary" onClick={() => void retry()}>Réessayer</button>
        </div>
      </div>
    </div>
  );
}
