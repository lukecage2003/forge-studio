import { useEffect, useSyncExternalStore } from 'react';
import { Check, Copy, Download, Link2, Loader2, Sparkles, X } from 'lucide-react';
import { setUI } from '../store';
import { claudeState, linkClaude, lookNow, onClaude } from '../claude/link';
import { ASK_CLAUDE, copyAsk } from '../claude/ask';

/** three steps, once: the extension, the link, the sentence to say. No key: the user's own Claude app does the looking. */
export function ClaudeModal() {
  const { link, doing } = useSyncExternalStore(onClaude, claudeState), on = link === 'on';
  const close = () => setUI({ claudeOpen: false });
  // the window is open to get it working: the extension is looked for every few seconds
  useEffect(() => { const t = window.setInterval(lookNow, 3000); return () => window.clearInterval(t); }, []);
  const steps = [
    { done: on, title: 'Ajoute Forge à l’app Claude', text: 'Télécharge le fichier, puis double-clique dessus : l’app Claude s’ouvre, clique « Installer ».',
      act: !on && <a className="btn sm" href="./forge-claude.mcpb" download="forge-claude.mcpb"><Download size={14} /> Télécharger</a> },
    { done: on, title: 'Relie Forge', text: on ? 'Forge et Claude se parlent.' : link === 'off' ? 'Si le navigateur demande l’accès à cet ordinateur, accepte.' : link === 'old' ? 'Ton extension est trop ancienne : télécharge-la de nouveau.' : 'J’attends l’app Claude : ouvre-la avec l’extension installée.',
      act: link === 'off' ? <button className="btn primary sm" onClick={() => linkClaude(true)}><Link2 size={14} /> Relier</button> : !on && <Loader2 size={16} className="spin" aria-label="Recherche de Claude" /> },
    { done: false, title: 'Demande à Claude', text: `Dépose ta voix et tes pages ici, puis écris dans l’app Claude : « ${ASK_CLAUDE} ».`,
      act: <button className={`btn sm ${on ? 'primary' : ''}`} onClick={() => void copyAsk()}><Copy size={14} /> Copier</button> },
  ];
  return (
    <div className="modal-back" onMouseDown={(e) => e.target === e.currentTarget && close()} onKeyDown={(e) => e.key === 'Escape' && close()}>
      <div className="modal claude-modal" role="dialog" aria-labelledby="cl-title">
        <div className="modal-head">
          <div className="modal-title">
            <span className="modal-ico"><Sparkles size={18} /></span>
            <div><h2 id="cl-title">Monter avec Claude</h2><p>Avec ton abonnement, sans clé. Claude regarde tes pages, choisit la case de chaque phrase, fait le montage et le vérifie.</p></div>
          </div>
          <button className="icon-btn ghost" onClick={close} aria-label="Fermer"><X size={18} /></button>
        </div>
        <ol className="claude-steps">
          {steps.map((s, i) => (
            <li key={s.title} className={s.done ? 'done' : ''}>
              <span>{s.done ? <Check size={14} /> : i + 1}</span>
              <div><b>{s.title}</b><small>{s.text}</small></div>
              {s.act}
            </li>
          ))}
        </ol>
        {doing && <p className="help" role="status">Claude {doing}…</p>}
        <p className="help">Il faut l’app Claude sur cet ordinateur (pas le site, ni le téléphone), et Forge doit rester ouvert. Les pages et le texte que Claude regarde lui sont envoyés, comme une image que tu lui donnes.{link !== 'off' && <> <button className="link-btn" onClick={() => linkClaude(false)}>Couper la liaison</button></>}</p>
      </div>
    </div>
  );
}
