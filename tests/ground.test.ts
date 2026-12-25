import { describe, expect, it } from 'vitest';
import { existsSync } from 'node:fs';
import { brandOf, groundOf } from '../src/engine/brand';
import { CARD, cardAt, cutToCard, GROUNDS } from '../src/engine/ground';
import { fullView } from '../src/engine/render';
import { applyArt } from '../src/engine/styles';
import { withMyGround } from '../src/lib/myGround';
import { upgrade } from '../src/lib/schema';
import { layoutShots } from '../src/engine/timeline';
import { withStaging } from '../src/engine/staging';
import { checkProject } from '../src/engine/qc';
import { edit } from './stagedEdit';

const A = 9 / 16, mine = { name: 'moncompte', id: 'noms' as const, on: true };

describe('décor de la chaîne : le nom et la couleur', () => {
  it('le logo que Forge mettait à tout le monde n’est plus dessiné, même dans un ancien projet', () => {
    expect(brandOf(edit()).logo).toBe('');
    expect(brandOf({ ...edit(), brand: { logo: 'channel-logo.svg' } }).logo).toBe('');
    expect(brandOf({ ...edit(), brand: { logo: 'data:image/png;base64,AA' } }).logo).toMatch(/^data/);
    expect(existsSync('public/channel-logo.svg')).toBe(false);
  });
  it('prend la vraie couleur de la chaîne, ou celle qui est choisie', () => {
    const p = edit();
    expect(groundOf({ ...p, brand: { bg: '#0B0B0B', ink: '#FFD400' } }).tint).toBe('#FFD400');
    expect(groundOf({ ...p, brand: { bg: '#FFE500', ink: '#111111' } }).tint).toBe('#FFE500');
    expect(groundOf({ ...p, brand: { tint: '#22CC88' } }).tint).toBe('#22CC88');
  });
  it('sans nom écrit, prend la signature ; sans rien, le contrôle le dit', () => {
    const p = edit();
    expect(groundOf({ ...p, watermark: '@moncompte' }).name).toBe('moncompte');
    const said = (x: typeof p) => checkProject(x).some((i) => i.text.includes('n’a pas de nom'));
    expect(said({ ...p, background: 'chaine' })).toBe(true);
    expect(said(withMyGround(p, mine))).toBe(false); expect(said(p)).toBe(false);
  });
});

describe('décor de la chaîne : les cases posées dessus', () => {
  const p = withStaging(edit(), 'cases'), q = withMyGround(p, mine);
  const plain = layoutShots(p).filter((t) => t.shot.stage?.plain);
  it('même cadrage, un peu plus petit : rien du dessin n’est perdu, le haut reste sous le nom', () => {
    expect(plain.length).toBeGreaterThan(4);
    for (const { shot } of plain) for (const at of [0, 0.5, 1]) {
      const a = fullView(p, shot, at, A), b = fullView(q, shot, at, A), top = (v: typeof a) => 0.5 + (shot.rect.y - v.cy) / (v.vw / A);
      expect(b.cx).toBe(a.cx); expect(b.vw).toBeCloseTo(a.vw / CARD, 6);
      const edge = cardAt(A) - CARD / 2;
      // a panel whose top is in view starts under the band of the name; a taller one is cut there by the card
      if (top(a) >= 0) expect(top(b)).toBeGreaterThanOrEqual(edge - 1e-6);
      // lowered only as much as the name asks for
      expect(top(b) - (0.5 + (top(a) - 0.5) * CARD)).toBeLessThanOrEqual(cardAt(A) - 0.5 + 1e-6);
    }
  });
  it('la carte finit dans l’image et laisse la bande du nom sous les onglets de TikTok', () => {
    expect(cardAt(A) + CARD / 2).toBeLessThanOrEqual(1);
    expect(cardAt(A) - CARD / 2).toBeGreaterThan(0.12);
  });
  it('coupe une case penchée au bord de la carte sans la déformer', () => {
    const lean = [{ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 60, y: 200 }, { x: 0, y: 200 }];
    expect(cutToCard(lean, { x: -10, y: -10, w: 300, h: 300 })).toEqual(lean);
    const cut = cutToCard(lean, { x: 0, y: 0, w: 300, h: 100 });
    expect(Math.max(...cut.map((q) => q.y))).toBe(100); expect(cut.some((q) => q.x === 80 && q.y === 100)).toBe(true);
    expect(cutToCard(lean, { x: 500, y: 0, w: 10, h: 10 })).toEqual([]);
  });
});

describe('décor de la chaîne : gardé d’un projet à l’autre', () => {
  it('se pose sur un nouveau projet, ne touche à rien s’il n’est pas choisi', () => {
    const p = edit();
    expect(withMyGround(p, undefined)).toBe(p);
    expect(withMyGround(p, { ...mine, on: false }).background).toBe(p.background);
    const q = withMyGround({ ...p, brand: { ink: '#FFD400' } }, { ...mine, id: 'rayons' });
    expect(q).toMatchObject({ background: 'chaine', brand: { ink: '#FFD400', name: 'moncompte', ground: 'rayons' } });
  });
  it('un style ne l’enlève pas, un ancien projet reste ce qu’il était', () => {
    const p = edit(), art = { base: 'cinema' } as unknown as Parameters<typeof applyArt>[1];
    expect(applyArt({ ...p, background: 'chaine' }, art).background).toBe('chaine');
    expect(applyArt(p, art).background).not.toBe('chaine');
    expect(upgrade(structuredClone(p)).project.background).toBe(p.background);
    expect(GROUNDS.map((g) => g.id)).toEqual(['noms', 'planche', 'rayons']);
  });
});
