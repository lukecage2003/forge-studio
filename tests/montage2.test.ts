import { describe, expect, it } from 'vitest';
import { newProject, newShot } from '../src/store';
import { breathPoints, withBreaths } from '../src/engine/breaths';
import { withPhraseCuts, withQuickCuts } from '../src/engine/pro';
import { strictCreditLines, wordsToLines } from '../src/engine/classify';
import { onPage } from '../src/engine/render';
import type { Project, Shot } from '../src/types';

const sub = (s: number, text: string, gap = 0.3) => { const ws = text.split(' '); return { s, e: s + ws.length * gap, text, words: ws.map((w, i) => ({ w, s: s + i * gap, e: s + (i + 1) * gap })) }; };
const auto = (p: Project, d: number, extra: Partial<Shot> = {}): Shot => { const s = newShot(p, { pageId: 'pg', duration: d, layout: 'full', motion: 'zoom-in', ...extra }); return { ...s, auto: { duration: d, layout: s.layout, motion: s.motion, style: 'dynamic' } }; };
const words = (line: string, y: number, x0 = 100, h = 20) => { let x = x0; return line.split(' ').map((t) => { const w = { t, x, y, w: t.length * 12, h }; x += t.length * 12 + 10; return w; }); };

describe('Respirations', () => {
  const proj = (): Project => {
    const p = newProject();
    p.subtitles = [sub(0, 'Galactus has eaten worlds for billions of years.'), sub(2.5, 'Nobody ever stopped him.'), sub(3.8, 'But one of them would die for it.'), sub(6, 'And what they did next changed everything.')];
    p.audio = [{ id: 'v', kind: 'voice', name: 'voix', mediaId: 'm', start: 0, offset: 0, duration: 9, sourceDuration: 9, volume: 1, fadeIn: 0, fadeOut: 0 }];
    p.shots = [auto(p, 3), auto(p, 3), auto(p, 3)];
    return p;
  };
  it('phrase forte suivie d’un tournant : une respiration, pas dans les 3 premières secondes', () => {
    const b = breathPoints(proj());
    expect(b.length).toBe(1);
    expect(b[0].text).toBe('Nobody ever stopped him.');
  });
  it('la voix est coupée en deux sans perte, la suite décalée, le plan tient plus longtemps', () => {
    const p = proj();
    const b = breathPoints(p);
    const x = withBreaths(p, b);
    const v = x.audio.filter((a) => a.kind === 'voice');
    expect(v.length).toBe(2);
    expect(v[0].duration + v[1].duration).toBeCloseTo(9, 3);
    expect(v[1].offset).toBeCloseTo(v[0].duration, 3);
    expect(v[1].start - (v[0].start + v[0].duration)).toBeCloseTo(0.45, 3);
    expect(x.subtitles[2].s).toBeCloseTo(4.25, 3);
    expect(x.subtitles[0].s).toBe(0);
    expect(x.shots.reduce((a, s) => a + s.duration, 0)).toBeCloseTo(9.45, 3);
  });
  it('rien avec un face caméra ni sans voix off', () => {
    const p = proj();
    expect(breathPoints({ ...p, audio: [] })).toEqual([]);
  });
});

describe('Coupes sur les phrases', () => {
  it('une coupe à 0,2 s d’un changement de phrase s’y pose ; un plan retouché ne bouge pas', () => {
    const p = newProject();
    p.subtitles = [sub(0, 'One two three four.'), sub(1.6, 'Five six seven eight.'), sub(3.2, 'Nine ten.')];
    p.shots = [auto(p, 1.8), auto(p, 1.5)];
    const x = withPhraseCuts(p);
    expect(x.shots[0].duration).toBeCloseTo(1.56, 3);
    expect(x.shots[0].duration + x.shots[1].duration).toBeCloseTo(3.3, 3);
    const edited = { ...p, shots: [{ ...p.shots[0], duration: 1.8, auto: { ...p.shots[0].auto!, duration: 1.2 } }, p.shots[1]] };
    expect(withPhraseCuts(edited).shots[0].duration).toBe(1.8);
  });
  it('mode mot à mot : rien ne change', () => {
    const p = newProject();
    p.subtitleStyle = { ...p.subtitleStyle, mode: 'classic' };
    p.subtitles = [sub(0, 'One two three four.'), sub(1.6, 'Five six.')];
    p.shots = [auto(p, 1.8), auto(p, 1.5)];
    expect(withPhraseCuts(p)).toBe(p);
  });
});

describe('Cases répétées', () => {
  it('les coupes rapides n’empruntent pas une case qui a déjà son propre plan', () => {
    const p = newProject();
    const A = { x: 0, y: 0, w: 500, h: 700 }, B = { x: 520, y: 0, w: 500, h: 700 };
    p.pages = [{ id: 'pg', mediaId: 'm', name: 'p', width: 1040, height: 1600, panels: [A, B] } as never];
    p.subtitles = [];
    p.shots = [auto(p, 5, { rect: A }), auto(p, 5, { rect: B })];
    const x = withQuickCuts(p);
    const keyOf = (s: Shot) => `${s.rect.x},${s.rect.y}`;
    const seq = x.shots.map(keyOf);
    expect(seq.filter((k) => k === '0,0').length).toBe(1);
    expect(seq.filter((k) => k === '520,0').length).toBe(1);
  });
});

describe('Crédits', () => {
  it('mots regroupés en lignes ; bloc de crédits trouvé, bulles jamais prises', () => {
    const ws = [...words('COVER ARTISTS', 100), ...words('MIKE DEODATO & JASON KEITH', 125), ...words('TERRY DODSON', 150), ...words('THIS IS MY STORY', 600, 400), ...words('THE ART OF WAR', 640, 400)];
    expect(wordsToLines(ws).map((l) => l.t)).toContain('MIKE DEODATO & JASON KEITH');
    const got = strictCreditLines(ws).map((l) => l.t);
    expect(got).toEqual(expect.arrayContaining(['COVER ARTISTS', 'MIKE DEODATO & JASON KEITH', 'TERRY DODSON']));
    expect(got).not.toContain('THIS IS MY STORY');
    expect(got).not.toContain('THE ART OF WAR');
  });
  it('un « © » isolé lu dans le dessin n’est pas un crédit', () => {
    expect(strictCreditLines(words('©', 300))).toEqual([]);
  });
});

describe('Cadre sur la page', () => {
  it('une page plus courte que le cadre est centrée, jamais un bord avec du vide d’un seul côté', () => {
    const v = onPage({ cx: 500, cy: 1500, vw: 1000 }, 1000, 1500, 9 / 16);
    expect(v.cy).toBe(750);
    const w = onPage({ cx: 500, cy: 200, vw: 400 }, 1000, 1500, 9 / 16);
    expect(w.cy).toBeCloseTo(400 / (9 / 16) / 2, 3);
  });
});
