import { describe, expect, it } from 'vitest';
import type { Project, Shot } from '../src/types';
import { marksOf, withMark, withoutMark } from '../src/engine/marks';
import { comicNames } from '../src/engine/lexicon';
import { heroShades, peopleOnly, shadeAtName, shadeOfRank } from '../src/engine/heroShade';
import { hsl } from '../src/engine/shades';

const shot = (id: string, duration: number): Shot => ({ id, pageId: null, rect: { x: 0, y: 0, w: 1, h: 1 }, duration, transition: 'cut', transitionDur: 0, layout: 'full' } as unknown as Shot);
const film = () => ({ pages: [], audio: [], subtitles: [], script: '', shots: [shot('a', 2), shot('b', 3), shot('c', 4)] } as unknown as Project);

describe('À revoir', () => {
  it('le repère suit sa case quand le montage bouge, et disparaît avec elle', () => {
    const p = withMark(film(), 3.5, 'tel', 'm1'); expect(marksOf(p).map((x) => x.t)).toEqual([3.5]);
    const moved = { ...p, shots: [p.shots[1], p.shots[0], p.shots[2]] }; expect(marksOf(moved)[0].t).toBeCloseTo(1.5);
    expect(marksOf({ ...p, shots: [p.shots[0], p.shots[2]] })).toEqual([]);
    // a shot made shorter keeps its mark inside
    expect(marksOf({ ...p, shots: p.shots.map((s) => (s.id === 'b' ? { ...s, duration: 1 } : s)) })[0].t).toBeCloseTo(2.95);
  });
  it('noté deux fois au même endroit : une seule fois ; enlevé : le projet redevient comme avant', () => {
    const p = withMark(film(), 3.5, 'tel', 'm1'); expect(withMark(p, 3.9, 'tel', 'm2')).toBe(p);
    const two = withMark(p, 6, 'forge', 'm3'); expect(marksOf(two).map((x) => x.mark.id)).toEqual(['m1', 'm3']);
    expect(withoutMark(withoutMark(two, 'm1'), 'm3').marks).toBeUndefined();
  });
});

describe('Une teinte par personnage', () => {
  const says = (text: string, at = 0) => { const words = text.split(' ').map((w, i) => ({ w, s: at + i * 0.5, e: at + i * 0.5 + 0.45 })); return { s: at, e: words.at(-1)!.e, text, words }; };
  const p = (subs: ReturnType<typeof says>[]) => ({ ...film(), accent: '#2FA8FF', subtitles: subs, research: { characters: [{ name: 'Orage' }, { name: 'Falaise' }, { name: 'Brume' }] } } as unknown as Project);
  it('la même à chaque fois, une autre pour l’autre, rien pour celui qui passe', () => {
    const q = p([says('puis Orage arrive et Falaise recule'), says('mais Orage frappe et Falaise tombe', 10), says('alors Orage voit Brume', 20)]);
    const a = shadeAtName(q, 0.4, 1), b = shadeAtName(q, 2, 2.5);
    expect(a).toBe('#2FA8FF'); expect(b).not.toBe(a); expect(shadeAtName(q, 12, 12.5)).toBe(b); expect(shadeAtName(q, 21.4, 22)).toBeNull(); expect(shadeAtName(q, 0, 0.4)).toBeNull();
  });
  it('un seul personnage : la couleur de la chaîne suffit', () => { expect(heroShades([{ name: 'A', s: 0, e: 1, i: 0 }, { name: 'A', s: 2, e: 3, i: 4 }], '#2FA8FF').size).toBe(0); });
  it('un lieu n’est pas un personnage, « C’est » non plus ; le mot de tous les jours n’est pas un nom', () => {
    const w = (t: string) => t.split(' ').map((x) => ({ w: x })), said = w('Orage part au Grandlac puis Falaise revient du Grandlac avec Orage'), h = (name: string, i: number) => ({ name, s: i, e: i + 0.5, i });
    expect(peopleOnly([h('Orage', 0), h('Grandlac', 3), h('Falaise', 5), h('Grandlac', 8), h('Orage', 10)], said).map((x) => x.name)).toEqual(['Orage', 'Falaise', 'Orage']);
    const q = { ...film(), script: 'Elle court.\n\nC’est fini. Le roi dit : « Suis-moi ! » « Bonjour N’Baru ! » Puis Malaka tombe.\n\nDemain tout change, et demain T’Orek revient.' } as unknown as Project;
    const names = comicNames(q).filter((n) => n.strong).map((n) => n.name); expect(names).toEqual(expect.arrayContaining(['N’Baru', 'Malaka', 'T’Orek'])); for (const no of ['C’est', 'Suis-moi', 'Bonjour', 'Demain']) expect(names).not.toContain(no);
  });
  it('toujours assez clair pour être lu, et différent des autres', () => {
    const l = [0, 1, 2, 3].map((k) => shadeOfRank('#2FA8FF', k)); expect(new Set(l).size).toBe(4);
    for (const c of l) { expect(hsl(c)[2]).toBeGreaterThan(0.55); expect(hsl(c)[0]).toBeGreaterThan(170); expect(hsl(c)[0]).toBeLessThan(235); }
  });
});
