import { useEffect, useMemo, useRef } from 'react';
import { drawSphere, fire, makeMesh, type Mesh } from '../vendor/ultron/neuralSphere';

/** small webs: they turn while the computer is busy editing, so they must cost next to nothing, and a few pixels hold few strands (Ultron draws 900 neurons in a whole window) */
const small = (size: number): Mesh => (size < 60 ? makeMesh(34, 6, 2, 5) : makeMesh(80, 16, 2, 10));
const FRAME = 1000 / 24;

/** Forge's AI at work. `beat` is what it is doing: each new step fires the neurons. Still for who asked for less motion. */
export function NeuralOrb({ beat, size = 44 }: { beat?: string; size?: number }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const level = useRef(0);
  const mesh = useMemo(() => small(size), [size]);
  useEffect(() => { fire(mesh, size < 60 ? 2 : 5, 1); level.current = 0.35; }, [beat, mesh, size]);
  useEffect(() => {
    const c = ref.current, g = c?.getContext('2d');
    if (!c || !g) return;
    const k = Math.min(2, devicePixelRatio || 1), px = Math.round(size * k);
    c.width = c.height = px;
    const paint = (t: number) => { g.clearRect(0, 0, px, px); drawSphere(g, mesh, px / 2, px * 0.3, t, level.current, '#ff5a1f'); };
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) { paint(0); return; }
    let id = 0, last = -FRAME;
    const loop = (t: number) => {
      id = requestAnimationFrame(loop); // no frame is asked for while the tab is hidden
      if (t - last < FRAME) return;
      last = t; level.current *= 0.96;
      if (!mesh.imp.length) fire(mesh, 1, 1);
      paint(t);
    };
    id = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(id);
  }, [size, mesh]);
  return <canvas ref={ref} className="neural-orb" style={{ width: size, height: size }} aria-hidden />;
}

/** « 12/41 » in a message: how far the work is, 0..1 */
export function doneIn(text: string): number | null {
  const m = /(\d+)\s*\/\s*(\d+)/.exec(text), pc = /(\d+)\s*%/.exec(text);
  const v = m ? +m[1] / +m[2] : pc ? +pc[1] / 100 : NaN;
  return Number.isFinite(v) && v >= 0 && v <= 1 ? v : null;
}

/** what Forge is doing, always at the same place, with how far it is when the message says it */
export function Working({ text }: { text: string }) {
  const v = doneIn(text);
  return (
    <div className="busy-pill" role="status">
      <NeuralOrb beat={text} />
      <span>{text}{v !== null && <i className="busy-bar" aria-hidden><i style={{ width: `${v * 100}%` }} /></i>}</span>
    </div>
  );
}
