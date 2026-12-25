/**
 * Forge as a PC program (desktop/): is this it, and its own AI on the graphics card (desktop/brain.cjs), which the
 * page reaches at an address only this window has.
 */
export const inPcApp = () => typeof location !== 'undefined' && location.protocol === 'app:';

export interface PcBrain { model: string; label: string; /** size of the model, and what is already here */ bytes: number; got: number; ready: boolean; downloading: boolean; running: boolean; cards: { name: string; gb: number }[]; /** why it can't, in the words shown to the user */ error: string }

/** null: not in the PC app, or an app from before this AI */
export async function pcBrain(what: 'state' | 'install' | 'cancel' | 'rest' | 'remove' = 'state'): Promise<PcBrain | null> {
  if (!inPcApp()) return null;
  try {
    const r = await fetch(`/__ia/${what}`, what === 'state' ? {} : { method: 'POST' });
    return r.ok ? await r.json() as PcBrain : null;
  } catch { return null; }
}

/** a card with room for the model: it is installed with the other tools. On another one, only if the user asks. */
export const roomyCard = (b: PcBrain) => b.cards.some((c) => c.gb >= 3.5);

/** what both downloads of the PC app give back */
type Fetched = { got: number; ready: boolean; downloading: boolean; error: string };
async function fetchAll<T extends Fetched>(ask: (what: 'state' | 'install' | 'cancel') => Promise<T | null>, signal: AbortSignal, onMb: (mb: number) => void) {
  let b = await ask('install');
  while (b?.downloading) {
    onMb(b.got / 1e6);
    await new Promise((r) => setTimeout(r, 1000));
    if (signal.aborted) { await ask('cancel'); signal.throwIfAborted(); }
    b = await ask('state');
  }
  if (!b?.ready) throw new Error(b?.error || 'l’application ne répond pas');
}
/** downloads the model (it goes on where it stopped); ends when it is there */
export const fetchPcBrain = (signal: AbortSignal, onMb: (mb: number) => void) => fetchAll(pcBrain, signal, onMb);

/* ---------------------------------------------------- its music engine (desktop/music.cjs) */
export interface PcMusic extends Fetched { model: string; label: string; bytes: number; making: boolean }
export async function pcMusic(what: 'state' | 'install' | 'cancel' | 'remove' = 'state'): Promise<PcMusic | null> {
  if (!inPcApp()) return null;
  try {
    const r = await fetch(`/__musique/${what}`, what === 'state' ? {} : { method: 'POST' });
    return r.ok ? await r.json() as PcMusic : null;
  } catch { return null; }
}
export const fetchPcMusic = (signal: AbortSignal, onMb: (mb: number) => void) => fetchAll(pcMusic, signal, onMb);
/** one new piece, as a sound file */
export async function makeMusic(wish: import('../engine/compose').Wish, signal?: AbortSignal): Promise<Blob> {
  const r = await fetch('/__musique/make', { method: 'POST', body: JSON.stringify(wish), signal });
  if (!r.ok) throw new Error((await r.json().catch(() => null))?.error?.message ?? 'la musique n’a pas pu être créée');
  return r.blob();
}

/* ---------------------------------------------------- the sound of a panel (same program, another model) */
export async function pcNoise(what: 'state' | 'install' | 'cancel' | 'remove' = 'state'): Promise<PcMusic | null> {
  if (!inPcApp()) return null;
  try {
    const r = await fetch(`/__bruitage/${what}`, what === 'state' ? {} : { method: 'POST' });
    return r.ok ? await r.json() as PcMusic : null;
  } catch { return null; }
}
export const fetchPcNoise = (signal: AbortSignal, onMb: (mb: number) => void) => fetchAll(pcNoise, signal, onMb);
export async function makeNoise(wish: { text: string; seconds: number; seed: number }, signal?: AbortSignal): Promise<Blob> {
  const r = await fetch('/__bruitage/make', { method: 'POST', body: JSON.stringify(wish), signal });
  if (!r.ok) throw new Error((await r.json().catch(() => null))?.error?.message ?? 'le bruitage n’a pas pu être créé');
  return r.blob();
}
