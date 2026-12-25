import { afterEach, describe, expect, it, vi } from 'vitest';
import { onOpening, opened, opening, openingStep } from '../src/lib/opening';

afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks(); opened(); });

describe('ouverture de Forge', () => {
  it('une étape qui ne répond jamais n’empêche pas Forge de s’ouvrir', async () => {
    vi.useFakeTimers(); const said = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const r = opening('dossier de tes projets', () => new Promise<string>(() => {}), 20000);
    expect(openingStep()).toBe('dossier de tes projets');
    await vi.advanceTimersByTimeAsync(20001);
    expect(await r).toBeUndefined(); expect(said).toHaveBeenCalledOnce();
  });
  it('une étape qui répond rend son résultat, et l’écran suit son nom', async () => {
    const names: string[] = [], off = onOpening(() => names.push(openingStep()));
    expect(await opening('lecture', async () => 7)).toBe(7); expect(await opening('historique', async () => 3, 5000)).toBe(3); opened(); off();
    expect(names).toEqual(['lecture', 'historique', '']);
  });
  it('une étape qui échoue le dit à temps ; trop tard, elle ne casse rien', async () => {
    await expect(opening('file', async () => { throw new Error('non'); }, 5000)).rejects.toThrow('non');
    vi.useFakeTimers(); vi.spyOn(console, 'warn').mockImplementation(() => {});
    const r = opening('file', () => new Promise<void>((_, no) => { setTimeout(() => no(new Error('tard')), 9000); }), 5000);
    await vi.advanceTimersByTimeAsync(10000); expect(await r).toBeUndefined();
  });
});
