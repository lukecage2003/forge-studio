import { readFileSync, existsSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { newProject, newShot } from '../src/store';
import type { Project, Shot, Word } from '../src/types';
import { epicMoments } from '../src/engine/epic';
import { withoutBlurryPages } from '../src/engine/alone';
import { ownVisuals, spokenVisuals, withSpokenVisuals } from '../src/engine/spokenVisuals';
import { correctByItself, withReadingTime } from '../src/engine/selfCheck';
import type { Issue } from '../src/engine/qc';
import { layoutShots } from '../src/engine/timeline';
import { rememberLines } from '../src/engine/paddleOcr';

/** a voice of 0.4 s a word, one shot of `each` seconds over another */
function edit(text: string, each = 4, lead = 5): Project {
  const words: Word[] = []; let t = lead;
  for (const w of text.split(' ')) { words.push({ w, s: +t.toFixed(2), e: +(t + 0.35).toFixed(2) }); t += /[.!?]$/.test(w) ? 0.8 : 0.4; }
  const p = newProject(), dur = Math.max(20, t + 6);
  p.pages = [{ id: 'pg', name: 'p1', mediaId: 'm1', width: 2000, height: 3000, kind: 'story' } as Project['pages'][number]];
  p.audio = [{ id: 'v', kind: 'voice', name: 'v', mediaId: 'a', start: 0, offset: 0, duration: dur, sourceDuration: dur, volume: 1, fadeIn: 0, fadeOut: 0, words } as Project['audio'][number]];
  p.shots = Array.from({ length: Math.ceil(dur / each) }, (_, i) => auto(newShot(p, { pageId: 'pg', rect: { x: 0, y: i * 10, w: 900, h: 700 }, duration: each }), `s${i}`));
  return p;
}
const auto = (s: Shot, id: string): Shot => ({ ...s, id, auto: { duration: s.duration, layout: s.layout, motion: s.motion, style: 'dynamic' } as Shot['auto'] });
const total = (p: Project) => layoutShots(p).at(-1)!.end;
const kinds = (t: string, more: Partial<Project> = {}) => spokenVisuals({ ...edit(t), ...more }).map((v) => `${v.diagram.kind}:${v.diagram.comp ?? ''}:${v.diagram.items.length}`);

describe('schémas posés par la voix', () => {
  it('deux mondes qui se heurtent, sept planètes, l’autre monde qui disparaît', () => {
    expect(kinds('Ce soir les deux planètes se heurtent dans le noir.')).toEqual(['stars:collision:2']);
    expect(kinds('Elle ouvre le livre. Sept planètes tournent autour du soleil.')).toEqual(['stars:systeme:7']);
    const v = spokenVisuals(edit('Un seul bouton, et cet autre monde va disparaître demain matin.'))[0];
    expect(v.diagram.items.map((i) => i.label)).toEqual(['Notre monde', 'L’autre monde']); expect(v.diagram.states![0].focus).toBe(0);
    expect(spokenVisuals(edit('Ce soir les deux planètes se heurtent dans le noir.'))[0].diagram.items.map((i) => i.label)).toEqual(['Planète', 'Planète']);
    expect(spokenVisuals(edit('Ici, cette autre Terre va disparaître demain matin.'))[0].diagram.items[1].label).toBe('L’autre Terre');
    expect(kinds('Two worlds collide in the dark sky tonight.', { lang: 'en' })).toEqual(['stars:collision:2']);
  });
  it('trou noir, soleil qui meurt, lune qui se brise, passage, ville qui s’éteint : la chose et ce qui lui arrive', () => {
    expect(kinds('Le vaisseau tombe vers un trou noir immense et tout se tait.')).toEqual(['stars:trounoir:1']);
    expect(kinds('Ce matin-là le soleil vieillit puis explose devant eux.')).toEqual(['stars:soleil:1']);
    expect(kinds('Un seul coup et la lune éclate au-dessus de la mer.')).toEqual(['stars:lune:1']);
    expect(kinds('Un portail s’ouvre alors sur un autre univers et le vent tourne.')).toEqual(['stars:portail:1']);
    expect(kinds('Minuit sonne et la ville entière s’éteint quartier par quartier.')).toEqual(['stars:ville:1']);
    expect(kinds('The city goes dark tonight and nobody knows why.', { lang: 'en' })).toEqual(['stars:ville:1']);
    // the word alone, or what does not happen: nothing
    for (const t of ['Ils marchent au clair de lune jusqu’au matin.', 'Le soleil se lève sur la ville et tout recommence.', 'Il ouvre la porte de sa maison et il entre.', 'La lune n’a jamais explosé, tout le monde le sait.', 'Il éteint la lampe et il sort de la ville.'.replace('de la ville', 'de la chambre')]) expect(kinds(t)).toEqual([]);
    const p = edit('Le vent se lève. Un seul coup et la lune éclate au-dessus de la mer.'), v = spokenVisuals(p)[0], on = p.audio[0].words!.find((x) => x.w === 'éclate')!.s;
    expect(v.at + v.diagram.states![0].at).toBeCloseTo(on, 1); expect(v.why).toContain('lune');
    // a story stays on its drawings
    expect(ownVisuals({ ...p, subject: 'recit' }).placed).toEqual([]);
  });
  it('le choc arrive sur le mot, même quand la scène commence plus tôt', () => {
    const p = edit('Le vent se lève sur la plaine. Ce soir les deux planètes se heurtent dans le noir. Puis plus rien.'), hit = p.audio[0].words!.find((x) => x.w === 'heurtent')!.s;
    for (const v of ownVisuals({ ...p, subject: 'recit' }).placed) expect(v.at + v.diagram.states![0].at).toBeCloseTo(hit, 1);
    const out = layoutShots(ownVisuals({ ...p, subject: 'recit' }).project).find((t) => t.shot.diagram)!;
    expect(out.start + out.shot.diagram!.states![0].at).toBeCloseTo(hit, 1); expect(out.shot.diagram!.states![0].focus).toBeUndefined();
  });
  it('un monde vient d’exploser et la voix dit que c’en était un autre : le nôtre tient, l’autre explose sur le mot', () => {
    const say = 'Le vent se lève. Un rayon tombe et le monde entier est pulvérisé. Personne ne le savait, mais cette Terre venait d’un autre univers. Le vent retombe.';
    const v = spokenVisuals(edit(say)); expect(v).toHaveLength(1);
    expect(v[0].diagram.items.map((i) => i.label)).toEqual(['Notre Terre', 'L’autre Terre']); expect(v[0].diagram.states![0].focus).toBe(0);
    const w = edit(say).audio[0].words!, on = w.find((x) => /^Terre/.test(x.w))!.s;
    expect(v[0].at + v[0].diagram.states![0].at).toBeCloseTo(on, 1); expect(v[0].at).toBeLessThanOrEqual(on - 0.9);
    // another universe alone, a planet that does not explode, or an explosion that is no world's: nothing
    for (const t of ['Le vent se lève. Il vient d’un autre univers et il le sait.', 'La planète tourne. Elle vient d’un autre univers et elle le sait.', 'La voiture explose. Il vient d’un autre univers et il le sait.', 'La planète n’est pas pulvérisée. Elle vient d’un autre univers et elle le sait.']) expect(spokenVisuals(edit(t)), t).toEqual([]);
  });
  it('une phrase qui pourrait seulement le vouloir dire ne reçoit rien', () => {
    for (const t of ['Tout le monde le percute dans la rue.', 'Le plus vieux jardin de la Terre a rouvert.', 'Un monde nouveau commence ce matin.', 'Les deux mondes ne se percutent pas.', 'Il adore Paris et Tokyo depuis toujours, comme son père.', 'Il se bat contre un homme seul.', 'Trois hommes changent le monde.', 'Il a été détruit par un autre homme.'])
      expect([t, kinds(t).filter((k) => k !== 'world:globe:2')]).toEqual([t, []]);
    expect(kinds('Il aime Paris et il aime Tokyo.')).toEqual([]);
  });
  it('un trajet entre de vrais lieux seulement', () => {
    expect(kinds('Il quitte Paris pour rejoindre Tokyo en une nuit.')).toEqual(['world:globe:2']);
    expect(kinds('Il quitte Gotham pour rejoindre Asgard en une nuit.')).toEqual([]);
  });
  it('un duel seulement quand une case montre chacun', () => {
    const cast = [{ name: 'Le Rouge', pageId: 'pg', rect: { x: 0, y: 0, w: 50, h: 50 } }, { name: 'Le Bleu', pageId: 'pg', rect: { x: 60, y: 0, w: 50, h: 50 } }];
    expect(kinds('Et voilà Le Rouge contre Le Bleu au sommet.', { cast })).toEqual(['versus:face:2']);
    expect(kinds('Et voilà Le Rouge contre Le Bleu au sommet.')).toEqual([]);
  });
  it('un classement entier, une fois, après la première place', () => {
    const t = 'Numéro 3. Arno est très rapide ici. Numéro 2. Basile est encore plus fort. Numéro 1. Carlos gagne tout. Personne ne fait mieux. Voilà le classement final.';
    const v = spokenVisuals(edit(t)); expect(v.map((x) => x.diagram.items.map((i) => i.label))).toEqual([['Carlos', 'Basile', 'Arno']]);
    expect(kinds('Numéro 3. Arno est rapide. Numéro 1. Carlos gagne tout. Personne ne fait mieux. Voilà la fin.')).toEqual([]);
  });
  it('la voix ne bouge pas : même durée, les autres coupes à leur place, une case réglée à la main intacte', () => {
    const p = edit('Le vent se lève. Ce soir les deux planètes se heurtent dans le noir.'), { project, placed } = withSpokenVisuals(p);
    expect(placed).toHaveLength(1); expect(total(project)).toBeCloseTo(total(p), 2);
    const s = layoutShots(project), i = s.findIndex((t) => t.shot.diagram); expect(s[i].start).toBeCloseTo(placed[0].at, 2);
    const before = new Set(layoutShots(p).map((t) => t.start.toFixed(2))); for (const t of s) if (!t.shot.diagram && t.start !== s[i].end) expect(before.has(t.start.toFixed(2))).toBe(true);
    for (const t of s) expect(t.shot.duration).toBeGreaterThan(0.99); expect(new Set(project.shots.map((x) => x.id)).size).toBe(project.shots.length);
    // the camera path the edit drew on a panel does not keep the scene away
    const moving = { ...p, shots: p.shots.map((x) => ({ ...x, path: [{ t: 0, cx: 100, cy: 100, vw: 300 }, { t: 1, cx: 200, cy: 100, vw: 300 }] })) }; expect(withSpokenVisuals(moving).placed).toHaveLength(1);
    const byHand = { ...p, shots: p.shots.map((x) => ({ ...x, auto: undefined })) }; expect(withSpokenVisuals(byHand).project).toBe(byHand);
  });
  it('dits très vite, les deux mondes arrivent avec les mots qui les annoncent, depuis le début de leur phrase', () => {
    const p = edit('Le vent se lève sur la plaine. Et dans le ciel, ils appellent ça une très rare rencontre, deux mondes qui se percutent. Puis plus rien.');
    p.audio[0].words = p.audio[0].words!.map((w) => ({ ...w, s: +(5 + (w.s - 5) * 0.6).toFixed(3), e: +(5 + (w.e - 5) * 0.6).toFixed(3) }));
    const w = p.audio[0].words!, v = ownVisuals({ ...p, subject: 'recit' }).placed;
    expect(v).toHaveLength(1); expect(v[0].at).toBe(w.find((x) => x.w === 'ils')!.s); expect(v[0].end - v[0].at).toBeGreaterThan(2);
  });
  it('posées toute seules sur une explication ; sur un récit, seulement deux mondes qui se percutent', () => {
    const p = edit('Le vent se lève. Ce soir les deux planètes se heurtent dans le noir.'), seven = edit('Elle ouvre le livre. Sept planètes tournent autour du soleil.');
    expect(ownVisuals({ ...p, subject: 'recit' }).placed.map((v) => v.diagram.comp)).toEqual(['collision']); expect(ownVisuals({ ...p, subject: 'explication' }).placed).toHaveLength(1);
    expect(ownVisuals({ ...seven, subject: 'recit' }).project.shots.some((x) => x.diagram)).toBe(false); expect(ownVisuals({ ...seven, subject: 'explication' }).placed).toHaveLength(1);
    expect(ownVisuals({ ...edit('Le vent se lève. Imagine deux mondes qui se percutent, terre contre terre.'), subject: 'recit' }).placed[0].diagram.items.map((i) => i.label)).toEqual(['Terre', 'Terre']);
  });
});

describe('effets sur le mot exact', () => {
  const fx = (t: string) => epicMoments(edit(t)).map((f) => f.effect);
  it('étincelles, brume, débris, onde de choc ; « un choc » seul ne suffit pas', () => {
    expect(fx('Des étincelles volent partout.')).toEqual(['sparks']); expect(fx('Il avance dans la brume.')).toEqual(['mist']);
    expect(fx('Il sort des débris.')).toEqual(['debris']); expect(fx('Une onde de choc traverse la ville.')).toEqual(['shock']); expect(fx('C’est un choc pour lui.')).toEqual([]);
  });
});

describe('pages floues', () => {
  it('gardées quand Forge peut les agrandir, sauf les trop petites', () => {
    const p = newProject(); p.pages = [2000, 2000, 2000, 1000, 600].map((width, i) => ({ id: `p${i}`, name: `p${i}`, mediaId: `m${i}`, width, height: width * 1.5, kind: 'story' }) as Project['pages'][number]);
    expect(withoutBlurryPages(p).out.map((x) => x.id)).toEqual(['p3', 'p4']); expect(withoutBlurryPages(p, true).out.map((x) => x.id)).toEqual(['p4']);
  });
});

describe('relecture du montage', () => {
  const issue = (label: string, apply: (p: Project) => Project): Issue => ({ level: 'warn', text: label, fix: { label, apply } });
  it('une correction sûre reste, une qui bouge les coupes ou crée une erreur est refusée', () => {
    const p = edit('Une phrase.');
    const good = (x: Project) => (x.ducking ? [] : [issue('Baisser sous la voix', (y) => ({ ...y, ducking: true }))]);
    expect(correctByItself({ ...p, ducking: false }, good)).toMatchObject({ done: ['musique baissée sous la voix'], project: { ducking: true } });
    const moves = (x: Project) => (x.shots[0].duration === 1 ? [] : [issue('Remplacer par une coupe', (y) => ({ ...y, shots: y.shots.map((s) => ({ ...s, duration: 1 })) }))]);
    expect(correctByItself(p, moves).project).toBe(p);
    const breaks = (x: Project): Issue[] => (x.name === 'cassé' ? [{ level: 'error', text: 'e' }] : [issue('Un seul style', (y) => ({ ...y, name: 'cassé' })), { level: 'warn', text: 'a' }]);
    expect(correctByItself(p, breaks).project).toBe(p);
    // what changes the story is never done alone
    expect(correctByItself(p, () => [issue('Retirer ces plans', (y) => ({ ...y, shots: [] }))]).project).toBe(p);
  });
  it('une case muette prend le temps d’être lue à sa voisine, jamais sous la voix', () => {
    const p = edit('Une phrase courte.', 3, 1); p.pages[0].mediaId = 'lu';
    // twelve words in the fourth shot, over silence
    rememberLines('lu', [{ conf: 1, text: 'un deux trois quatre cinq six sept huit neuf dix onze douze', x: 100, y: 1500, w: 300, h: 40 }]);
    p.shots = p.shots.map((s, i) => auto({ ...s, rect: i === 3 ? { x: 0, y: 1400, w: 900, h: 300 } : { x: 0, y: 0, w: 900, h: 300 } }, s.id));
    const r = withReadingTime(p); expect(r.longer).toBe(1); expect(r.project.shots[3].duration).toBeGreaterThan(4.3); expect(total(r.project)).toBeCloseTo(total(p), 2);
    expect(withReadingTime(r.project).longer).toBe(0);
    const spoken = { ...p, audio: [{ ...p.audio[0], words: [{ w: 'voix', s: 12.1, e: 14.9 }, { w: 'encore', s: 6.2, e: 8.9 }] }] }; expect(withReadingTime(spoken).longer).toBe(0);
  });
});

// the author's own voice, when it is on this computer (never in the repository)
const real = process.env.FORGE_REAL_WORDS;
it.skipIf(!real || !existsSync(real))('sur une vraie voix', () => {
  const words = JSON.parse(readFileSync(real!, 'utf8')).words as Word[], p = edit('a.', 3, 0);
  p.audio[0] = { ...p.audio[0], words, duration: 126, sourceDuration: 126 }; p.shots = Array.from({ length: 42 }, (_, i) => auto(newShot(p, { pageId: 'pg', duration: 3 }), `s${i}`));
  for (const v of spokenVisuals(p)) console.log(v.at.toFixed(1), v.end.toFixed(1), v.why, v.diagram.title);
  console.log(withSpokenVisuals(p).placed.length, epicMoments(p).map((f) => `${f.effect}@${f.start}`).join(' '));
});
