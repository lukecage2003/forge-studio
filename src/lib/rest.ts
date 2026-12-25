/**
 * A pause that keeps its length when Forge is behind another window. A browser slows the timers of a hidden page down to
 * one a second, then one a minute: a long job that lets the page breathe every tenth of a second would never end while
 * the user is in Claude's app or on another tab. Timers of a worker are not slowed down: one stands in while hidden.
 */
let worker: Worker | null | undefined, last = 0;
const waits = new Map<number, () => void>();

function clock(): Worker | null {
  if (worker !== undefined) return worker;
  try {
    const url = URL.createObjectURL(new Blob(['onmessage=(e)=>setTimeout(()=>postMessage(e.data[0]),e.data[1])'], { type: 'text/javascript' }));
    worker = new Worker(url);
    worker.onmessage = (e: MessageEvent<number>) => { const f = waits.get(e.data); waits.delete(e.data); f?.(); };
    // no worker here: the page's own timers, from now on and for the pauses already begun
    worker.onerror = () => { worker = null; const left = [...waits.values()]; waits.clear(); left.forEach((f) => f()); };
  } catch { worker = null; }
  return worker;
}
export const rest = (ms = 0): Promise<void> => new Promise((ok) => {
  const w = typeof document !== 'undefined' && document.hidden && typeof Worker !== 'undefined' ? clock() : null;
  if (!w) { setTimeout(ok, ms); return; }
  const id = ++last;
  waits.set(id, ok); w.postMessage([id, ms]);
});
