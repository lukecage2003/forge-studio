import { describe, expect, it } from 'vitest';
import { carouselOf, closeOn, shorten, slideBoxes } from '../src/engine/carousel';
import { findSpoiler, layNotice, noticesOf, placeNotice, spoilerSpan } from '../src/engine/notices';
import { pinnedComments } from '../src/engine/pinned';
import { clipTitle, shortClips } from '../src/engine/polish';
import { buildPost } from '../src/engine/publish';
import { layoutShots, videoDuration } from '../src/engine/timeline';
import { validateProject } from '../src/engine/validate';
import type { Project } from '../src/types';
import { edit, say } from './stagedEdit';

const wide = (font: string, t: string) => t.length * 0.52 * parseFloat(/([\d.]+)px/.exec(font)![1]);
const told = (text: string): Project => { const p = edit(), words = say(text), T = words[words.length - 1].e + 0.8; return { ...p, script: text, name: 'Essai', audio: [{ ...p.audio[0], duration: T, sourceDuration: T, words }] }; };

describe('répondre à un commentaire', () => {
  const p: Project = { ...edit(), reply: { text: 'Et si le héros avait perdu ce combat, il se serait passé quoi ensuite ?', who: '@lecteur' } };
  it('affiché pendant la première phrase, puis plus rien', () => { const [n] = noticesOf(p); expect(n.kind).toBe('reponse'); expect(n.s).toBe(0); expect(n.e).toBeGreaterThan(3.3); expect(n.e).toBeLessThanOrEqual(6); expect(noticesOf({ ...p, reply: undefined })).toEqual([]); expect(noticesOf({ ...p, reply: { text: '  ' } })).toEqual([]); });
  it('un long commentaire tient en quatre lignes, dans l’image', () => { for (const [W, H] of [[1080, 1920], [1920, 1080]]) { const l = layNotice({ kind: 'reponse', s: 0, e: 4, text: 'mot '.repeat(90).trim() }, wide, W, H, 'fr'); expect(l.lines.length).toBeLessThanOrEqual(4); expect(l.lines[3].endsWith('…')).toBe(true); expect(l.w).toBeLessThan(W * 0.87); expect(l.h).toBeLessThan(H * 0.36); } });
  it('se pose là où il n’y a pas de visage', () => { const box = { w: 700, h: 260 }, face = { x: 100, y: 200, w: 700, h: 320 }, at = placeNotice({ kind: 'reponse', s: 0, e: 4, text: 'x' }, box, 1080, 1920, [face]); expect(at.y + 4 > face.y + face.h || at.y + box.h < face.y + 4).toBe(true); expect(placeNotice({ kind: 'reponse', s: 0, e: 4, text: 'x' }, box, 1080, 1920, []).y).toBeCloseTo(192, 0); });
  it('le texte de publication cite le commentaire', () => { expect(buildPost(p, 'tiktok').description).toMatch(/Réponse à @lecteur\s*:\s*«\s*Et si le héros/); });
});

describe('avertissement spoiler', () => {
  it('là où la voix prévient, jusqu’à ce qu’elle dise que c’est fini', () => {
    const p = told('Ce tome est fou du début à la fin. Attention spoiler, je raconte la fin. Le roi tombe devant ses hommes. Son frère prend la couronne et ferme les portes. Fin des spoilers, tu peux revenir. Le dessin est superbe et chaque page compte. Voilà pourquoi il faut le lire ce soir.');
    const f = findSpoiler(p, 0)!, words = p.audio[0].words!, warn = words.find((w) => w.w === 'Attention')!.s, over = words.find((w) => w.w === 'revenir.')!.e; expect(f.heard).toBe(true);
    const s = spoilerSpan({ ...p, spoiler: f.spoiler })!; expect(s.s).toBeLessThanOrEqual(warn + 0.1); expect(s.e).toBeGreaterThanOrEqual(over - 0.4); expect(s.end).toBe(false);
    const n = noticesOf({ ...p, spoiler: f.spoiler }).find((q) => q.kind === 'spoiler')!; expect(n.text).toMatch(/^\d+:\d\d$/); const [m, x] = n.text.split(':').map(Number); expect(m * 60 + x).toBeGreaterThanOrEqual(s.e); expect(buildPost({ ...p, spoiler: f.spoiler }, 'tiktok').description).toContain('Spoilers de 0:');
  });
  it('rien de dit : du plan choisi jusqu’à la fin, et « sans spoiler » n’est pas un avertissement', () => {
    const p = edit(), l = layoutShots(p), f = findSpoiler(p, l[4].start + 0.2)!; expect(f.spoiler).toEqual({ from: l[4].shot.id }); const s = spoilerSpan({ ...p, spoiler: f.spoiler })!; expect(s.end).toBe(true); expect(s.e).toBeCloseTo(videoDuration(p), 3);
    expect(findSpoiler(told('Voici le résumé sans spoiler de ce tome. Le héros marche seul dans la ville. Il cherche une réponse à sa question. Personne ne lui parle.'), 0)!.heard).toBe(false);
    expect(spoilerSpan({ ...p, spoiler: { from: 'disparu' } })).toBeNull(); expect(validateProject({ ...p, spoiler: f.spoiler, reply: { text: 'a' } }).project.spoiler).toEqual(f.spoiler);
  });
});

describe('commentaire à épingler', () => {
  it('la question laissée ouverte, puis le choix raconté', () => {
    const p = told('Atlas marche seul vers la montagne. Atlas a choisi de trahir son frère. Mercure affronte Atlas devant la porte. La ville brûle toute la nuit. Mais qui a vraiment ouvert la porte ?'), l = pinnedComments({ ...p, research: { title: '', summary: '', facts: [], characters: [{ name: 'Atlas', role: 'roi' }, { name: 'Mercure', role: 'messager' }] } });
    expect(l[0].text).toMatch(/^Mais qui a vraiment ouvert la porte.\? Dis-moi/); expect(l.some((c) => /Atlas ou Mercure/.test(c.text))).toBe(true); expect(l.some((c) => /À la place d’Atlas/.test(c.text))).toBe(true); for (const c of l) expect(c.text.length).toBeLessThan(200);
  });
  it('rien à dire : une question simple, jamais inventée', () => { const [c] = pinnedComments(told('Il marche dans la rue. Il pleut depuis ce matin. La nuit tombe sur la ville.')); expect(c.why).toMatch(/aucun nom|tes cases/); expect(pinnedComments({ ...edit(), audio: [], script: '' })).toEqual([]); });
});

describe('carrousel et Shorts', () => {
  it('huit photos au plus, dans l’ordre de l’histoire, jamais deux fois la même case', () => {
    const p = edit(), l = carouselOf(p, 8), order = p.shots.map((s) => s.id); expect(l.length).toBeGreaterThanOrEqual(3); expect(l.length).toBeLessThanOrEqual(8); expect(l[0].role).toBe('accroche'); expect(l[l.length - 1].role).toBe('question');
    const mid = l.slice(1, -1).map((s) => order.indexOf(s.shot)); expect([...mid].sort((a, b) => a - b)).toEqual(mid); expect(new Set(l.slice(0, -1).map((s) => `${s.pageId}${Math.round(s.rect.x)},${Math.round(s.rect.y)}`)).size).toBe(l.length - 1); for (const s of l) expect(s.text.length).toBeGreaterThan(3); expect(carouselOf(p, 8)).toEqual(l); expect(carouselOf({ ...p, shots: [] })).toEqual([]);
  });
  it('la case et ses mots restent hors des boutons, quelle que soit la forme de la case', () => { for (const [W, H] of [[1080, 1920], [1080, 1350]]) for (const a of [0.25, 0.7, 1, 2, 5]) for (const h of [90, 400]) { const b = slideBoxes(a, W, H, h, 'histoire'); expect(b.panel.y).toBeGreaterThan(H * 0.04); expect(b.text + h).toBeLessThanOrEqual(H * 0.951); expect(b.panel.x).toBeGreaterThan(0); expect(b.panel.w / b.panel.h).toBeCloseTo(a, 3); expect(b.text).toBeGreaterThan(b.panel.y + b.panel.h); if (H > 1800) expect(b.text + h).toBeLessThanOrEqual(H * 0.801); } });
  it('une bande large se resserre sur son visage, sans couper une bulle voisine', () => {
    const p = edit(), pg = { ...p.pages[0], faces: [{ x: 600, y: 120, w: 80, h: 90 }], letters: [{ x: 330, y: 60, w: 100, h: 60 }] }, q = { ...p, pages: [pg] }, r = closeOn(q, { pageId: pg.id, rect: { x: 0, y: 40, w: 1000, h: 250 } }, 1.2)!;
    expect(r.w / r.h).toBeCloseTo(1.2, 5); expect(r.x).toBeLessThan(600); expect(r.x + r.w).toBeGreaterThan(680); expect(r.x + 1 < 330 || r.x + 1 > 430).toBe(true); expect(closeOn(q, { pageId: pg.id, rect: { x: 0, y: 0, w: 300, h: 300 } }, 1.2)).toBeNull();
  });
  it('une phrase longue est coupée proprement', () => { expect(shorten('Courte phrase.')).toBe('Courte phrase.'); const t = shorten(`${'Il marche dans la rue sombre et regarde la lune, '.repeat(4)}puis rentre.`, 110); expect(t.length).toBeLessThanOrEqual(110); expect(t).toMatch(/\p{L}…$/u); });
  it('un Short porte le titre de son passage et renvoie à la vidéo complète', () => {
    const p = edit(), [c] = shortClips(p, 1), title = c && clipTitle(p, c); if (title) { expect(title.length).toBeLessThanOrEqual(80); expect(p.audio[0].words!.map((w) => w.w).join(' ')).toContain(title.replace(/[?!]$/, '').split(' ').slice(0, 3).join(' ')); }
    const post = buildPost({ ...p, short: { of: 'La longue', title: 'Qui a ouvert la porte ?' } }, 'shorts'); expect(post.title).toMatch(/^Qui a ouvert la porte/); expect(post.description).toContain('La vidéo complète est sur ma chaîne.');
  });
});
