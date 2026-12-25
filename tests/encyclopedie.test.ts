import { afterEach, describe, expect, it, vi } from 'vitest';
import { getState, newProject, newShot } from '../src/store';
import { applyCueMontage, applySourceHints, cueLook, cueOf } from '../src/engine/sourceHints';
import { cutoutBoxes, resolveMotion } from '../src/engine/render';
import { buildPost } from '../src/engine/publish';
import { applyEncyclopedie, fetchEncyclopedie, sourceLine } from '../src/lib/encyclopedie';
import { analyseScript } from '../src/engine/scriptIntel';

const PKG = {
  topic: "qui a tué T'Chaka", title: 'Qui a tué T’Chaka', narration: 'Qui a vraiment tué T’Chaka ?\n\nKlaw tue le roi T’Chaka.',
  pages: [{ comic_id: 7, page: 12, label: 'Black Panther #27 (1998)', name: 'Black Panther #27 (1998) p12', url: '/img/7/12?h=2000' }],
  sources: [{ label: 'Black Panther #27 (1998)', pages: [12], writers: ['Christopher Priest'], artists: ['Sal Velluto'] }],
};

vi.mock('../src/components/Toast', () => ({ toast: vi.fn() }));

afterEach(() => vi.unstubAllGlobals());

describe('Encyclopédie Comics', () => {
  it('reads the last script sent by the studio', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify(PKG), { status: 200 })));
    const p = await fetchEncyclopedie('http://x');
    expect(p.pages[0].url).toBe('/img/7/12?h=2000');
  });

  it('puts the received text in the prompter', async () => {
    vi.stubGlobal('window', { setTimeout: () => 0, clearTimeout: () => undefined });   // no saving in tests
    await applyEncyclopedie({ ...PKG, cues: [{ text: 'Klaw tue le roi T’Chaka.', page: PKG.pages[0].name }] }, async () => null);
    expect(getState().project.script).toBe(PKG.narration);
    expect(getState().project.scriptCues?.[0].page).toBe('Black Panther #27 (1998) p12');
    expect(getState().ui.recordOpen).toBe(true);
  });

  it('takes the background asked for by the series (darkened page, no blur), ignores unknown ones', async () => {
    vi.stubGlobal('window', { setTimeout: () => 0, clearTimeout: () => undefined });
    await applyEncyclopedie({ ...PKG, background: 'page', bgColor: '#0b0b0d' }, async () => null);
    expect(getState().project.background).toBe('page');
    expect(getState().project.bgColor).toBe('#0b0b0d');
    await applyEncyclopedie({ ...PKG, background: 'nope', bgColor: 'red' }, async () => null);
    expect(getState().project.background).toBe('page');
    expect(getState().project.bgColor).toBe('#0b0b0d');
  });

  it('says what to do when nothing was sent or the encyclopedia is closed', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response('{}', { status: 404 })));
    await expect(fetchEncyclopedie('http://x')).rejects.toThrow(/Envoyer à Forge/);
    vi.stubGlobal('fetch', vi.fn(async () => { throw new TypeError('Failed to fetch'); }));
    await expect(fetchEncyclopedie('http://x')).rejects.toThrow(/injoignable/);
  });

  it('puts the issues and pages in the publication text', () => {
    const p = { ...newProject(), script: PKG.narration, comicSources: PKG.sources };
    const post = buildPost(p, 'tiktok');
    expect(post.description).toContain('Black Panther #27 (1998), p. 12');
    expect(sourceLine(PKG.sources[0])).toBe('Black Panther #27 (1998), p. 12 — scénario Christopher Priest, dessin Sal Velluto');
  });

  it('does not take « Flash-back » for the Flash', () => {
    const p = { ...newProject(), script: 'Flash-back : Klaw tue le roi T’Chaka. Plus tard, Flash court plus vite que jamais.' };
    const names = analyseScript(p).entities.map((e) => e.name);
    expect(names).toContain('Klaw');
    expect(names.filter((n) => n === 'Flash').length).toBe(1);
    const p2 = { ...newProject(), script: 'Flash-back : Klaw tue le roi T’Chaka.' };
    expect(analyseScript(p2).entities.map((e) => e.name)).not.toContain('Flash');
  });

  it('puts the page the script cites on its sentence', () => {
    const base = newProject();
    const pages = [
      { id: 'pgA', name: 'Black Panther #27 (1998) p12', mediaId: 'm1', width: 1000, height: 1500 },
      { id: 'pgB', name: 'Black Panther #3 (2005) p4', mediaId: 'm2', width: 1000, height: 1500 },
    ] as unknown as typeof base.pages;
    const p0 = { ...base, pages };
    const a1 = newShot(p0, { pageId: 'pgA' }), a2 = newShot(p0, { pageId: 'pgA' }), b1 = newShot(p0, { pageId: 'pgB' });
    const p = { ...p0, shots: [a1, a2, b1], scriptCues: [
      { text: 'Flash-back : Klaw tue le roi T’Chaka.', page: 'Black Panther #27 (1998) p12' },
      { text: 'Lors d’une conférence secrète, Klaw tue T’Chaka. Le jeune T’Challa le blesse.', page: 'Black Panther #3 (2005) p4' },
    ] };
    const sents = [{ text: 'Flash-back : Klaw tue le roi T’Chaka.' }, { text: 'Lors d’une conférence secrète, Klaw tue T’Chaka.' }, { text: 'Le jeune T’Challa le blesse.' }];
    // the word matcher got it wrong: page B on the first sentence, nothing on the others
    const plan = { engine: 'local' as const, schemas: [], assign: [{ sentence: 0, shotId: b1.id, conf: 0.3, alts: [], more: [] }] };
    const out = applySourceHints(plan, p, p.shots, sents);
    expect([a1.id, a2.id]).toContain(out.assign[0].shotId);
    expect(out.assign[0].conf).toBeGreaterThanOrEqual(0.9);
    expect(out.assign[1].shotId).toBe(b1.id);
    expect(out.assign[2].shotId).toBe(b1.id);
    expect(cueOf('Une phrase sans rapport du tout avec le reste.', p.scriptCues)).toBeNull();
  });

  it('applies the edit decided in the Encyclopédie to the first shot of each passage', () => {
    const p0 = newProject();
    const mk = (sentence: string) => ({ ...newShot(p0, { pageId: 'pg' }), duration: 2, transition: 'fade' as const, transitionDur: 0.4, motion: 'auto' as const,
      auto: { duration: 2, layout: 'full' as const, motion: 'auto' as const }, match: { sentence, conf: 0.9, alts: [], source: 'local' as const } });
    const shots = [mk('Tout meurt.'), mk('Tout meurt.'), mk('T’Challa sourit.'), mk('Fin.')];
    const cues = [
      { text: 'Tout meurt.', page: 'x', cut: 'impact' as const, camera: 'zoom-in' as const, sound: 'impact' as const, shake: 0.6, why: 'accroche' },
      { text: 'T’Challa sourit.', page: 'x', cut: 'nimporte' as never, camera: 'read' as const },
      { text: 'Fin.', page: 'x' },
    ];
    const out = applyCueMontage(shots, cues);
    expect(out[0].transition).toBe('impact');
    expect(out[0].sfx).toBe('impact');
    expect(out[0].shake).toBe(0.6);
    expect(out[0].motion).toBe('zoom-in');
    expect(out[0].why).toMatch(/Encyclopédie \(accroche\)/);
    expect(out[1]).toBe(shots[1]);              // no inner edit decided: the next shots keep the auto edit
    expect(out[2].transition).toBe('fade');     // unknown transition: ignored
    expect(out[2].motion).toBe('read');
    expect(out[3]).toBe(shots[3]);              // nothing decided: untouched
    // a camera the user changed by hand stays
    const hand = { ...shots[2], motion: 'pan-left' as const };
    expect(applyCueMontage([hand], cues)[0].motion).toBe('pan-left');
  });

  it('moves the whole passage: inner transition, camera flow, page opening', () => {
    const p0 = newProject();
    const mk = (sentence: string) => ({ ...newShot(p0, { pageId: 'pg' }), duration: 2, transition: 'cut' as const, transitionDur: 0, motion: 'auto' as const, layout: 'full' as const,
      auto: { duration: 2, layout: 'full' as const, motion: 'auto' as const, style: 'x' }, match: { sentence, conf: 0.9, alts: [], source: 'local' as const } });
    const shots = [mk('Six heures.'), mk('Six heures.'), mk('Six heures.')];
    const out = applyCueMontage(shots, [{ text: 'Six heures.', page: 'x', cut: 'slash', layout: 'page', inner: 'smear', flow: ['pan-right', 'zoom-out'] }]);
    expect(out[0].layout).toBe('page');
    expect(out[0].transition).toBe('slash');
    expect(out.slice(1).map((s) => s.transition)).toEqual(['smear', 'smear']);
    expect(out.slice(1).map((s) => s.motion)).toEqual(['pan-right', 'zoom-out']);
    // a list of inner transitions: used in turn, never twice in a row; unknown names dropped
    const turn = applyCueMontage([...shots, mk('Six heures.')], [{ text: 'Six heures.', page: 'x', inner: ['glide', 'nope' as never, 'crosszoom'] }]);
    expect(turn.slice(1).map((s) => s.transition)).toEqual(['glide', 'crosszoom', 'glide']);
    // the whole panel, cut out: framed 'fit' and never travelled along, even when long
    const fit = applyCueMontage(shots, [{ text: 'Six heures.', page: 'x', framing: 'fit' }]);
    expect(fit.every((s) => s.framing === 'fit' && s.keepFrame)).toBe(true);
    const long = { ...fit[0], rect: { x: 0, y: 0, w: 1000, h: 300 }, motion: 'zoom-in' as const, auto: { ...fit[0].auto!, motion: 'zoom-in' as const } };
    expect(resolveMotion(long, 9 / 16, false)).toEqual({ motion: 'zoom-in', framing: 'fit' });
    expect(resolveMotion({ ...long, keepFrame: false, framing: 'fill' }, 9 / 16, false).motion).toBe('pan-right');
    // cut-out panels: one plan per shot, in order; a malformed plan is ignored
    const pile = { kind: 'pile' as const, rows: [[[0, 0, 1, 0.3]], [[0, 0.32, 0.5, 0.3], [0.5, 0.32, 0.5, 0.3]], [[0, 0.66, 1, 0.3]]] };
    const seule = { kind: 'seule' as const, rows: [[[0.1, 0.4, 0.4, 0.6]]] };
    const cut = applyCueMontage(shots, [{ text: 'Six heures.', page: 'x', plans: [pile, seule, { kind: 'nope', rows: [] } as never] }]);
    expect(cut.map((s) => s.cutout?.kind)).toEqual(['pile', 'seule', undefined]);   // the malformed plan is ignored
    const held = applyCueMontage(shots, [{ text: 'Six heures.', page: 'x', plans: [pile, seule] }]);
    expect(held.map((s) => s.cutout?.kind)).toEqual(['pile', 'seule', 'seule']);   // more shots than plans: the last is held
    // the same stack twice in a row, the camera moving to another row: no transition between them
    const move = applyCueMontage(shots, [{ text: 'Six heures.', page: 'x', inner: 'whip', plans: [{ ...pile, focus: 0 }, { ...pile, focus: 2 }] }]);
    expect(move[1].transition).toBe('cut');
    expect(move[1].cutout?.focus).toBe(2);
    // a whole page: the camera aims at a panel or a bubble (box); a box out of the page is refused
    const page = { kind: 'page' as const, rows: [[[0, 0, 1, 1]]] };
    const aim = applyCueMontage(shots, [{ text: 'Six heures.', page: 'x', plans: [{ ...page, box: [0.1, 0.2, 0.5, 0.3] }, { ...page, box: [0.4, 0.6, 2, 0.3] }] }]);
    expect(aim[0].cutout?.box).toEqual([0.1, 0.2, 0.5, 0.3]);
    expect(aim[1].cutout).toBeUndefined();   // the bad plan is ignored
    // panels arriving one after another (upto) and the subtitle band chosen off the balloons (capY); out of range: refused
    const grow = applyCueMontage(shots, [{ text: 'Six heures.', page: 'x', plans: [{ ...pile, upto: 0, focus: 0, capY: 0.5 }, { ...pile, upto: 1, focus: 1 }, { ...pile, upto: 3 }] }]);
    expect(grow[0].cutout?.upto).toBe(0);
    expect(grow[0].cutout?.capY).toBe(0.5);
    expect(grow[1].transition).toBe('cut');
    expect(grow[2].cutout).toBeUndefined();
    expect(applyCueMontage(shots, [{ text: 'Six heures.', page: 'x', plans: [{ ...pile, capY: 2 }] }])[0].cutout).toBeUndefined();
    // the opening: rows arrive on the voice (beats) with a shock (slam); the scene goes on on a neighbouring page
    const pages = [{ id: 'p5', name: 'NA1 p5' }];
    const open = applyCueMontage(shots, [{ text: 'Six heures.', page: 'x', plans: [{ ...pile, upto: 2, beats: [0.04, 0.3, 0.55], slam: true }, { ...pile, page: 'NA1 p5' }] }], pages);
    expect(open[0].cutout?.beats).toEqual([0.04, 0.3, 0.55]);
    expect(open[0].cutout?.slam).toBe(true);
    expect(open[1].pageId).toBe('p5');
    expect(applyCueMontage(shots, [{ text: 'Six heures.', page: 'x', plans: [{ ...pile, beats: [2] }] }])[0].cutout).toBeUndefined();
    // the stack fills the frame: rows edge to edge, no overlap, height covered (a little cropped at the sides)
    const boxes = cutoutBoxes(pile, 1300, 2000, 1080, 1920);
    const top = Math.min(...boxes.map((b) => b.dst.y)), bottom = Math.max(...boxes.map((b) => b.dst.y + b.dst.h));
    expect(bottom - top).toBeGreaterThan(1920 * 0.97);
    expect(boxes[1].dst.y).toBeGreaterThanOrEqual(boxes[0].dst.y + boxes[0].dst.h);
    expect(boxes[2].dst.x).toBeGreaterThanOrEqual(boxes[1].dst.x + boxes[1].dst.w);
    for (const b of boxes) expect(b.dst.w / b.dst.h).toBeCloseTo(b.src.w / b.src.h, 3);   // never stretched
    // a tall panel alone covers the whole frame
    const [one] = cutoutBoxes(seule, 1300, 2000, 1080, 1920);
    expect(one.dst).toEqual({ x: 0, y: 0, w: 1080, h: 1920 });
    expect(one.src.w / one.src.h).toBeCloseTo(1080 / 1920, 5);
    // the slow steady drift: every shot of the passage
    const slow = applyCueMontage(shots, [{ text: 'Six heures.', page: 'x', intensity: 0.3, linear: true }]);
    expect(slow.map((s) => s.intensity)).toEqual([0.3, 0.3, 0.3]);
    expect(slow.every((s) => s.linear)).toBe(true);
  });

  it('keeps only the known keys of the series look', () => {
    expect(cueLook({ grade: 'cinema', chroma: true, pirate: 1 })).toEqual({ grade: 'cinema', chroma: true });
    expect(cueLook(null)).toEqual({});
  });
});

describe('dérive régulière', () => {
  it('moves the camera at a constant, slow speed', async () => {
    const { cameraAt } = await import('../src/engine/render');
    const p0 = newProject();
    const s = { ...newShot(p0, { pageId: 'pg' }), rect: { x: 0, y: 0, w: 3000, h: 800 }, motion: 'pan-right' as const, intensity: 0.3, duration: 4, linear: true };
    const xs = [0, 0.25, 0.5, 0.75, 1].map((p) => cameraAt(s, p, 9 / 16, false).cx);
    const steps = xs.slice(1).map((x, i) => x - xs[i]);
    expect(Math.max(...steps) - Math.min(...steps)).toBeLessThan(1e-6);          // same step every quarter
    expect(xs[4] - xs[0]).toBeLessThan(cameraAt(s, 0, 9 / 16, false).vw * 0.2);    // a drift, not a sweep of the panel
  });
});

describe('jamais flou', () => {
  it('never enlarges the page more than MAX_UPSCALE', async () => {
    const { fullView, MAX_UPSCALE, STAGE_UPSCALE, FINE_CLOSER } = await import('../src/engine/render');
    const p0 = { ...newProject(), format: '9:16' as const, pages: [{ id: 'pg', name: 'x', mediaId: 'm', width: 1300, height: 2000 }] };
    // a tiny panel and a strong zoom: without the guard, a few dozen page pixels would fill the screen
    const s = { ...newShot(p0, { pageId: 'pg' }), rect: { x: 100, y: 100, w: 180, h: 120 }, motion: 'zoom-in' as const, intensity: 1, duration: 3 };
    const v = fullView(p0, s, 1, 9 / 16);
    // the zoom stops at the whole panel: never a tiny panel lost in its page
    expect(v.vw).toBeLessThanOrEqual(Math.max(180, 120 * 9 / 16) * 1.08 + 1e-9);
    const big = { ...s, rect: { x: 100, y: 100, w: 900, h: 1200 } };
    expect(1080 / fullView(p0, big, 1, 9 / 16).vw).toBeLessThanOrEqual(MAX_UPSCALE + 1e-9);
    // the same page drawn twice as large (`fine`): the edit already made keeps its framing
    const fine = { ...p0, pages: [{ ...p0.pages[0], fine: 'm2' }] };
    for (const x of [s, big]) for (const q of [0, 0.5, 1]) expect(fullView(fine, x, q, 9 / 16)).toEqual(fullView(p0, x, q, 9 / 16));
    // a panel cut out whose camera asks for a closer view gets it there, and no more than the pixels allow
    const cut = { ...big, stage: { treat: 'card' as const, plain: true }, path: [{ t: 0, cx: 500, cy: 700, vw: 200 }, { t: 1, cx: 500, cy: 700, vw: 200 }] };
    expect(1080 / fullView(p0, cut, 0, 9 / 16).vw).toBeCloseTo(STAGE_UPSCALE); expect(1080 / fullView(fine, cut, 0, 9 / 16).vw).toBeCloseTo(STAGE_UPSCALE * FINE_CLOSER);
  });
});
