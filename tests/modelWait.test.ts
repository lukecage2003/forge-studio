import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { watchWorker, withQuietLimit } from '../src/engine/modelWait';

beforeEach(() => { vi.useFakeTimers(); });
afterEach(() => { vi.useRealTimers(); });

const fakeWorker = () => new EventTarget() as unknown as Worker;
const never = () => new Promise<never>(() => {});

describe('watchWorker : un modèle local ne fait jamais attendre pour toujours', () => {
  it('un worker qui ne se charge pas devient une erreur, une seule fois', () => {
    const w = fakeWorker(), fail = vi.fn();
    watchWorker(w, fail, 1000);
    w.dispatchEvent(new Event('error'));
    w.dispatchEvent(new Event('error'));
    vi.advanceTimersByTime(5000);
    expect(fail).toHaveBeenCalledTimes(1);
    expect(fail.mock.calls[0][0].message).toMatch(/pas pu se charger/);
  });
  it('un téléchargement lent mais vivant n’est jamais coupé, un silence l’est', () => {
    const fail = vi.fn(), k = watchWorker(fakeWorker(), fail, 1000);
    for (let i = 0; i < 20; i++) { vi.advanceTimersByTime(900); k.alive(); }
    expect(fail).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1001);
    expect(fail).toHaveBeenCalledTimes(1);
  });
  it('sans limite, seul l’échec de chargement compte ; terminé, plus rien', () => {
    const a = vi.fn(), b = vi.fn(), w = fakeWorker();
    watchWorker(fakeWorker(), a);
    watchWorker(w, b, 1000).done();
    vi.advanceTimersByTime(1e7);
    w.dispatchEvent(new Event('error'));
    expect(a).not.toHaveBeenCalled();
    expect(b).not.toHaveBeenCalled();
  });
});

describe('withQuietLimit', () => {
  it('rend le résultat', async () => { await expect(withQuietLimit(async () => 7, 1000)).resolves.toBe(7); });
  it('une promesse qui ne répond jamais finit en erreur', async () => {
    const t = expect(withQuietLimit(never, 1000)).rejects.toThrow(/aucune réponse/);
    await vi.advanceTimersByTimeAsync(1001);
    await t;
  });
  it('une erreur avalée par la bibliothèque (Tesseract) passe par « fail »', async () => {
    await expect(withQuietLimit((_a, fail) => { fail(new Error('langue introuvable')); return never(); }, 1000)).rejects.toThrow('langue introuvable');
  });
});
