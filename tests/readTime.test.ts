import { describe, expect, it } from 'vitest';
import { readTime, secondsToRead, tooFastToRead, wordsIn } from '../src/engine/readTime';
import { rememberLines } from '../src/engine/paddleOcr';
import { newProject } from '../src/store';
import type { Project, Shot } from '../src/types';

const L = (text: string, x: number, y: number) => ({ text, conf: 1, x, y, w: 100, h: 20 });
const setup = (duration: number, voice = false): { p: Project; s: Shot } => {
  rememberLines('m1', [L('WALK AWAY FROM THIS TABLE', 50, 50), L('AND GO HOME.', 50, 80), L('AUTRE CASE ICI', 50, 700)]);
  const base = newProject(), s = { id: 's1', pageId: 'p1', rect: { x: 0, y: 0, w: 400, h: 400 }, duration, transition: 'cut', transitionDur: 0, caption: { text: '' } } as unknown as Shot;
  return { s, p: { ...base, pages: [{ id: 'p1', name: 'P', mediaId: 'm1', width: 800, height: 1200 }], shots: [s],
    audio: voice ? [{ id: 'a', kind: 'voice', name: 'v', mediaId: 'v', start: 0, offset: 0, duration: 5, sourceDuration: 5, volume: 1, fadeIn: 0, fadeOut: 0, words: [{ w: 'bonjour', s: 0.1, e: 0.6 }] }] : [] } };
};

describe('temps de lecture', () => {
  it('compte les mots de la case seulement', () => { const { p, s } = setup(1); expect(readTime(p, s)!.words).toBe(8); expect(wordsIn([L('... !', 0, 0)], { x: 0, y: 0, w: 400, h: 400 })).toBe(0); });
  it('ne dit rien d’une page jamais lue', () => { const { p, s } = setup(1); expect(readTime({ ...p, pages: [{ ...p.pages[0], mediaId: 'jamais-lue' }] }, s)).toBeNull(); });
  it('signale une case trop rapide quand personne ne parle', () => {
    const { p } = setup(1); const f = tooFastToRead(p); expect(f).toHaveLength(1); expect(f[0].need).toBeCloseTo(secondsToRead(8), 5);
    expect(tooFastToRead(setup(4).p)).toHaveLength(0); expect(tooFastToRead(setup(1, true).p)).toHaveLength(0);
  });
});
