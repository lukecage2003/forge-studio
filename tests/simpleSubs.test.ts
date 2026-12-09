import { describe, it, expect } from 'vitest';
import { chunksOf, chunkAt } from '../src/engine/simpleSubs';
import type { Subtitle } from '../src/types';

const text = 'Galactus has eaten worlds for billions of years. Nobody ever stopped him. But in 2016, five heroes decided to try something crazy. Black Panther, Captain Marvel, Blue Marvel, Spectrum and Miss America formed the Ultimates.';
const words = text.split(' ').map((w, i) => ({ w, s: i * 0.3, e: i * 0.3 + 0.25 }));
const subs: Subtitle[] = [{ s: 0, e: words[words.length - 1].e, text, words }];

describe('sous-titres simples', () => {
  it('garde chaque mot, dans l’ordre, en morceaux courts', () => {
    const ch = chunksOf(subs);
    expect(ch.flatMap((c) => c.words.map((w) => w.w)).join(' ')).toBe(text);
    for (const c of ch) {
      expect(c.words.length).toBeLessThanOrEqual(5);
      expect(c.words.length).toBeGreaterThanOrEqual(2);
    }
    // a name is never split
    expect(ch.some((c) => c.words.map((w) => w.w).join(' ').includes('Captain Marvel'))).toBe(true);
  });
  it('un seul morceau à l’écran, sans trou entre deux mots proches', () => {
    const ch = chunksOf(subs);
    for (let t = 0; t < words[words.length - 1].e; t += 0.05) expect(chunkAt(ch, t)).not.toBeNull();
  });
});
