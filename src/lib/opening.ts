/**
 * OPENING FORGE — the session, its pictures, the project folder and the task queue are read one after the other. Each step
 * has a name and a limit: one that never answers (a disk, a browser store held by another tab) must not leave the user in
 * front of a logo. Past the limit the opening goes on and the step ends when it can; nothing read is thrown away.
 */
let step = '';
const subs = new Set<() => void>();
export const openingStep = () => step;
export const onOpening = (f: () => void) => { subs.add(f); return () => { subs.delete(f); }; };
const say = (s: string) => { step = s; subs.forEach((f) => f()); };

/** run one step; undefined when it took longer than `limit` ms (it goes on in the background). No limit: waited for, but named */
export async function opening<T>(name: string, run: () => Promise<T>, limit?: number): Promise<T | undefined> {
  say(name);
  const work = run();
  if (!limit) return work;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<undefined>((ok) => { timer = setTimeout(() => { console.warn(`Ouverture : « ${name} » ne répond pas, Forge continue sans l’attendre.`); ok(undefined); }, limit); });
  work.catch(() => {}); // a failure after the limit has no one left to tell
  try { return await Promise.race([work, late]); } finally { clearTimeout(timer); }
}
export const opened = () => say('');
