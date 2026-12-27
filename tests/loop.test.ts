import { describe, expect, it } from 'vitest';
import { BACK_TIME, backAt, loopsBack, withLoopBack, withoutLoopBack } from '../src/engine/loop';
import { memoryAt, memoryOf, RECALL_TIME, talkOf } from '../src/engine/recall';
import { narrationWords } from '../src/engine/narration';
import { splitInTwo } from '../src/engine/parts';
import { sfxEvents } from '../src/engine/sfx';
import { withFormat, withStagedFinish } from '../src/engine/staging';
import { layoutShots, videoDuration } from '../src/engine/timeline';
import { edit } from './stagedEdit';

const plainEdit = withoutLoopBack(withStagedFinish({ ...edit(), moments: 0 }, 'cases'));
describe('la fin rejoint le début', () => {
  it('la voix finit avant que l’image reparte, et la longueur ajoutée est rendue exactement', () => {
    const x = withLoopBack(plainEdit), end = videoDuration(x), last = narrationWords(x).at(-1)!.e;
    expect(loopsBack(x)).toBe(true); expect(end - BACK_TIME).toBeGreaterThanOrEqual(last + 0.04);
    const y = withoutLoopBack(x); expect(videoDuration(y)).toBeCloseTo(videoDuration(plainEdit), 2); expect(y.audio.map((a) => a.duration)).toEqual(plainEdit.audio.map((a) => a.duration)); expect(loopsBack(y)).toBe(false);
    // asked twice, it is the same video
    expect(withLoopBack(x).shots).toEqual(x.shots);
  });
  it('la dernière image est la toute première, et le début est rejoué à l’envers', () => {
    expect(backAt(30, 30)).toEqual({ at: 0, a: 1 }); expect(backAt(30, 28)).toBeNull(); expect(backAt(30, 30 - BACK_TIME)?.a ?? 0).toBeCloseTo(0); expect(backAt(30, 29.8)!.at).toBeCloseTo(0.2);
  });
  it('posée toute seule sur une vidéo verticale, jamais en 16:9 ni quand on coupe en deux parties', () => {
    const x = withStagedFinish({ ...edit(), moments: 0 }, 'cases'); expect(x.format).toBe('9:16'); expect(loopsBack(x)).toBe(true); expect(loopsBack(withStagedFinish(x, 'cases'))).toBe(true);
    expect(videoDuration(withStagedFinish(x, 'cases'))).toBeCloseTo(videoDuration(x), 2);
    expect(loopsBack(withFormat(x, '16:9'))).toBe(false); for (const q of splitInTwo(x, videoDuration(x) / 2)) expect(loopsBack(q)).toBe(false);
    expect(sfxEvents({ ...x, autoSfx: { on: true, volume: 0.5 } }).some((e) => e.kind === 'whoosh' && Math.abs(e.t - (videoDuration(x) - BACK_TIME + 0.05)) < 0.01)).toBe(true);
  });
});

describe('« Souviens-toi »', () => {
  const timed = layoutShots(plainEdit), none = timed.map(() => [] as string[]), i = timed.length - 2, first = timed.findIndex((t, k) => k > 0 && !t.shot.stage?.mix && !(t.shot.pageId === timed[i].shot.pageId));
  const texts = (o: Record<number, string>) => timed.map((_, k) => ` ${o[k] ?? `phrase numero ${'abcdefghijklmnopqrstuvwxyz'[k % 26].repeat(6)}`} `);
  it('la case d’avant qui parle de la même chose revient, la première des deux', () => {
    const m = memoryOf(timed, i, talkOf(texts({ [first]: 'une bague maudite dans le temple', [i]: 'souviens toi de la bague maudite' })), none, 0.75);
    expect(m?.id).toBe(timed[first].shot.id); expect(['bague', 'maudit']).toContain(m!.by);
  });
  it('rien en commun, ou une case vue juste avant : rien ne revient', () => {
    expect(memoryOf(timed, i, talkOf(texts({ [i]: 'souviens toi du dragon' })), none, 0.75)).toBeNull();
    expect(memoryOf(timed, i, talkOf(texts({ [i - 2]: 'la bague maudite', [i]: 'la bague maudite' })), none, 0.75)?.id).not.toBe(timed[i - 2].shot.id);
  });
  it('un personnage nommé aux deux moments compte', () => {
    const who = none.map((l, k) => (k === 0 || k === i ? ['Ada'] : l)); expect(memoryOf(timed, i, talkOf(texts({})), who, 0.5)?.by).toBe('Ada');
  });
  it('elle vient et repart en douceur', () => { expect(memoryAt(0)).toBe(0); expect(memoryAt(RECALL_TIME / 2)).toBe(1); expect(memoryAt(RECALL_TIME)).toBe(0); });
});
