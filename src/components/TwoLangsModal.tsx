import { useEffect, useRef, useState } from 'react';
import { Languages, X } from 'lucide-react';
import { narration } from '../engine/narration';
import { sameSentence, untranslated } from '../engine/twoLangs';
import { getState, setUI, update, useProject } from '../store';

/** the second language read again, sentence by sentence: what the voice says, and what is written under the subtitles */
export function TwoLangsModal() {
  const p = useProject(), two = p.twoLangs, close = () => setUI({ langsOpen: false }), here = useRef<HTMLInputElement>(null);
  const [rows, setRows] = useState(() => { const seen = new Set<string>(); return narration(p).sentences.filter((s) => { const k = sameSentence(s.text); return k && !seen.has(k) && !!seen.add(k); }).map((s) => ({ of: s.text.replace(/\s+/g, ' ').trim(), at: s.s, text: two?.lines.find((l) => sameSentence(l.of) === sameSentence(s.text))?.text ?? '' })); });
  const now = getState().ui.playhead, at = Math.max(0, rows.findLastIndex((r) => r.at <= now + 0.05));
  useEffect(() => { here.current?.scrollIntoView({ block: 'center' }); here.current?.focus(); }, []);
  if (!two) return null;
  const missing = untranslated(p).length;
  const save = () => { update((x) => ({ ...x, twoLangs: x.twoLangs && { ...x.twoLangs, lines: rows.filter((r) => r.text.trim()).map((r) => ({ of: r.of, text: r.text.trim() })) } })); close(); };
  return (
    <div className="modal-back" onMouseDown={(e) => e.target === e.currentTarget && close()}>
      <div className="modal langs-modal" role="dialog" aria-label="Relire la traduction">
        <div className="modal-head"><div className="modal-title"><Languages size={18} /><div><h2>Relire la traduction</h2><p>Ta phrase, puis ce qui s’écrit en {two.lang === 'en' ? 'anglais' : 'français'} sous les sous-titres. Une case vide n’affiche rien.</p></div></div><button className="icon-btn ghost" onClick={close} aria-label="Fermer"><X size={18} /></button></div>
        <div className="langs-list">{rows.map((r, i) => <label key={r.of}><span>{r.of}</span><input ref={i === at ? here : undefined} className="input" lang={two.lang} value={r.text} onChange={(e) => setRows((l) => l.map((q, k) => (k === i ? { ...q, text: e.target.value } : q)))} /></label>)}</div>
        <div className="modal-foot">{missing > 0 && <span className="muted">{missing} phrase{missing > 1 ? 's' : ''} sans traduction</span>}<button className="btn ghost" onClick={close}>Annuler</button><button className="btn primary" onClick={save}>Enregistrer</button></div>
      </div>
    </div>
  );
}
