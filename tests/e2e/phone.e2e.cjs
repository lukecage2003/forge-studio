// « Voir sur mon téléphone », end to end: the code, a phone in another browser, the film sent directly, a new version, the errors.
//   node tests/e2e/phone.e2e.cjs [port] [screenshot folder]
const { chromium, devices } = require('playwright');
const { comicPages } = require('./fixtures.cjs');
const { relay } = require('./relay.cjs');
const port = process.argv[2] || '5199', out = process.argv[3];
const fails = []; const T0 = Date.now();
const check = (ok, what) => { console.log(`${ok ? '✓' : '✗'} ${what}  [${((Date.now() - T0) / 1000).toFixed(0)} s]`); if (!ok) fails.push(what); };
const until = async (f, ms) => { const end = Date.now() + ms; for (;;) { const v = await f(); if (v || Date.now() > end) return v; await new Promise((r) => setTimeout(r, 200)); } };

(async () => {
  const r = await relay();
  const pc = await chromium.launch(), mobile = await chromium.launch();
  const ctx = await pc.newContext({ viewport: { width: 1440, height: 900 } });
  const imgs = await comicPages(ctx, 2);
  const p = await ctx.newPage(); const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  await p.goto(`http://localhost:${port}/?relais=${r.port}`); await p.waitForFunction(() => !!globalThis.__forgeQueue, null, { timeout: 60000 });
  await p.getByRole('button', { name: 'Fichier', exact: true }).click();
  check(!(await p.getByRole('menuitem', { name: 'Voir sur mon téléphone' }).count()), 'rien à montrer : le menu ne le propose pas');
  await p.keyboard.press('Escape');
  await p.locator('input[type=file][accept*="pdf"]').setInputFiles(imgs);
  await p.waitForFunction(() => { const pr = window.__forge.getState().project; return pr.shots.length > 1 && globalThis.__forgeQueue.active(pr.id).length === 0; }, null, { timeout: 180000 });
  // three short shots: the film is made in a few seconds
  await p.evaluate(async () => { const s = await import('/src/store.ts'); s.update((q) => ({ ...q, name: 'Essai du téléphone', watermark: 'ma_chaine', shots: q.shots.slice(0, 3).map((x) => ({ ...x, duration: 1 })) })); });

  await p.getByRole('button', { name: 'Fichier', exact: true }).click(); await p.getByRole('menuitem', { name: 'Voir sur mon téléphone' }).click();
  const box = p.locator('.phone-modal'); await box.locator('svg[role=img]').waitFor({ timeout: 20000 });
  const { address } = await p.evaluate(async () => (await import('/src/lib/phone.ts')).phoneState());
  check(/\/tel\.html#[\w-]{16}\.[\w-]{32}\.\d+$/.test(address), 'le code mène à la page du téléphone, avec un lieu et une clé tirés au hasard');
  // the code is read back as a camera would: the picture on screen, decoded
  const read = await p.evaluate(async () => { if (!('BarcodeDetector' in window)) return null; const s = document.querySelector('.phone-code svg'), i = new Image(); i.src = 'data:image/svg+xml,' + encodeURIComponent(new XMLSerializer().serializeToString(s).replace('<svg', '<svg width="520" height="520"')); await i.decode(); const c = new OffscreenCanvas(520, 520); c.getContext('2d').drawImage(i, 0, 0); return (await new BarcodeDetector({ formats: ['qr_code'] }).detect(c)).map((x) => x.rawValue)[0] ?? ''; }).catch(() => null);
  if (read != null) check(read === address, 'le code affiché se relit');
  if (out) await box.screenshot({ path: `${out}/tel-code.png` });

  const phone = await mobile.newContext({ ...devices['iPhone 15'] }), t = await phone.newPage(); t.on('pageerror', (e) => errs.push(`téléphone : ${e.message}`));
  await t.goto(address);
  if (out) { await until(() => t.locator('.card').textContent().then((x) => /prépare|arrive|Relié/.test(x)), 20000); await t.screenshot({ path: `${out}/tel-attente.png` }); }
  const got = () => t.evaluate(() => { const v = document.querySelector('video'); return v.src && v.readyState >= 2 ? { w: v.videoWidth, h: v.videoHeight, d: v.duration, src: v.src } : null; });
  const film = await until(got, 90000);
  check(film && film.w === 720 && film.h === 1280 && Math.abs(film.d - 3) < 0.2, `la vidéo est arrivée sur le téléphone (${film ? `${film.w}×${film.h}, ${film.d.toFixed(1)} s` : 'rien'})`);
  check(!!(await until(() => box.getByText('La vidéo est sur ton téléphone').count(), 10000)), 'Forge le dit');
  await t.locator('.stage').tap(); if (await t.evaluate(() => document.querySelector('video').paused)) await t.locator('.stage').tap();
  const a = await t.evaluate(() => document.querySelector('video').currentTime); await t.waitForTimeout(600);
  check(await t.evaluate((x) => !document.querySelector('video').paused && document.querySelector('video').currentTime !== x, a), 'un toucher la lance');
  check(await t.getByText('@ma_chaine').isVisible(), 'les textes de l’application sont posés dessus, avec le nom de la chaîne');
  if (out) await t.screenshot({ path: `${out}/tel-tiktok.png` });
  // a moment to come back to, noted on the phone, found in the project, without sending the film again
  await t.locator('.stage').tap(); await t.getByRole('button', { name: 'À revoir ici' }).tap();
  check(await until(() => p.evaluate(() => (window.__forge.getState().project.marks ?? []).length === 1), 8000) && !!(await until(() => box.getByText('Un moment noté').count(), 4000)), 'un moment noté sur le téléphone arrive dans Forge');
  await t.waitForTimeout(1200); check((await got()).src === film.src && !(await t.locator('.card').isVisible()), 'le noter ne refait pas la vidéo');
  await t.locator('.stage').tap(); await t.getByRole('button', { name: 'Shorts' }).tap(); if (out) await t.screenshot({ path: `${out}/tel-shorts.png` });
  await t.getByRole('button', { name: 'Rien' }).tap(); check(!(await t.locator('.over').isVisible()), 'on peut les enlever');

  // closed, changed, opened again: the same phone gets the new version, nothing to scan
  await p.keyboard.press('Escape'); await box.waitFor({ state: 'detached' });
  await p.evaluate(async () => { const s = await import('/src/store.ts'); s.update((q) => ({ ...q, shots: q.shots.slice(0, 2) })); });
  await p.getByRole('button', { name: 'Fichier', exact: true }).click(); await p.getByRole('menuitem', { name: 'Voir sur mon téléphone' }).click();
  check(await p.locator('.tl-mark').count() === 1, 'son repère est sur la timeline');
  const next = await until(async () => { const v = await got(); return v && v.src !== film.src ? v : null; }, 90000);
  check(next && Math.abs(next.d - 2) < 0.2, 'après une retouche, la nouvelle version arrive toute seule sur le même téléphone');

  const key = address.split('.').at(-2), all = r.seen.join('\n');
  check(r.seen.length > 0 && !all.includes(key) && !all.includes('Essai du') && !all.includes('ma_chaine') && all.length < 400_000, `le relais n’a vu ni la vidéo, ni son nom, ni la clé (${(all.length / 1024).toFixed(0)} Ko en tout)`);
  const bad = await phone.newPage(); await bad.goto(`http://localhost:${port}/tel.html#abc`);
  check(await bad.getByText('Ce lien n’est pas complet').isVisible(), 'un lien abîmé est expliqué');
  check(!errs.length, `aucune erreur dans les pages ${errs.join(' | ')}`);
  await pc.close(); await mobile.close(); r.close();
  console.log(fails.length ? `✗ ${fails.length} échec(s)` : 'tout est bon'); process.exit(fails.length ? 1 : 0);
})().catch((e) => { console.log('✗', e.message); process.exit(1); });
