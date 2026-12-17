import { describe, expect, it } from 'vitest';
import { TRANSITION, transitionDurFor } from '../src/engine/effects';
import { STYLES } from '../src/engine/auto';
import { motionClash } from '../src/engine/director';
import { newProject, newShot } from '../src/store';

describe('profil Énergique : flash chroma et sous-titres « 1 mot qui claque »', () => {
  it('le flash chroma garde la durée pour laquelle il est fait', () => {
    expect(TRANSITION.chroma.dur).toBeCloseTo(0.18);
    expect(transitionDurFor('chroma', 0.3)).toBeCloseTo(0.18);
    // the other transitions keep the duration the engine wanted
    expect(transitionDurFor('whip', 0.28)).toBeCloseTo(0.28);
    expect(transitionDurFor('flash', 0.3)).toBeCloseTo(0.3);
  });

  it('Énergique met le flash chroma sur les cases pleine page et dans ses changements de page', () => {
    expect(STYLES.energetic.splashTr).toBe('chroma');
    expect(STYLES.energetic.pagePool).toContain('chroma');
    expect(STYLES.energetic.subMode).toBe('claque');
  });

  it('les autres styles ne changent pas', () => {
    expect(STYLES.dynamic.splashTr).toBe('flash');
    expect(STYLES.manga.splashTr).toBe('flash');
    for (const k of ['explainer', 'dynamic', 'cinematic', 'manga'] as const) {
      expect(STYLES[k].subMode).toBeUndefined();
      expect(STYLES[k].pagePool).not.toContain('chroma');
    }
  });

  it('le flash chroma compte comme un effet fort pour le réalisateur', () => {
    const p = newProject();
    const a = newShot(p, { id: 'a', intensity: 0.2, motion: 'static' });
    const b = newShot(p, { id: 'b', intensity: 0.2, motion: 'static' });
    expect(motionClash(a, b, 'chroma')).toBe('effet spectaculaire entre deux plans calmes');
  });
});
