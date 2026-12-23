// Written staging, end to end: a sentence in French becomes camera, relief, music and title; what is not
// understood or not said is told; one undo brings everything back. Then the relief itself: with the outline of
// the figure at hand, the picture really changes while the camera moves, and is the drawing itself where it starts.
//   node tests/e2e/scene.e2e.cjs [port] [screenshot.png]
const { chromium } = require('playwright');
const { comicPages } = require('./fixtures.cjs');
const port = process.argv[2] || '5199', shot = process.argv[3];
const fails = []; const check = (ok, what) => { console.log(`${ok ? '✓' : '✗'} ${what}`); if (!ok) fails.push(what); };

(async () => {
  const b = await chromium.launch(); const ctx = await b.newContext({ viewport: { width: 1600, height: 900 } });
  await ctx.route(/cdn\.jsdelivr\.net|huggingface\.co/, (r) => r.abort());
  const imgs = await comicPages(ctx, 2), p = await ctx.newPage(), errs = []; p.on('pageerror', (e) => errs.push(e.message));
  await p.goto(`http://localhost:${port}/`); await p.waitForFunction(() => !!globalThis.__forgeQueue, null, { timeout: 60000 });
  await p.evaluate(async (pages) => {
    const S = await import('/src/store.ts'), M = await import('/src/engine/media.ts'), x = S.newProject(); x.format = '9:16';
    for (const [i, g] of pages.entries()) { const { id } = await M.importImage(new File([Uint8Array.from(atob(g.b64), (c) => c.charCodeAt(0))], g.name, { type: 'image/png' })), a = M.getImage(id), W = a.width, H = a.height; x.pages.push({ id: 'g' + i, name: g.name, mediaId: id, width: W, height: H, kind: 'story', faces: [], panels: [{ x: W * 0.05, y: H * 0.05, w: W * 0.9, h: H * 0.5 }, { x: W * 0.05, y: H * 0.57, w: W * 0.9, h: H * 0.38 }] }); }
    const words = 'Tout meurt un jour . Une planète géante apparaît dans le ciel et rien ne sera plus comme avant .'.split(' ').map((w, i) => ({ w, s: i * 0.5, e: i * 0.5 + 0.4 }));
    x.audio = [{ id: 'v', kind: 'voice', name: 'Voix', mediaId: 'none', start: 0, offset: 0, duration: 10, sourceDuration: 10, volume: 1, fadeIn: 0, fadeOut: 0, words }];
    x.shots = [0, 1].map((i) => { const pg = x.pages[i], aim = pg.panels[0]; return { ...S.newShot(x, { pageId: pg.id, rect: { x: 0, y: 0, w: pg.width, h: pg.height } }), duration: i ? 7.5 : 2.5, layout: 'full', stage: { treat: 'push', aim }, path: [{ t: 0, cx: aim.x + aim.w * 0.4, cy: aim.y + aim.h * 0.5, vw: aim.h * 0.5 }, { t: 1, cx: aim.x + aim.w * 0.6, cy: aim.y + aim.h * 0.5, vw: aim.h * 0.5 }] }; });
    S.update(() => x);
  }, imgs.map((g) => ({ name: g.name, b64: g.buffer.toString('base64') })));
  const before = await p.evaluate(() => JSON.stringify(window.__forge.getState().project.shots));

  await p.evaluate(() => import('/src/store.ts').then((s) => s.setUI({ sceneOpen: true })));
  const dlg = p.getByRole('dialog', { name: 'Mise en scène écrite' }); await dlg.waitFor({ timeout: 15000 });
  check(await dlg.getByRole('button', { name: 'Mettre en scène' }).isDisabled(), 'rien d’écrit : rien à appliquer');
  await dlg.locator('textarea').fill('« Une planète géante » : silence, puis révèle lentement, en profondeur, titre « Sakaar », la musique repart d’un coup.\n« licorne violette » : avance.\nBonjour tout le monde.');
  const told = await dlg.getByRole('list', { name: 'Ce que Forge a compris' }).innerText();
  check(/révélation/.test(told) && /relief/.test(told) && /Sakaar/.test(told), 'ce qui est compris s’affiche pendant la frappe');
  check(/Pas compris : Bonjour tout le monde/.test(told), 'ce qui n’est pas compris est dit');
  if (shot) await p.screenshot({ path: shot });
  await dlg.getByRole('button', { name: 'Mettre en scène' }).click();
  await p.getByText('« licorne violette » n’est pas dit dans la voix.').waitFor({ timeout: 5000 }).then(() => check(true, 'un passage absent de la voix est signalé'), () => check(false, 'un passage absent de la voix est signalé'));
  const r = await p.evaluate(() => { const x = window.__forge.getState().project; return { first: JSON.stringify(x.shots[0]), relief: !!x.shots[1].relief, vw: x.shots[1].path.map((k) => k.vw), title: x.fx.find((f) => f.kind === 'hook')?.text, low: Math.min(...x.musicCurve.map((k) => k[1])), text: !!x.scene.text }; });
  check(r.first === JSON.stringify(JSON.parse(before)[0]), 'le plan que le texte ne nomme pas n’a pas bougé');
  check(r.relief && r.vw[1] > r.vw[0] && r.title === 'Sakaar' && r.low < 0.1 && r.text, `caméra qui s’ouvre, relief, titre et silence en place (${JSON.stringify(r.vw.map(Math.round))})`);
  await p.keyboard.press('Control+z');
  check((await p.evaluate(() => JSON.stringify(window.__forge.getState().project.shots))) === before, 'un seul Ctrl+Z remet le montage d’avant');

  const d = await p.evaluate(async () => {
    const S = await import('/src/store.ts'), L = await import('/src/engine/layers.ts'), R = await import('/src/engine/render.ts'), P = await import('/src/engine/relief.ts');
    let x = window.__forge.getState().project; x = { ...x, shots: x.shots.map((s, i) => (i ? s : { ...s, duration: 2.5 })), look: { ...x.look, parallaxFill: 'blur' } };
    x = P.withRelief(x, 2); const s = x.shots[0], r = s.relief.rect, pg = x.pages[0];
    const m = document.createElement('canvas'); m.width = 256; m.height = 256; const g = m.getContext('2d'); g.fillStyle = '#000'; g.fillRect(0, 0, 256, 256); g.fillStyle = '#fff'; g.beginPath(); g.ellipse(128, 150, 45, 90, 0, 0, 7); g.fill();
    await L.storeDepth(`fig1:${pg.mediaId}:${Math.round(r.x)}:${Math.round(r.y)}:${Math.round(r.w)}:${Math.round(r.h)}`, m);
    await L.ensureLayers(x, s);
    const flat = { ...x, shots: x.shots.map((q) => ({ ...q, relief: null })) }, diff = (t) => { const [a, c] = [x, flat].map((q) => { const cv = document.createElement('canvas'); cv.width = 270; cv.height = 480; const z = cv.getContext('2d'); R.createRenderer(270, 480).draw(z, q, t, () => null); return z.getImageData(0, 0, 270, 480).data; }); let n = 0; for (let i = 0; i < a.length; i += 4) if (Math.abs(a[i] - c[i]) + Math.abs(a[i + 1] - c[i + 1]) + Math.abs(a[i + 2] - c[i + 2]) > 60) n++; return n / (a.length / 4); };
    void S; return { has: !!L.layersFor(x, s), start: diff(0), mid: diff(1.2), end: diff(2.1) };
  });
  check(d.has && Math.max(d.start, d.end) > 0.004, `le personnage se détache pendant le mouvement (${JSON.stringify(d)})`);
  check(!errs.length, 'aucune erreur dans la page' + (errs.length ? ' : ' + errs[0] : ''));
  await b.close(); if (fails.length) { console.log(`${fails.length} échec(s)`); process.exit(1); } console.log('Mise en scène écrite : tout est bon');
})().catch((e) => { console.error(e); process.exit(1); });
