// The workshop, end to end: typo-tolerant palette with recent commands, the shortcut card, a pasted page, two tabs on
// the same project, a real export with the file checked picture by picture, the tab title and the time left.
//   node tests/e2e/atelier.e2e.cjs [port]
const { chromium } = require('playwright');
const { comicPages } = require('./fixtures.cjs');
const port = process.argv[2] || '5199';
const fails = []; const T0 = Date.now();
const check = (ok, what) => { console.log(`${ok ? '✓' : '✗'} ${what}  [${((Date.now() - T0) / 1000).toFixed(0)} s]`); if (!ok) fails.push(what); };

(async () => {
  const b = await chromium.launch(), ctx = await b.newContext(), errs = [];
  const imgs = await comicPages(ctx, 3);
  const open = async () => { const p = await ctx.newPage(); p.on('pageerror', (e) => errs.push(e.message)); await p.goto(`http://localhost:${port}/`); await p.waitForFunction(() => !!globalThis.__forgeQueue, null, { timeout: 60000 }); return p; };
  const p = await open();
  const pages = () => p.evaluate(() => window.__forge.getState().project.pages.length);

  // Ctrl+V: a picture copied elsewhere becomes a page
  const src = imgs[0].buffer.toString('base64');
  await p.evaluate((b64) => {
    const bytes = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0)), d = new DataTransfer();
    d.items.add(new File([bytes], 'image.png', { type: 'image/png' }));
    document.body.dispatchEvent(new ClipboardEvent('paste', { clipboardData: d, bubbles: true, cancelable: true }));
  }, src);
  await p.waitForFunction(() => window.__forge.getState().project.pages.length === 1, null, { timeout: 60000 }).catch(() => {});
  check(await pages() === 1, 'une image collée devient une planche');
  await p.locator('input[type=file][accept*="pdf"]').first().setInputFiles(imgs.slice(1));
  await p.waitForFunction(() => { const q = globalThis.__forgeQueue, pr = window.__forge.getState().project; return pr.pages.length === 3 && pr.shots.length > 0 && q.active(pr.id).length === 0; }, null, { timeout: 180000 });

  // palette: a typo, then the last command first
  await p.keyboard.press('Control+k');
  await p.locator('.palette-search input').fill('racourcis clavié');
  check(/Raccourcis clavier/.test(await p.locator('.palette-list li').first().innerText()), 'la palette comprend « racourcis clavié »');
  await p.keyboard.press('Enter');
  const card = p.getByRole('dialog', { name: 'Raccourcis clavier' });
  await card.waitFor({ timeout: 5000 });
  check((await card.locator('kbd').count()) > 15, 'la fiche des raccourcis s’ouvre');
  await p.keyboard.press('Escape'); await card.waitFor({ state: 'hidden', timeout: 5000 });
  await p.keyboard.press('Control+k');
  check(/Raccourcis clavier/.test(await p.locator('.palette-list li').first().innerText()), 'la dernière commande utilisée passe en tête');
  await p.keyboard.press('Escape');
  await p.keyboard.type('?'); await card.waitFor({ timeout: 5000 }).catch(() => {});
  check(await card.isVisible(), 'la touche ? ouvre la fiche'); await p.keyboard.press('Escape');

  // the contact sheet, from the palette with a typing mistake
  await p.keyboard.press('Control+k'); await p.keyboard.type('planche contcat');
  const [sheet] = await Promise.all([p.waitForEvent('download', { timeout: 60000 }), p.keyboard.press('Enter')]);
  const pdf = require('node:fs').readFileSync(await sheet.path());
  check(pdf.subarray(0, 8).toString() === '%PDF-1.4' && /\/Count [1-9]/.test(pdf.toString('latin1')) && pdf.length > 20000, `la planche contact sort en PDF (${Math.round(pdf.length / 1000)} Ko)`);

  // two tabs: both say it, the chosen one goes on, the other stops writing
  const p2 = await open();
  const ask = (x) => x.getByRole('button', { name: 'Continuer ici' });
  await ask(p2).waitFor({ timeout: 20000 }); await ask(p).waitFor({ timeout: 5000 });
  check(true, 'les deux onglets préviennent');
  await p.evaluate(() => import('/src/store.ts').then((s) => s.update((x) => ({ ...x, name: 'Travail du premier onglet' }))));
  await ask(p2).click();
  await p.getByText('Tu continues dans l’autre onglet').waitFor({ timeout: 20000 });
  await p2.waitForFunction(() => window.__forge?.getState().project.name === 'Travail du premier onglet', null, { timeout: 60000 }).catch(() => {});
  check(await p2.evaluate(() => window.__forge.getState().project.name) === 'Travail du premier onglet', 'le dernier travail est relu dans l’onglet choisi');
  await p2.waitForTimeout(800);
  check(!(await ask(p2).isVisible()), 'et il n’est pas redemandé lequel continue');
  await p2.close();
  await p.getByRole('button', { name: 'Reprendre ici' }).click();
  await p.waitForFunction(() => !!globalThis.__forgeQueue && !document.querySelector('.stale-back'), null, { timeout: 60000 });
  check(await pages() === 3, 'le premier onglet reprend la main avec tout son travail');

  // the tab that has the last work is busy for six seconds: the other one waits for it, never goes on with an older copy
  const p3 = await open();
  await ask(p3).waitFor({ timeout: 20000 });
  await p.evaluate(() => import('/src/store.ts').then((s) => { s.update((x) => ({ ...x, name: 'Dernier mot du premier onglet' })); setTimeout(() => { const t = Date.now(); while (Date.now() - t < 6000); }, 30); }));
  await p3.waitForTimeout(150);
  await ask(p3).click();
  await p3.waitForFunction(() => window.__forge?.getState().project.name === 'Dernier mot du premier onglet', null, { timeout: 60000 }).catch(() => {});
  check(await p3.evaluate(() => window.__forge.getState().project.name) === 'Dernier mot du premier onglet', 'un onglet occupé : son dernier travail est attendu, puis relu');
  await p3.close();
  await p.getByRole('button', { name: 'Reprendre ici' }).click();
  await p.waitForFunction(() => !!globalThis.__forgeQueue && !document.querySelector('.stale-back'), null, { timeout: 60000 });

  // a short export: the file is read back
  await p.evaluate(() => import('/src/store.ts').then((s) => { s.update((x) => ({ ...x, shots: x.shots.slice(0, 3).map((k) => ({ ...k, duration: 2.5 })) })); s.setUI({ exportOpen: true }); }));
  await p.getByRole('button', { name: 'Exporter en MP4' }).waitFor(); await p.waitForTimeout(500);
  const stray = await p.evaluate(() => { const w = document.createTreeWalker(document.querySelector('.export-modal'), NodeFilter.SHOW_TEXT), out = []; while (w.nextNode()) if (/^(0|NaN|undefined|null)$/.test(w.currentNode.nodeValue.trim())) out.push(w.currentNode.parentElement.className); return out; });
  check(stray.length === 0, `aucun « 0 » perdu dans la fenêtre d’export (${stray.join(', ')})`);
  await p.getByRole('button', { name: 'Exporter en MP4' }).click();
  const seen = { title: false, left: '' }, t1 = Date.now();
  while (Date.now() - t1 < 240000) {
    const s = await p.evaluate(() => ({ title: document.title, label: document.querySelector('.progress-label')?.textContent ?? '', done: !!document.querySelector('.result video'), err: document.querySelector('.export-modal .error-box')?.textContent }));
    if (/^\d+ % · /.test(s.title)) seen.title = true;
    if (/encore|presque/.test(s.label)) seen.left = s.label;
    if (s.done || (s.err && !s.label)) break;
    await p.waitForTimeout(250);
  }
  check(seen.title, 'l’onglet indique où en est l’export');
  check(!!seen.left, `le temps restant est annoncé (${seen.left})`);
  const rep = await p.evaluate(() => globalThis.__forgeQueue.tasks.filter((t) => t.kind === 'render').at(-1)?.result?.report);
  check(!!rep?.picture && rep.picture.like > 0.95 && rep.picture.worst > 0.9, `l’image du fichier est celle du montage (${JSON.stringify(rep?.picture)})`);
  const said = await p.locator('.export-modal .result').innerText();
  check(/Fichier relu|\./.test(said) && (/Fichier relu/.test(said) || !!rep?.black.length || !!rep?.lufs || !rep?.audioCodec), 'le verdict du fichier est affiché');
  check(!/^\d+ % · /.test(await p.title()), 'le titre de l’onglet revient');
  // where the time went: every second of the export in one step, told in the window and kept for « Copier la mesure de mon PC »
  const spent = await p.evaluate(async () => { const t = globalThis.__forgeQueue.tasks.filter((x) => x.kind === 'render').at(-1), M = await import('/src/engine/exportTimes.ts'), x = t?.result?.times; return { all: x ? M.totalOf(x) : 0, ms: t?.ms ?? 0, frames: x?.frames, s: x?.s, kept: M.lastExports().length }; });
  check(spent.all > 0 && spent.all <= spent.ms / 1000 + 0.5 && spent.all > (spent.ms / 1000) * 0.6 && spent.frames > 100 && spent.kept === 1, `le temps de l’export est mesuré (${spent.all.toFixed(1)} s comptées sur ${(spent.ms / 1000).toFixed(1)}, ${spent.frames} images, ${JSON.stringify(spent.s)})`);
  const line = said.split('\n').find((l) => /^Temps : /.test(l)) ?? '';
  check(/(dessin des images|encodage) \d+ %/.test(line) && spent.s.draw > spent.all * 0.02 && /encodeur (de la carte graphique|du processeur)/.test(line), `et raconté dans la fenêtre (${line})`);
  check(errs.length === 0, `aucune erreur de page (${errs.slice(0, 2).join(' | ')})`);
  await b.close();
  console.log(fails.length ? `\n${fails.length} échec(s)` : '\nTout est bon'); process.exit(fails.length ? 1 : 0);
})().catch((e) => { console.error('✗', e.message); process.exit(1); });
