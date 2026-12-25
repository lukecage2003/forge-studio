import { describe, expect, it } from 'vitest';
import { PATIENT } from '../src/engine/hfModel';

type Ask = () => Promise<Response>;
const patient = new Function(`${PATIENT}; return patient;`)() as (u: string, i: undefined, tick: () => void, ask: Ask, pause: number) => Promise<Response>;
const answers = (list: (number | 'cut')[]) => { let n = 0; return { ask: (async () => { const a = list[Math.min(n++, list.length - 1)]; if (a === 'cut') throw new TypeError('coupé'); return new Response('x', { status: a }); }) as Ask, asked: () => n }; };

describe('téléchargement patient', () => {
  it('« trop de demandes » : attend, fait signe qu’il vit, et finit par avoir le fichier', async () => {
    const s = answers([429, 429, 200]); let ticks = 0;
    expect((await patient('u', undefined, () => { ticks++; }, s.ask, 0)).status).toBe(200);
    expect(s.asked()).toBe(3); expect(ticks).toBeGreaterThan(1);
  });
  it('un fichier absent n’est pas redemandé ; un refus sans fin s’arrête', async () => {
    const no = answers([404]); expect((await patient('u', undefined, () => {}, no.ask, 0)).status).toBe(404); expect(no.asked()).toBe(1);
    const busy = answers([429]); expect((await patient('u', undefined, () => {}, busy.ask, 0)).status).toBe(429); expect(busy.asked()).toBe(9);
  });
  it('une coupure est réessayée deux fois, pas plus', async () => {
    expect((await patient('u', undefined, () => {}, answers(['cut', 200]).ask, 0)).status).toBe(200);
    await expect(patient('u', undefined, () => {}, answers(['cut']).ask, 0)).rejects.toThrow('coupé');
  });
});
