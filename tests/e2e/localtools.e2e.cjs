// The local tools with their real models, in the real browser: words placed on the voice (wav2vec 2.0), the cut-out
// shown by hand (SAM 2). With « ia », also the model that looks at panels on the processor (1.6 GB, minutes: by hand).
//   node tests/e2e/localtools.e2e.cjs [port] [ia]
const { chromium } = require('playwright');
const fs = require('fs'), path = require('path');
const { comicPages } = require('./fixtures.cjs');
const port = process.argv[2] || '5199', ia = process.argv[3] === 'ia', fails = [], T0 = Date.now();
const check = (ok, what) => { console.log(`${ok ? '✓' : '✗'} ${what}  [${((Date.now() - T0) / 1000).toFixed(0)} s]`); if (!ok) fails.push(what); };
const voix = [...fs.readFileSync(path.join(__dirname, '../fixtures/voix.wav'))];

(async () => {
  const b = await chromium.launch(); const ctx = await b.newContext({ viewport: { width: 1440, height: 1000 } });
  const imgs = await comicPages(ctx, 1);
  const p = await ctx.newPage(); const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  try {
    await p.goto(`http://localhost:${port}/`); await p.waitForFunction(() => !!window.__forge, null, { timeout: 150000 });
    await p.locator('input[type=file][accept*="pdf"]').setInputFiles(imgs);
    await p.waitForFunction(() => window.__forge.getState().project.shots.length > 1, null, { timeout: 180000 });

    /* ---- the cut-out shown by hand: a figure drawn on a busy background */
    await p.evaluate(async () => (await import('/src/store.ts')).setUI({ channelOpen: true }));
    const png = await p.evaluate(() => {
      const c = document.createElement('canvas'); c.width = 900; c.height = 700; const x = c.getContext('2d');
      x.fillStyle = '#7fb4d8'; x.fillRect(0, 0, 900, 700); x.fillStyle = '#5a7f45'; x.fillRect(0, 520, 900, 180);
      x.fillStyle = '#8a8f98'; [[40, 200, 120, 330], [200, 120, 110, 410], [720, 160, 140, 370]].forEach((r) => x.fillRect(...r));
      x.lineWidth = 7; x.strokeStyle = '#111';
      const part = (f, d) => { x.fillStyle = f; x.beginPath(); d(); x.fill(); x.stroke(); };
      part('#b3202a', () => { x.moveTo(430, 250); x.lineTo(330, 600); x.lineTo(620, 600); x.lineTo(530, 250); x.closePath(); });
      part('#e2b48c', () => x.ellipse(480, 180, 62, 78, 0, 0, 7)); part('#1d2f6b', () => x.rect(415, 255, 130, 210)); part('#1d2f6b', () => x.rect(420, 460, 50, 170)); part('#1d2f6b', () => x.rect(490, 460, 50, 170));
      return c.toDataURL('image/png').split(',')[1];
    });
    const drop = async () => { await p.evaluate(async (d) => { const f = new File([Uint8Array.from(atob(d), (c) => c.charCodeAt(0))], 'heros.png', { type: 'image/png' }); const t = new DataTransfer(); t.items.add(f); document.querySelector('.ts-preview').dispatchEvent(new DragEvent('drop', { dataTransfer: t, bubbles: true, cancelable: true })); }, png); };
    await p.locator('.ts-preview').waitFor({ timeout: 30000 }); await drop();
    // cut out by itself, or refused: both lead to the tool by hand
    await Promise.race([p.locator('.hand-cut').waitFor({ timeout: 180000 }), p.locator('.ts-slot img').first().waitFor({ timeout: 180000 })]);
    if (!(await p.locator('.hand-cut').count())) await p.locator('.ts-x.cut').first().click();
    const view = p.getByLabel('Image à détourer');
    await p.waitForFunction(() => !document.querySelector('.hand-view .ts-busy'), null, { timeout: 180000 });
    await view.scrollIntoViewIfNeeded();
    const at = async (x, y) => { const r = await view.boundingBox(); return [r.x + (r.width * x) / 900, r.y + (r.height * y) / 700]; };
    const use = p.locator('.hand-cut').getByRole('button', { name: 'Utiliser' });
    check(await use.isDisabled(), 'détourage à la main : rien à utiliser avant le premier geste');
    await p.mouse.move(...(await at(315, 90))); await p.mouse.down(); await p.mouse.move(...(await at(500, 400))); await p.mouse.move(...(await at(635, 640))); await p.mouse.up();
    await p.waitForFunction(() => ![...document.querySelectorAll('.hand-cut button')].find((x) => /Utiliser/.test(x.textContent)).disabled, null, { timeout: 60000 });
    await p.mouse.click(...(await at(770, 60)), { button: 'right' });
    check(await p.locator('.ctx-menu').count() === 0, 'le clic droit sur l’image n’ouvre pas de menu');
    await p.locator('.hand-cut').getByRole('button', { name: 'Annuler' }).click();
    await p.waitForTimeout(1500);
    if (process.env.SHOT) await p.screenshot({ path: process.env.SHOT });
    await use.click(); await p.locator('.hand-cut').waitFor({ state: 'detached' });
    const s = await p.evaluate(async () => {
      const im = document.querySelector('.ts-slot img'); await im.decode(); const c = document.createElement('canvas'); c.width = im.naturalWidth; c.height = im.naturalHeight; const x = c.getContext('2d'); x.drawImage(im, 0, 0);
      const d = x.getImageData(0, 0, c.width, c.height).data; let sky = 0, skin = 0, suit = 0, n = 0;
      for (let i = 0; i < d.length; i += 4) { if (d[i + 3] < 200) continue; n++; const near = (r, g, b) => Math.abs(d[i] - r) + Math.abs(d[i + 1] - g) + Math.abs(d[i + 2] - b) < 30; if (near(127, 180, 216) || near(138, 143, 152)) sky++; if (near(226, 180, 140)) skin++; if (near(29, 47, 107)) suit++; }
      return { w: c.width, h: c.height, sky: sky / n, skin: skin / n, suit: suit / n };
    });
    check(s.skin > 0.04 && s.suit > 0.15 && s.sky < 0.03, `le personnage encadré est détouré, sans le décor (visage ${(s.skin * 100).toFixed(0)} %, costume ${(s.suit * 100).toFixed(0)} %, décor ${(s.sky * 100).toFixed(1)} %)`);
    await p.evaluate(async () => (await import('/src/store.ts')).setUI({ channelOpen: false }));

    /* ---- the words on the voice: times knocked out of place come back */
    const r = await p.evaluate(async (bytes) => {
      const W = await import('/src/engine/whisper.ts'), A = await import('/src/engine/wordAlign.ts');
      const x = (await new OfflineAudioContext(1, 16000, 16000).decodeAudioData(new Uint8Array(bytes).buffer)).getChannelData(0);
      const words = await W.whisperTranscribe(x, 'base', 'fr', () => {});
      const a = await A.alignWords(x, words, 'fr');
      const off = words.map((w, i) => ({ ...w, s: Math.max(0, w.s + (i % 2 ? 0.22 : -0.18)), e: w.e + (i % 2 ? 0.22 : -0.02) }));
      const b2 = await A.alignWords(x, off, 'fr');
      return { n: words.length, a, b2, off: off.map((w) => w.s) };
    }, voix);
    check(!!r.a && r.a.moved >= r.n * 0.6, `calage : ${r.a?.moved} mots sur ${r.n} placés par le modèle`);
    if (r.a && r.b2) {
      const mean = (f) => r.a.words.reduce((n, w, i) => n + Math.abs(w.s - f(i)), 0) / r.n;
      const before = mean((i) => r.off[i]), after = mean((i) => r.b2.words[i].s);
      check(after < before * 0.4, `des mots décalés de ${(before * 1000).toFixed(0)} ms reviennent à ${(after * 1000).toFixed(0)} ms`);
      check(r.a.words.every((w, i, l) => w.e > w.s && (!i || w.s >= l[i - 1].e - 1e-6)), 'les mots restent dans l’ordre');
    }

    /* ---- the model that sees, on the processor */
    if (ia) {
      p.on('dialog', (d) => d.accept());
      await p.evaluate(async () => (await import('/src/actions.ts')).describePanels());
      await p.waitForFunction(() => window.__forge.getState().project.shots.some((x) => x.seen), null, { timeout: 1500000, polling: 2000 });
      const seen = await p.evaluate(() => window.__forge.getState().project.shots.map((x) => x.seen ?? ''));
      check(seen.filter(Boolean).length === seen.length, `cases décrites : ${JSON.stringify(seen)}`);
      await p.keyboard.press('Control+z');
      check(await p.evaluate(() => window.__forge.getState().project.shots.every((x) => !x.seen)), 'Ctrl+Z retire les descriptions en une fois');
    }
    check(!errs.length, `aucune erreur (${errs.join(' | ')})`);
  } finally { await b.close(); }
  console.log(fails.length ? `\nÉCHEC : ${fails.join(', ')}` : '\nOutils locaux : tout est bon'); process.exit(fails.length ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
