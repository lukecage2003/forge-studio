import { describe, expect, it } from 'vitest';
import { looksSimple } from '../src/engine/alternate';
import { isGrand, livesByForge, withoutGrands } from '../src/engine/grand';
import { lifeGap, livesFor, withAlive } from '../src/engine/moments';
import { withGrands, withMomentAt, withStagedFinish } from '../src/engine/staging';
import { layoutShots, videoDuration } from '../src/engine/timeline';
import type { Project } from '../src/types';
import { edit } from './stagedEdit';

const faces = (p: Project): Project => ({ ...p, pages: p.pages.map((g) => ({ ...g, faces: g.panels!.map((r) => { const h = Math.min(r.h * 0.3, 320), w = h * 0.8; return { x: r.x + r.w * 0.5 - w / 2, y: r.y + r.h * 0.3, w, h, score: 1 }; }) })) as Project['pages'] });
const made = withStagedFinish({ ...faces(edit()), id: 'vies', effects: 'simple' }, 'cases'), lives = (p: Project) => layoutShots(p).filter((t) => livesByForge(t.shot));

describe('entre les grands moments, des cases prennent vie', () => {
  it('ni la caméra ni l’alternance ne changent, chacune dit pourquoi, et elles ne se touchent pas', () => {
    const l = lives(made), bare = withoutGrands(made), total = videoDuration(made); expect(l.length).toBeGreaterThan(0); expect(l.length).toBeLessThanOrEqual(livesFor(total)); expect(looksSimple(made)).toBe(true);
    const starts = layoutShots(made).filter((t) => isGrand(t.shot) || livesByForge(t.shot)).map((t) => t.start);
    for (const t of l) { const s = bare.shots.find((q) => q.id === t.shot.id)!; expect(t.shot.path).toEqual(s.path); expect(t.shot.duration).toBe(s.duration); expect(t.shot.stage!.mix).toEqual(s.stage!.mix); expect(t.shot.why).not.toBe(s.why); for (const a of starts) if (a !== t.start) expect(Math.abs(a - t.start)).toBeGreaterThanOrEqual(lifeGap(total) - 1e-6); }
    expect(bare.shots.some((s) => s.stage?.moment?.kind)).toBe(false);
  });
  it('une vidéo YouTube d’une heure en a jusqu’au bout', () => { expect([8, 60, 200, 300, 600, 3600].map(livesFor)).toEqual([0, 3, 10, 15, 18, 45]); expect(livesFor(3600) * lifeGap(3600)).toBeLessThan(3600); });
  it('enlevée à la main, Forge ne la remet pas ; réglée à la main, elle reste', () => {
    const id = lives(made)[0].shot.id, gone = withGrands(withMomentAt(made, id, null)!), kept = withoutGrands(withAlive(made, id, { eyes: 0.5 }));
    expect(gone.shots.find((s) => s.id === id)!.stage!.moment!.kind).toBeUndefined(); expect(kept.shots.find((s) => s.id === id)!.stage!.moment).toMatchObject({ kind: 'vit', own: true, alive: { eyes: 0.5 } });
    expect(withGrands({ ...made, grands: false }).shots.some((s) => s.stage?.moment?.kind)).toBe(false);
  });
});
