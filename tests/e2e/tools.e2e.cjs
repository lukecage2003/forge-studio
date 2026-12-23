// The tools install themselves (needs the network and about 2 GB; not run by the CI): a fresh profile, no click,
// then the network is cut and every local model runs from what was installed.
//   node tests/e2e/tools.e2e.cjs [port]
const fs = require('fs'), os = require('os'), path = require('path');
const { chromium } = require('playwright');
const url = `http://localhost:${process.argv[2] || '5199'}/`, dir = fs.mkdtempSync(path.join(process.env.S || os.tmpdir(), 'forge-tools-')), fails = [];
const check = (ok, what) => { console.log(`${ok ? '✓' : '✗'} ${what}`); if (!ok) fails.push(what); };
(async () => {
  // a real profile on disk: a private window keeps large files in memory and refuses them
  const ctx = await chromium.launchPersistentContext(dir), p = await ctx.newPage(), t0 = Date.now();
  await p.goto(url); await p.evaluate(() => localStorage.setItem('forge.autoInstall', 'test')); await p.reload();
  const read = () => p.evaluate(async () => { const A = await import('/src/lib/autoInstall.ts'), i = A.installState(); return { ...i, text: A.installText(i) }; });
  let r, last = '';
  do { await p.waitForTimeout(1500); r = await read(); if (r.text.slice(0, 45) !== last) { last = r.text.slice(0, 45); console.log('  ', r.text); } } while (['idle', 'checking', 'installing', 'waiting'].includes(r.state) && Date.now() - t0 < 1200e3);
  check(r.state === 'done' && r.ready === r.total, `tout installé sans un clic (${r.ready}/${r.total}, ${Math.round((Date.now() - t0) / 1000)} s) ${r.failed}`);
  check(await p.evaluate(async () => (await import('/src/lib/autoInstall.ts')).installed().then((l) => l.every((x) => x.ready))), 'la liste des réglages le confirme');
  // only Forge's own page files still answer (dev server); everything a tool needs must come from the cache
  const asked = []; await ctx.route((u) => !u.href.startsWith(url) || /\/(models|sfx)\//.test(u.pathname), (x) => { asked.push(x.request().url()); return x.abort(); });
  const ran = await p.evaluate(async () => { const M = await import('/src/lib/offlineModels.ts'), o = []; for (const k of M.TOOL_CHECKS) { try { await k.warm(); o.push([k.id, 'ok']); } catch (e) { o.push([k.id, String(e && e.message)]); } } return o; });
  for (const [id, x] of ran) check(x === 'ok', `${id} sans réseau : ${x}`);
  check(!asked.length, `aucun fichier redemandé au réseau ${[...new Set(asked)].slice(0, 6).join(' ')}`);
  await ctx.close(); fs.rmSync(dir, { recursive: true, force: true });
  if (fails.length) { console.log('ÉCHECS', fails); process.exit(1); }
})().catch((e) => { console.log('ERR', e.message); fs.rmSync(dir, { recursive: true, force: true }); process.exit(1); });
