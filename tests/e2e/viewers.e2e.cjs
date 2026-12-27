// What is said to the viewers and the comforts around it: a comment answered on screen, the spoiler sign, the pinned comment, the carousel, the calendar, orders by voice.
//   node tests/e2e/viewers.e2e.cjs [port] [screenshot folder]
const { chromium } = require('playwright');
const { comicPages, toneWav } = require('./fixtures.cjs');
const port = process.argv[2] || '5199', out = process.argv[3];
const fails = []; const T0 = Date.now();
const check = (ok, what) => { console.log(`${ok ? '✓' : '✗'} ${what}  [${((Date.now() - T0) / 1000).toFixed(0)} s]`); if (!ok) fails.push(what); };
const until = async (f, ms = 8000) => { const end = Date.now() + ms; for (;;) { const v = await f(); if (v || Date.now() > end) return v; await new Promise((r) => setTimeout(r, 150)); } };
(async () => {
  const b = await chromium.launch(), ctx = await b.newContext({ viewport: { width: 1440, height: 900 }, permissions: ['clipboard-read', 'clipboard-write'] }), imgs = await comicPages(ctx, 3);
  const p = await ctx.newPage(), errs = []; p.on('pageerror', (e) => errs.push(e.message));
  await p.goto(`http://localhost:${port}/`); await p.waitForFunction(() => !!globalThis.__forgeQueue, null, { timeout: 60000 });
  await p.locator('input[type=file][accept*="pdf"]').setInputFiles(imgs);
  await p.waitForFunction(() => { const pr = window.__forge.getState().project; return pr.shots.length > 2 && globalThis.__forgeQueue.active(pr.id).length === 0; }, null, { timeout: 180000 });
  const run = (id) => p.evaluate(async (x) => { const { commands } = await import('/src/lib/commands.ts'); const c = commands().find((q) => q.id === x); if (!c) throw new Error(`commande absente : ${x}`); void c.run(); }, id), proj = () => p.evaluate(() => window.__forge.getState().project);
  const shot = async (n) => { if (out) { await p.waitForTimeout(250); await p.screenshot({ path: `${out}/${n}.png` }); } };
  await p.evaluate(async () => { const s = await import('/src/store.ts'); s.update((q) => ({ ...q, name: 'Essai des spectateurs', shots: Array.from({ length: 8 }, (_, i) => ({ ...q.shots[i % q.shots.length], id: `e${i}`, duration: 3 })) })); });

  // a voice, so that the comment and the pinned one have something to follow
  await p.evaluate(async (b64) => {
    const s = await import('/src/store.ts'), A = await import('/src/actions.ts');
    await A.importAudioFiles('voice', [new File([Uint8Array.from(atob(b64), (c) => c.charCodeAt(0))], 'voix.wav', { type: 'audio/wav' })]);
    const text = 'Il y a dix ans cinq gardiens venus de partout se sont réunis en secret. Leur refuge est un pays caché au bout de la carte. Et toi tu sauves qui ?', words = text.split(' ').map((w, i) => ({ w, s: +(0.2 + i * 0.4).toFixed(2), e: +(0.5 + i * 0.4).toFixed(2) }));
    s.update((q) => ({ ...q, audio: q.audio.map((c) => ({ ...c, words })), subtitles: [{ s: 0.2, e: 12, text, words }] }));
  }, toneWav(14).buffer.toString('base64'));
  await run('reply'); const ask = p.locator('.ask-modal'); await ask.waitFor(); check(await ask.locator('textarea').evaluate((e) => e === document.activeElement), 'la question se pose dans Forge, prête à écrire'); await shot('commentaire');
  await ask.locator('textarea').fill('Et si le héros avait refusé ?'); await ask.locator('.ask-also input').fill('un_abonne'); await ask.locator('.btn.primary').click();
  check(!!(await until(async () => (await proj()).reply?.text === 'Et si le héros avait refusé ?')) && !(await ask.count()), 'le commentaire est dans la vidéo, la fenêtre se ferme');
  await shot('commentaire-ecran');
  await run('reply'); await ask.waitFor(); check(await ask.locator('textarea').inputValue() === 'Et si le héros avait refusé ?', 'il se relit et se corrige'); await p.keyboard.press('Escape'); check(!!(await until(async () => !(await ask.count()))) && !!(await proj()).reply, 'Échap ne change rien');
  await p.evaluate(async () => { const s = await import('/src/store.ts'); s.setUI({ playhead: 13 }); }); await run('spoiler'); check(!!(await until(async () => (await proj()).spoiler?.from)), 'l’avertissement spoiler se pose où est la tête de lecture'); await shot('spoiler');
  await run('spoiler'); check(!!(await until(async () => !(await proj()).spoiler)), 'et s’enlève par la même commande');

  await run('calendar'); const cal = p.locator('.cal-modal'); await cal.waitFor(); const today = cal.locator('.cal-day.today'); await today.click(); await cal.getByPlaceholder('Idée de vidéo').fill('Une idée d’essai'); await cal.getByRole('button', { name: 'Ajouter', exact: true }).click();
  check(await today.getByText('Une idée d’essai').isVisible(), 'une idée se pose sur un jour du calendrier'); await cal.getByRole('button', { name: 'Placer mes projets' }).click(); check(!!(await until(async () => (await cal.locator('.cal-item').count()) >= 2 || (await cal.getByRole('button', { name: 'Mois suivant' }).click(), (await cal.locator('.cal-item').count()) >= 1))), 'le projet ouvert prend un jour libre'); await shot('calendrier');
  await p.keyboard.press('Escape'); check(!!(await until(async () => !(await cal.count()))), 'Échap ferme le calendrier'); check(await p.evaluate(() => JSON.parse(localStorage.getItem('forge.calendar')).length >= 2), 'il est gardé');

  // orders by voice, once heard (the words are given: CI never downloads the speech model)
  const say = (t) => p.evaluate(async (x) => { const [{ orderOf }, { obey }] = await Promise.all([import('/src/engine/spoken.ts'), import('/src/lib/voiceOrders.ts')]), o = orderOf(x); return o ? obey(o) : null; }, t), pics = async () => (await proj()).shots.map((x) => `${x.pageId}|${x.rect.x}|${x.duration}`);
  await p.evaluate(async () => { const s = await import('/src/store.ts'); s.update((q) => ({ ...q, shots: q.shots.map((x, i) => (i === 1 ? { ...x, match: { sentence: 'Essai', conf: 0.6, alts: [], source: 'local', altPanels: [{ pageId: q.shots[4].pageId, rect: { ...q.shots[4].rect }, why: 'essai' }] } } : x)) })); s.setUI({ playhead: 4 }); });
  const a0 = await pics(); await say('Change cette case.'); const a1 = await pics(); check(a1[1] !== a0[1] && a1.filter((x, i) => x !== a0[i]).length === 1, '« change cette case » ne change que la case à l’écran'); await say('Annule'); check(JSON.stringify(await pics()) === JSON.stringify(a0), '« annule » la remet');
  await say('Plus longtemps'); const a2 = (await proj()).shots; check(Math.abs(a2[1].duration - 3.4) < 0.01 && Math.abs(a2[2].duration - 2.6) < 0.01, '« plus longtemps » prend sur la case d’après, la voix ne bouge pas'); await say('Annule'); await say('La case suivante'); check(await p.evaluate(() => Math.abs(window.__forge.getState().ui.playhead - 6) < 0.1), '« la case suivante » y va'); check((await say('Il pleut encore dehors ce matin')) === null, 'une phrase dite dans la pièce ne fait rien');

  await run('publish-ready'); const pub = p.locator('.publish-modal'); await pub.waitFor(); check(!!(await until(async () => (await pub.locator('.pub-pin').count()) === 1)), 'un commentaire à épingler est proposé'); await shot('publication');
  const [file] = await Promise.all([p.waitForEvent('download', { timeout: 40000 }), pub.getByRole('button', { name: 'Créer le carrousel' }).click()]), path = await file.path(), bytes = require('fs').readFileSync(path);
  check(/\.zip$/.test(file.suggestedFilename()) && bytes.length > 50_000 && bytes.includes('tiktok') && bytes.includes('.jpg'), `le carrousel est un dossier de photos (${(bytes.length / 1024).toFixed(0)} Ko)`); check((await pub.locator('.pub-slides img').count()) >= 3, 'ses photos se voient avant de publier'); await pub.locator('.pub-slides').scrollIntoViewIfNeeded(); await shot('carrousel');
  await p.keyboard.press('Escape');
  check(!errs.length, `aucune erreur dans la page ${errs.join(' | ')}`);
  await b.close(); console.log(fails.length ? `✗ ${fails.length} échec(s)` : 'tout est bon'); process.exit(fails.length ? 1 : 0);
})().catch((e) => { console.log('✗', e.message); process.exit(1); });
