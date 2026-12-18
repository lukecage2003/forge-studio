import { describe, expect, it } from 'vitest';
import { LavWatch, levelMatch, periodicity, speechLevel, type LavAlert } from '../src/engine/lavWatch';
import { addWins, hookLesson, hookTests, num, parseCsv, readStats } from '../src/engine/hookStats';
import { describe as nameOf, toIcs, weekPlan } from '../src/engine/schedule';
import { coverAt, coverSubject, gridBand, gridCheck } from '../src/engine/grid';
import { newProject, newShot } from '../src/store';
import { rng, hashSeed } from '../src/engine/rng';

const SR = 48000, B = 2048;
/* a vowel: 120 Hz and its harmonics, falling 1/k, slow vibrato-free */
const vowel = (n: number, amp = 0.2, f0 = 120, off = 0) => Float32Array.from({ length: n }, (_, i) => { let v = 0; for (let k = 1; k <= 25; k++) v += Math.sin((2 * Math.PI * f0 * k * (i + off)) / SR) / k; return amp * v / 2; });
/* noise through a one-pole low-pass (cloth rubbing: broad, plenty of lows) or a high-pass (an « s ») */
function noise(n: number, amp: number, seed: string, lp?: number, hp?: number) {
  const r = rng(hashSeed(seed)), out = new Float32Array(n);
  let y = 0, h = 0, px = 0;
  const a = lp ? 1 - Math.exp((-2 * Math.PI * lp) / SR) : 1, rc = hp ? 1 / (2 * Math.PI * hp) : 0, b = hp ? rc / (rc + 1 / SR) : 0;
  for (let i = 0; i < n; i++) { const x = r() * 2 - 1; y += a * (x - y); let v = y; if (hp) { h = b * (h + v - px); px = v; v = h; } out[i] = v * amp; }
  return out;
}
function run(blocks: Float32Array[], ref?: number): LavAlert[] {
  const w = new LavWatch(SR, ref); const got: LavAlert[] = []; let t = 0;
  for (const x of blocks) for (let i = 0; i + B <= x.length; i += B) { const a = w.feed(x.subarray(i, i + B), t); if (a) got.push(a); t += B / SR; }
  return got;
}
const quiet = (s: number) => noise(Math.round(s * SR), 0.0005, 'room');

describe('Alertes micro-cravate pendant la prise', () => {
  it('une voix propre : aucune alerte', () => {
    expect(run([quiet(1), vowel(SR * 6), quiet(0.5), vowel(SR * 4, 0.2, 140)])).toEqual([]);
  });
  it('voyelle : très périodique ; bruit : pas du tout', () => {
    expect(periodicity(vowel(B), SR)).toBeGreaterThan(0.8);
    expect(periodicity(noise(B, 0.2, 'n', 1500), SR)).toBeLessThan(0.35);
  });
  it('saturation', () => {
    const x = vowel(SR); for (let i = 0; i < x.length; i++) x[i] = Math.max(-1, Math.min(1, x[i] * 12));
    expect(run([quiet(1), x])).toContain('saturation');
  });
  it('plosive : un coup sourd soudain sous 100 Hz', () => {
    const thump = Float32Array.from({ length: Math.round(SR * 0.09) }, (_, i) => 0.5 * Math.sin((2 * Math.PI * 30 * i) / SR) * Math.exp(-i / (SR * 0.04)));
    expect(run([quiet(1), thump, quiet(0.5)])).toEqual(['plosive']);
  });
  it('frottement de vêtement : alerte ; un « s » ou un « ch » : rien', () => {
    expect(run([quiet(1), noise(SR * 0.4, 0.15, 'cloth', 900), quiet(0.5)])).toEqual(['frottement']);
    expect(run([quiet(1), noise(SR * 0.4, 0.15, 'ess', undefined, 5000), quiet(0.5)])).toEqual([]);
    expect(run([quiet(1), noise(SR * 0.4, 0.15, 'ch', 6000, 2500), quiet(0.5)])).toEqual([]);
  });
  it('voix qui s’éloigne de 10 dB et y reste : alerte une seule fois en 5 s', () => {
    const got = run([quiet(1), vowel(SR * 4), vowel(SR * 6, 0.2 * 10 ** (-10 / 20))]);
    expect(got).toEqual(['distance']);
  });
  it('niveau de parole et mise à niveau d’une phrase réenregistrée (±6 dB au plus)', () => {
    const a = vowel(SR * 2), b = vowel(SR * 2, 0.1);
    const la = speechLevel(a, SR)!, lb = speechLevel(b, SR)!;
    expect(la - lb).toBeCloseTo(6.02, 1);
    expect(levelMatch(lb, [la, la])).toBeCloseTo(2, 1);           // +6 dB
    expect(levelMatch(la, [la + 0.5])).toBeNull();                // within 1 dB: nothing
    expect(levelMatch(la - 20, [la])).toBeCloseTo(10 ** (6 / 20), 2);   // bounded
    expect(speechLevel(new Float32Array(SR), SR)).toBeNull();
  });
});

describe('Quelle accroche a gagné (statistiques CSV)', () => {
  const tiktok = [
    '\uFEFFVideo title,Post time,Total views,Average watch time,Watched full video',
    '"Galactus, the devourer #marvel",2026-12-01 18:00,"12,400",8.1s,21%',
    '"Galactus, the devourer #comics",2026-12-02 18:00,"9,800",11.4s,30%',
    '"Galactus, the devourer",2026-12-03 18:00,"10,100",9.0s,25%',
    'Thor without his hammer,2026-12-04 18:00,"4,000",7.0s,18%',
  ].join('\n');
  it('lit l’export TikTok (virgules, guillemets, milliers) et trouve le test A/B', () => {
    const rows = readStats(tiktok);
    expect(rows).toHaveLength(4);
    expect(rows[0].views).toBe(12400);
    expect(rows[1].avg).toBeCloseTo(11.4);
    const t = hookTests(rows);
    expect(t).toHaveLength(1);
    expect(t[0].rows.map((r) => r.letter)).toEqual(['A', 'B', 'C']);
    expect(t[0].winner).toBe('B');
    expect(t[0].by).toBe('durée moyenne regardée');
    expect(t[0].gain).toBeCloseTo(11.4 / 9 - 1, 3);
  });
  it('lit l’export Instagram en français (points-virgules, durées en mm:ss)', () => {
    const ig = ['Description;Heure de publication;Vues;Durée moyenne de visionnage', 'La mort de Gwen Stacy;03/12/2026 19:00;1 200;0:09', 'La mort de Gwen Stacy;04/12/2026 19:00;1 500;0:07'].join('\r\n');
    const rows = readStats(ig);
    expect(rows.map((r) => r.avg)).toEqual([9, 7]);
    expect(rows[1].views).toBe(1200 + 300);
    expect(hookTests(rows)[0].winner).toBe('A');
  });
  it('nombres : formats des deux applications', () => {
    expect(num('12,4 s')).toBeCloseTo(12.4); expect(num('1.2k')).toBe(1200); expect(num('45 %')).toBe(45); expect(num('1:02:03')).toBe(3723); expect(num('')).toBeNull();
    expect(parseCsv('a;"b;c"\n1;2')).toEqual([['a', 'b;c'], ['1', '2']]);
  });
  it('les victoires s’additionnent une fois par test ; la leçon attend 3 tests et une nette avance', () => {
    const t = hookTests(readStats(tiktok));
    let s = addWins({ wins: { A: 0, B: 0, C: 0 }, seen: [] }, t);
    s = addWins(s, t);                          // the same file read twice: counted once
    expect(s.wins).toEqual({ A: 0, B: 1, C: 0 });
    expect(hookLesson(s.wins)!.text).toContain('trop peu');
    expect(hookLesson({ A: 1, B: 3, C: 0 })).toEqual({ rank: 1, text: expect.stringContaining('accroche B') });
    expect(hookLesson({ A: 2, B: 2, C: 1 })!.rank).toBe(0);
  });
});

describe('Planning de la semaine', () => {
  const items = ['Galactus (partie 1/2) (FR)', 'Galactus (partie 2/2) (FR)', 'Galactus (part 1/2) (EN)', 'Galactus (part 2/2) (EN)', 'Galactus (partie 1/2) (FR) (accroche B)', 'Thor (FR)'].map((name, i) => ({ id: `p${i}`, name }));
  const plan = weekPlan(items, new Date(2026, 11, 21), { fr: '18:00', en: '23:00' }, () => 'fr');
  const at = (n: string) => plan.find((s) => s.name === n)!;
  it('partie 2 le lendemain, FR et EN le même jour, accroche B un autre jour, une vidéo par jour et par langue', () => {
    expect(at('Galactus (partie 1/2) (FR)').date).toBe('2026-12-21');
    expect(at('Galactus (partie 2/2) (FR)').date).toBe('2026-12-22');
    expect(at('Galactus (part 1/2) (EN)').date).toBe('2026-12-21');
    expect(at('Galactus (part 1/2) (EN)').time).toBe('23:00');
    expect(at('Galactus (part 2/2) (EN)').date).toBe('2026-12-22');
    expect(at('Galactus (partie 1/2) (FR) (accroche B)').date > '2026-12-22').toBe(true);
    const perDay = new Map<string, number>();
    for (const s of plan) perDay.set(`${s.date}${s.lang}`, (perDay.get(`${s.date}${s.lang}`) ?? 0) + 1);
    expect(Math.max(...perDay.values())).toBe(1);
    expect(plan).toHaveLength(6);
  });
  it('fichier calendrier valide, rappel 15 min avant', () => {
    const ics = toIcs(plan, '20261218T120000Z');
    expect(ics.startsWith('BEGIN:VCALENDAR')).toBe(true);
    expect(ics.match(/BEGIN:VEVENT/g)).toHaveLength(6);
    expect(ics).toContain('DTSTART:20261221T180000');
    expect(ics).toContain('TRIGGER:-PT15M');
    expect(nameOf('Thor (part 2/2) (EN)')).toEqual({ base: 'Thor', part: 2, lang: 'en', hook: null });
  });
});

describe('Grille Instagram 3:4', () => {
  it('la grille montre le milieu 75 % de la hauteur d’une vidéo 9:16', () => {
    const g = gridBand();
    expect(g.top).toBeCloseTo(0.125, 3);
    expect(g.bottom).toBeCloseTo(0.875, 3);
  });
  it('couverture : visage au milieu de la case → ok ; visage tout en haut d’une case haute → alerte', () => {
    const mk = (fy: number) => {
      const p = newProject(); p.format = '9:16';
      p.pages = [{ id: 'pg', name: 'p', kind: 'story', width: 2000, height: 3000, faces: [{ x: 900, y: fy, w: 200, h: 200, s: 0.9, n: 1 }] } as never];
      p.shots = [newShot(p, { pageId: 'pg', duration: 4, layout: 'full', motion: 'static', rect: { x: 600, y: 0, w: 800, h: 1500 } }), newShot(p, { pageId: 'pg', duration: 4, layout: 'full', rect: { x: 0, y: 2800, w: 100, h: 100 } })];
      return p;
    };
    expect(gridCheck(mk(650))!.level).toBe('ok');
    // the face at the very top of a tall panel: it would leave the grid…
    const top = mk(10);
    expect(coverSubject(top, 1)!.top).toBeLessThan(0.125);
    // …so the cover is taken on another strong panel instead
    expect(coverAt(top).t).toBeGreaterThan(4);
    expect(gridCheck(top)?.level).not.toBe('warn');
  });
});
