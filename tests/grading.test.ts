import { describe, expect, it } from 'vitest';
import { gradingTable, isNeutral, packCube, parseCube, sample } from '../src/engine/grading';

const cube = (n: number, f: (r: number, g: number, b: number) => number[], head = `TITLE "Essai"\nLUT_3D_SIZE ${n}`) => {
  const l = [head]; for (let b = 0; b < n; b++) for (let g = 0; g < n; g++) for (let r = 0; r < n; r++) l.push(f(r / (n - 1), g / (n - 1), b / (n - 1)).map((v) => v.toFixed(6)).join(' '));
  return l.join('\n');
};
const near = (a: number[], b: number[], d = 2) => a.forEach((v, i) => expect(v).toBeCloseTo(b[i], d));

describe('couleur de l’image', () => {
  it('sans réglage, rien ne change', () => { expect(isNeutral({})).toBe(true); expect(isNeutral({ exposure: 0, temp: NaN })).toBe(true); near(sample(gradingTable({}), 33, 0.31, 0.62, 0.9), [0.31, 0.62, 0.9], 4); });
  it('lit une LUT dans le bon ordre (rouge en premier)', () => {
    const c = parseCube(cube(5, (r, g, b) => [b, r, g])); expect(c.name).toBe('Essai');
    near(sample(gradingTable({ lut: packCube(c) }), 33, 0.2, 0.5, 0.8), [0.8, 0.2, 0.5]);
    near(sample(gradingTable({ lut: packCube(c), amount: 0.5 }), 33, 0.2, 0.5, 0.8), [0.5, 0.35, 0.65]);
  });
  it('lit aussi une LUT à une dimension', () => { near(sample(parseCube('LUT_1D_SIZE 2\n1 1 1\n0 0 0').data, 33, 0.25, 0.5, 1), [0.75, 0.5, 0]); });
  it('dit pourquoi un mauvais fichier est refusé', () => {
    expect(() => parseCube('bonjour')).toThrow('n’est pas une LUT'); expect(() => parseCube('LUT_3D_SIZE 3\n0 0 0')).toThrow('incomplet'); expect(() => parseCube('LUT_3D_SIZE 2\n0 x 0')).toThrow('illisible');
    expect(() => parseCube(cube(2, (r, g, b) => [r, g, b], 'LUT_3D_SIZE 2\nDOMAIN_MAX 4 4 4'))).toThrow('plage');
  });
  it('un diaphragme de plus double la lumière dans les ombres, garde le noir et le blanc', () => {
    const t = gradingTable({ exposure: 1 }); near(sample(t, 33, 0, 0, 0), [0, 0, 0]); near(sample(t, 33, 1, 1, 1), [1, 1, 1]);
    const lin = (v: number) => v ** 2.2, r = lin(sample(t, 33, 4 / 32, 0, 0)[0]) / lin(4 / 32); expect(r).toBeGreaterThan(1.9); expect(r).toBeLessThan(2.05);
  });
  it('chaud = plus de rouge, moins de bleu ; saturation à zéro = gris', () => {
    const w = sample(gradingTable({ temp: 1 }), 33, 0.5, 0.5, 0.5); expect(w[0]).toBeGreaterThan(w[1]); expect(w[2]).toBeLessThan(w[1]);
    const s = sample(gradingTable({ saturation: -1 }), 33, 0.9, 0.2, 0.4); expect(s[0]).toBeCloseTo(s[2], 3);
  });
});
