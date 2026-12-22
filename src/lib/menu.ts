import { useSyncExternalStore } from 'react';

/** One menu at a time for the whole app: right click, long press, the menu key, or a « ▾ » button. */
export interface MenuEntry { label: string; run?: () => void; keys?: string; checked?: boolean; danger?: boolean; disabled?: boolean; title?: string; /** opens in place of the list, with a way back */ items?: MenuItem[] }
export type MenuItem = MenuEntry | '-';
export interface OpenMenu { x: number; y: number; items: MenuItem[]; title?: string; anchor?: HTMLElement }

let cur: OpenMenu | null = null;
const subs = new Set<() => void>();
const set = (m: OpenMenu | null) => { cur = m; subs.forEach((f) => f()); };
export const closeMenu = () => { if (cur) set(null); };
export const useMenu = () => useSyncExternalStore((f) => { subs.add(f); return () => subs.delete(f); }, () => cur);

/** no separator first, last or doubled (entries come and go with the context) */
export const tidy = (items: (MenuItem | false | null | undefined)[]): MenuItem[] => {
  const out: MenuItem[] = [];
  for (const i of items) if (i && !(i === '-' && (!out.length || out[out.length - 1] === '-'))) out.push(i);
  if (out[out.length - 1] === '-') out.pop();
  return out;
};

/** on an element's onContextMenu; from the keyboard the menu opens on the element itself */
export function contextMenu(e: React.MouseEvent, items: MenuItem[], title?: string) {
  if (!items.length) return;
  e.preventDefault(); e.stopPropagation();
  const r = e.currentTarget.getBoundingClientRect();
  const byKey = !e.clientX && !e.clientY;
  set({ x: byKey ? r.left + 12 : e.clientX, y: byKey ? r.top + 12 : e.clientY, items, title });
}
/** under a button; a second click closes it */
export function buttonMenu(e: React.MouseEvent<HTMLElement>, items: MenuItem[], title?: string) {
  const el = e.currentTarget;
  if (cur?.anchor === el) { set(null); return; }
  const r = el.getBoundingClientRect();
  set({ x: r.left, y: r.bottom + 4, items, title, anchor: el });
}
