/** Height of the timeline chosen by dragging its top edge, kept in this browser. Not chosen: a share of the window. */
const KEY = 'forge.timelineHeight', MIN = 130;
/** never so high that the picture has no room left */
export const heightIn = (v: number, win: number) => Math.round(Math.max(MIN, Math.min(v, Math.max(MIN, win * 0.62))));
let chosen: number | null = null;
const show = () => { const s = document.documentElement.style; if (chosen) s.setProperty('--tl-h', `${heightIn(chosen, innerHeight)}px`); else s.removeProperty('--tl-h'); const g = document.querySelector('.tl-grip'); if (g) for (const [k, v] of Object.entries(gripValues())) g.setAttribute(k, String(v)); };
/** what a screen reader says of the bar that sets the height of the timeline */
export function gripValues() {
  const max = heightIn(1e6, innerHeight), now = chosen ? heightIn(chosen, innerHeight) : document.querySelector<HTMLElement>('.timeline:not(.nothing)')?.offsetHeight ?? MIN;
  return { 'aria-valuemin': MIN, 'aria-valuemax': Math.max(max, now), 'aria-valuenow': now };
}
export function setTimelineHeight(v: number | null, keep = true) {
  chosen = v ? heightIn(v, innerHeight) : null; show();
  if (keep) try { if (chosen) localStorage.setItem(KEY, String(chosen)); else localStorage.removeItem(KEY); } catch { /* storage blocked */ }
}
export function restorePanes() {
  try { const v = Number(localStorage.getItem(KEY)); if (v > 0) chosen = v; } catch { /* storage blocked */ }
  show(); addEventListener('resize', show);
}
