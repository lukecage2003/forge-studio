import { describe, expect, it } from 'vitest';
import { charColorsOf, nameColors, parseCharColor, saysName } from '../src/engine/charColors';
import { parsePrecise } from '../src/engine/precise';
import { newProject } from '../src/store';

const GREEN = '#3CC23C';

describe('couleur par personnage', () => {
  it('Hulk est en vert par défaut, quelle que soit la forme du mot', () => {
    const cc = charColorsOf({});
    expect(nameColors(['Hulk', 'a', 'frappé', 'Wanda'], cc)).toEqual([GREEN, undefined, undefined, undefined]);
    expect(nameColors(['HULK!', "d'Hulk", "Hulk's"], cc)).toEqual([GREEN, GREEN, GREEN]);
  });

  it('un nom en plusieurs mots est coloré en entier, et seulement en entier', () => {
    const cc = charColorsOf({});
    expect(nameColors(['le', 'Silver', 'Surfer', 'arrive'], cc)).toEqual([undefined, '#C9D1D9', '#C9D1D9', undefined]);
    expect(nameColors(['le', 'Silver', 'Age'], cc)).toEqual([undefined, undefined, undefined]);
  });

  it('She-Hulk garde son nom entier, écrit en un ou deux mots', () => {
    const cc = charColorsOf({ charColors: { 'She-Hulk': '#FF5CA8' } });
    expect(nameColors(['She-Hulk', 'et', 'Hulk'], cc)).toEqual(['#FF5CA8', undefined, GREEN]);
    expect(nameColors(['She', 'Hulk'], cc)).toEqual(['#FF5CA8', '#FF5CA8']);
  });

  it('le choix de l’utilisateur passe avant le défaut, et peut l’éteindre', () => {
    expect(nameColors(['hulk'], charColorsOf({ charColors: { hulk: '#E8322B' } }))).toEqual(['#E8322B']);
    expect(nameColors(['Hulk'], charColorsOf({ charColors: { Hulk: '' } }))).toEqual([undefined]);
    expect(nameColors(['Wanda'], charColorsOf({ charColors: { Wanda: '#E8322B' } }))).toEqual(['#E8322B']);
  });

  it('repère si la vidéo dit un nom', () => {
    expect(saysName(['Hulk a frappé Wanda'], 'Hulk')).toBe(true);
    expect(saysName(['Thor arrive'], 'Hulk')).toBe(false);
  });

  it('lit « Hulk en vert » dans l’assistant, sans confondre avec les plans', () => {
    expect(parseCharColor('Hulk en vert')).toEqual({ name: 'Hulk', color: GREEN, label: 'vert' });
    expect(parseCharColor('mets Thanos en violet')).toMatchObject({ name: 'Thanos', label: 'violet' });
    expect(parseCharColor('le nom de Wanda en rouge')).toMatchObject({ name: 'Wanda', label: 'rouge' });
    expect(parseCharColor('Hulk sans couleur')).toEqual({ name: 'Hulk', color: '', label: 'sans couleur' });
    expect(parseCharColor('plan 6 en écran partagé')).toBeNull();
    expect(parseCharColor('sous-titres en jaune')).toBeNull();
    expect(parseCharColor('Hulk en fluo')).toBeNull();
    const p = newProject();
    expect(parsePrecise('Hulk en vert et Thanos en violet', p)).toEqual([
      expect.objectContaining({ type: 'subs.charColor', name: 'Hulk', color: GREEN }),
      expect.objectContaining({ type: 'subs.charColor', name: 'Thanos', label: 'violet' }),
    ]);
  });
});
