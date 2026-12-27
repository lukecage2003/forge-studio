/**
 * THE CALENDAR — what comes out and when: videos being edited, and ideas with no project yet. A month at a time, weeks
 * from Monday. Forge publishes nothing by itself: it keeps the dates, fills them on request and gives them to the phone's
 * agenda. Pure.
 */
import { weekPlan, type PlanItem, type Slot } from './schedule';

export interface Planned { id: string; name: string; /** YYYY-MM-DD */ date: string; time: string; lang: 'fr' | 'en'; /** the project it is; none: an idea */ project?: string; done?: boolean }
export const dayKey = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
export const byTime = (a: Planned, b: Planned) => a.date.localeCompare(b.date) || a.time.localeCompare(b.time) || a.name.localeCompare(b.name);

/** the days a month shows: whole weeks, Monday first */
export function monthDays(year: number, month: number): { date: string; day: number; out: boolean }[] {
  const first = new Date(year, month, 1), lead = (first.getDay() + 6) % 7, days = new Date(year, month + 1, 0).getDate(), n = Math.ceil((lead + days) / 7) * 7;
  return Array.from({ length: n }, (_, i) => { const d = new Date(year, month, 1 - lead + i); return { date: dayKey(d), day: d.getDate(), out: d.getMonth() !== ((month % 12) + 12) % 12 }; });
}
/** the videos that have no date yet, on the days still free, by the same rules as the week plan */
export function fillCalendar(have: Planned[], items: PlanItem[], start: Date, hours: { fr: string; en: string }, langOf: (i: PlanItem) => 'fr' | 'en'): Planned[] {
  const known = new Set(have.map((p) => p.project).filter(Boolean)), fresh = items.filter((i) => !known.has(i.id));
  return fresh.length ? [...have, ...weekPlan(fresh, start, hours, langOf, have).map((s) => ({ id: `p_${s.id}`, project: s.id, name: s.name, date: s.date, time: s.time, lang: s.lang }))].sort(byTime) : have;
}
/** the dates of a prepared week, kept: a video already in the calendar moves to its new date */
export function keepSlots(have: Planned[], slots: Slot[]): Planned[] { const ids = new Set(slots.map((s) => s.id)); return [...have.filter((p) => !p.project || !ids.has(p.project) || p.done), ...slots.filter((s) => !have.some((p) => p.project === s.id && p.done)).map((s) => ({ id: `p_${s.id}`, project: s.id, name: s.name, date: s.date, time: s.time, lang: s.lang }))].sort(byTime); }
export const isLate = (p: Planned, now: Date) => !p.done && `${p.date}T${p.time}` < `${dayKey(now)}T${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
/** what is still to come, for the agenda of the phone */
export const toCome = (l: Planned[], now: Date): Slot[] => l.filter((p) => !p.done && !isLate(p, now)).sort(byTime).map((p) => ({ id: p.id, name: p.name, date: p.date, time: p.time, lang: p.lang, why: p.project ? 'montage dans Forge' : 'idée à monter' }));
/** the longest wait without a post in the days ahead, said when it is long */
export function gapAhead(l: Planned[], now: Date): { days: number; from: string } | null {
  const days = [dayKey(now), ...new Set(l.filter((p) => p.date >= dayKey(now)).map((p) => p.date).sort())]; let best: { days: number; from: string } | null = null;
  for (let i = 1; i < days.length; i++) { const d = Math.round((Date.parse(`${days[i]}T12:00`) - Date.parse(`${days[i - 1]}T12:00`)) / 864e5) - 1; if (d >= 4 && d > (best?.days ?? 0)) best = { days: d, from: days[i - 1] }; }
  return best;
}
/** what storage gave back, checked: a damaged entry never empties the calendar */
export function readCalendar(v: unknown): Planned[] {
  if (!Array.isArray(v)) return [];
  return (v as Partial<Planned>[]).filter((p) => p && typeof p.id === 'string' && typeof p.name === 'string' && /^\d{4}-\d\d-\d\d$/.test(p.date ?? '') && !Number.isNaN(Date.parse(p.date!))).map((p) => ({ id: p.id!, name: p.name!, date: p.date!, time: /^\d\d:\d\d$/.test(p.time ?? '') ? p.time! : '18:00', lang: p.lang === 'en' ? 'en' as const : 'fr' as const, ...(p.project ? { project: String(p.project) } : {}), ...(p.done ? { done: true } : {}) })).sort(byTime);
}
