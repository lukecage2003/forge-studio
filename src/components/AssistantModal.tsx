import { useEffect, useRef, useState } from 'react';
import { MessageSquareText, Mic, X, Loader2, Check, Lightbulb, Send, Play, Wand2 } from 'lucide-react';
import { getState, useStore, setUI, update } from '../store';
import { aiReady, applyAll, applyProposal, checkAfter, describe, message, placeOf, reply, type ChatMsg } from '../lib/assistant';
import { noteVerdict } from '../lib/verdicts';
import { seek } from '../engine/transport';
import { toast } from './Toast';

const QUICK = ['Que faire ensuite ?', 'Analyse cette vidéo', 'Trouve les passages trop longs', 'Propose un montage plus dynamique', 'Identifie les moments où je dois afficher une image', 'Prépare les sous-titres', 'Vérifie la cohérence de mon script', 'Propose une meilleure introduction'];

/** the conversation of each project stays while Forge is open */
const kept = new Map<string, ChatMsg[]>();

export function AssistantModal() {
  const project = useStore((s) => s.project.id);
  const [cmd, setCmd] = useState('');
  const [busy, setBusy] = useState(false);
  const [msgs, setMsgs] = useState<ChatMsg[]>(() => kept.get(project) ?? []);
  const live = useRef(msgs);
  const end = useRef<HTMLDivElement>(null);
  const box = useRef<HTMLInputElement>(null);
  const smart = aiReady();
  const close = () => setUI({ assistantOpen: false });
  const set = (m: ChatMsg[]) => { live.current = m; kept.set(project, m); setMsgs(m); };
  const mark = (id: number, done: ChatMsg['done']) => set(live.current.map((m) => (m.id === id ? { ...m, done: { ...m.done, ...done } } : m)));
  const ask = async (c: string) => {
    const text = c.trim();
    if (!text || busy) return;
    const before = live.current;
    set([...before, message('user', text)]); setCmd(''); setBusy(true);
    try {
      const r = await reply(text, before);
      if (r.last) mark(r.last.id, r.last.done);
      set([...live.current, r.msg]);
    } catch (e) { toast((e as Error).message, 'error'); set([...live.current, message('forge', `Je n’ai pas pu répondre : ${(e as Error).message}`)]); }
    setBusy(false); box.current?.focus();
  };
  useEffect(() => { end.current?.scrollIntoView({ block: 'end' }); }, [msgs, busy]);
  // opened by a command with a request: run it at once
  const pending = useStore((s) => s.ui.assistantAsk);
  useEffect(() => { if (pending) { setUI({ assistantAsk: undefined }); void ask(pending); } }, [pending]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <div className="modal-back" onMouseDown={(e) => e.target === e.currentTarget && close()}>
      <div className="modal assistant-modal" role="dialog" aria-labelledby="as-title">
        <div className="modal-head">
          <div className="modal-title">
            <span className="modal-ico"><MessageSquareText size={18} /></span>
            <div><h2 id="as-title">Assistant de montage</h2><p>Parle-lui normalement. Il propose, tu valides, tout s’annule avec Ctrl+Z.</p></div>
          </div>
          <button className="icon-btn ghost" onClick={close} aria-label="Fermer"><X size={18} /></button>
        </div>
        <div className="chat" role="log" aria-live="polite">
          {!msgs.length && <p className="muted">Pose une question sur ta vidéo ou dis ce que tu veux changer.</p>}
          {msgs.map((m) => <Message key={m.id} m={m} mark={(d) => mark(m.id, d)} close={close} say={(t) => set([...live.current, message('forge', t, { by: 'Forge, sans IA' })])} />)}
          {busy && <p className="muted chat-wait"><Loader2 size={14} className="spin" /> Je regarde…</p>}
          <div ref={end} />
        </div>
        {!msgs.length && <div className="chips">{QUICK.map((q) => <button key={q} className="chip" disabled={busy} onClick={() => void ask(q)}>{q}</button>)}</div>}
        <div className="key-row">
          <input ref={box} autoFocus className="input" value={cmd} placeholder="Ta demande…" onChange={(e) => setCmd(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && void ask(cmd)} aria-label="Demande à l’assistant" />
          <button className="btn" title="Corriger le montage à la voix" aria-label="Corriger le montage à la voix" onClick={() => { close(); void import('../lib/voiceOrders').then((m) => m.startEar()); }}><Mic size={15} /></button>
          <button className="btn primary" onClick={() => void ask(cmd)} disabled={busy || !cmd.trim()} aria-label="Envoyer">{busy ? <Loader2 size={15} className="spin" /> : <Send size={15} />}</button>
        </div>
        {!smart && <p className="help">Il répond ici sans internet, en lisant ton projet. Pour discuter librement du script : <button className="link-btn" onClick={() => { close(); setUI({ aiOpen: true }); }}>activer une IA gratuite</button> (sur ta carte graphique ou en ligne).</p>}
      </div>
    </div>
  );
}

function Message({ m, mark, close, say }: { m: ChatMsg; mark: (d: ChatMsg['done']) => void; close: () => void; say: (text: string) => void }) {
  if (m.from === 'user') return <p className="chat-me">{m.text}</p>;
  const waiting = m.fixes.filter((_, i) => !m.done['f' + i]).length + m.proposals.filter((p, i) => p.type !== 'note' && p.type !== 'command' && !m.done['p' + i]).length;
  const buttons = (key: string, run: () => void, at?: number, judge?: (ok: boolean) => void) => m.done[key]
    ? <span className="muted">{m.done[key] === 'ok' ? 'Appliqué' : 'Refusé'}</span>
    : (
      <div className="sg-btns">
        {at != null && <button className="btn sm ghost" onClick={() => seek(at)}>Voir</button>}
        <button className="btn sm primary" onClick={() => { const before = getState().project; judge?.(true); run(); mark({ [key]: 'ok' }); const c = getState().project !== before ? checkAfter(before) : ''; if (/vérifier/.test(c)) say(c); }}>Appliquer</button>
        <button className="btn sm ghost" onClick={() => { judge?.(false); mark({ [key]: 'no' }); }}>Refuser</button>
      </div>
    );
  return (
    <div className="chat-forge">
      <p className="chat-text">{m.text}</p>
      {m.found.map((f) => (
        <button key={f.at + f.text} className="chat-found" onClick={() => { seek(f.at); setUI({ mode: 'preview' }); close(); }}><Play size={12} /> {f.at.toFixed(1)} s · {f.text}</button>
      ))}
      {m.fixes.map((f, i) => (
        <div key={'f' + i} className={`sg ${m.done['f' + i] ?? ''}`}>
          <Check size={16} />
          <div className="sg-body"><strong>{f.label}</strong><span>{f.text}</span></div>
          {buttons('f' + i, () => update(f.apply))}
        </div>
      ))}
      {m.proposals.map((p, i) => p.type === 'command' ? (
        <button key={i} className="btn sm chat-cmd" onClick={() => { mark({ ['p' + i]: 'ok' }); close(); applyProposal(p); }}><Wand2 size={14} /> {describe(p)}</button>
      ) : (
        <div key={i} className={`sg ${m.done['p' + i] ?? ''}`}>
          {p.type === 'note' ? <Lightbulb size={16} /> : <Check size={16} />}
          <div className="sg-body"><strong>{describe(p)}</strong>{'raison' in p && p.raison && <span>{p.raison}</span>}</div>
          {p.type !== 'note' && buttons('p' + i, () => applyProposal(p), placeOf(p), (ok) => noteVerdict(getState().project, p, ok))}
        </div>
      ))}
      {waiting > 1 && <button className="btn sm" onClick={() => { const r = applyAll(m); mark(r.done); if (r.check) say(`${r.count} changement${r.count > 1 ? 's' : ''} appliqué${r.count > 1 ? 's' : ''}. ${r.check} Ctrl+Z annule le tout.`); }}>Tout appliquer ({waiting})</button>}
      {m.by && <p className="help">{m.by}{m.sent ? ` · ${m.sent}` : ''}</p>}
    </div>
  );
}
