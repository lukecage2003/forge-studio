import { useEffect } from 'react';
import { commands } from '../lib/commands';

/** the keys that belong to no command */
const KEYS: [string[], string][] = [
  [['Espace'], 'Lecture / pause'], [['←', '→'], 'Image par image (Maj : 1 s)'], [['J', 'K', 'L'], 'Relire 2 s · pause · lecture (Maj : image par image)'],
  [['S'], 'Couper au curseur'], [['[', ']'], 'Raccourcir le début ou la fin'], [['Alt'], 'en tirant un plan : la suite reste calée sur la voix'],
  [['Suppr'], 'Supprimer la sélection'], [['Ctrl', 'Z'], 'Annuler (Maj : rétablir)'], [['Ctrl', 'V'], 'Importer l’image ou le fichier copié'],
  [['A'], 'Montage auto'], [['1', '2', '3'], 'Rush · Découpe · Aperçu'], [['Ctrl', 'K'], 'Toutes les commandes'], [['?'], 'Cette fiche'],
];
export function ShortcutList() {
  return <ul className="shortcuts">{KEYS.map(([k, l]) => <li key={l}>{k.map((x) => <kbd key={x}>{x}</kbd>)} {l}</li>)}</ul>;
}
/** « ? »: every key of Forge on one card (idea of the shortcut sheets built on tinykeys) */
export function ShortcutSheet({ onClose }: { onClose: () => void }) {
  useEffect(() => { const h = (e: KeyboardEvent) => { if (e.key === 'Escape' || e.key === '?') { e.preventDefault(); e.stopPropagation(); onClose(); } }; window.addEventListener('keydown', h, true); return () => window.removeEventListener('keydown', h, true); }, [onClose]);
  return (
    <div className="modal-back palette-back" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="palette keys-sheet" role="dialog" aria-label="Raccourcis clavier">
        <h2>Raccourcis clavier</h2>
        <ShortcutList />
        <p className="muted">{commands().length} commandes en tout : Ctrl K, puis tape ce que tu veux faire, même avec une faute.</p>
      </div>
    </div>
  );
}
