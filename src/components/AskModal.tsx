import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { X } from 'lucide-react';
import { asked, onAsk, type Question } from '../lib/ask';

export function AskModal() {
  const a = useSyncExternalStore(onAsk, asked);
  return a ? <Ask key={a.q.title} q={a.q} done={a.done} /> : null;
}
function Ask({ q, done }: { q: Question; done: (a: { text: string; also: string } | null) => void }) {
  const [text, setText] = useState(q.value ?? ''), [also, setAlso] = useState(q.also?.value ?? ''), field = useRef<HTMLInputElement & HTMLTextAreaElement>(null);
  useEffect(() => { field.current?.focus(); field.current?.select(); }, []);
  const send = () => done({ text, also });
  const common = { ref: field, className: 'input', value: text, placeholder: q.placeholder, 'aria-label': q.title, onChange: (e: { target: { value: string } }) => setText(e.target.value) };
  return (
    <div className="modal-back ask-back" onMouseDown={(e) => e.target === e.currentTarget && done(null)}>
      <form className="modal ask-modal" role="dialog" aria-label={q.title} onSubmit={(e) => { e.preventDefault(); send(); }} onKeyDown={(e) => { if (e.key === 'Escape') { e.stopPropagation(); done(null); } if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) send(); }}>
        <div className="modal-head"><div className="modal-title"><div><h2>{q.title}</h2>{q.help && <p>{q.help}</p>}</div></div><button type="button" className="icon-btn ghost" onClick={() => done(null)} aria-label="Fermer"><X size={18} /></button></div>
        {q.long ? <textarea rows={4} {...common} /> : <input type="text" {...common} />}
        {q.also && <label className="ask-also">{q.also.label}<input type="text" className="input" value={also} onChange={(e) => setAlso(e.target.value)} /></label>}
        <div className="modal-foot"><button type="button" className="btn ghost" onClick={() => done(null)}>Annuler</button><button type="submit" className="btn primary">{q.ok ?? 'Valider'}</button></div>
      </form>
    </div>
  );
}
