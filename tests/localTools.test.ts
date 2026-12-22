import { describe, expect, it } from 'vitest';
import type { Project, Word } from '../src/types';
import { ALIGN_MODELS, ctcAlign, pieces, placeWords, spell } from '../src/engine/wordAlign';
import { chooseMask, cleanMask } from '../src/engine/samCut';
import { panelsToSee, readSeen, seenSchema, withSeen } from '../src/engine/seePanels';
import { WLLAMA, wllamaFor } from '../src/ai/providers/wllama';
import { DEFAULT_ROUTES, defaultConfig, resetConfig, setConfig } from '../src/ai/config';
import { plan } from '../src/ai/orchestrator';
import { setCatalogue } from '../src/ai/models';

const w = (t: string, s: number, e: number): Word => ({ w: t, s, e });

describe('calage des mots', () => {
  const V = 10, A = 6, B = 7;
  /** scores where one token stands out at each frame */
  const voice = (seq: number[]) => { const x = new Float32Array(seq.length * V); seq.forEach((k, t) => { x[t * V + k] = 12; }); return x; };
  it('retrouve chaque lettre là où elle est dite', () => {
    const s = ctcAlign(voice([0, 0, A, A, 0, B, 0, 4, 0, A, 0]), 11, V, [A, B, 4, A])!;
    expect(s.map((x) => [x.from, x.to])).toEqual([[2, 3], [5, 5], [7, 7], [9, 9]]);
    expect(Math.min(...s.map((x) => x.score))).toBeGreaterThan(0.99);
  });
  it('sépare une lettre double, et refuse un texte trop long', () => {
    expect(ctcAlign(voice([A, A, 0, A]), 4, V, [A, A])!.map((x) => [x.from, x.to])).toEqual([[0, 1], [3, 3]]);
    expect(ctcAlign(voice([A, B]), 2, V, [A, B, A])).toBeNull();
    // two identical letters need a blank between them: no room here
    expect(ctcAlign(voice([A, A]), 2, V, [A, A])).toBeNull();
  });
  it('un mot absent de la voix a un score faible', () => {
    expect(ctcAlign(voice([0, 0, B, 0]), 4, V, [A])![0].score).toBeLessThan(0.01);
  });
  it('épelle accents, apostrophes et nombres', () => {
    const fr = ALIGN_MODELS.fr.letters, en = ALIGN_MODELS.en.letters;
    expect(spell('L’été,', fr)).toEqual([fr.l, fr["'"], fr['é'], fr.t, fr['é']]);
    expect(spell('Café', en)).toEqual([en.c, en.a, en.f, en.e]);
    expect(spell('1941', fr)).toEqual([-1]);
    expect(spell('…', fr)).toEqual([-1]);
  });
  it('coupe dans les pauses, 20 s au plus', () => {
    const ws = Array.from({ length: 100 }, (_, i) => w('a', i * 0.5 + (i >= 30 ? 1 : 0), i * 0.5 + 0.45 + (i >= 30 ? 1 : 0)));
    const p = pieces(ws);
    expect(p.some(([a]) => a === 30)).toBe(true);
    expect(p[0][0]).toBe(0); expect(p[p.length - 1][1]).toBe(100);
    p.forEach(([a, b], i) => { expect(ws[b - 1].e - ws[a].s).toBeLessThanOrEqual(20); if (i) expect(a).toBe(p[i - 1][1]); });
    expect(pieces([w('a', 0, 60), w('b', 60, 120)])).toEqual([[0, 1], [1, 2]]);
  });
  it('ne déplace que les mots sûrs, dans l’ordre', () => {
    const r = placeWords([w('un', 0, 0.5), w('deux', 0.5, 1), w('trois', 1, 1.5), w('quatre', 1.5, 2)], [
      { s: 0.12, e: 0.4, score: 0.9 }, { s: 0.6, e: 0.9, score: 0.1 }, { s: 4, e: 4.4, score: 0.9 }, null]);
    expect(r).toMatchObject({ moved: 1, kept: 3 });
    expect(r.words[0]).toMatchObject({ s: 0.12, e: 0.5 });
    expect(r.words[2].s).toBe(1);
    r.words.forEach((x, i) => { expect(x.e).toBeGreaterThan(x.s); if (i) expect(x.s).toBeGreaterThanOrEqual(r.words[i - 1].e); });
  });
});

describe('détourage à la main', () => {
  const N = 64;
  const disc = (f: (x: number, y: number) => boolean) => { const m = new Float32Array(N * N).fill(-6); for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) if (f(x, y)) m[y * N + x] = 6; return m; };
  it('retire les miettes, bouche les trous d’épingle, garde une vraie ouverture', () => {
    const m = cleanMask(disc((x, y) => (Math.hypot(x - 28, y - 32) < 20 && Math.hypot(x - 28, y - 32) > 7 && !(x >= 40 && x <= 41 && y >= 32 && y <= 33)) || (x > 58 && y > 58)), N);
    const at = (x: number, y: number) => m[y * N + x];
    expect(at(12, 32)).toBe(1); expect(at(62, 62)).toBe(0); expect(at(40, 32)).toBe(1); expect(at(28, 32)).toBe(0);
  });
  it('un seul clic : le personnage plutôt que le bouton', () => {
    expect(chooseMask([0.9, 0.8, 0.3], [10, 500, 900], true)).toBe(1);
    expect(chooseMask([0.9, 0.8, 0.3], [10, 500, 900], false)).toBe(0);
  });
});

describe('IA sur le processeur', () => {
  it('choisit le modèle que la mémoire permet', () => {
    expect(wllamaFor(16)).toBe('qwen3-vl-2b'); expect(wllamaFor(null)).toBe('qwen3-vl-2b');
    expect(wllamaFor(4)).toBe('qwen2.5-1.5b'); expect(wllamaFor(2)).toBeNull();
    for (const m of Object.values(WLLAMA)) for (const f of m.files) expect(f).toMatch(/\/resolve\/[0-9a-f]{40}\//);
  });
  it('éteinte tant que personne ne la demande, puis pour les textes courts seulement', () => {
    expect(defaultConfig().providers.wllama.enabled).toBe(false);
    expect(DEFAULT_ROUTES.classify.indexOf('wllama')).toBe(DEFAULT_ROUTES.classify.indexOf('webllm') + 1);
    expect(DEFAULT_ROUTES.assistant).not.toContain('wllama');
    resetConfig();
    const task = { kind: 'classify' as const, needs: ['text', 'json'] as ('text' | 'json')[], data: ['texte'] as 'texte'[] };
    expect(plan(task).find((x) => x.provider === 'wllama')?.skip).toBe('désactivé');
    setCatalogue('wllama', [{ id: 'qwen2.5-1.5b', provider: 'wllama', caps: ['text', 'json'], price: { input: 0, output: 0 } }]);
    setConfig((c) => ({ ...c, localOnly: true, providers: { ...c.providers, wllama: { ...c.providers.wllama, enabled: true, model: 'qwen2.5-1.5b' } } }));
    expect(plan(task).find((x) => !x.skip)?.provider).toBe('wllama');
    resetConfig();
  });
});

describe('ce que montre une case', () => {
  it('ne nomme que des personnages connus, et se tait quand elle en cite trois', () => {
    const N = ['Thor', 'Loki', 'Hela'];
    expect(readSeen('{"description":"Thor raises his hammer. The sky","characters":["Thor","Batman"]}', N)).toEqual({ seen: 'Thor raises his hammer. The', names: ['Thor'] });
    expect(readSeen('{"description":"Three gods stand together.","characters":["Thor","Loki","Hela"]}', N)?.names).toEqual([]);
    expect(readSeen('{"description":"oui"}', N)).toBeNull(); expect(readSeen('pas du JSON', N)).toBeNull();
    expect('characters' in seenSchema([]).properties).toBe(false);
  });
  it('ne touche ni à une description existante, ni aux personnages', () => {
    const p = { pages: [{ id: 'g' }, { id: 'h', skip: true }], shots: [{ id: 'a', pageId: 'g' }, { id: 'b', pageId: 'g', desc: 'à moi' }, { id: 'c', pageId: 'h' }, { id: 'd' }] } as unknown as Project;
    expect(panelsToSee(p).map((s) => s.id)).toEqual(['a']);
    const q = withSeen(p, [['a', { seen: 'A man runs.', names: ['Thor'] }], ['b', { seen: 'X', names: [] }]]);
    expect(q.shots[0].seen).toBe('Thor. A man runs.'); expect(q.shots[0].chars).toBeUndefined();
    expect(q.shots[1]).toEqual(p.shots[1]);
  });
});
