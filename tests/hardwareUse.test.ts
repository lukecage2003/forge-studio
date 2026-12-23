import { describe, expect, it } from 'vitest';
import { cardName, modelCores, smallCard } from '../src/engine/hardware';

describe('ce que Forge utilise vraiment du PC', () => {
  it('nomme la carte graphique, et reconnaît la petite puce du processeur', () => {
    const iris = cardName('ANGLE (Intel, Intel(R) Iris(R) Xe Graphics (0x00009A49) Direct3D11 vs_5_0 ps_5_0, D3D11)'), rtx = cardName('ANGLE (NVIDIA, NVIDIA GeForce RTX 3050 Laptop GPU (0x000025A2) Direct3D11 vs_5_0 ps_5_0, D3D11)');
    expect(iris).toBe('Intel(R) Iris(R) Xe Graphics'); expect(rtx).toBe('NVIDIA GeForce RTX 3050 Laptop GPU');
    expect(smallCard(iris)).toBe(true); expect(smallCard('AMD Radeon(TM) Graphics')).toBe(true); expect(smallCard(cardName('ANGLE (Intel, Intel(R) UHD Graphics 620 (0x5917) Direct3D11, D3D11)'))).toBe(true);
    expect(smallCard(rtx)).toBe(false); expect(smallCard('AMD Radeon RX 6600')).toBe(false); expect(smallCard('')).toBe(false);
  });
  it('la moitié des cœurs, 8 au plus, un seul quand la page ne peut pas en partager', () => {
    expect(modelCores(8, true)).toBe(4); expect(modelCores(32, true)).toBe(8); expect(modelCores(1, true)).toBe(1); expect(modelCores(8, false)).toBe(1);
  });
});
