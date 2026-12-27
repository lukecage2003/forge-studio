import { readCalendar, type Planned } from '../engine/calendar';

/** the calendar of the posts, kept in this browser like the channel's habits */
const KEY = 'forge.calendar', ears = new Set<() => void>();
let list: Planned[] | null = null;
export function calendar(): Planned[] { try { return (list ??= readCalendar(JSON.parse(localStorage.getItem(KEY) ?? '[]'))); } catch { return (list ??= []); } }
export function setCalendar(f: (l: Planned[]) => Planned[]) { list = readCalendar(f(calendar())); try { localStorage.setItem(KEY, JSON.stringify(list)); } catch { /* storage blocked: this session only */ } ears.forEach((e) => e()); }
export const onCalendar = (f: () => void) => { ears.add(f); return () => { ears.delete(f); }; };
