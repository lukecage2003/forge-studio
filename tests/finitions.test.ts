import { describe, expect, it } from 'vitest';
import { alignScript } from '../src/engine/align';
import { tightPoints, withSpansBack, withTightening } from '../src/engine/tighten';
import { narrationWords } from '../src/engine/narration';
import { newProject, newShot } from '../src/store';
import type { AudioClip, Word } from '../src/types';

const W = (txt: string, t0 = 0, step = 0.35): Word[] => txt.split(' ').map((w, i) => ({ w, s: t0 + i * step, e: t0 + i * step + 0.3 }));

describe('Sous-titres exacts depuis ton texte', () => {
  it('« Il a des années » entendu → « Il y a des années » écrit, aux bons moments', () => {
    const heard = W('Il a des années, Galactus est venu');
    const al = alignScript('Il y a des années, Galactus est venu.', heard, { keepExtra: true });
    expect(al.words.map((w) => w.w).join(' ')).toBe('Il y a des années, Galactus est venu.');
    expect(al.words[3].s).toBeCloseTo(heard[2].s, 3);
  });
  it('la ponctuation à la française reste, et des mots dits plus tôt que dans le script ne s’écrivent qu’une fois', () => {
    const say = (t: string) => t.split(' ').map((w, k) => ({ w, s: k * 0.4, e: k * 0.4 + 0.3 }));
    const q = alignScript('Il crie : « Bonjour ! Qui est là ? » Puis il part.', say('Il crie bonjour qui est là puis il part'), { keepExtra: true });
    expect(q.words.map((w) => w.w).join('|')).toBe('Il|crie:|Bonjour!|Qui|est|là?|Puis|il|part.');
    const m = alignScript('La porte grince fort je sais mais un soir elle cède.', say('La porte je sais, grince fort. Mais un soir elle cède.'), { keepExtra: true });
    expect(m.words.filter((w) => /sais/.test(w.w))).toHaveLength(1);
  });
  it('une phrase improvisée hors du texte reste sous-titrée ; un mot isolé de trop non', () => {
    const heard = [...W('Tout meurt un jour', 0), ...W('franchement je vous jure', 2), ...W('même les dieux', 4), { w: 'euh', s: 5.5, e: 5.7 }];
    const al = alignScript('Tout meurt un jour. Même les dieux.', heard, { keepExtra: true });
    expect(al.words.map((w) => w.w).join(' ')).toBe('Tout meurt un jour. franchement je vous jure Même les dieux.');
    expect(al.extra).toBe(4);
  });
  it('le texte du projet passe dans les mots de la voix (montage et sous-titres)', () => {
    const p = newProject();
    const clip: AudioClip = { id: 'v', kind: 'voice', name: 'v', mediaId: 'm', start: 0, offset: 0, duration: 4, volume: 1, words: W('Il a des années') } as AudioClip;
    const x = { ...p, script: 'Il y a des années.', audio: [clip] };
    expect(narrationWords(x).map((w) => w.w).join(' ')).toBe('Il y a des années.');
  });
});

describe('Blancs et hésitations resserrés, aucun mot coupé', () => {
  const proj = () => {
    const p = newProject();
    // « Tout meurt. » [1.6 s de blanc] « Même les dieux » [0.9 s au milieu, « euh »] « tombent. »
    const words: Word[] = [...W('Tout meurt.', 0), ...W('Même les dieux', 2.25), { w: 'euh', s: 3.3, e: 3.5, filler: true }, ...W('tombent.', 3.95)];
    const clip = { id: 'v', kind: 'voice', name: 'v', mediaId: 'm', start: 0, offset: 0, duration: 4.5, volume: 1, words } as AudioClip;
    const music = { id: 'mu', kind: 'music', name: 'm', mediaId: 'mm', start: 0, offset: 0, duration: 10, volume: 0.3 } as AudioClip;
    const subtitles = [{ id: 's1', text: 'Tout meurt.', s: 0, e: 0.65, words: words.slice(0, 2) }, { id: 's2', text: 'Même les dieux tombent.', s: 2.25, e: 4.25, words: words.filter((w) => !w.filler).slice(2) }];
    return { ...p, audio: [clip, music], subtitles, shots: [{ ...p.shots[0], id: 'a', duration: 2.2 }, { ...p.shots[0], id: 'b', duration: 2.3 }].map((s) => ({ ...s, start: undefined })) } as typeof p;
  };
  it('repère le blanc entre phrases et l’hésitation, garde un temps à chacun', () => {
    const pts = tightPoints(proj());
    expect(pts.length).toBe(2);
    expect(pts[0].why).toMatch(/entre deux phrases/);
    expect(pts[1].why).toMatch(/hésitation/);
    expect(pts[0].d).toBeCloseTo(1.6 - 0.45, 2);
  });
  it('après resserrage : chaque mot entendu reste sous son sous-titre, la musique ne bouge pas', () => {
    const p = proj(), pts = tightPoints(p), x = withTightening(p, pts);
    const removed = pts.reduce((n, q) => n + q.d, 0);
    const voice = x.audio.filter((a) => a.kind === 'voice');
    expect(voice.length).toBe(3);
    expect(voice.reduce((n, a) => n + a.duration, 0)).toBeCloseTo(4.5 - removed, 2);
    expect(x.audio.find((a) => a.kind === 'music')!.start).toBe(0);
    // every heard word: its new timeline time matches the subtitle word
    const heard = narrationWords(x).map((w) => w.s);
    const subw = x.subtitles.flatMap((s) => s.words).map((w) => w.s);
    heard.forEach((t, i) => expect(t).toBeCloseTo(subw[i], 2));
    // pictures shortened by the same amount
    expect(x.shots.reduce((n, s) => n + s.duration, 0)).toBeCloseTo(4.5 - removed, 2);
    // no cut inside a word: each clip boundary is away from words
    for (const a of voice) for (const w of a.words!) if (w.s >= a.offset && w.e <= a.offset + a.duration) expect(w.s).toBeGreaterThanOrEqual(a.offset);
  });
  it('une virgule est une pause voulue : 0,6 s après « le but, » reste tel quel', () => {
    const p = newProject();
    const words = [...W('le but,', 0), ...W('dirigé le monde', 1.25)];
    const clip = { id: 'v', kind: 'voice', name: 'v', mediaId: 'm', start: 0, offset: 0, duration: 3, volume: 1, words } as AudioClip;
    expect(tightPoints({ ...p, audio: [clip] })).toEqual([]);
  });
  it('rythme normal : rien à resserrer', () => {
    const p = newProject();
    const clip = { id: 'v', kind: 'voice', name: 'v', mediaId: 'm', start: 0, offset: 0, duration: 3, volume: 1, words: W('Un deux trois quatre cinq six') } as AudioClip;
    expect(tightPoints({ ...p, audio: [clip] })).toEqual([]);
  });
});

describe('Bonne case : un nom cité compte aussi pour les cases voisines de la même page', () => {
  it('« Galactus » nommé dans une bulle de la page 2 : l’autre case de la page 2 devient candidate, pas la page 1', async () => {
    const { matchLocal } = await import('../src/engine/understand');
    const docs = [
      { id: 'a', order: 0, text: 'THE CITY SLEEPS', chars: [], page: 'p1' },
      { id: 'b', order: 1, text: 'WHAT IS THAT SHADOW', chars: [], page: 'p2' },
      { id: 'c', order: 2, text: 'IT IS GALACTUS', chars: [], page: 'p2' },
    ];
    const r = matchLocal([{ text: 'Galactus regarde la Terre.', s: 0, e: 2, words: [] }], docs);
    expect(r[0].shotId).toBe('c');
    expect(r[0].alts).toContain('b');
    expect(r[0].alts).not.toContain('a');
  });
});

describe('Coupes sur ta voix : la case change juste avant le mot appuyé', () => {
  it('sans début de phrase proche, la coupe recule sur le mot que la voix pousse', async () => {
    const { withPhraseCuts } = await import('../src/engine/pro');
    const p = newProject();
    const words = W('Personne ne peut arrêter Galactus sauf un homme seul', 0, 0.4);
    const subs = [{ id: 's', text: words.map((w) => w.w).join(' '), s: 0, e: 4, words }];
    const auto = (d: number) => ({ duration: d, why: '', panel: null } as never);
    const shots = [{ ...p.shots[0], id: 'a', duration: 1.75, auto: auto(1.75) }, { ...p.shots[0], id: 'b', duration: 2.25, auto: auto(2.25) }].map((s) => ({ ...s, start: undefined }));
    // the voice pushes on « Galactus » (word 4, starts at 1.6 s)
    const x = withPhraseCuts({ ...p, shots, subtitles: subs, emphasis: [1.7], subtitleStyle: { ...p.subtitleStyle, mode: 'simple' } } as typeof p);
    expect(x.shots[0].duration).toBeCloseTo(1.56, 2);
    expect(x.shots[0].duration + x.shots[1].duration).toBeCloseTo(4, 3);
  });
});

describe('Répétitions : la première prise part, la seconde reste entière', () => {
  const clipOf = (words: Word[], dur: number) => ({ id: 'v', kind: 'voice', name: 'v', mediaId: 'm', start: 0, offset: 0, duration: dur, volume: 1, words } as AudioClip);
  it('« les gardiens les gardiens les plus patients » → « les gardiens les plus patients »', () => {
    const p = newProject();
    const words = W('Il y a des années, les gardiens les gardiens les plus patients de la Terre.', 0, 0.4);
    const subtitles = [{ id: 's', text: words.map((w) => w.w).join(' '), s: 0, e: words[words.length - 1].e, words }];
    const x0 = { ...p, audio: [clipOf(words, 6.5)], subtitles, shots: [{ ...p.shots[0], id: 'a', duration: 6.5, start: undefined }] } as typeof p;
    const pts = tightPoints(x0);
    expect(pts.map((q) => q.kind)).toEqual(['répétition']);
    expect(pts[0].why).toMatch(/« les gardiens » dit deux fois/);
    const x = withTightening(x0, pts);
    expect(narrationWords(x).map((w) => w.w).join(' ')).toBe('Il y a des années, les gardiens les plus patients de la Terre.');
    expect(x.subtitles[0].text).toBe('Il y a des années, les gardiens les plus patients de la Terre.');
    // the kept take starts whole: its first word is still inside the voice clip
    const second = x.audio.find((a) => a.start > 0)!;
    expect(second.offset).toBeLessThan(words[7].s);
  });
  it('« le le roi » → « le roi » ; « très très fort », « Tout meurt. Tout meurt. » restent', () => {
    const p = newProject();
    expect(tightPoints({ ...p, audio: [clipOf(W('le le roi du Wakanda', 0, 0.4), 3)] }).map((q) => q.kind)).toEqual(['répétition']);
    const again = { ...p, audio: [clipOf(W('Sauf un sauf un homme', 0, 0.4), 3)] }, once = withTightening(again, tightPoints(again));
    expect(once.audio[0].words!.map((w) => w.w).slice(-3).join(' ')).toBe('Sauf un homme');
    // the sound says where: « le » still rings at 0.42 s (its end is kept) and the second take starts at 0.76 s, before its written time
    const near = { ...p, audio: [clipOf(W('garde le le roi', 0, 0.4), 2)] }, lev = (t: number) => (Math.abs(t - 0.43) < 0.015 || Math.abs(t - 0.7) < 0.015 ? -80 : -20), [r0] = tightPoints(near, undefined, lev);
    expect([r0.kind, r0.t, +(r0.t + r0.d).toFixed(2)]).toEqual(['répétition', 0.42, 0.71]);
    const click = (t: number) => (Math.abs(t - 0.72) < 0.006 ? -30 : t > 0.66 && t < 0.79 ? -75 : -25), [r1] = tightPoints(near, undefined, click);
    expect(r1.t + r1.d).toBeGreaterThan(0.725); expect(r1.t + r1.d).toBeLessThan(0.8);
    // the « ouh ! » of relief after the last sentence goes when the script does not end on it
    const relief = (script?: string) => tightPoints({ ...newProject(), script, audio: [clipOf([{ w: 'Il', s: 0, e: 0.3 }, { w: 'gagne.', s: 0.4, e: 0.9 }, { w: 'Ouh!', s: 2.5, e: 2.9 }], 3.5)] } as Project);
    expect(relief('Il gagne.').at(-1)).toMatchObject({ t: 1.35, d: 2.15 }); expect(relief().every((q) => q.t + q.d < 2.5)).toBe(true); expect(relief('Il gagne. Ouh !').every((q) => q.t + q.d < 2.5)).toBe(true);
    // the edit made on the cleaned voice, given back the recorded one: everything returns to its time
    const back = withSpansBack({ ...p, audio: [{ ...clipOf(W('le roi', 0, 0.4), 2), id: 'x' }], shots: [{ ...newShot(p, {}), duration: 0.8 }, { ...newShot(p, {}), duration: 1.2 }], subtitles: [{ s: 0, e: 0.7, text: 'le roi', words: [{ w: 'le', s: 0, e: 0.3 }, { w: 'roi', s: 0.4, e: 0.7 }] }] }, [clipOf(W('le le roi', 0, 0.4), 2.4)], [{ t: 0.4, d: 0.4, before: '', after: '', why: '', kind: 'répétition' }]);
    expect(back.shots.map((x) => x.duration)).toEqual([1.2, 1.2]); expect(back.subtitles.map((x) => x.words.map((q) => q.s))).toEqual([[0, 0.8], [0.4]]); expect(back.audio).toHaveLength(1); expect(back.audio[0].duration).toBe(2.4);
    // a whole sentence said twice stays, unless the pasted script writes it once: the last take is the good one
    const twice = { ...p, audio: [clipOf(W('garde bien la porte fermée ce soir. garde bien la porte fermée ce soir. merci', 0, 0.4), 6)] };
    expect(tightPoints(twice)).toEqual([]);
    expect(tightPoints({ ...twice, script: 'Garde bien la porte fermée ce soir. Merci' }).map((q) => q.after)).toEqual(['garde bien la porte']);
    expect(tightPoints({ ...twice, script: 'Garde bien la porte fermée ce soir. Garde bien la porte fermée ce soir. Merci' })).toEqual([]);
    // the first word of the kept take written before the silence that precedes it: the cut goes to the end of that silence
    const w = W('derrière il y a cette mont il y a cette montagne', 0, 0.4).map((x, i) => (i > 6 ? { ...x, s: x.s + 1, e: x.e + 1 } : i === 6 ? { ...x, e: x.e + 1 } : x));
    const kept = tightPoints({ ...p, audio: [clipOf(w, 6)] }, [{ s: 2.6, e: 3.6, reason: 'silence' }])[0];
    expect(kept.t + kept.d).toBeCloseTo(3.6, 2);
    // a word begun, then said whole: the first take goes with its broken word; two different words stay
    const said = tightPoints({ ...p, audio: [clipOf(W('derrière il y a cette mont il y a cette montagne bleue', 0, 0.4), 6)] });
    expect(said.map((q) => q.after)).toEqual(['il y a cette']);
    expect(tightPoints({ ...p, audio: [clipOf(W('il y a cette porte il y a cette montagne', 0, 0.4), 6)] })).toEqual([]);
    expect(tightPoints({ ...p, audio: [clipOf(W('très très fort', 0, 0.4), 2)] })).toEqual([]);
    // « Sauf un sauf un homme seul. » → « Sauf un homme seul. » (the capital stays at the start)
    const ws = W('Sauf un sauf un homme seul.', 0, 0.4);
    const y0 = { ...p, audio: [clipOf(ws, 3)], subtitles: [{ id: 's', text: ws.map((w) => w.w).join(' '), s: 0, e: 2.3, words: ws }] } as typeof p;
    expect(withTightening(y0, tightPoints(y0)).subtitles[0].text).toBe('Sauf un homme seul.');
    expect(tightPoints({ ...p, audio: [clipOf(W('Tout meurt. Tout meurt.', 0, 0.4), 2)] })).toEqual([]);
  });
});

describe('Passages qui se chevauchent', () => {
  it('fusionnés en un seul : la parole après eux n’est jamais mangée', async () => {
    const { mergeSpans } = await import('../src/engine/tighten');
    const m = mergeSpans([{ t: 10, d: 2, before: '', after: '', why: 'a', kind: 'répétition' }, { t: 11.5, d: 1.5, before: '', after: '', why: 'b', kind: 'blanc' }, { t: 20, d: 1, before: '', after: '', why: 'c', kind: 'blanc' }]);
    expect(m.map((q) => [q.t, q.d, q.kind])).toEqual([[10, 3, 'répétition'], [20, 1, 'blanc']]);
  });
});
