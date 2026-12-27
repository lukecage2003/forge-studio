import { useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import { CalendarDays, ChevronLeft, ChevronRight, Download, Plus, X } from 'lucide-react';
import { dayKey, fillCalendar, gapAhead, isLate, monthDays, toCome, type Planned } from '../engine/calendar';
import { langOf } from '../engine/lang';
import { toIcs } from '../engine/schedule';
import { calendar, onCalendar, setCalendar } from '../lib/calendar';
import { getChannel } from '../lib/channel';
import { download, uid } from '../lib/util';
import { getState, setUI } from '../store';
import { toast } from './Toast';

const say = (date: string, o: Intl.DateTimeFormatOptions = { weekday: 'long', day: 'numeric', month: 'long' }) => new Date(`${date}T12:00`).toLocaleDateString('fr-FR', o);

/** the month of the posts: a click on a day adds, a post slides from one day to another */
export function CalendarModal() {
  const list = useSyncExternalStore(onCalendar, calendar), now = new Date(), today = dayKey(now);
  const [at, setAt] = useState({ y: now.getFullYear(), m: now.getMonth() }), [pick, setPick] = useState<{ day: string; id?: string } | null>(null), [over, setOver] = useState('');
  const days = useMemo(() => monthDays(at.y, at.m), [at]), item = pick?.id ? list.find((p) => p.id === pick.id) : undefined;
  const close = () => setUI({ calendarOpen: false }), move = (k: number) => { const d = new Date(at.y, at.m + k, 1); setAt({ y: d.getFullYear(), m: d.getMonth() }); };
  useEffect(() => { const k = (e: KeyboardEvent) => { if (e.key === 'Escape') close(); }; window.addEventListener('keydown', k); return () => window.removeEventListener('keydown', k); }, []);
  const hours = () => getChannel().postHours ?? { fr: '18:00', en: '21:00' };
  const change = (id: string, f: Partial<Planned>) => setCalendar((l) => l.map((p) => (p.id === id ? { ...p, ...f } : p)));
  const fill = async () => {
    const { listProjects } = await import('../lib/studio'), here = getState().project, chLang = getChannel().lang;
    const all = [...(here.shots.length ? [{ id: here.id, name: here.name }] : []), ...(await listProjects()).filter((m) => m.id !== here.id && m.status !== 'publie' && m.shots > 0).map((m) => ({ id: m.id, name: m.name }))];
    const start = new Date(); start.setDate(start.getDate() + 1); const before = calendar().length;
    setCalendar((l) => fillCalendar(l, all, start, hours(), (i) => (i.id === here.id ? langOf(here) : chLang)));
    const n = calendar().length - before; toast(n ? `${n} vidéo${n > 1 ? 's' : ''} placée${n > 1 ? 's' : ''} sur les jours libres.` : 'Tous tes projets ont déjà une date.');
  };
  const agenda = () => { const l = toCome(list, new Date()); if (!l.length) { toast('Aucune vidéo à venir dans le calendrier.', 'error'); return; } download(new Blob([toIcs(l, new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d+/, ''))], { type: 'text/calendar' }), 'calendrier-forge.ics'); toast('Ouvre ce fichier sur ton téléphone : chaque vidéo entre dans ton agenda, avec un rappel.'); };
  const open = async (id: string) => { const { openProject } = await import('../lib/studio'); if (await openProject(id)) close(); else toast('Ce projet n’est plus sur cet ordinateur.', 'error'); };
  const gap = gapAhead(list, now);
  return (
    <div className="modal-back" onMouseDown={(e) => e.target === e.currentTarget && close()}>
      <div className="modal cal-modal" role="dialog" aria-labelledby="cal-title">
        <div className="modal-head">
          <div className="modal-title"><span className="modal-ico"><CalendarDays size={18} /></span><div><h2 id="cal-title">Calendrier</h2><p>Clique sur un jour pour ajouter une vidéo. Fais-la glisser pour changer sa date.</p></div></div>
          <button className="icon-btn ghost" onClick={close} aria-label="Fermer"><X size={18} /></button>
        </div>
        <div className="cal-bar">
          <button className="icon-btn" onClick={() => move(-1)} aria-label="Mois précédent"><ChevronLeft size={16} /></button>
          <b>{new Date(at.y, at.m, 1).toLocaleDateString('fr-FR', { month: 'long', year: 'numeric' })}</b>
          <button className="icon-btn" onClick={() => move(1)} aria-label="Mois suivant"><ChevronRight size={16} /></button>
          <span className="grow" />
          <button className="btn sm" onClick={() => void fill()}>Placer mes projets</button>
          <button className="btn sm ghost" onClick={agenda}><Download size={13} /> Vers mon agenda</button>
        </div>
        <div className="cal-grid" role="grid">
          {['lun.', 'mar.', 'mer.', 'jeu.', 'ven.', 'sam.', 'dim.'].map((d) => <span key={d} className="cal-name">{d}</span>)}
          {days.map((d) => (
            <div key={d.date} role="gridcell" aria-label={say(d.date)} tabIndex={0} className={`cal-day${d.out ? ' out' : ''}${d.date === today ? ' today' : ''}${over === d.date ? ' over' : ''}${pick?.day === d.date ? ' on' : ''}`}
              onClick={() => setPick({ day: d.date })} onKeyDown={(e) => { if (e.key === 'Enter' && e.target === e.currentTarget) setPick({ day: d.date }); }}
              onDragOver={(e) => { e.preventDefault(); setOver(d.date); }} onDragLeave={() => setOver('')} onDrop={(e) => { e.preventDefault(); setOver(''); const id = e.dataTransfer.getData('text/plain'); if (list.some((p) => p.id === id)) change(id, { date: d.date }); }}>
              <span className="cal-num">{d.day}</span>
              {list.filter((p) => p.date === d.date).map((p) => <button key={p.id} draggable onDragStart={(e) => e.dataTransfer.setData('text/plain', p.id)} className={`cal-item${p.done ? ' done' : isLate(p, now) ? ' late' : p.project ? '' : ' idea'}`} title={`${p.time} · ${p.name}`} onClick={(e) => { e.stopPropagation(); setPick({ day: d.date, id: p.id }); }}>{p.name}</button>)}
            </div>
          ))}
        </div>
        {item ? (
          <div className="cal-edit" key={item.id}>
            <input className="input" aria-label="Titre" value={item.name} onChange={(e) => change(item.id, { name: e.target.value })} />
            <input type="date" className="input" aria-label="Date" value={item.date} onChange={(e) => e.target.value && change(item.id, { date: e.target.value })} />
            <input type="time" className="input" aria-label="Heure" value={item.time} onChange={(e) => e.target.value && change(item.id, { time: e.target.value })} />
            <label className="cal-done"><input type="checkbox" checked={!!item.done} onChange={(e) => change(item.id, { done: e.target.checked })} /> Publiée</label>
            {item.project && <button className="btn sm" onClick={() => void open(item.project!)}>Ouvrir le projet</button>}
            <button className="btn sm ghost" onClick={() => { setCalendar((l) => l.filter((p) => p.id !== item.id)); setPick(null); }}>Enlever</button>
          </div>
        ) : pick ? <Add key={pick.day} day={pick.day} have={list} add={(name, project, lang) => { const id = uid('c_'); setCalendar((l) => [...l, { id, name, project, date: pick.day, time: hours()[lang], lang }]); setPick({ day: pick.day, id }); }} />
          : <p className="cal-say">{gap ? `Rien de prévu pendant ${gap.days} jours après le ${say(gap.from, { day: 'numeric', month: 'long' })}.` : list.length ? 'En bleu tes montages, en pointillé tes idées, en vert ce qui est publié, en orange ce qui est en retard.' : 'Rien de prévu pour l’instant.'}</p>}
      </div>
    </div>
  );
}

/** a video for a day: an idea typed, or the project that is open */
function Add({ day, have, add }: { day: string; have: Planned[]; add: (name: string, project: string | undefined, lang: 'fr' | 'en') => void }) {
  const [name, setName] = useState(''), p = getState().project, free = p.shots.length > 0 && !have.some((x) => x.project === p.id);
  return (
    <form className="cal-edit" onSubmit={(e) => { e.preventDefault(); if (name.trim()) add(name.trim(), undefined, getChannel().lang); }}>
      <b>{say(day)}</b>
      <input className="input" autoFocus placeholder="Idée de vidéo" aria-label="Idée de vidéo" value={name} onChange={(e) => setName(e.target.value)} />
      <button className="btn sm primary" type="submit" disabled={!name.trim()}><Plus size={13} /> Ajouter</button>
      {free && <button className="btn sm" type="button" onClick={() => add(p.name, p.id, langOf(p))}>Ajouter « {p.name.slice(0, 28)} »</button>}
    </form>
  );
}
