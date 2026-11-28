import { useEffect } from 'react';
import { Keyboard, X } from 'lucide-react';
import { setUI } from '../store';
import { SHORTCUTS } from '../lib/shortcuts';

export function ShortcutsModal() {
  const close = () => setUI({ shortcutsOpen: false });
  useEffect(() => {
    const k = (e: KeyboardEvent) => { if (e.key === 'Escape' || e.key === '?') { e.preventDefault(); close(); } };
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, []);
  const groups = [...new Set(SHORTCUTS.map((s) => s.group))];
  return (
    <div className="modal-back" onMouseDown={(e) => e.target === e.currentTarget && close()}>
      <div className="modal shortcuts-modal" role="dialog" aria-labelledby="kb-title">
        <header className="modal-head">
          <div className="modal-title">
            <span className="modal-ico"><Keyboard size={18} /></span>
            <div><h2 id="kb-title">Raccourcis clavier</h2><p>Les mêmes gestes que dans les logiciels de montage.</p></div>
          </div>
          <button className="icon-btn ghost" onClick={close} aria-label="Fermer"><X size={18} /></button>
        </header>
        {groups.map((g) => (
          <section key={g} className="set-section">
            <h3>{g}</h3>
            <ul className="shortcuts">
              {SHORTCUTS.filter((s) => s.group === g).map((s) => (
                <li key={s.label}><span className="kb">{s.keys.map((k) => <kbd key={k}>{k}</kbd>)}</span>{s.label}</li>
              ))}
            </ul>
          </section>
        ))}
      </div>
    </div>
  );
}
