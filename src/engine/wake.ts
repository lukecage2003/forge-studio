/**
 * THE PAGE WAKES — on a whole page, each panel sleeps, dark and without colour, until the camera comes to it: then its
 * light and its colours come back, from the side the camera comes from. The eye is led without an arrow, and the next
 * panel is not told before its time. Only a light over the drawing. Pure functions of the shot and the time.
 */
import type { Page, Rect } from '../types';

export interface Waking { rect: Rect; /** s in the shot */ at: number; /** the side the light comes from (unit vector) */ dx: number; dy: number }
export const WAKE_TIME = 0.75;
/** pure: when each panel of the page wakes. `view(t)`: what the camera shows t seconds in (page px) */
export function wakings(panels: Rect[], view: (t: number) => { cx: number; cy: number; vw: number; vh: number }, d: number): Waking[] {
  const out: Waking[] = [], n = Math.max(12, Math.ceil(d * 12)), first = view(0);
  for (const r of panels) {
    const cx = r.x + r.w / 2, cy = r.y + r.h / 2; let at = Infinity, from = first;
    for (let i = 0; i <= n; i++) {
      const v = view((i / n) * d), dx = Math.abs(v.cx - cx), dy = Math.abs(v.cy - cy);
      // the camera looks at it: its middle is in the middle of the frame, or the frame is inside the panel
      if ((dx < Math.max(v.vw * 0.3, r.w * 0.36) && dy < Math.max(v.vh * 0.3, r.h * 0.36)) && (r.w * r.h > v.vw * v.vh * 0.06)) { at = (i / n) * d; break; }
      from = v;
    }
    const x = from.cx - cx, y = from.cy - cy, l = Math.hypot(x, y) || 1;
    // what is looked at first is awake as the shot begins, or nothing would be seen; a little before the camera has arrived otherwise
    out.push({ rect: r, at: at === 0 ? -WAKE_TIME * 0.6 : at - 0.12, dx: at === 0 ? -1 : x / l, dy: at === 0 ? 0 : y / l });
  }
  return out;
}
/** pure: how awake (0..1) */
export const awake = (w: Waking, t: number) => { const q = Math.min(1, Math.max(0, (t - w.at) / WAKE_TIME)); return q * q * (3 - 2 * q); };
/** the panels a camera travels over: at least three real ones, none of them the page itself */
export const sleepers = (page: Pick<Page, 'panels' | 'width' | 'height'>, seen: Rect): Rect[] => { const l = (page.panels ?? []).filter((r) => r.w * r.h < page.width * page.height * 0.7 && r.x + r.w / 2 > seen.x && r.x + r.w / 2 < seen.x + seen.w && r.y + r.h / 2 > seen.y && r.y + r.h / 2 < seen.y + seen.h); return l.length >= 3 ? l : []; };

/** in page pixels, over the page */
export function drawWake(c: CanvasRenderingContext2D, all: Waking[], t: number): void {
  for (const w of all) {
    const k = awake(w, t), r = w.rect; if (k >= 1) continue;
    // a soft front goes through the panel: awake behind it, asleep in front
    const cx = r.x + r.w / 2, cy = r.y + r.h / 2, half = (Math.abs(w.dx) * r.w + Math.abs(w.dy) * r.h) / 2, soft = half * 0.9, front = -half - soft + k * (half * 2 + soft * 2);
    const at = (u: number) => [cx - w.dx * u, cy - w.dy * u] as const, line = (a: string, b: string) => { const g = c.createLinearGradient(...at(front - soft), ...at(front + soft)); g.addColorStop(0, a); g.addColorStop(1, b); return g; };
    c.save(); c.beginPath(); c.rect(r.x, r.y, r.w, r.h); c.clip();
    c.globalCompositeOperation = 'saturation'; c.fillStyle = line('rgba(128,128,128,0)', 'rgba(128,128,128,0.92)'); c.fillRect(r.x, r.y, r.w, r.h);
    c.globalCompositeOperation = 'multiply'; c.fillStyle = line('rgba(255,255,255,1)', 'rgba(74,82,104,1)'); c.fillRect(r.x, r.y, r.w, r.h);
    // the light itself, at the front
    if (k > 0) { const g = c.createLinearGradient(...at(front - soft * 0.8), ...at(front + soft * 0.35)); g.addColorStop(0, 'rgba(255,240,214,0)'); g.addColorStop(0.7, `rgba(255,240,214,${0.3 * Math.sin(Math.PI * k)})`); g.addColorStop(1, 'rgba(255,240,214,0)'); c.globalCompositeOperation = 'screen'; c.fillStyle = g; c.fillRect(r.x, r.y, r.w, r.h); }
    c.restore();
  }
}
