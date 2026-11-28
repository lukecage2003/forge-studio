// Offline use, end to end: builds Forge, serves it under /forge-studio/, opens it once,
// stores every file of the build, then reopens it with the network cut.
//   node tests/e2e/offline.e2e.cjs
const { chromium } = require('playwright');
const { execSync, spawn } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');
const ROOT = path.resolve(__dirname, '../..');
const PORT = 5297;
const fails = [];
const check = (ok, what) => { console.log(`${ok ? '✓' : '✗'} ${what}`); if (!ok) fails.push(what); };

(async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'forge-offline-'));
  const site = path.join(tmp, 'site');
  execSync(`npx vite build --outDir "${path.join(site, 'forge-studio')}" --emptyOutDir`, { cwd: ROOT, env: { ...process.env, FORGE_BUILD: 'essai-hors-ligne' }, stdio: 'ignore' });
  const server = spawn(process.execPath, [path.join(ROOT, 'scripts/static-server.cjs'), site, String(PORT), '/'], { stdio: 'ignore' });
  await new Promise((r) => setTimeout(r, 800));
  const URL = `http://localhost:${PORT}/forge-studio/`;
  const b = await chromium.launch();
  const ctx = await b.newContext();
  const p = await ctx.newPage();
  const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  try {
    await p.goto(URL);
    await p.waitForFunction(() => navigator.serviceWorker?.controller || navigator.serviceWorker?.ready.then(() => true), null, { timeout: 30000 });
    const active = await p.evaluate(async () => !!(await navigator.serviceWorker.ready).active);
    check(active, 'le service worker est actif après la première ouverture');
    // every file of the build, as « Préparer le hors-ligne » asks (first step)
    const res = await p.evaluate(async () => {
      const man = await (await fetch('./.vite/manifest.json')).json();
      const urls = [...new Set(['./', ...Object.values(man).flatMap((e) => [e.file, ...(e.css || [])].map((f) => (f === './' ? f : './' + f)))])].map((f) => new URL(f, document.baseURI).href);
      const reg = await navigator.serviceWorker.ready;
      return new Promise((ok) => { navigator.serviceWorker.addEventListener('message', (ev) => { if (ev.data?.type === 'precached') ok(ev.data); }); reg.active.postMessage({ type: 'precache', urls }); });
    });
    check(res.done > 20 && res.failed === 0, `fichiers de la version gardés (${res.done}, ${res.failed} échec)`);
    await ctx.setOffline(true);
    await p.reload();
    await p.waitForSelector('.app', { timeout: 30000 });
    check(true, 'Forge s’ouvre sans connexion');
    // a window loaded on demand (its file was never opened online) still opens offline
    await p.keyboard.press('Control+K');
    await p.waitForSelector('.palette', { timeout: 10000 }).then(() => check(true, 'une fenêtre chargée à la demande s’ouvre hors ligne'), () => check(false, 'une fenêtre chargée à la demande s’ouvre hors ligne'));
    const v = await p.evaluate(() => fetch('./version.json', { cache: 'no-store' }).then(() => 'reçu', () => 'refusé'));
    check(v === 'refusé', 'version.json n’est jamais servi par le cache (la détection de mise à jour reste fiable)');
    check(!errs.length, `aucune erreur de page (${errs.slice(0, 2).join(' | ')})`);
  } catch (e) { check(false, `scénario interrompu : ${e.message}`); }
  await b.close(); server.kill(); fs.rmSync(tmp, { recursive: true, force: true });
  console.log(fails.length ? `\n${fails.length} échec(s)` : '\nHors-ligne : tout passe');
  process.exit(fails.length ? 1 : 0);
})();
