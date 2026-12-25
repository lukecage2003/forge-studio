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

/** downloads the model (it goes on where it stopped); ends when it is there */
export async function fetchPcBrain(signal: AbortSignal, onMb: (mb: number) => void): Promise<void> {
  let b = await pcBrain('install');
  while (b?.downloading) {
    onMb(b.got / 1e6);
    await new Promise((r) => setTimeout(r, 1000));
    if (signal.aborted) { await pcBrain('cancel'); signal.throwIfAborted(); }
    b = await pcBrain();
  }
  if (!b?.ready) throw new Error(b?.error || 'l’application ne répond pas');
}
