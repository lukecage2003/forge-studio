import { describe, expect, it, vi } from 'vitest';

describe('l’écran reste allumé pendant le travail', () => {
  it('pour toute tâche en cours, et entre deux vidéos d’une série ; rendu à la fin, même demandé trop tard', async () => {
    let held = 0, answer: (() => void) | null = null, tell = () => {}, slow = false;
    const tasks: { id: string; kind: string; state: string; progress: number }[] = [];
    vi.stubGlobal('document', { visibilityState: 'visible', title: 'Forge', addEventListener: () => {} });
    vi.stubGlobal('navigator', { wakeLock: { request: async () => { if (slow) await new Promise<void>((r) => { answer = r; }); held++; return { release: async () => { held--; }, addEventListener: () => {} }; } } });
    vi.doMock('../src/production/orchestrator', () => ({ queue: { tasks, subscribe: (f: () => void) => { tell = f; } } }));
    const { installOnDuty, keepAwake } = await import('../src/production/onDuty'), wait = () => new Promise((r) => setTimeout(r, 5));
    installOnDuty(); await wait(); expect(held).toBe(0);
    tasks.push({ id: 'a', kind: 'page.analyse', state: 'running', progress: 0.2 }); tell(); await wait(); expect(held).toBe(1);
    const rest = keepAwake(); tasks[0].state = 'done'; tell(); await wait(); expect(held).toBe(1);
    rest(); rest(); await wait(); expect(held).toBe(0);
    slow = true; const again = keepAwake(); await wait(); again(); answer!(); await wait(); expect(held).toBe(0);
    tasks.push({ id: 'b', kind: 'render', state: 'running', progress: 0.42 }); slow = false; tell(); expect(document.title).toBe('42 % · Forge');
    tasks[1].state = 'done'; tell(); expect(document.title).toBe('Forge');
    vi.unstubAllGlobals(); vi.doUnmock('../src/production/orchestrator');
  });
});
