import { describe, expect, it } from 'vitest';
import { newProject, newShot } from '../src/store';
import type { Project, Shot } from '../src/types';
import { repeatedPanels } from '../src/engine/polish';
import { fairUseIssues } from '../src/engine/channelPro';
import { withStaging } from '../src/engine/staging';
import { layoutShots } from '../src/engine/timeline';
import { filmedView, sameness, travels } from '../src/engine/filmed';

const PAGE = { x: 0, y: 0, w: 2000, h: 3000 };
const base = (): Project => { const p = newProject(); p.pages = [{ id: 'pg', name: 'p1', mediaId: 'm', width: 2000, height: 3000, kind: 'splash', panels: [PAGE] } as unknown as Project['pages'][number]]; return p; };
const travel = (p: Project, id: string, cx: number, cy: number, duration = 3): Shot => ({ ...newShot(p, { pageId: 'pg', rect: PAGE, duration }), id, stage: { treat: 'travel', aim: { x: cx - 300, y: cy - 500, w: 600, h: 1000 } }, path: [{ t: 0, cx: 1000, cy: 1500, vw: 600 }, { t: 1, cx, cy, vw: 600 }] });

describe('les contrôles jugent ce qui est filmé, pas la page derrière', () => {
  it('la caméra qui visite six cases d’une page ne répète rien ; un aller-retour, si', () => {
    const p = base(); p.shots = [[350, 600], [1000, 600], [1650, 600], [350, 2300], [1000, 2300], [1650, 2300]].map(([x, y], i) => travel(p, `s${i}`, x, y));
    expect(repeatedPanels(p)).toEqual([]); expect(fairUseIssues(p).some((i) => /en entier/.test(i.text))).toBe(false); expect(p.shots.every(travels)).toBe(true);
    p.shots = [[350, 600], [1650, 2300], [350, 600], [1650, 2300]].map(([x, y], i) => travel(p, `s${i}`, x, y)); expect(repeatedPanels(p).map((g) => g.shots)).toEqual([['s0', 's2'], ['s1', 's3']]);
    // the same picture again much later is a reminder, not a repeat
    p.shots = [travel(p, 'a', 350, 600), travel(p, 'b', 1650, 2300, 9), travel(p, 'c', 350, 600)]; expect(repeatedPanels(p)).toEqual([]);
  });
});

describe('mise en scène : plusieurs idées sur le même grand dessin', () => {
  const staged = (faces: { x: number; y: number; w: number; h: number }[]) => {
    const p = base(); let t = 0.3; const words = ['Voici le groupe réuni devant nous ce soir,', 'puis chacun regarde son voisin sans parler,', 'mais personne ne veut commencer la discussion,', 'alors le silence dure encore un long moment.'].flatMap((x) => x.split(' ').map((w) => { const o = { w, s: +t.toFixed(2), e: +(t + 0.35).toFixed(2) }; t += /,$/.test(w) ? 0.75 : 0.4; return o; }));
    p.pages[0].faces = faces as never; p.audio = [{ id: 'v', kind: 'voice', name: 'v', mediaId: 'a', start: 0, offset: 0, duration: t + 1, sourceDuration: t + 1, volume: 1, fadeIn: 0, fadeOut: 0, words } as Project['audio'][number]];
    const s = newShot(p, { pageId: 'pg', rect: PAGE, duration: +(t + 0.5).toFixed(2) }); p.shots = [{ ...s, auto: { duration: s.duration, layout: s.layout, motion: s.motion, style: 'dynamic' } as Shot['auto'] }];
    return withStaging(p, 'cinema');
  };
  it('la caméra va d’un visage à l’autre au lieu de faire des allers-retours', () => {
    const faces = [{ x: 900, y: 900, w: 260, h: 320 }, { x: 250, y: 700, w: 200, h: 240 }, { x: 1550, y: 750, w: 200, h: 240 }], p = staged(faces);
    expect(p.shots.length).toBeGreaterThan(2); expect(repeatedPanels(p)).toEqual([]);
    const v = layoutShots(p).map((t) => filmedView(p, t.shot)); for (let i = 1; i < v.length; i++) expect(sameness(v[i - 1], v[i])).toBeLessThan(0.6);
    // the smaller faces have their own view
    expect(v.some((q) => q.w < 1000 && q.x < 350 && q.x + q.w > 350 && q.x + q.w < 1300) || v.some((q) => q.w < 1000 && q.x > 900)).toBe(true);
  });
  it('sans visage trouvé, les autres parties du dessin', () => { const p = staged([]); expect(p.shots.length).toBeGreaterThan(2); expect(repeatedPanels(p)).toEqual([]); });
});
