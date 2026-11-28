/**
 * A model worker that can't load its library (no network, CDN blocked) fires an `error`
 * event and never answers: without this guard the caller waited forever (an export stuck
 * on « Relief 2.5D »). The guard turns that, or a worker silent for too long, into an
 * error the caller handles, and tells the owner to drop the worker so the next call
 * starts a fresh one instead of talking to a dead one.
 */
export interface Guard { touch(): void; done(): void }

export function guardWorker(w: Worker, fail: (e: Error) => void, o: { idleMs?: number; what: string; drop: () => void }): Guard {
  let timer: ReturnType<typeof setTimeout> | undefined;
  let over = false;
  const end = (e: Error) => {
    if (over) return;
    over = true;
    clearTimeout(timer);
    w.removeEventListener('error', onError);
    o.drop();
    try { w.terminate(); } catch { /* already gone */ }
    fail(e);
  };
  const onError = (ev: ErrorEvent) => { ev.preventDefault?.(); end(new Error(`${o.what} : le module n’a pas pu se charger (connexion, ou hors-ligne pas encore préparé)`)); };
  const arm = () => { if (o.idleMs) { clearTimeout(timer); timer = setTimeout(() => end(new Error(`${o.what} : aucune réponse depuis ${Math.round(o.idleMs! / 1000)} s`)), o.idleMs); } };
  w.addEventListener('error', onError);
  arm();
  return {
    touch: arm,
    done: () => { if (over) return; over = true; clearTimeout(timer); w.removeEventListener('error', onError); },
  };
}
