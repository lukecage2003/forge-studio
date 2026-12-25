/**
 * Waiting for a local model must always end. A worker whose library can't be
 * downloaded never answers (only its « error » event tells), and a stalled
 * connection gives no event at all: both become an error here, so the caller
 * takes its fallback instead of waiting forever.
 */
export const QUIET_MS = 120_000;
/** one page read or cut, first download (about 30 MB, no progress given) included */
export const LOAD_LIMIT_MS = 180_000;

const seconds = (ms: number) => Math.round(ms / 1000);

/**
 * Watch a worker during one call: `fail` is called once if it can't load, or
 * (with `quietMs`) if it gives no sign of life for that long. Call `alive` on
 * every message, `done` when the call ends.
 */
export function watchWorker(w: Pick<Worker, 'addEventListener' | 'removeEventListener'>, fail: (e: Error) => void, quietMs = 0) {
  let timer: ReturnType<typeof setTimeout> | undefined, over = false;
  const done = () => { over = true; clearTimeout(timer); w.removeEventListener('error', onError); w.removeEventListener('message', onWait); };
  const end = (e: Error) => { if (over) return; done(); fail(e); };
  const onError = (ev: Event) => end(new Error((ev as ErrorEvent).message || 'le module n’a pas pu se charger (connexion ?)'));
  const alive = () => {
    if (over || !quietMs) return;
    clearTimeout(timer);
    timer = setTimeout(() => end(new Error(`aucune réponse depuis ${seconds(quietMs)} s (connexion ?)`)), quietMs);
  };
  // a download told to wait by the server says so: it is not stuck
  const onWait = (ev: Event) => { if ((ev as MessageEvent).data?.waiting) alive(); };
  w.addEventListener('error', onError);
  w.addEventListener('message', onWait);
  alive();
  return { alive, done };
}

/** the promise, or an error after `ms` without a call to `alive` */
export function withQuietLimit<T>(start: (alive: () => void, fail: (e: Error) => void) => Promise<T>, ms = QUIET_MS): Promise<T> {
  return new Promise<T>((res, rej) => {
    let timer: ReturnType<typeof setTimeout> | undefined, over = false;
    const end = (f: () => void) => { if (over) return; over = true; clearTimeout(timer); f(); };
    const fail = (e: Error) => end(() => rej(e));
    const alive = () => {
      if (over) return;
      clearTimeout(timer);
      timer = setTimeout(() => fail(new Error(`aucune réponse depuis ${seconds(ms)} s (connexion ?)`)), ms);
    };
    alive();
    start(alive, fail).then((v) => end(() => res(v)), (e) => fail(e instanceof Error ? e : new Error(String(e))));
  });
}
