// Several processor cores on the website: from its second opening the page is isolated (public/sw-models.js),
// its workers share memory, and the window that opened Forge can still talk to it (Encyclopédie).
//   node tests/e2e/cores.e2e.cjs [port]
const http = require('http');
const { chromium } = require('playwright');
const url = `http://localhost:${process.argv[2] || '5199'}/`, fails = [];
const check = (ok, what) => { console.log(`${ok ? '✓' : '✗'} ${what}`); if (!ok) fails.push(what); };
(async () => {
  const b = await chromium.launch(), ctx = await b.newContext(), p = await ctx.newPage(), errs = []; p.on('pageerror', (e) => errs.push(e.message));
  const ready = (q) => q.waitForFunction(() => !!globalThis.__forgeQueue, null, { timeout: 60000 });
  await p.goto(url); await ready(p); await p.waitForFunction(() => !!navigator.serviceWorker.controller, null, { timeout: 30000 });
  await p.reload(); await ready(p);
  check(await p.evaluate(() => self.crossOriginIsolated), 'page isolée à la deuxième ouverture');
  // a worker made like Forge's own ones: it writes in memory the page reads
  const n = await p.evaluate(() => new Promise((res) => {
    const m = new Int32Array(new SharedArrayBuffer(4)), w = new Worker(URL.createObjectURL(new Blob(['onmessage=(e)=>{e.data[0]=self.crossOriginIsolated?7:1;postMessage(0)}'], { type: 'text/javascript' })), { type: 'module' });
    w.onmessage = () => { w.terminate(); res(m[0]); }; w.postMessage(m);
  }));
  check(n === 7, 'mémoire partagée avec un ouvrier');
  // another site opens Forge and gets its message, as the Encyclopédie does
  const srv = http.createServer((_q, r) => { r.setHeader('content-type', 'text/html'); r.end('<title>autre site</title>'); }); await new Promise((r) => srv.listen(0, r));
  const o = await ctx.newPage(); await o.goto(`http://127.0.0.1:${srv.address().port}/`);
  const [f] = await Promise.all([ctx.waitForEvent('page'), o.evaluate((u) => { window.got = new Promise((r) => addEventListener('message', (e) => { e.source.postMessage('retour', '*'); r(e.data); })); window.open(u); }, url)]);
  await ready(f);
  const back = await f.evaluate(() => new Promise((r) => { addEventListener('message', (e) => e.data === 'retour' && r('retour')); setTimeout(() => r('rien'), 5000); window.opener?.postMessage('forge', '*'); }));
  check(await f.evaluate(() => self.crossOriginIsolated) && back === 'retour' && (await o.evaluate(() => window.got)) === 'forge', 'la fenêtre qui a ouvert Forge lui parle toujours');
  check(!errs.length, 'aucune erreur ' + errs.join(' | '));
  srv.close(); await b.close(); if (fails.length) { console.log('ÉCHECS', fails); process.exit(1); }
})().catch((e) => { console.log('ERR', e.message); process.exit(1); });
