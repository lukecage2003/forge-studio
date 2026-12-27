import { useSyncExternalStore } from 'react';
import { Mic, X } from 'lucide-react';
import { ear, onEar, stopEar } from '../lib/voiceOrders';

const SAY = { ouvre: 'J’ouvre le micro…', ecoute: 'Je t’écoute', entend: 'Je t’écoute…', comprend: 'Je comprends…', lecture: 'Mets en pause pour me parler' };
/** what Forge hears while the voice edits: the words, and what was done with them */
export function EarPill() {
  const s = useSyncExternalStore(onEar, ear); if (!s.on) return null;
  return (
    <div className={`ear-pill ${s.step}`} role="status" aria-live="polite">
      <Mic size={16} />
      <div><b>{s.note ?? SAY[s.step]}</b><span>{s.said ? <>« {s.said.replace(/[.!?]+$/, '')} »{s.did && ` · ${s.did}`}</> : 'Dis « change cette case », « plus longtemps », « suivante », « annule ».'}</span></div>
      <button className="icon-btn ghost" onClick={stopEar} aria-label="Arrêter d’écouter"><X size={15} /></button>
    </div>
  );
}
