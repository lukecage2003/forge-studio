import { describe, expect, it } from 'vitest';
import { newProject, newShot } from '../src/store';
import { buildOtio } from '../src/engine/otio';
import { agreement, readingOrder } from '../src/engine/detect';
import type { Project, Rect } from '../src/types';

const R = (x: number, y: number, w: number, h: number): Rect => ({ x, y, w, h });
type J = { [k: string]: unknown };

describe('panel reading order', () => {
  // a 2 x 2 grid given shuffled, with rows that are not perfectly aligned
  const grid = [R(520, 610, 480, 590), R(0, 0, 500, 600), R(0, 620, 500, 580), R(510, 8, 490, 590)];
  it('reads rows top to bottom, left to right', () => {
    expect(readingOrder(grid).map((r) => [r.x, r.y])).toEqual([[0, 0], [510, 8], [0, 620], [520, 610]]);
  });
  it('reads right to left for manga', () => {
    expect(readingOrder(grid, true).map((r) => r.x)).toEqual([510, 0, 520, 0]);
  });
  it('never invents or drops a panel', () => {
    expect(readingOrder(grid)).toHaveLength(4);
    expect(readingOrder([])).toEqual([]);
  });
});

describe('agreement of two cuts', () => {
  const a = [R(0, 0, 100, 100), R(120, 0, 100, 100)];
  it('is 1 for the same cut and 0 for nothing in common', () => {
    expect(agreement(a, a)).toBe(1);
    expect(agreement(a, [R(500, 500, 50, 50)])).toBe(0);
    expect(agreement(a, [])).toBe(0);
  });
  it('counts a near-identical panel as the same, and penalises extra panels', () => {
    expect(agreement(a, [R(2, 2, 98, 98), R(120, 0, 100, 100), R(300, 0, 80, 80)])).toBeCloseTo(2 / 3);
  });
});

describe('OpenTimelineIO hand-off', () => {
  const project = (): Project => {
    const p: Project = { ...newProject(), name: 'Essai', fps: 30 };
    p.pages = [{ id: 'pg', name: 'Page 1', mediaId: 'm1', width: 1000, height: 1500 } as Project['pages'][number]];
    p.shots = [
      newShot(p, { pageId: 'pg', rect: R(0, 0, 500, 600), duration: 2 }),
      newShot(p, { pageId: undefined, duration: 1.5, caption: { ...newShot(p, {}).caption, text: 'Chapitre 1' } }),
    ];
    return p;
  };
  const tracks = (t: J) => ((t.tracks as J).children as J[]);
  it('writes a valid timeline with frame-exact durations', () => {
    const t = buildOtio(project(), { m1: 'media/pages/page-1.png' });
    expect(t.OTIO_SCHEMA).toBe('Timeline.1');
    const v = tracks(t).find((x) => x.kind === 'Video')!;
    const kids = v.children as J[];
    expect(kids.map((k) => k.OTIO_SCHEMA)).toEqual(['Clip.2', 'Gap.1']);
    const dur = (k: J) => ((k.source_range as J).duration as J).value;
    expect(kids.map(dur)).toEqual([60, 45]);
    expect((((kids[0].media_references as J).DEFAULT_MEDIA as J).target_url)).toBe('media/pages/page-1.png');
  });
  it('keeps the Forge shot data for a round trip', () => {
    const p = project();
    const kids = tracks(buildOtio(p, { m1: 'x.png' }))[0].children as J[];
    expect(((kids[0].metadata as J).forge as J).shot).toBe(p.shots[0].id);
  });
});
