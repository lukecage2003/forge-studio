import type { Shot } from '../types';
import { readTime } from '../engine/readTime';
import { patchShot, useStore } from '../store';

/** how long the words of the panel take to read, against the time it stays on screen */
export function ReadTimeRow({ shot }: { shot: Shot }) {
  const project = useStore((s) => s.project);
  const r = readTime(project, shot);
  if (!r?.words) return null;
  const s = (v: number) => `${v.toFixed(1).replace('.', ',')} s`, short = r.need > r.shown + 0.05;
  return (
    <div className="grade-actions read-time">
      <span className="hint">{r.words} mot{r.words > 1 ? 's' : ''} dans la case : {s(r.need)} pour lire{short ? `, il manque ${s(r.need - r.shown)}` : ', c’est assez'}</span>
      {short && <button className="btn sm" onClick={() => patchShot(shot.id, { duration: Math.min(12, Math.ceil(r.need * 10) / 10) })}>Ajuster</button>}
    </div>
  );
}
