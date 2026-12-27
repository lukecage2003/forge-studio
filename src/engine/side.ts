/**
 * THE SOUND COMES FROM WHERE IT IS DRAWN — a blow on the left of the picture is heard on the left. The place is one Forge
 * knows: the fist or the weapon touched by hand, the sound written in the drawing, the detail a shot looks at. It is read on
 * the screen at the instant of the sound, the camera being where it is then. Unknown: the sound stays as it was. Pure.
 */
import type { Project, Shot } from '../types';
import { evalPath } from './camerapath';
import { cameraTime, noiseIn } from './moments';

type P = { x: number; y: number };
/** where the action of a shot is drawn (page px) */
export function actionAt(p: Project, s: Shot): P | null {
  if (!s.pageId || s.diagram) return null;
  const a = s.stage?.moment?.alive, mid = (r: { x: number; y: number; w: number; h: number }) => ({ x: r.x + r.w / 2, y: r.y + r.h / 2 });
  if (a?.punchAt) return a.punchAt; if (a?.flyAt) return a.flyAt;
  const n = noiseIn(p.pages.find((g) => g.id === s.pageId), s.rect); if (n) return mid(n);
  return s.focus ?? null;
}
/** −1 (left edge of the picture) to 1 (right edge), `t` seconds into the shot; null when the place is unknown or in the middle */
export function sideOf(p: Project, s: Shot, t: number): number | null {
  const at = actionAt(p, s); if (!at) return null;
  // a panel framed on the screen keeps its width there; followed by the camera, it is what the camera sees
  const v = s.path?.length ? evalPath(s.path, cameraTime(s, Math.min(1, Math.max(0, t / Math.max(0.05, s.duration))))) : { cx: s.rect.x + s.rect.w / 2, vw: s.rect.w }, x = ((at.x - v.cx) / Math.max(1, v.vw)) * 2;
  return Math.abs(x) < 0.16 || Math.abs(x) > 1.6 ? null : Math.min(1, Math.max(-1, x));
}
/** never on one ear only: a phone held to the other one would lose it. It opens to the middle while it dies away */
export const panOf = (x: number): [number, number, number] => { const v = Math.round(Math.max(-0.75, Math.min(0.75, x * 0.85)) * 100) / 100; return [v, Math.round(v * 40) / 100, 0.5]; };
