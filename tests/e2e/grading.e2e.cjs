// Colour of the whole picture and reading time: sliders, .cube file, GPU = processor, subtitles untouched, file kept.
//   node tests/e2e/grading.e2e.cjs [port] [screenshot folder]
const { chromium } = require('playwright');
const { comicPages } = require('./fixtures.cjs');
const port = process.argv[2] || '5199', out = process.argv[3];
const fails = []; const check = (ok, what) => { console.log(`${ok ? '✓' : '✗'} ${what}`); if (!ok) fails.push(what); };
// a LUT that swaps red and blue: impossible to miss
const cube = () => { const l = ['TITLE "Rouge et bleu"', 'LUT_3D_SIZE 9']; for (let b = 0; b < 9; b++) for (let g = 0; g < 9; g++) for (let r = 0; r < 9; r++) l.push(`${b / 8} ${g / 8} ${r / 8}`); return Buffer.from(l.join('\n')); };

(async () => {
  const b = await chromium.launch(); const ctx = await b.newContext({ viewport: { width: 1500, height: 1000 } });
  const imgs = await comicPages(ctx, 2);
  const p = await ctx.newPage(); const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  const look = () => p.evaluate(() => window.__forge.getState().project.look.color ?? null);
  await p.goto(`http://localhost:${port}/`); await p.waitForFunction(() => !!globalThis.__forgeQueue, null, { timeout: 60000 });
  await p.locator('input[type=file][accept*="pdf"]').setInputFiles(imgs);
  await p.waitForFunction(() => { const q = globalThis.__forgeQueue, pr = window.__forge.getState().project; return pr.shots.length > 1 && q.active(pr.id).length === 0; }, null, { timeout: 180000, polling: 250 });

  /* the panel */
  await p.evaluate(async () => { const { setUI } = await import('/src/store.ts'); setUI({ selection: null }); });
  const image = p.locator('.insp-fold, .insp-section', { hasText: 'Image' }).first(); await image.waitFor({ timeout: 10000 });
  if (!(await p.getByText('Exposition', { exact: true }).isVisible().catch(() => false))) await p.getByRole('button', { name: /^Image/ }).first().click().catch(() => image.click());
  await p.getByText('Exposition', { exact: true }).waitFor({ timeout: 5000 });
  const slide = async (name, n, key) => { const s = p.locator('.slider', { hasText: name }).locator('input[type=range]').first(); await s.focus(); for (let i = 0; i < n; i++) await p.keyboard.press(key); };
  await slide('Température', 6, 'ArrowRight'); check(Math.abs((await look()).temp - 0.3) < 1e-6, 'la température se règle au clavier');
  await p.locator('input[accept=".cube"]').setInputFiles({ name: 'mauvais.cube', mimeType: 'text/plain', buffer: Buffer.from('bonjour') });
  await p.locator('[role=alert]', { hasText: 'LUT' }).waitFor({ timeout: 5000 }); check(!(await look()).lut, 'un mauvais fichier est refusé avec une phrase claire');
  await p.locator('input[accept=".cube"]').setInputFiles({ name: 'essai.cube', mimeType: 'text/plain', buffer: cube() });
  await p.getByText('LUT « Rouge et bleu »').waitFor({ timeout: 5000 }); check((await look()).lut.size === 9, 'une LUT .cube est lue et gardée dans le projet');
  if (out) await p.screenshot({ path: `${out}/couleur.png` });
  await p.getByRole('button', { name: 'Remettre à zéro' }).click(); check((await look()) === null, 'remise à zéro');
  await p.keyboard.press('Control+z'); await p.waitForTimeout(150); check(!!(await look())?.lut, 'Ctrl+Z la fait revenir');

  /* the picture */
  const r = await p.evaluate(async () => {
    const R = await import('/src/engine/render.ts'), G = await import('/src/engine/gl/index.ts'), V = await import('/src/engine/validate.ts').catch(() => null);
    const base = window.__forge.getState().project, color = { ...base.look.color, temp: 0 }, W = 270, H = 480;
    const draw = (pr, t = 0.5) => { const c = document.createElement('canvas'); c.width = W; c.height = H; const x = c.getContext('2d'); R.createRenderer(W, H).draw(x, pr, t); return x.getImageData(0, 0, W, H).data; };
    const clean = { ...base, subtitles: [], fx: [], look: { ...base.look, grain: 0, vignette: 0, color: undefined } }, lut = { ...clean, look: { ...clean.look, color } };
    const a = draw(clean), cpu = draw(lut), again = draw(lut); G.forceGlPasses(true); const gpu = draw(lut); G.forceGlPasses(false);
    let swap = 0, gap = 0, same = true; for (let i = 0; i < a.length; i += 4) { swap = Math.max(swap, Math.abs(a[i] - cpu[i + 2]), Math.abs(a[i + 1] - cpu[i + 1]), Math.abs(a[i + 2] - cpu[i])); for (let k = 0; k < 3; k++) { gap = Math.max(gap, Math.abs(cpu[i + k] - gpu[i + k])); if (cpu[i + k] !== again[i + k]) same = false; } }
    const c = document.createElement('canvas'); c.width = 1080; c.height = 1920; const x = c.getContext('2d'), rd = R.createRenderer(1080, 1920); rd.draw(x, clean, 0.5); const time = (pr) => { const t0 = performance.now(); for (let i = 0; i < 5; i++) { rd.draw(x, pr, 0.5); x.getImageData(0, 0, 1, 1); } return (performance.now() - t0) / 5; };
    return { swap, gap, same, plain: time(clean), graded: time(lut), v: !!V };
  });
  check(r.swap <= 2, `la LUT change les couleurs comme elle le dit (écart ${r.swap}/255)`);
  check(r.gap <= 2, `carte graphique et processeur donnent la même image (écart ${r.gap}/255)`); check(r.same, 'une image redessinée est identique');
  console.log(`  1080×1920 sans carte graphique : ${r.plain.toFixed(0)} ms sans réglage, ${r.graded.toFixed(0)} ms avec`);

  /* reading time */
  const id = await p.evaluate(async () => { const O = await import('/src/engine/paddleOcr.ts'), { setUI, patchShot } = await import('/src/store.ts'); const pr = window.__forge.getState().project, s = pr.shots.find((q) => q.pageId), pg = pr.pages.find((q) => q.id === s.pageId); O.rememberLines(pg.mediaId, [{ text: 'UN DEUX TROIS QUATRE CINQ SIX SEPT HUIT', conf: 1, x: s.rect.x + s.rect.w / 2 - 5, y: s.rect.y + s.rect.h / 2 - 5, w: 10, h: 10 }]); patchShot(s.id, { duration: 1 }); setUI({ selection: { kind: 'shot', id: s.id } }); return s.id; });
  await p.locator('.read-time').waitFor({ timeout: 5000 }); check(/8 mots.*3,1 s pour lire.*il manque 2,1 s/.test(await p.locator('.read-time').innerText()), 'le temps de lecture de la case est affiché');
  if (out) await p.screenshot({ path: `${out}/lecture.png` });
  await p.locator('.read-time button').click(); check(await p.evaluate((i) => Math.abs(window.__forge.getState().project.shots.find((s) => s.id === i).duration - 3.1) < 0.11, id), 'un clic donne le temps de lire');
  check(errs.length === 0, `aucune erreur de page ${errs[0] ?? ''}`);
  await b.close(); console.log(fails.length ? `✗ ${fails.length} échec(s)` : 'Tout est bon'); process.exit(fails.length ? 1 : 0);
})().catch((e) => { console.log('✗ ' + e.message); process.exit(1); });
