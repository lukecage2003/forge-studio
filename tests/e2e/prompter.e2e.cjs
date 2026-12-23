// Encyclopédie Comics → prompter, end to end against the dev server: a stand-in Studio page on
// localhost:8777 opens Forge with ?depuis=encyclopedie and hands over a script (postMessage). The
// voice-over studio must open with that script, offer the computer's mics, remember the one chosen
// and record through it (fake mic devices).
//   node tests/e2e/prompter.e2e.cjs [port]
const { chromium } = require('playwright');
const port = process.argv[2] || '5199';
const fails = []; const T0 = Date.now();
const check = (ok, what) => { console.log(`${ok ? '✓' : '✗'} ${what}  [${((Date.now() - T0) / 1000).toFixed(0)} s]`); if (!ok) fails.push(what); };
const NARRATION = 'Galactus has eaten worlds for billions of years. Nobody ever stopped him. But in 2016, five heroes decided to try something crazy.';

(async () => {
  const b = await chromium.launch({ args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream'] });
  const ctx = await b.newContext({ viewport: { width: 1896, height: 870 }, permissions: ['microphone'] });
  await ctx.route('http://localhost:8777/**', (r) => r.fulfill({ status: 200, contentType: 'text/html', body: `<!doctype html><button id=go>Envoyer à Forge</button><script>
    const pkg = { topic: 't', title: 'Test', lang: 'en', narration: ${JSON.stringify(NARRATION)}, pages: [], sources: [] };
    go.onclick = () => { const w = window.open('http://localhost:${port}/?depuis=encyclopedie');
      addEventListener('message', (e) => { if (e.data && e.data.type === 'forge:pret') w.postMessage({ type: 'encyclopedie:paquet', pkg, images: [] }, 'http://localhost:${port}'); }); };
  </script>` }));
  const page = await ctx.newPage();
  await page.goto('http://localhost:8777/studio');
  const [forge] = await Promise.all([ctx.waitForEvent('page'), page.click('#go')]);
  const errs = []; forge.on('pageerror', (e) => errs.push(e.message));
  await forge.setViewportSize({ width: 1896, height: 870 });
  const opened = await forge.locator('.rec-modal').waitFor({ timeout: 60000 }).then(() => true, () => false);
  check(opened, 'le prompteur s’ouvre tout seul quand le script arrive');
  const txt = opened ? await forge.locator('.rec-modal').innerText() : '';
  check(txt.includes('Nobody ever stopped him.') && txt.includes('Galactus has eaten worlds'), 'le script reçu est dans le prompteur');
  check(await forge.evaluate(() => window.__forge.getState().project.lang) === 'en', 'script en anglais sans langue indiquée : la vidéo passe en anglais');
  check(/≈ \d+ s à voix haute/.test(txt), 'durée estimée affichée dans le prompteur');
  // the browser answers the list of microphones a moment after the window opens
  await forge.waitForFunction(() => document.querySelectorAll('.mic-pick option').length >= 2, null, { timeout: 15000 }).catch(() => {});
  const opts = await forge.locator('.mic-pick option').allTextContents();
  check(opts.length >= 2, `les micros du PC sont proposés (${opts.length - 1})`);
  await forge.locator('.mic-pick select').selectOption({ index: 1 });
  const id = await forge.evaluate(() => localStorage.getItem('forge.micId'));
  check(!!id, 'le micro choisi est retenu');
  // the mic opened by the studio is the one chosen
  await forge.evaluate(() => {
    const md = navigator.mediaDevices, orig = md.getUserMedia.bind(md);
    window.__asked = []; md.getUserMedia = (c) => { window.__asked.push(JSON.stringify(c)); return orig(c); };
  });
  await forge.getByRole('button', { name: /Tester le micro/ }).click();
  await forge.waitForTimeout(6000);
  const asked = await forge.evaluate(() => window.__asked);
  check(asked.some((a) => a.includes(id)), 'l’enregistrement utilise ce micro');
  await forge.reload(); await forge.waitForTimeout(1500);
  check(await forge.evaluate(() => localStorage.getItem('forge.micId')) === id, 'le choix reste après rechargement');
  check(!errs.length, `aucune erreur dans la page${errs.length ? ' : ' + errs[0] : ''}`);
  await b.close();
  if (fails.length) { console.error('✗ ' + fails.length + ' échec(s)'); process.exit(1); }
})().catch((e) => { console.error('✗ ÉCHEC', e.message); process.exit(1); });
