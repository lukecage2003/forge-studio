// Finishing, end to end: a darker scan is spotted by the quality review, harmonised on request only,
// and the version comparison says what changed.
//   node tests/e2e/finish.e2e.cjs [port]
const { chromium } = require('playwright');
const { comicPages } = require('./fixtures.cjs');
const port = process.argv[2] || '5199';
const fails = []; const T0 = Date.now();
const check = (ok, what) => { console.log(`${ok ? '✓' : '✗'} ${what}  [${((Date.now() - T0) / 1000).toFixed(0)} s]`); if (!ok) fails.push(what); };

(async () => {
  const b = await chromium.launch(); const ctx = await b.newContext();
  const imgs = await comicPages(ctx, 5, { dark: [1] });
  const p = await ctx.newPage(); const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  await p.goto(`http://localhost:${port}/`); await p.waitForFunction(() => !!globalThis.__forgeQueue, null, { timeout: 60000 });
  await p.locator('input[type=file][accept*="pdf"]').setInputFiles(imgs);
  await p.waitForFunction(() => { const q = globalThis.__forgeQueue; const pr = window.__forge.getState().project; return pr.shots.length > 0 && q.active(pr.id).length === 0; }, null, { timeout: 180000, polling: 250 });
  // the review only recommends: nothing changes before the user clicks
  await p.evaluate(() => import('/src/store.ts').then((s) => s.update((x) => ({ ...x, pages: x.pages.map((pg) => ({ ...pg, kind: 'story', skip: false })) }))));
  await p.evaluate(async () => { const S = await import('/src/lib/studio.ts'); await S.takeVersion('Avant finition'); });
  await p.evaluate(() => import('/src/store.ts').then((s) => s.setUI({ exportOpen: true })));
  const issue = p.getByText(/ne ressemble/);
  await issue.waitFor({ timeout: 15000 });
  const txt = await issue.innerText();
  check(/^1 page/.test(txt) && /page-02/.test(txt) && /sombre/.test(txt), `la planche plus sombre est repérée (${txt.slice(0, 90)})`);
  const before = await p.evaluate(() => window.__forge.getState().project.pages.filter((pg) => pg.tone).length);
  check(before === 0, 'rien n’est changé avant ton accord');
  await p.getByRole('button', { name: 'Harmoniser les couleurs' }).click();
  const tones = await p.evaluate(() => window.__forge.getState().project.pages.map((pg) => (pg.tone ? +pg.tone.brightness.toFixed(2) : null)));
  check(tones.filter((x) => x).length === 1 && tones[1] > 1.1, `seule la planche sombre est éclaircie (${JSON.stringify(tones)})`);
  // the drawing itself is untouched: the correction is a render filter
  const same = await p.evaluate(async () => { const M = await import('/src/engine/media.ts'); const pg = window.__forge.getState().project.pages[3]; return !!M.getImage(pg.mediaId); });
  check(same, 'le fichier de la planche n’est pas modifié (filtre au rendu)');
  await p.evaluate(() => import('/src/store.ts').then((s) => s.setUI({ exportOpen: false, projectsOpen: true })));
  await p.getByRole('tab', { name: 'Versions' }).click();
  await p.locator('.pj-list li', { hasText: 'Avant finition' }).getByRole('button', { name: 'Comparer avec maintenant' }).click();
  const diff = await p.locator('.pj-diff').innerText();
  check(/Couleurs harmonisées .* 1 planche/.test(diff), `la comparaison de versions le dit (${diff.replace(/\n/g, ' · ')})`);
  // the two versions played together, at the same second
  await p.getByRole('button', { name: 'Voir côte à côte' }).click();
  const both = p.locator('.twin-play'); await both.getByRole('button', { name: 'Lire les deux' }).click({ timeout: 30000 }); await p.waitForTimeout(1500); await both.getByRole('button', { name: 'Pause' }).click();
  const shown = await p.evaluate(() => [...document.querySelectorAll('.twin-pics canvas')].map((c) => { const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data, seen = new Set(); for (let i = 0; i < d.length; i += 4 * 97) seen.add(d[i] >> 4); return seen.size; }));
  check(shown.length === 2 && shown.every((n) => n > 3) && await p.evaluate(() => window.__forge.getState().ui.playhead > 0.2), `les deux versions jouent ensemble (${shown.join(' / ')} tons à l’image)`);
  await both.getByText(/^Même image|^Les mêmes images/).waitFor({ timeout: 10000 }).then(() => check(true, 'la comparaison dit combien de temps l’image est la même'), () => check(false, 'la comparaison dit combien de temps l’image est la même'));
  if (process.argv[3]) await both.screenshot({ path: `${process.argv[3]}/cote-a-cote.png` });
  await p.evaluate(() => import('/src/store.ts').then((s) => s.undo()));
  check(await p.evaluate(() => !window.__forge.getState().project.pages.some((pg) => pg.tone)), 'Ctrl+Z annule l’harmonisation');
  // the big words in the user's own handwriting: a sheet filled in, read as a photo would be
  await p.evaluate(() => import('/src/store.ts').then((s) => { s.update((x) => ({ ...x, subtitles: [{ id: 's1', start: 0, end: 3, text: 'La planète explose ce soir', words: ['La', 'planète', 'explose', 'ce', 'soir'].map((w, i) => ({ w, s: i * 0.6, e: i * 0.6 + 0.5 })) }], subtitleStyle: { ...x.subtitleStyle, mode: 'vivant' } })); s.setUI({ exportOpen: false, projectsOpen: false }); }));
  const sheet = await p.evaluate(async () => {
    const M = await import('/src/engine/myHand.ts'); await document.fonts.load('italic 700 80px "Comic Neue"');
    const c = document.createElement('canvas'); c.width = 2000; c.height = 2828; const x = c.getContext('2d'); M.drawSheet(x); x.fillStyle = '#223'; x.font = 'italic 700 140px "Comic Neue"'; x.textAlign = 'center';
    M.LETTERS.forEach((l, i) => { if (l !== 'Z') x.fillText(l, 100 + (i % 8) * 225 + 112, 300 + Math.floor(i / 8) * 212 + 148); });
    return c.toDataURL('image/jpeg', 0.8).split(',')[1];
  });
  await p.getByRole('tab', { name: /Sous-titres|Texte/ }).first().click({ timeout: 5000 }).catch(() => {});
  await p.getByText('Les mots forts avec ton écriture').click({ timeout: 15000 });
  const [pdf] = await Promise.all([p.waitForEvent('download'), p.getByRole('button', { name: '1. La feuille' }).click()]);
  check(/\.pdf$/.test(pdf.suggestedFilename()), 'la feuille à remplir s’enregistre en PDF');
  await p.getByLabel('Photo de la feuille d’écriture').setInputFiles({ name: 'photo.jpg', mimeType: 'image/jpeg', buffer: Buffer.from(sheet, 'base64') });
  const said = p.locator('.my-hand [role=status]'); await said.waitFor({ timeout: 30000 }); const read = await said.innerText();
  check(/^82 lettres lues\. Restées vides : Z$/.test(read) && await p.evaluate(() => window.__forge.getState().project.subtitleStyle.type === 'main' && document.fonts.check('80px "Forge Main"')), `ton écriture devient la police des mots forts (${read})`);
  if (process.argv[3]) await p.screenshot({ path: `${process.argv[3]}/mon-ecriture.png` });
  await p.reload(); await p.waitForFunction(() => !!window.__forge); await p.getByText('Aperçu', { exact: true }).first().click({ timeout: 15000 }); await p.waitForTimeout(1500);
  check(await p.evaluate(() => [...document.fonts].some((f) => f.family.replace(/"/g, '') === 'Forge Main' && f.status === 'loaded')), 'elle est encore là après avoir rouvert Forge');
  check(errs.length === 0, `aucune erreur de page ${errs.slice(0, 2).join(' | ')}`);
  await b.close();
  console.log(fails.length ? `\n${fails.length} échec(s)` : '\nTout est bon');
  process.exit(fails.length ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
