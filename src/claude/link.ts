/**
 * THE LINK WITH THE USER'S OWN CLAUDE — the extension « Forge » of Claude's app waits on this computer (claude/relay.mjs);
 * this page asks it for work, does it (./tools), and answers. Off until the user links it; nothing is asked before.
 */
export type LinkState = 'off' | /** linked, but Claude's app or its extension is not there */ 'absent' | 'on' | /** the extension is older than what this Forge needs */ 'old';
export interface ClaudeState { link: LinkState; /** what Claude is doing right now, in words */ doing: string | null }

const PROTO = 1, ON = 'forge.claude', AT = 'forge.claude.at';
const base = () => { let port = '7879'; try { port = localStorage.getItem(AT)?.match(/^\d{4,5}$/)?.[0] ?? port; } catch { /* storage off */ } return `http://127.0.0.1:${port}`; };
const me = Math.random().toString(36).slice(2, 10);

let state: ClaudeState = { link: 'off', doing: null }, wanted = false, stop: AbortController | null = null, wake: (() => void) | null = null, touched = Date.now(), bye = 0;
const subs = new Set<() => void>();
const set = (s: Partial<ClaudeState>) => { if ((Object.keys(s) as (keyof ClaudeState)[]).every((k) => state[k] === s[k])) return; state = { ...state, ...s }; subs.forEach((f) => f()); };
export const claudeState = () => state;
export const onClaude = (f: () => void) => { subs.add(f); return () => { subs.delete(f); }; };
export const claudeWanted = () => wanted;

const get = (path: string, init: RequestInit = {}) => fetch(base() + path, { cache: 'no-store', credentials: 'omit', signal: stop?.signal, ...init });
/** changes wait for one another; looking does not */
let line: Promise<unknown> = Promise.resolve();

async function work(job: { id: string; tool: string; args: Record<string, unknown> }) {
  let result: import('./tools').Answer;
  try {
    const { runTool, LOOKS, doing } = await import('./tools');
    clearTimeout(bye); set({ doing: doing(job.tool, job.args) });
    const go = () => runTool(job.tool, job.args ?? {});
    if (LOOKS.has(job.tool)) result = await go();
    else { const mine = line.then(go, go); line = mine.catch(() => {}); result = await mine; }
  } catch (e) { result = { content: [{ type: 'text', text: `Forge n’a pas pu le faire : ${(e as Error).message}` }], isError: true }; }
  // Claude thinks between two requests: what it did last stays on screen a while
  bye = window.setTimeout(() => set({ doing: null }), 20_000);
  await get('/done', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ id: job.id, result }), signal: undefined }).catch(() => {});
}

async function loop(ctl: AbortController) {
  let fails = 0;
  while (!ctl.signal.aborted) {
    try {
      if (state.link !== 'on') {
        const h = await (await get('/hello')).json() as { forge?: string; proto?: number };
        if (h.forge !== 'claude') throw new Error('autre programme');
        if ((h.proto ?? 0) < PROTO) { set({ link: 'old' }); throw new Error('extension trop ancienne'); }
        set({ link: 'on' }); fails = 0;
      }
      const r = await get(`/next?tab=${me}&seen=${touched}`);
      if (r.status === 200) void work(await r.json());
      else if (r.status !== 204) throw new Error(`réponse ${r.status}`);
    } catch {
      if (ctl.signal.aborted) return;
      if (state.link !== 'old') set({ link: 'absent' });
      // Claude's app closed, or not opened yet: looked for now and then, and at once when the user comes back here
      const wait = Math.min(30_000, 2000 * 2 ** Math.min(4, fails++));
      await new Promise<void>((ok) => { const t = setTimeout(ok, wait); wake = () => { clearTimeout(t); ok(); }; });
      wake = null; if (state.link === 'old') set({ link: 'absent' });
    }
  }
}

export function linkClaude(on: boolean) {
  wanted = on;
  try { if (on) localStorage.setItem(ON, '1'); else localStorage.removeItem(ON); } catch { /* storage off: for this visit only */ }
  if (!on) { stop?.abort(); stop = null; wake?.(); set({ link: 'off', doing: null }); return; }
  if (stop) { wake?.(); return; }
  stop = new AbortController(); set({ link: 'absent' }); void loop(stop);
}
/** look for the extension now, not in half a minute */
export const lookNow = () => wake?.();

/** at the opening: linked again when it was */
export function installClaude() {
  const touch = () => { touched = Date.now(); };
  window.addEventListener('pointerdown', touch, { passive: true }); window.addEventListener('keydown', touch);
  window.addEventListener('focus', () => { touch(); lookNow(); });
  try { if (localStorage.getItem(ON) === '1') linkClaude(true); } catch { /* storage off */ }
}
