import { describe, expect, it } from 'vitest';
import { badgeSpot, hides, placeCaptions, safeRoom, type CapItem, type Hazard } from '../src/engine/capPlace';
import { groupAt, groupsOf, layGroup, voiceFor } from '../src/engine/livingSubs';
import type { Subtitle } from '../src/types';

const W = 1080, H = 1920;
const item = (seen: Hazard[], o: Partial<CapItem> = {}): CapItem => ({ run: 'a', w: 600, h: 200, y0: 0.72, seen: [seen], ...o });
const box = (s: { x: number; y: number; scale: number }, it: CapItem) => ({ x: s.x * W - (it.w * s.scale) / 2, y: s.y * H - (it.h * s.scale) / 2, w: it.w * s.scale, h: it.h * s.scale });

describe('place des sous-titres', () => {
  it('reste à la hauteur choisie quand rien ne gêne', () => {
    expect(placeCaptions([item([])], W, H)[0]).toMatchObject({ x: 0.5, y: 0.72, scale: 1, text: 0, face: 0 });
  });
  it('quitte un visage et une bulle, et reste dans la zone visible de TikTok', () => {
    const face: Hazard = { kind: 'face', x: 250, y: 1100, w: 560, h: 520 }, text: Hazard = { kind: 'text', x: 100, y: 200, w: 800, h: 420 };
    const it = item([face, text]), [s] = placeCaptions([it], W, H), b = box(s, it), room = safeRoom(W, H);
    expect(hides(b, [[face, text]])).toEqual({ text: 0, face: 0, body: 0 });
    expect(b.y).toBeGreaterThanOrEqual(room.y0 * H - 1);
    expect(b.y + b.h).toBeLessThanOrEqual(room.y1 * H + 1);
  });
  it('ne danse pas : dans un même plan, une gêne légère ne fait pas sauter le texte', () => {
    const small: Hazard = { kind: 'text', x: 240, y: 1290, w: 40, h: 22 };
    const out = placeCaptions([item([]), item([{ ...small, w: 8, h: 6 }]), item([])], W, H);
    expect(new Set(out.map((s) => s.y.toFixed(3))).size).toBe(1);
  });
  it('choisit une seule place pour tout le plan si un visage arrive au milieu', () => {
    const f: Hazard = { kind: 'face', x: 200, y: 1200, w: 700, h: 400 }, out = placeCaptions([item([f]), item([f]), item([f])], W, H);
    expect(new Set(out.map((s) => s.y.toFixed(3))).size).toBe(1);
    expect(out.every((s) => s.face === 0)).toBe(true);
  });
  it('hauteur verrouillée par l’utilisateur : rien ne bouge', () => {
    expect(placeCaptions([item([{ kind: 'face', x: 0, y: 0, w: W, h: H }], { still: true })], W, H)[0].y).toBe(0.72);
  });
  it('même montage, même résultat', () => {
    const its = [item([{ kind: 'text', x: 100, y: 1200, w: 700, h: 300 }]), item([], { run: 'b' })];
    expect(placeCaptions(its, W, H, { sides: true })).toEqual(placeCaptions(its, W, H, { sides: true }));
  });
});

const say = (text: string, s = 0): Subtitle => { const ws = text.split(' '); return { s, e: s + ws.length * 0.3, text, words: ws.map((w, i) => ({ w, s: s + i * 0.3, e: s + i * 0.3 + 0.28 })) }; };
const width = (font: string, text: string) => text.length * parseFloat(/([\d.]+)px/.exec(font)![1]) * 0.5;

describe('sous-titres « Vivant »', () => {
  const one = (t: string, keys: string[] = []) => groupsOf([say(t)], new Set(keys))[0];
  it('le ton vient de ce qui est dit', () => {
    expect(one('Une planète explose.').tone).toBe('choc');
    expect(one('« Je suis ici »').tone).toBe('citation');
    expect(one('Il garde ce secret').tone).toBe('murmure');
    expect(one('Il y a 12 planètes').tone).toBe('chiffre');
    expect(one('Et toi tu fais quoi ?').tone).toBe('question');
  });
  it('un mot faible n’est jamais mis en grand', () => {
    const g = one('avec tous ses amis');
    expect(g.hero.map((i) => g.words[i].w)).not.toContain('tous');
  });
  it('tous les mots de la voix sont écrits, dans l’ordre, et tiennent dans l’image', () => {
    const g = one('Une incroyable anticonstitutionnellement grande guerre'), b = layGroup(g, width, W, H, 1.2, 'affiche');
    expect(b.lines.flatMap((l) => l.words.map((w) => w.text.toLowerCase())).join(' ')).toBe('une incroyable anticonstitutionnellement grande guerre'.split(' ').slice(0, g.words.length).join(' '));
    expect(b.w).toBeLessThanOrEqual(W * 0.77);
    for (let i = 1; i < b.lines.length; i++) expect(b.lines[i].y).toBeGreaterThan(b.lines[i - 1].y);
  });
  it('un groupe arrive avec son premier mot et disparaît dans un silence', () => {
    const gs = groupsOf([say('Une planète', 1), say('Puis plus rien.', 6)], new Set());
    expect(groupAt(gs, 0.5)).toBeNull();
    expect(groupAt(gs, 1.1)?.i).toBe(0);
    expect(groupAt(gs, 4)).toBeNull();
  });
  it('la famille de lettres suit l’humeur du récit', () => {
    expect(voiceFor('calme', 3)).toBe('roman');
    expect(voiceFor(null, 3)).toBe('affiche');
  });
});

describe('le « VS » entre deux cases', () => {
  const up = { x: 80, y: 200, w: 900, h: 480 }, down = { x: 80, y: 700, w: 900, h: 480 }, R = 120, face = (x: number, y: number): Hazard => ({ kind: 'face', x, y, w: 180, h: 220 });
  it('reste au milieu quand il ne cache rien, s’écarte d’un visage le long de la jointure', () => {
    expect(badgeSpot(up, down, R, [])).toEqual({ x: 0, y: 0 });
    const at = badgeSpot(up, down, R, [face(440, 710)]), box = { x: 530 + at.x - R, y: 690 + at.y - R, w: 2 * R, h: 2 * R }; expect(at.x).not.toBe(0); expect(at.y).toBe(0);
    expect(hides(box, [[face(440, 710)]]).face).toBe(0); expect(box.x).toBeGreaterThanOrEqual(up.x); expect(box.x + box.w).toBeLessThanOrEqual(up.x + up.w);
  });
  it('côte à côte, il glisse de haut en bas', () => {
    const at = badgeSpot({ x: 0, y: 100, w: 900, h: 900 }, { x: 940, y: 100, w: 900, h: 900 }, R, [face(830, 440)]); expect(at.x).toBe(0); expect(at.y).not.toBe(0);
  });
});
