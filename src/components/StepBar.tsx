import { useEffect, useMemo, useRef, useState } from 'react';
import { Check, Circle, AlertTriangle, Info, ChevronRight } from 'lucide-react';
import { getState, setUI, useStore } from '../store';
import type { CheckState } from '../lib/studios';
import { STEPS, stepChecks, stepsReady, stepStudio, nextAction, type StepId } from '../lib/next';
import { commands } from '../lib/commands';

const STATE_ICON: Record<CheckState, typeof Check> = { ok: Check, todo: Circle, warn: AlertTriangle, info: Info };
const STATE_FR: Record<CheckState, string> = { ok: 'fait', todo: 'à faire', warn: 'à vérifier', info: 'information' };

/**
 * The four steps, inside the top bar. A step shows the main area it works in and a small panel: what is still
 * needed (read from the project), its few main commands, and all the others behind « Plus ».
 */
export function StepBar() {
  const project = useStore((s) => s.project);
  const open = useStore((s) => !!s.ui.studioPanel);
  const [at, setAt] = useState<StepId>('matter');
  const [more, setMore] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const ready = useMemo(() => stepsReady(project), [project]);
  const next = ready.indexOf(false);
  const cur = STEPS.find((s) => s.id === at)!;
  const checks = useMemo(() => (open ? stepChecks(project, cur) : []), [open, project, cur]);
  const cmds = useMemo(() => (open ? commands().filter((c) => c.studios?.some((x) => cur.studios.includes(x)) && (!c.when || c.when())) : []), [open, cur]);

  useEffect(() => {
    if (!open) return;
    const away = (e: MouseEvent) => { if (!ref.current?.contains(e.target as Node)) setUI({ studioPanel: false }); };
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') setUI({ studioPanel: false }); };
    window.addEventListener('mousedown', away); window.addEventListener('keydown', esc);
    return () => { window.removeEventListener('mousedown', away); window.removeEventListener('keydown', esc); };
  }, [open]);

  const choose = (id: StepId) => {
    if (open && at === id) { setUI({ studioPanel: false }); return; }
    const p = getState().project, s = stepStudio(p, STEPS.find((x) => x.id === id)!), edited = nextAction(p)?.id === 'export';
    setAt(id); setMore(false);
    // pages are worked on in « Découpe », a finished edit is watched; otherwise the area the user is in stays
    setUI({ studio: s.id, studioPanel: true, ...(id === 'matter' ? { mode: 'cut' as const } : id === 'edit' && p.aroll && !edited ? { mode: 'rush' as const } : edited ? { mode: 'preview' as const } : {}) });
  };
  const run = (id?: string) => { const c = id && commands().find((x) => x.id === id); if (!c) return; setUI({ studioPanel: false }); setTimeout(c.run, 0); };
  const main = cur.main.flatMap((id) => cmds.find((c) => c.id === id) ?? []), rest = cmds.filter((c) => !main.includes(c));
  const need = checks.filter((c) => c.state !== 'info'), extra = checks.filter((c) => c.state === 'info');

  return (
    <div className="stepbar" ref={ref}>
      <nav className="step-tabs" role="tablist" aria-label="Étapes">
        {STEPS.map((s, i) => (
          <button key={s.id} role="tab" aria-selected={open && at === s.id} aria-expanded={open && at === s.id}
            className={`step-tab${open && at === s.id ? ' on' : ''}${i === next ? ' next' : ''}${ready[i] ? ' ok' : ''}`}
            title={`${s.label} — ${s.hint}${ready[i] ? ' (prêt)' : ''}`} onClick={() => choose(s.id)}>
            <span className="step-n">{ready[i] ? <Check size={11} aria-label="prêt" /> : i + 1}</span><span className="step-label">{s.label}</span>
          </button>
        ))}
      </nav>
      {open && (
        <div className="studio-panel" role="region" aria-label={`Étape ${cur.label}`}>
          <div className="studio-panel-head"><b>{cur.label}</b><span className="help">{cur.hint}</span></div>
          <ul className="studio-checks">
            {[...need, ...(more ? extra : [])].map((c) => {
              const I = STATE_ICON[c.state];
              return (
                <li key={c.label} className={`sc-${c.state}`}>
                  <I size={14} aria-label={STATE_FR[c.state]} />
                  <span className="sc-label">{c.label}</span>
                  {c.detail && <span className="sc-detail">{c.detail}</span>}
                  {c.cmd && c.state !== 'ok' && <button className="btn ghost sm" onClick={() => run(c.cmd)}>{c.state === 'info' ? 'Ouvrir' : 'Faire'} <ChevronRight size={12} /></button>}
                </li>
              );
            })}
          </ul>
          <div className="studio-cmds">
            {main.map((c) => <button key={c.id} className="btn sm" title={c.label} onClick={() => run(c.id)}>{c.label.split(/ : | \(/)[0]}</button>)}
            {more && rest.map((c) => <button key={c.id} className="btn sm" onClick={() => run(c.id)}>{c.label}</button>)}
            {rest.length > 0 && <button className="link-btn" aria-expanded={more} onClick={() => setMore((v) => !v)}>{more ? 'Moins' : `Plus (${rest.length})`}</button>}
          </div>
        </div>
      )}
    </div>
  );
}
