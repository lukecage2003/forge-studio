import { describe, expect, it } from 'vitest';
import { canStage, ideas, rowsOf, speakerIn, stagedSubtitles, stagingSummary, STAGING_IDS, themesOf, STAGINGS, withoutStaging, withStagedFinish, withStaging } from '../src/engine/staging';
import { ANGLE_IDS, ANGLES, leaning, rankAngles } from '../src/engine/angle';
import { angleFor, noteAngle, stagingFor, withAngle } from '../src/lib/stagingChoice';
import { SOFT } from '../src/engine/alternate';
import { captionPlaces, fullView, STAGE_UPSCALE } from '../src/engine/render';
import { withoutLoopBack } from '../src/engine/loop';
import { layoutShots } from '../src/engine/timeline';
import { phraseStarts, sfxEvents } from '../src/engine/sfx';
import { draftPoints, removeSpan } from '../src/engine/tighten';
import { newProject, newShot } from '../src/store';
import { edit, mixed, say, STORY, strips } from './stagedEdit';
import type { Project, Word } from '../src/types';

const end = (p: Project) => layoutShots(p).at(-1)!.end;

describe('mise en scène', () => {
  it('une phrase est coupée à ses virgules et ses respirations, jamais en idées trop courtes', () => {
    const w = say('Il y a dix ans, les gardiens les plus anciens se sont réunis, puis ils ont voté en secret.');
    const list = ideas(w, 1.2, 3);
    expect(list.map((x) => x.text)).toEqual(['Il y a dix ans,', 'les gardiens les plus anciens se sont réunis,', 'puis ils ont voté en secret.']);
    expect(ideas(say('Tout tombe.'), 1.2, 3)).toHaveLength(1);
  });
  it.each(STAGING_IDS)('« %s » : la durée ne bouge pas, chaque coupe précède son mot, jamais deux fois le même traitement de suite', (id) => {
    const p = edit(), x = withStaging(p, id), ts = layoutShots(x), words = p.audio[0].words!;
    expect(end(x)).toBeCloseTo(end(p), 1);
    expect(x.shots.length).toBeGreaterThanOrEqual(p.shots.length);
    for (const t of ts.slice(1)) { const gap = Math.min(...words.map((w) => Math.abs(w.s - t.start - (t.shot.sfx === 'impact' ? 0 : 0.05)))); expect(gap).toBeLessThan(0.02); }
    const T = x.shots.map((s) => s.stage!.treat).filter((t, i, a) => !(t === 'stack' && a[i - 1] === 'stack'));
    // one panel after the other, the same move may come twice, never three times
    if (id === 'cases') expect(T.some((t, i) => i > 1 && t === T[i - 1] && t === T[i - 2])).toBe(false);
    else expect(T.filter((t, i) => t === T[i - 1]).length).toBeLessThanOrEqual(1);
    expect(new Set(T).size).toBeGreaterThanOrEqual(id === 'cases' ? 3 : 4);
    expect(new Set(x.shots.map((s) => s.id)).size).toBe(x.shots.length);
    expect(x.shots.every((s) => s.why?.startsWith('Mise en scène'))).toBe(true);
  });
  it('jamais plus agrandi que la limite, jamais hors de la page', () => {
    for (const id of STAGING_IDS) { const x = withStaging(edit(), id); for (const s of x.shots) if (s.path) for (const u of [0, 0.3, 0.7, 1]) {
      const v = fullView(x, s, u, 9 / 16);
      // a story: on the whole screen, where the camera moves, a little closer is allowed
      expect(1080 / v.vw).toBeLessThanOrEqual(STAGE_UPSCALE / (s.stage?.mix?.screen ? SOFT : 1) + 0.01);
      // a panel cut out stands on its own ground: what matters is that the view stays on it, not on the page
      if (s.stage?.plain) { const h = v.vw * 16 / 9; expect(v.cx).toBeGreaterThan(s.rect.x); expect(v.cx).toBeLessThan(s.rect.x + s.rect.w); expect(Math.abs(v.cy - s.rect.y - s.rect.h / 2)).toBeLessThan(Math.max(s.rect.h, h) / 2); continue; }
      expect(v.cx - v.vw / 2).toBeGreaterThan(-1); expect(v.cx + v.vw / 2).toBeLessThan(1501);
      expect(v.cy - v.vw * 16 / 18).toBeGreaterThan(-1); expect(v.cy + v.vw * 16 / 18).toBeLessThan(2261);
    } }
  });
  it('les variantes diffèrent : Percutant coupe plus que Posé, les temps forts sont espacés', () => {
    const a = withStaging(edit(), 'percutant'), b = withStaging(edit(), 'pose'), c = withStaging(edit(), 'cinema');
    expect(a.shots.length).toBeGreaterThan(b.shots.length);
    expect(stagingSummary(a)).not.toEqual(stagingSummary(c));
    for (const [id, x] of [['percutant', a], ['pose', b], ['cinema', c]] as const) {
      const hits = layoutShots(x).filter((t) => t.shot.sfx === 'impact').map((t) => t.start);
      expect(hits.length).toBeGreaterThan(0);
      hits.slice(1).forEach((t, i) => expect(t - hits[i]).toBeGreaterThan(STAGINGS[id].hitEvery - 0.2));
    }
  });
  it('deux mondes face à face : l’écran partagé vient sur la phrase qui oppose', () => {
    const x = withStaging(edit(), 'percutant'), at = x.shots.filter((s) => s.stage?.treat === 'split');
    expect(at.length).toBeGreaterThan(0);
    expect(x.overlays!.length).toBe(at.length * 2);
    expect(x.overlays!.every((o) => o.auto && o.split === false && o.start + o.duration <= end(x) + 0.01)).toBe(true);
  });
  it('refaire la même variante ne change rien ; changer puis revenir redonne le même montage ; déterministe', () => {
    const p = edit(), one = withStagedFinish(p, 'cinema'), sig = (x: Project) => x.shots.map((s) => `${s.pageId}${s.stage?.treat}${s.duration}`).join('|');
    expect(sig(withStagedFinish(p, 'cinema'))).toBe(sig(one));
    expect(sig(withStagedFinish(one, 'cinema'))).toBe(sig(one));
    expect(end(withStagedFinish(withStagedFinish(one, 'percutant'), 'cinema'))).toBeCloseTo(end(one), 1);
  });
  it('un plan changé à la main, un carton titre : intacts ; retour au classique : une case par plan', () => {
    const p = edit();
    p.shots[2] = { ...p.shots[2], motion: 'pan-left' };
    const x = withStaging(p, 'cinema');
    expect(x.shots.find((s) => s.id === 's2')).toBe(p.shots[2]);
    const back = withoutStaging(x);
    expect(back.shots.every((s) => !s.stage && !s.path && !s.cutout)).toBe(true);
    expect(end(back)).toBeCloseTo(end(p), 1);
  });
  it('vidéo large : « Case par case » seulement, chaque case cadrée pour elle ; les autres restent verticales', () => {
    const p = { ...edit(), format: '16:9' as const };
    expect(canStage(p)).toBe(false); expect(withStagedFinish(p, 'cinema')).toBe(p);
    const x = withStagedFinish(p, 'cases'), v = withoutLoopBack(withStagedFinish(edit(), 'cases')); expect(x.staging).toBe('cases'); expect(x.subtitleStyle.y).toBe(0.86); expect(end(x)).toBeCloseTo(end(p), 1);
    expect([stagingFor(p, 'cinema'), stagingFor(p, 'classique'), stagingFor(edit(), 'cinema'), stagingFor(p)]).toEqual(['cases', 'classique', 'cinema', 'cases']);
    // the same panels on the same words as the vertical one: only their framing is another
    expect(x.shots.map((s) => [s.pageId, s.rect, s.duration])).toEqual(v.shots.map((s) => [s.pageId, s.rect, s.duration])); expect(x.shots.map((s) => s.path)).not.toEqual(v.shots.map((s) => s.path));
    for (const s of x.shots) for (const u of [0, 0.5, 1]) expect(1920 / fullView(x, s, u, 16 / 9).vw).toBeLessThanOrEqual(STAGE_UPSCALE / SOFT + 0.01);
  });
  it('un script de l’Encyclopédie qui ne donne que ses pages est mis en scène ; un montage décidé là-bas reste le sien', () => {
    const cue = { text: 'Il y a dix ans', page: 'p1.jpg' };
    expect(canStage({ ...edit(), scriptCues: [cue] })).toBe(true); expect(canStage({ ...edit(), scriptCues: [cue, { ...cue, camera: 'zoom-in' as const }] })).toBe(false);
    expect(canStage({ ...edit(), scriptCues: [{ ...cue, screen: 'Dix ans plus tôt', why: 'date' }] })).toBe(true);
  });
  it('cases en rangées ; sous-titres : tous les mots, dans l’ordre', () => {
    expect(rowsOf(mixed).map((r) => r.length)).toEqual([1, 2, 1]);
    const p = edit(), s = stagedSubtitles(p.subtitles);
    expect(s.flatMap((x) => x.words.map((w) => w.w)).join(' ')).toBe(STORY.join(' '));
    s.slice(1).forEach((x, i) => expect(s[i].e).toBeLessThanOrEqual(x.s + 1e-6));
  });
});

describe('les premiers mots sont ceux d’un personnage', () => {
  const quote = (p: Project): Project => ({ ...p, pages: p.pages.map((g, i) => (i ? g : { ...g, letters: [{ x: 300, y: 100, w: 170, h: 80 }], faces: [{ x: 640, y: 60, w: 150, h: 200, n: 1, s: 0.8 }] })), shots: p.shots.map((s, i) => (i ? s : { ...s, match: { ...s.match!, quote: true as const } })) });
  it('sa case, recadrée sur lui et sa bulle, sans effet', () => {
    for (const id of STAGING_IDS) {
      const s = withStaging(quote(edit()), id).shots[0], r = edit().shots[0].rect;
      expect([s.stage?.treat, s.transition, s.shake, s.sfx, s.layout, s.framing]).toEqual([id === 'cases' ? 'push' : 'card', 'cut', 0, 'none', 'full', 'fit']); expect([s.cutout, s.stage?.plain]).toEqual([undefined, true]);
      // case par case: the balloon whole first, then nearer to the one who says it
      if (id === 'cases') { expect(s.path!.length).toBe(2); expect(s.path![0].vw).toBeGreaterThanOrEqual(s.rect.w); expect(s.path![1].vw).toBeLessThanOrEqual(s.path![0].vw); } else expect(s.path).toBeUndefined();
      expect([s.rect.y, s.rect.h]).toEqual([r.y, r.h]); expect(s.rect.w).toBeLessThan(r.w * 0.6); expect(s.rect.x).toBeLessThanOrEqual(300); expect(s.rect.x + s.rect.w).toBeGreaterThanOrEqual(790);
    }
  });
  it('un peu haute sur une vidéo verticale, ses sous-titres dessous', () => {
    const p = withStaging(quote(edit()), 'cinema'), s = p.shots[0], A = 9 / 16, v = fullView(p, s, 0, A), H = v.vw / A, bottom = 0.5 + (s.rect.y + s.rect.h - v.cy) / H;
    expect(v.cy).toBeGreaterThan(s.rect.y + s.rect.h / 2); expect(bottom).toBeGreaterThan(0.5); expect(bottom).toBeLessThan(0.7);
    const c = captionPlaces(p).at(1)!; expect(c.y).toBeGreaterThan(bottom);
  });
  it('la case entière sans bulle connue, sans visage, ou quand elle n’est pas large', () => {
    const g = { W: 1080, H: 1920, A: 1080 / 1920 }, pg = quote(edit()).pages[0], r = strips[0];
    expect(speakerIn(g, { ...pg, letters: [] }, r)).toBe(r); expect(speakerIn(g, { ...pg, faces: [] }, r)).toBe(r);
    const tall = { x: 40, y: 40, w: 600, h: 900 }; expect(speakerIn(g, pg, tall)).toBe(tall);
    // never out of the panel, even with the balloon on its edge
    const e = speakerIn(g, { ...pg, letters: [{ x: 45, y: 100, w: 100, h: 60 }], faces: [{ x: 200, y: 60, w: 150, h: 200, n: 1, s: 0.8 }] }, r); expect(e.x).toBeGreaterThanOrEqual(r.x);
  });
});

describe('rien ne s’entend juste avant une phrase', () => {
  it('un souffle de transition qui monte vers le premier mot est retiré, l’impact sur le mot reste', () => {
    const p = edit(), at = phraseStarts(p);
    expect(at.length).toBeGreaterThan(STORY.length - 1);
    p.shots = p.shots.map((s, i) => ({ ...s, sfx: i === 3 ? 'impact' as const : 'whoosh' as const }));
    const ev = sfxEvents(p);
    expect(ev.some((e) => e.kind === 'impact')).toBe(true);
    for (const e of ev) if (e.kind === 'whoosh') expect(at.some((t) => t > e.t + 0.02 && t < e.t + 0.6)).toBe(false);
  });
});

describe('phrase ratée puis reprise', () => {
  it('le brouillon part, la bonne prise reste entière', () => {
    const w = say('Écoute bien ceci. Pour que cette ville tienne une porte entière vient. Une porte ville quoi une porte pour que cette ville tienne une porte ville entière doit être fermée.');
    const d = draftPoints(w);
    expect(d).toHaveLength(1);
    const left = w.filter((x) => x.s < d[0].t || x.s >= d[0].t + d[0].d).map((x) => x.w).join(' ');
    expect(left).toBe('Écoute bien ceci. pour que cette ville tienne une porte ville entière doit être fermée.');
  });
  it('un refrain, ou deux phrases qui commencent pareil, restent', () => {
    expect(draftPoints(say('Il ne faut pas que tu partes demain. Il ne faut pas que tu partes demain.'))).toEqual([]);
    expect(draftPoints(say('Je veux que tu saches que Tony ment depuis dix ans. Je veux que tu saches que Steve gardait la gemme.'))).toEqual([]);
  });
  it('ce qui est posé sur l’image suit la voix quand un passage est retiré', () => {
    const p = edit();
    p.overlays = [{ id: 'o', track: 1, start: 10, duration: 2, source: { kind: 'panel', pageId: 'pg0', rect: strips[0] }, place: 'top', zoom: 1, fade: 0.2 }];
    expect(removeSpan(p, 5, 1).overlays![0]).toMatchObject({ start: 9, duration: 2 });
    expect(removeSpan(p, 11, 0.5).overlays![0]).toMatchObject({ start: 10, duration: 1.5 });
  });
});

describe('images et voix après un nettoyage', () => {
  const shots = (d: number[]) => d.map((duration, i) => ({ id: 's' + i, pageId: 'p' + i, duration }));
  const left = (d: number[], t: number, len: number) => removeSpan({ ...newProject(), shots: shots(d) as never }, t, len).shots.map((s) => [s.id, s.duration]);
  it('un faux départ retiré emporte ses images : pas de clignotement, aucun retard ensuite', () => {
    expect(left([3, 1, 1, 1, 4], 3, 3)).toEqual([['s0', 3], ['s4', 4]]);
    expect(left([3, 1, 1, 4], 3.2, 1.6)).toEqual([['s0', 3.4], ['s3', 4]]);
  });
  it('un blanc raccourcit seulement le plan où il tombe', () => {
    expect(left([3, 4, 2], 4, 1)).toEqual([['s0', 3], ['s1', 3], ['s2', 2]]);
  });
  it('au tout début, le reste va au plan suivant', () => {
    expect(left([1, 3], 0, 0.8)).toEqual([['s1', 3.2]]);
  });
});

describe('glisser plutôt que clignoter', () => {
  it('tout un récit sur la même page : la caméra repart d’où elle est, les cases ne tombent pas pour meubler', () => {
    const p = edit();
    p.shots = p.shots.map((s) => ({ ...s, pageId: 'pg1', rect: mixed[p.shots.indexOf(s) % mixed.length] }));
    const x = withStaging(p, 'cinema'), n = stagingSummary(x);
    expect(n.travel).toBeGreaterThan(x.shots.length / 3);
    const piles = x.shots.filter((s) => s.cutout?.kind === 'pile');
    expect(piles.every((s) => s === x.shots[0] || /,.*(,| et )/.test(s.match?.sentence ?? ''))).toBe(true);
    let joined = 0;
    x.shots.forEach((s, i) => { const a = x.shots[i - 1]?.path?.at(-1), b = s.path?.[0]; if (a && b && a.cx === b.cx && a.cy === b.cy && a.vw === b.vw) joined++; });
    expect(joined).toBeGreaterThan(x.shots.length / 3);
  });
});

describe('parti pris de la vidéo', () => {
  /** share of the video where two edits do the same thing at the same moment */
  const alike = (a: Project, b: Project) => {
    const T = end(a), n = Math.floor(T / 0.1), at = (p: Project) => { const l = layoutShots(p); return Array.from({ length: n }, (_, i) => { const t = l.find((q) => i * 0.1 + 0.05 < q.end); return `${t?.shot.stage?.treat}${t && Math.abs(t.start * 10 - i) < 1 ? t.shot.transition : ''}`; }); };
    const x = at(a), y = at(b); return x.filter((v, i) => v === y[i]).length / n;
  };
  it('le même récit, six partis pris : aucun ne ressemble à un autre, tous gardent la voix et la netteté', () => {
    const all = ANGLE_IDS.map((angle) => withStagedFinish({ ...edit(), angle }, 'cinema')), T = end(withStagedFinish(edit(), 'cinema'));
    const pairs = all.flatMap((a, i) => all.slice(i + 1).map((b, k) => [ANGLE_IDS[i] + '/' + ANGLE_IDS[i + 1 + k], alike(a, b)] as const));
    console.log(pairs.map(([n, v]) => `${n} ${Math.round(v * 100)}%`).join(', '));
    for (const [n, v] of pairs) expect(v, n).toBeLessThan(0.8);
    for (const x of all) {
      expect(end(x)).toBeCloseTo(T, 1);
      for (const s of x.shots) for (const k of s.path ?? []) expect(k.vw).toBeGreaterThanOrEqual(1080 / STAGE_UPSCALE - 1);
      expect(x.shots.filter((s) => s.transition !== 'cut').every((s) => [...ANGLES[x.angle!].enter, ...STAGINGS.cinema.hit].includes(s.transition))).toBe(true);
    }
  });
  it('sans parti pris, le montage est celui d’avant ; avec, il est toujours le même', () => {
    const sig = (p: Project) => JSON.stringify(p.shots.map((s) => [s.stage, s.path, s.duration, s.transition]));
    expect(leaning(STAGINGS.cinema, undefined)).toBe(STAGINGS.cinema); expect(leaning(STAGINGS.cinema, 'inconnu')).toBe(STAGINGS.cinema);
    expect(sig(withAngle(withStagedFinish(edit(), 'cinema'), 'intime'))).not.toBe(sig(withStagedFinish(edit(), 'cinema')));
    expect(sig(withStagedFinish({ ...edit(), angle: 'duel' }, 'cinema'))).toBe(sig(withStagedFinish({ ...edit(), angle: 'duel' }, 'cinema')));
  });
  it('choisi selon l’histoire, jamais celui de la vidéo d’avant', () => {
    const none = { shock: 0, reveal: 0, oppose: 0, move: 0, place: 0, look: 0 };
    expect(rankAngles({ ...none, look: 0.6 })[0]).toBe('intime');
    expect(rankAngles({ ...none, oppose: 0.6 })[0]).toBe('duel');
    expect(rankAngles({ ...none, shock: 0.4, move: 0.4 })[0]).toBe('tempete');
    expect(rankAngles({ ...none, look: 0.6 }, ['intime'])[0]).not.toBe('intime');
    const t = themesOf(edit()); expect(t.place).toBeGreaterThan(0); expect(Math.max(...Object.values(t))).toBeLessThanOrEqual(1);
  });
  it('dix vidéos sur la même histoire : jamais le parti pris d’une des deux dernières', () => {
    const box = new Map<string, string>(), before = globalThis.localStorage;
    Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: { getItem: (k: string) => box.get(k) ?? null, setItem: (k: string, v: string) => box.set(k, v), removeItem: (k: string) => box.delete(k) } });
    try {
      const got = Array.from({ length: 10 }, (_, i) => { const p = { ...edit(), id: 'v' + i }; const angle = angleFor(p); noteAngle({ ...p, angle }); expect(angleFor({ ...p, angle })).toBe(angle); return angle; });
      got.forEach((a, i) => expect(got.slice(Math.max(0, i - 2), i)).not.toContain(a));
      console.log(got.join(' '));
      expect(new Set(got).size).toBeGreaterThanOrEqual(3);
    } finally { Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: before }); }
  });
});
