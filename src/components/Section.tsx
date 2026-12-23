import { useState, type ReactNode } from 'react';
import { ChevronRight } from 'lucide-react';

const FOLDS = 'forge.folds';
const foldsRead = (): Record<string, boolean> => { try { return JSON.parse(localStorage.getItem(FOLDS) ?? '{}') as Record<string, boolean>; } catch { return {}; } };
/** a section opens and folds from its title, and stays as the user left it; `fold`: folded until asked for, `now` tells its setting meanwhile */
export function Section({ title, children, aside, fold = false, now }: { title: string; children: ReactNode; aside?: ReactNode; fold?: boolean; now?: string }) {
  const key = title.replace(/ · .*/, ''), [open, setOpen] = useState(() => foldsRead()[key] ?? !fold);
  const turn = () => { setOpen(!open); try { localStorage.setItem(FOLDS, JSON.stringify({ ...foldsRead(), [key]: !open })); } catch { /* storage blocked */ } };
  return (
    <section className={`insp-section${open ? '' : ' folded'}`}>
      <div className="insp-head"><button className="insp-fold" aria-expanded={open} onClick={turn}><ChevronRight size={13} /><h3>{title}</h3>{!open && now && <span>{now}</span>}</button>{open && aside}</div>
      {open && children}
    </section>
  );
}
