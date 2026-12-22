// The analyst of model videos, with its real models: a video whose cuts and tempo are known is analysed in the
// window, then the auto edit follows its rhythm. Also the beats and the mood of a music.
//   node tests/e2e/watch.e2e.cjs [port]
const { chromium } = require('playwright');
const path = require('path');
const { comicPages } = require('./fixtures.cjs');
const port = process.argv[2] || '5199', fails = [], T0 = Date.now();
const CUTS = [1.25, 2.75, 3.75, 4.75, 6.25, 7.25, 8.25, 9.75, 10.75, 11.75, 13.25, 14.25, 15.25, 16.75, 18.25, 19.75, 21.25];
const check = (ok, what) => { console.log(`${ok ? '✓' : '✗'} ${what}  [${((Date.now() - T0) / 1000).toFixed(0)} s]`); if (!ok) fails.push(what); };

(async () => {
  const b = await chromium.launch(); const ctx = await b.newContext({ viewport: { width: 1440, height: 1000 } });
  const imgs = await comicPages(ctx, 3);
  const p = await ctx.newPage(); const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  try {
    await p.goto(`http://localhost:${port}/`); await p.waitForFunction(() => !!window.__forge, null, { timeout: 150000 });
    await p.locator('input[type=file][accept*="pdf"]').setInputFiles(imgs);
    await p.waitForFunction(() => window.__forge.getState().project.shots.length > 1, null, { timeout: 180000 });
    await p.evaluate(async () => (await import('/src/store.ts')).setUI({ watchOpen: true }));
    await p.getByLabel('Vidéo à analyser').setInputFiles(path.join(__dirname, '../fixtures/modele.webm'));
    await p.getByRole('button', { name: 'Suivre ce rythme' }).waitFor({ timeout: 240000 });
    const w = await p.evaluate(async () => (await import('/src/engine/watch.ts')).watched()[0]);
    const near = (t) => w.cuts.find((c) => Math.abs(c.t - t) < 0.2);
    check(w.by === 'transnet' && CUTS.filter(near).length >= 16 && w.cuts.length <= 18, `coupes : ${CUTS.filter(near).length} sur ${CUTS.length} trouvées, ${w.cuts.length - CUTS.filter(near).length} en trop`);
    check(near(10.75)?.soft === true && w.cuts.filter((c) => c.soft).length <= 2, 'le fondu est reconnu, pas les coupes franches');
    check(Math.abs(w.bpm - 120) <= 1 && w.onBeat.share > 0.8, `musique : ${w.bpm} BPM, ${Math.round(w.onBeat?.share * 100)} % des coupes sur le temps`);
    check(/active « Couper sur le beat »/.test(await p.locator('.watch').innerText()), 'le rapport le dit en clair');
    if (process.env.SHOT) await p.screenshot({ path: process.env.SHOT });

    /* ---- the auto edit follows: with a fast then a slow video */
    const mid = async (rhythm) => p.evaluate(async (r) => {
      const s = await import('/src/store.ts'), A = await import('/src/engine/auto.ts'), P = await import('/src/engine/pro.ts'), W = await import('/src/engine/watch.ts');
      const pr = { ...s.getState().project, rhythm: r ?? undefined };
      const out = await A.autoMontage(pr, { style: Object.keys(A.STYLES)[0], length: 'auto', hook: '', redetect: false, beatSync: false, captionStyle: false, subtitles: false });
      return W.rhythmOfProject(P.withProFinish(out.project)).mid;
    }, rhythm);
    const none = await mid(null), fast = await mid({ name: 'f', mid: 1.2, short: 0.8, long: 2, open: 1 }), slow = await mid({ name: 's', mid: 5, short: 3.5, long: 7, open: 5 });
    console.log(`  durée d’un plan : ${fast} s (modèle à 1,2) · ${none} s (sans modèle) · ${slow} s (modèle à 5)`);
    check(Math.abs(fast - 1.2) < 0.6 && Math.abs(slow - 5) < 1.5 && fast < none && none < slow, 'le montage auto suit le rythme du modèle');

    await p.getByRole('button', { name: 'Suivre ce rythme' }).click();
    check(await p.evaluate(() => window.__forge.getState().project.rhythm?.name === 'modele'), 'le rythme choisi est gardé dans le projet');
    await p.evaluate(async () => (await import('/src/store.ts')).undo());
    check(await p.evaluate(() => !window.__forge.getState().project.rhythm), 'Ctrl+Z l’enlève');
    check(!errs.length, `aucune erreur${errs.length ? ' : ' + errs[0] : ''}`);
  } catch (e) { check(false, String(e.message).split('\n')[0]); }
  await b.close();
  console.log(fails.length ? `\n${fails.length} échec(s)` : '\nTout passe'); process.exit(fails.length ? 1 : 0);
})();
