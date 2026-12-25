import { describe, expect, it } from 'vitest';
import { colourOf, lowHits } from '../src/engine/groundLight';
import { BLUE, fromHsl, hsl, shadeAt, shadesOf, toBlue, wasYellow } from '../src/engine/shades';
import { upgrade } from '../src/lib/schema';
import { edit } from './stagedEdit';

const light = (h: string) => { const n = parseInt(h.slice(1), 16); return 0.2126 * (n >> 16) + 0.7152 * ((n >> 8) & 255) + 0.0722 * (n & 255); };
describe('la vidéo en bleu', () => {
  it('une couleur donne cinq teintes, de la nuit à la glace', () => {
    const s = shadesOf(BLUE.accent), l = [s.night, s.deep, s.base, s.light, s.ice].map(light); l.slice(1).forEach((v, i) => expect(v).toBeGreaterThan(l[i]));
    for (const c of [s.deep, s.base, s.light]) { const [h] = hsl(c); expect(h).toBeGreaterThan(190); expect(h).toBeLessThan(235); }
    expect(shadeAt(s, 0).toLowerCase()).toBe(s.deep.toLowerCase()); expect(shadeAt(s, 1).toLowerCase()).toBe(s.light.toLowerCase()); expect(shadeAt(s, 7)).toBe(shadeAt(s, 1));
    const [h, k, v] = hsl('#2FA8FF'); expect(fromHsl(h, k, v).toLowerCase()).toBe('#2fa8ff');
  });
  it('un ancien projet jaune s’ouvre en bleu ; une couleur choisie ne bouge pas', () => {
    const p = { ...edit(), schemaVersion: 3, accent: '#FFD400' }, x = upgrade(p).project; expect(wasYellow('#FFD400')).toBe(true); expect(x.accent.toLowerCase()).toBe(BLUE.accent.toLowerCase());
    expect(upgrade({ ...p, accent: '#E53935' }).project.accent).toBe('#E53935'); expect(toBlue(x)).toEqual(x);
  });
});
describe('le décor vivant', () => {
  const px = (r: number, g: number, b: number, n = 64) => Uint8ClampedArray.from({ length: n * 4 }, (_, i) => [r, g, b, 255][i % 4]);
  it('lit la couleur d’une case, et n’en invente pas une pour le noir et blanc', () => {
    const red = colourOf(px(190, 40, 30)), [h] = hsl(red.hex!); expect(h < 25 || h > 345).toBe(true); expect(colourOf(px(120, 120, 120)).hex).toBeNull(); expect(colourOf(px(240, 240, 240)).lum).toBeGreaterThan(0.8);
  });
  it('bat avec les basses, pas avec les aigus', () => {
    const sr = 22050, make = (f: number) => Float32Array.from({ length: sr * 2 }, (_, i) => ((i % 11025) < 3000 ? 0.7 * Math.sin((2 * Math.PI * f * i) / sr) : 0)), top = (x: Float32Array) => Math.max(...x);
    expect(top(lowHits(make(60), sr))).toBeGreaterThan(0.5); expect(top(lowHits(make(4000), sr))).toBeLessThan(0.35);
  });
});
