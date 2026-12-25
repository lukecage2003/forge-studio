// Forge opens whatever happens: a browser question left unanswered, a project folder or a sound that never answers.
//   node tests/e2e/opening.e2e.cjs [port] [screenshot.png]
const { chromium } = require('playwright');
const port = process.argv[2] || '5199', shot = process.argv[3], fails = [];
const check = (ok, what) => { console.log(`${ok ? '✓' : '✗'} ${what}`); if (!ok) fails.push(what); };
(async () => {
  const b = await chromium.launch(), ctx = await b.newContext({ viewport: { width: 1280, height: 800 } });
  await ctx.route(/cdn\.jsdelivr\.net|huggingface\.co/, (r) => r.abort());
  const ready = (p, timeout) => p.waitForSelector('.app', { timeout }).then(() => true, () => false);
  const open = async (init) => { const p = await ctx.newPage(), errs = []; p.on('pageerror', (e) => errs.push(e.message)); if (init) await p.addInitScript(init); const t = Date.now(); await p.goto(`http://localhost:${port}/`); return { p, errs, t }; };

  const one = await open();
  check(await ready(one.p, 60000), 'ouverture normale');
  await one.p.evaluate(async () => { const S = await import('/src/store.ts'); S.update((x) => ({ ...x, name: 'Mon travail', script: 'Une phrase.' })); await S.flushSave(); });
  await one.p.close();

  // Firefox asks the user before keeping the data for good: its answer can never come
  const two = await open(() => { StorageManager.prototype.persist = () => new Promise(() => {}); });
  check(await ready(two.p, 15000), `question du navigateur laissée sans réponse : Forge s’ouvre (${Date.now() - two.t} ms)`);
  await two.p.close();

  // the project folder never answers: said on screen, then Forge opens with the work
  const three = await open(() => { StorageManager.prototype.getDirectory = () => new Promise(() => {}); });
  await three.p.locator('.boot-wait').waitFor({ timeout: 15000 }).catch(() => {});
  const said = await three.p.locator('.boot-wait').innerText().catch(() => '');
  check(/dossier de tes projets/.test(said) && /Recharger/.test(said), `l’écran dit ce qu’il attend (${said.replace(/\n+/g, ' · ')})`);
  if (shot) await three.p.screenshot({ path: shot });
  check(await ready(three.p, 40000), `le dossier ne répond jamais : Forge s’ouvre quand même (${Math.round((Date.now() - three.t) / 1000)} s)`);
  check(await three.p.evaluate(() => window.__forge.getState().project.name) === 'Mon travail', 'avec le travail en cours');
  const errs = [...one.errs, ...two.errs, ...three.errs];
  check(!errs.length, 'aucune erreur' + (errs.length ? ' : ' + errs[0] : ''));
  await b.close(); if (fails.length) { console.log(`${fails.length} échec(s)`); process.exit(1); } console.log('Ouverture : tout est bon');
})().catch((e) => { console.error(e); process.exit(1); });
