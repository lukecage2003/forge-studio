/** one short question to the user, in a small window of Forge (the browser's own does not exist in the PC application) */
export interface Question { title: string; help?: string; value?: string; placeholder?: string; /** several lines */ long?: boolean; ok?: string; /** a second, optional, field */ also?: { label: string; value?: string } }
type Answer = { text: string; also: string } | null;
let open: { q: Question; done: (a: Answer) => void } | null = null;
const subs = new Set<() => void>();
const tell = () => subs.forEach((f) => f());
export const onAsk = (f: () => void) => { subs.add(f); return () => { subs.delete(f); }; };
export const asked = () => open;
/** the answer, or null when the window is closed without one */
export const askBoth = (q: Question): Promise<Answer> => new Promise((ok) => { open?.done(null); open = { q, done: (a) => { open = null; tell(); ok(a); } }; tell(); });
export const ask = async (q: Question): Promise<string | null> => (await askBoth(q))?.text ?? null;
