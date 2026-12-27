import { useEffect, useMemo, useSyncExternalStore } from 'react';
import { Copy, Smartphone, X } from 'lucide-react';
import { encode } from 'uqr';
import { setUI } from '../store';
import { toast } from './Toast';
import { closePhone, onPhone, openPhone, phoneState } from '../lib/phone';

/** one code to scan: the film plays on the phone, under the buttons of the application it is made for */
export function PhoneModal() {
  const s = useSyncExternalStore(onPhone, phoneState);
  const close = () => setUI({ phoneOpen: false });
  useEffect(() => { void openPhone().catch((e: Error) => toast(`Le lien avec le téléphone n’a pas pu s’ouvrir : ${e.message}`, 'error')); return closePhone; }, []);
  useEffect(() => { const k = (e: KeyboardEvent) => { if (e.key === 'Escape') close(); }; window.addEventListener('keydown', k); return () => window.removeEventListener('keydown', k); }, []);
  // dark squares on white with a clear margin, whatever the theme: what a camera reads best
  const code = useMemo(() => {
    if (!s.address) return null;
    const { data, size } = encode(s.address, { ecc: 'M', border: 3 });
    return { size, d: data.flatMap((row, y) => row.flatMap((on, x) => (on ? [`M${x} ${y}h1v1h-1z`] : []))).join('') };
  }, [s.address]);
  const pct = `${Math.round(s.x * 100)} %`, seen = s.phones > 0;
  const say = s.step === 'erreur' ? s.note ?? 'La vidéo n’a pas pu être préparée.'
    : s.step === 'prepare' ? `${s.note ?? 'Je prépare la vidéo'} · ${pct}`
      : s.step === 'envoie' ? `Envoi au téléphone · ${pct}`
        : s.step === 'joue' ? 'La vidéo est sur ton téléphone.' : 'Vidéo prête. Scanne le code.';
  return (
    <div className="modal-back" onMouseDown={(e) => e.target === e.currentTarget && close()}>
      <div className="modal phone-modal" role="dialog" aria-labelledby="ph-title">
        <div className="modal-head">
          <div className="modal-title">
            <span className="modal-ico"><Smartphone size={18} /></span>
            <div><h2 id="ph-title">Voir sur mon téléphone</h2><p>Scanne avec l’appareil photo : la vidéo joue comme dans TikTok, avec ses boutons par-dessus.</p></div>
          </div>
          <button className="icon-btn ghost" onClick={close} aria-label="Fermer"><X size={18} /></button>
        </div>
        <div className="phone-code">
          {code && <svg viewBox={`0 0 ${code.size} ${code.size}`} role="img" aria-label="Code à scanner" shapeRendering="crispEdges"><rect width={code.size} height={code.size} fill="#fff" /><path d={code.d} fill="#000" /></svg>}
        </div>
        <p className={s.step === 'erreur' ? 'error-box' : 'phone-say'} role="status">{seen && s.step !== 'joue' ? 'Téléphone relié. ' : ''}{say}</p>
        {!!s.marks && <p className="phone-say">{s.marks > 1 ? `${s.marks} moments notés` : 'Un moment noté'} : tu les retrouves sur la timeline.</p>}
        {(!!s.checked || !!s.changed) && <p className="phone-say">{[s.checked && `${s.checked} case${s.checked > 1 ? 's' : ''} gardée${s.checked > 1 ? 's' : ''}`, s.changed && `${s.changed} changée${s.changed > 1 ? 's' : ''}`].filter(Boolean).join(', ')} depuis ton téléphone.</p>}
        {(s.step === 'prepare' || s.step === 'envoie') && <div className="progress"><div style={{ width: pct }} /></div>}
        {s.alone && <p className="error-box">Ce réseau bloque la mise en relation avec le téléphone. Essaie un autre Wi-Fi, ou le partage de connexion du téléphone.</p>}
        <p className="help">« Valider les cases » : balaie à droite pour garder, à gauche pour changer. En pause, « À revoir ici » note le moment dans Forge. Téléphone et ordinateur sur le même Wi-Fi de préférence. La vidéo passe directement de l’un à l’autre, sans être mise en ligne. Garde cette fenêtre ouverte pendant l’envoi. <button className="link-btn" onClick={() => { void navigator.clipboard.writeText(s.address).then(() => toast('Lien copié'), () => toast('Le navigateur refuse la copie', 'error')); }}><Copy size={12} /> Copier le lien</button></p>
      </div>
    </div>
  );
}
