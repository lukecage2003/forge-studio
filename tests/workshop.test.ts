import { describe, it, expect, vi } from 'vitest';
import { find, oneOff, score } from '../src/lib/find';

const list = ['Lancer le montage automatique', 'Exporter la vidéo', 'Voix 10 % plus rapide (même timbre)', 'Ajouter un duel (VS)', 'Recréer les sous-titres depuis la transcription', 'Bibliothèque musicale']
  .map((label, i) => ({ id: 'c' + i, label, group: i === 4 ? 'Sous-titres' : 'Montage' }));
const first = (q: string, recent?: string[]) => find(list, q, recent)[0]?.id;

describe('recherche d’une commande', () => {
  it('sans accents, mot commencé, ordre libre', () => { expect(first('video export')).toBe('c1'); expect(first('mont auto')).toBe('c0'); });
  it('pardonne une faute par mot à partir de quatre lettres', () => {
    for (const q of ['exprot', 'exporrter', 'expoter', 'sou-titre', 'biblioteque', 'transcripton']) expect(first(q), q).toBeTruthy();
    expect(first('exprot')).toBe('c1'); expect(first('biblioteque')).toBe('c5'); expect(first('montageauto')).toBe('c0');
  });
  it('ne propose rien pour un mot étranger à tout', () => { expect(find(list, 'zzzz')).toEqual([]); expect(find(list, 'exporter girafe')).toEqual([]); });
  it('sans rien taper, les dernières utilisées passent devant', () => { expect(find(list, '', ['c3', 'c5']).slice(0, 3).map((c) => c.id)).toEqual(['c3', 'c5', 'c0']); });
  it('le mot exact passe avant le mot qui le contient', () => { expect(score('voix', 'Voix rapide')).toBeGreaterThan(score('voix', 'Convoixer')); expect(oneOff('chat', 'chta')).toBe(true); expect(oneOff('chat', 'chien')).toBe(false); });
});

/* two tabs: a channel shared by two copies of the module */
describe('Forge ouvert dans deux onglets', () => {
  const setup = async () => {
    const open: { onmessage: ((e: { data: unknown }) => void) | null; postMessage: (m: unknown) => void }[] = [];
    vi.stubGlobal('BroadcastChannel', class { onmessage = null; constructor() { open.push(this as never); } postMessage(m: unknown) { for (const c of open) if (c !== (this as never)) queueMicrotask(() => c.onmessage?.({ data: structuredClone(m) })); } });
    vi.stubGlobal('window', { addEventListener: () => {}, setTimeout, clearTimeout, setInterval: () => 0 });
    const reload = vi.fn(); vi.stubGlobal('location', { reload });
    const tab = async (edited: number) => {
      vi.resetModules();
      const flush = vi.fn(async () => {}), stop = vi.fn(), version = vi.fn(async () => null);
      vi.doMock('../src/store', () => ({ flushSave: flush, stopSaving: stop, lastEditAt: () => edited, getState: () => ({ project: { pages: [1], audio: [], shots: [] } }) }));
      vi.doMock('../src/lib/studio', () => ({ takeVersion: version }));
      await new Promise((r) => setTimeout(r, 2));
      const m = await import('../src/lib/oneTab'); m.installOneTab();
      return { m, flush, stop, version };
    };
    return { tab, reload };
  };
  const wait = () => new Promise((r) => setTimeout(r, 30));
  it('les deux se voient ; celui choisi garde la main, l’autre n’écrit plus', async () => {
    const { tab, reload } = await setup(), a = await tab(0), b = await tab(500); await wait();
    expect([a.m.tabState(), b.m.tabState()]).toEqual(['two', 'two']);
    await b.m.goOnHere(); await wait();
    expect([a.m.tabState(), b.m.tabState()]).toEqual(['asleep', 'alone']);
    expect(a.stop).toHaveBeenCalledWith(true); expect(a.flush).not.toHaveBeenCalled(); expect(b.flush).toHaveBeenCalled(); expect(reload).not.toHaveBeenCalled();
    vi.unstubAllGlobals();
  });
  it('le travail le plus récent est dans l’autre : il est écrit, puis relu ici', async () => {
    const { tab, reload } = await setup(), a = await tab(900), b = await tab(500); await wait();
    await b.m.goOnHere(); await wait();
    expect(a.flush).toHaveBeenCalled(); expect(b.version).toHaveBeenCalled(); expect(reload).toHaveBeenCalled();
    vi.unstubAllGlobals();
  });
});
