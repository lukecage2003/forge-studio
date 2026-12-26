import { describe, expect, it } from 'vitest';
import { frameStart } from '../src/engine/ownFrame';

describe('la case commence à son propre trait', () => {
  const run = (...parts: [number, number][]) => parts.flatMap(([n, v]) => Array<number>(n).fill(v));
  // 400 px deep: [paper share] and [black share] of each line, from the edge inwards
  it('le bord de la voisine et la gouttière sont laissés dehors, même quand une bulle les traverse', () => {
    expect(frameStart(run([18, 0.25], [20, 0.87], [362, 0.2]), run([18, 0.4], [20, 0.05], [4, 0.72], [358, 0.3]))).toBe(38);
    expect(frameStart(run([12, 1], [388, 0.1]), run([12, 0], [4, 0.95], [384, 0.3]))).toBe(12);
  });
  it('un personnage qui sort de sa case : le trait qui la traverse en entier suffit, un trait coupé ne suffit pas', () => {
    const paper = run([34, 0.55], [366, 0.1]);
    expect(frameStart(paper, run([34, 0.45], [4, 0.99], [362, 0.3]))).toBe(34);
    expect(frameStart(paper, run([34, 0.45], [4, 0.8], [362, 0.3]))).toBe(0);
  });
  it('un dessin clair, un trait loin du bord ou une case sans trait ne changent rien', () => {
    expect(frameStart(run([30, 1], [370, 0.4]), run([30, 0], [370, 0.2]))).toBe(0);
    expect(frameStart(run([90, 1], [310, 0.1]), run([90, 0], [310, 0.9]))).toBe(0);
    expect(frameStart(run([60, 0.1], [20, 1], [320, 0.1]), run([60, 0.5], [20, 0], [320, 0.9]))).toBe(0);
    expect(frameStart(run([400, 0.1]), run([400, 0.8]))).toBe(0);
  });
});
