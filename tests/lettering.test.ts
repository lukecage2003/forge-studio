import { describe, expect, it } from 'vitest';
import { breakLines, phraseAt, phrasesOf, pickSpot, spotRect, stressWords } from '../src/engine/lettering';
import { migrate, newProject } from '../src/store';

const sub = (s: number, text: string, gap = 0.3) => { const ws = text.split(' '); return { s, e: s + ws.length * gap, text, words: ws.map((w, i) => ({ w, s: s + i * gap, e: s + (i + 1) * gap })) }; };
const em = (r: { w: string; em: boolean }[]) => r.filter((x) => x.em).map((x) => x.w);

describe('Lettreur', () => {
  it('phrases : une par phrase, une longue phrase coupée à la virgule, jamais un mot seul', () => {
    const ph = phrasesOf([sub(0, 'But in 2016, five heroes decided to try something crazy. It changed everything forever.')]);
    expect(ph.map((x) => x.text)).toEqual(['But in 2016,', 'five heroes decided to try something crazy.', 'It changed everything forever.']);
    expect(ph.every((x) => x.words.length > 1)).toBe(true);
  });
  it('phrase affichée : un peu avant la voix, jamais par-dessus la suivante', () => {
    const ph = phrasesOf([sub(0, 'Galactus is coming.'), sub(1.2, 'Nobody is ready.')]);
    expect(phraseAt(ph, -0.05)?.i).toBe(0);
    expect(phraseAt(ph, 1.15)?.i).toBe(1);
    expect(phraseAt(ph, 50)).toBeNull();
  });
  it('mots forts : chiffre et mot fort, noms entiers, pas de mot outil', () => {
    expect(em(stressWords('Galactus ate billions of worlds', new Set(['galactus'])))).toEqual(['Galactus', 'billions']);
    expect(em(stressWords('In 2016 Black Panther came back to Wakanda', new Set(['black', 'panther'])))).toEqual(['2016', 'Black', 'Panther']);
  });
  it('liste de noms : aucun nom mis en avant plus que les autres', () => {
    const k = new Set(['black', 'panther', 'captain', 'marvel', 'blue']);
    expect(em(stressWords('Black Panther, Captain Marvel, Blue Marvel joined', k))).toEqual([]);
  });
  it('choix de l’auteur prioritaire, mot introuvable sans effet', () => {
    expect(em(stressWords('Galactus ate billions of worlds', new Set(['galactus']), ['worlds']))).toEqual(['worlds']);
    expect(em(stressWords('Galactus ate billions', new Set(), ['thor']))).toEqual([]);
  });
  it('coupure de lignes équilibrée, pas de mot seul en dernière ligne', () => {
    const ws = 'five heroes decided to try something crazy'.split(' ').map((w) => ({ w, em: false }));
    const lines = breakLines(ws, (x) => x.w.length * 10, 10, 260);
    expect(lines.length).toBe(2);
    expect(lines[lines.length - 1].length).toBeGreaterThan(1);
  });
  it('placement : évite la bulle et le visage, garde la place choisie si elle est libre', () => {
    const W = 1080, H = 1920, w = 600, h = 200;
    const tl = spotRect('tl', w, h, W, H);
    expect(pickSpot(w, h, W, H, [tl], [])).not.toBe('tl');
    expect(pickSpot(w, h, W, H, [], [], 'br')).toBe('br');
    expect(pickSpot(w, h, W, H, [spotRect('br', w, h, W, H)], [], 'br')).not.toBe('br');
    // vertical: inside the safe zone, the right side leaves room for the app's buttons
    const br = spotRect('br', w, h, W, H);
    expect(br.y + br.h).toBeLessThanOrEqual(H * 0.74 + 1);
    expect(br.x + br.w).toBeLessThanOrEqual(W * 0.9 + 1);
  });
  it('nouveau projet en Lettreur, ancien projet gardé en Classique', () => {
    expect(newProject().subtitleStyle.mode).toBe('lettreur');
    const old = newProject() as ReturnType<typeof newProject>;
    const { mode: _m, ...style } = old.subtitleStyle;
    void _m;
    expect(migrate({ ...old, subtitleStyle: style }).subtitleStyle.mode).toBe('classic');
  });
});
