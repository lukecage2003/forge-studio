// An export stopped in the middle (page closed) starts again where it was, and gives the same video.
//   node tests/e2e/resume.e2e.cjs [port]
const { chromium } = require('playwright');
const { comicPages, toneWav } = require('./fixtures.cjs');
const port = process.argv[2] || '5199';
const fails = [];
const T0 = Date.now();
const check = (ok, what) => { console.log(`${ok ? '✓' : '✗'} ${what}  [${((Date.now() - T0) / 1000).toFixed(0)} s]`); if (!ok) fails.push(what); };

(async () => {
  const b = await chromium.launch(); const ctx = await b.newContext();
  const imgs = await comicPages(ctx, 2);
  const errs = [];
  const start = async () => { const p = await ctx.newPage(); p.on('pageerror', (e) => errs.push(e.message)); await p.goto(`http://localhost:${port}/`); await p.waitForFunction(() => !!globalThis.__forgeQueue, null, { timeout: 60000 }); return p; };
  let p = await start();
  await p.locator('input[type=file][accept*="pdf"]').setInputFiles(imgs);
  await p.waitForFunction(() => { const q = globalThis.__forgeQueue; const pr = window.__forge.getState().project; return pr.shots.length > 0 && q.active(pr.id).length === 0; }, null, { timeout: 180000, polling: 250 });
  const [voice] = await (async () => { await p.getByRole('tab', { name: /Matière/ }).click(); return Promise.all([p.waitForEvent('filechooser'), p.locator('.studio-cmds').getByRole('button', { name: 'Importer la voix off' }).click()]); })();
  await voice.setFiles(toneWav(11));
  await p.waitForFunction(() => window.__forge.getState().project.audio.length > 0, null, { timeout: 30000 });
  // 11 s: two parts, the second one with the last second
  await p.evaluate(async () => { const st = await import('/src/store.ts'); st.update((x) => { const s = x.shots.slice(0, 4); return { ...x, name: 'Essai reprise', shots: s.map((y) => ({ ...y, duration: 11 / s.length })) }; }); });
  await p.waitForFunction(() => window.__forge.getState().ui.saved === 'saved', null, { timeout: 30000 }).catch(() => {});
  const render = (page, name) => page.evaluate(async (n) => { const K = await import('/src/production/kinds.ts'); const t = await K.renderVideo({ name: n, quality: 'publish', fps: 30, scale: 1, burn: true, codec: 'avc' }); return t.id; }, name);
  const note = (page, id) => page.evaluate((i) => { const t = globalThis.__forgeQueue.get(i); return { state: t?.state, note: t?.note ?? '', p: t?.progress ?? 0, err: t?.error?.message }; }, id);
  const end = async (page, id) => { await page.waitForFunction((i) => ['done', 'failed'].includes(globalThis.__forgeQueue.get(i)?.state), id, { timeout: 240000, polling: 200 }); return note(page, id); };
  // every frame's time, and a few frames seen
  const read = (page, id) => page.evaluate(async (i) => {
    const K = await import('/src/production/kinds.ts'), M = await import('/node_modules/.vite/deps/mediabunny.js').catch(() => import('/node_modules/mediabunny/dist/modules/src/index.js'));
    const inp = new M.Input({ source: new M.BlobSource(K.renders.get(i)), formats: M.ALL_FORMATS }), v = await inp.getPrimaryVideoTrack(), a = await inp.getPrimaryAudioTrack();
    const at = []; for await (const k of new M.EncodedPacketSink(v).packets()) at.push(k.timestamp);
    at.sort((x, y) => x - y);
    const seen = [], c = document.createElement('canvas'); c.width = 54; c.height = 96; const g = c.getContext('2d', { willReadFrequently: true });
    for await (const f of new M.CanvasSink(v).canvasesAtTimestamps([0.5, 4.9, 4.97, 5.0, 5.03, 9.97, 10.0, 10.9])) { g.drawImage(f.canvas, 0, 0, 54, 96); seen.push([...g.getImageData(0, 0, 54, 96).data]); }
    return { n: at.length, even: at.every((t, k) => Math.abs(t - k / 30) < 0.002), video: await v.computeDuration(), audio: a ? await a.computeDuration() : 0, seen };
  }, id);

  const whole = await render(p, 'entier.mp4'); const w = await end(p, whole);
  check(w.state === 'done', `export d’une traite (${w.err ?? w.state})`);
  const ref = await read(p, whole);
  check(ref.n === Math.round(ref.video * 30) && ref.even && Math.abs(ref.audio - ref.video) < 0.1, `${ref.n} images régulières malgré les morceaux, son de la même longueur (${ref.video.toFixed(2)} s / ${ref.audio.toFixed(2)} s)`);
  const left = await p.evaluate(async () => { const out = []; const d = await (await navigator.storage.getDirectory()).getDirectoryHandle('forge-rendus').catch(() => null); if (d) for await (const k of d.keys()) out.push(k); return out; });
  check(left.length === 0, 'export fini : plus rien gardé sur le disque');

  // the page is closed in the middle: at the next opening the queue goes on by itself
  const past = (page, id, x) => page.waitForFunction(([i, v]) => (globalThis.__forgeQueue.get(i)?.progress ?? 0) > v, [id, x], { timeout: 120000, polling: 50 });
  const resumed = (page, id) => page.waitForFunction((i) => / · reprise/.test(globalThis.__forgeQueue.get(i)?.note ?? '') || globalThis.__forgeQueue.get(i)?.state === 'done', id, { timeout: 60000, polling: 20 });
  const cut = await render(p, 'coupe.mp4');
  await past(p, cut, 0.6);
  await p.close({ runBeforeUnload: false });
  p = await start();
  await resumed(p, cut);
  const at = await note(p, cut);
  check(/reprise/.test(at.note) && at.p > 0.4, `Forge rouvert : l’export repart seul, là où il était (${at.note}, ${Math.round(at.p * 100)} %)`);
  await p.evaluate(() => import('/src/store.ts').then((s) => s.setUI({ exportOpen: true })));
  const modal = p.locator('.export-modal');
  await modal.getByText(/reprise/).waitFor({ timeout: 15000 }).catch(() => {});
  check(await modal.getByText(/reprise/).isVisible(), 'la fenêtre d’export montre où il en est');
  const r = await end(p, cut);
  check(r.state === 'done', `export repris terminé (${r.err ?? r.state})`);
  const got = await read(p, cut);
  const worst = Math.max(...got.seen.map((x, i) => x.reduce((m, v, k) => m + Math.abs(v - ref.seen[i][k]), 0) / x.length));
  check(got.n === ref.n && got.even && Math.abs(got.audio - got.video) < 0.1, `même nombre d’images, même durée (${got.n}, ${got.video.toFixed(2)} s / ${got.audio.toFixed(2)} s)`);
  check(worst < 1, `mêmes images que d’une traite, aux raccords aussi (écart moyen ${worst.toFixed(3)} sur 255)`);

  // cancelled by hand: nothing restarts alone, the window says so with the settings of that export
  await p.evaluate(() => import('/src/store.ts').then((s) => s.setUI({ exportOpen: false })));
  const stop = await render(p, 'annule.mp4');
  await past(p, stop, 0.6);
  await p.evaluate((i) => globalThis.__forgeQueue.cancel(i), stop);
  await p.waitForFunction((i) => globalThis.__forgeQueue.get(i)?.state === 'cancelled', stop, { timeout: 20000 });
  await p.waitForTimeout(500);
  await p.evaluate(() => import('/src/store.ts').then((s) => s.setUI({ exportOpen: true })));
  const said = modal.getByText(/Export interrompu/);
  await said.waitFor({ timeout: 15000 }).catch(() => {});
  check(await said.isVisible(), 'export annulé : la fenêtre dit qu’il peut reprendre');
  check(/\bon\b/.test((await modal.getByRole('button', { name: /^Publication/ }).getAttribute('class')) ?? ''), 'avec les réglages de cet export');
  await modal.getByRole('button', { name: /^60 i\/s/ }).click(); await p.waitForTimeout(700);
  check(!(await said.isVisible()), 'un autre réglage : ce n’est plus le même export');
  // the mixed sound of a long film waits on the disk: read back exactly, removed when done, and swept if its tab was closed
  const q = await ctx.newPage(); await q.goto(`http://localhost:${port}/licences.txt`);
  const files = () => p.evaluate(async () => { const d = await (await navigator.storage.getDirectory()).getDirectoryHandle('forge-films', { create: true }); let n = 0; for await (const k of d.keys()) if (k.endsWith('.son')) n++; return n; });
  const shelf = (page) => page.evaluate(async () => { const M = await import('/src/engine/filmFile.ts'), s = (window.__shelf = await M.soundShelf()), x = Float32Array.from({ length: 48000 }, (_, i) => Math.sin(i)), f = await s.keep([x, x]), y = new Float32Array(await f.arrayBuffer()); return f instanceof File && y.length === 96000 && x.every((v, i) => v === y[i] && v === y[i + 48000]); });
  check(await shelf(p) && await shelf(q) && await files() === 2, 'son d’une longue vidéo : gardé sur le disque, relu à l’identique, chaque onglet le sien');
  await p.evaluate(() => window.__shelf.drop()); check(await files() === 1, 'export fini : ses fichiers partent, pas ceux de l’autre onglet');
  await q.close(); // the browser lets go of a closed tab a moment later
  for (let i = 0; i < 40 && await p.evaluate(async () => ((await navigator.locks.query()).held ?? []).some((l) => l.name.startsWith('forge-son:'))); i++) await p.waitForTimeout(250);
  await p.evaluate(async () => { await (await import('/src/engine/filmFile.ts')).soundShelf(); }); check(await files() === 0, 'onglet fermé en plein export : ses restes sont effacés au suivant');
  check(errs.length === 0, `aucune erreur de page ${errs.join(' | ').slice(0, 200)}`);
  await b.close();
  console.log(fails.length ? `\n${fails.length} échec(s)` : '\nTout est bon'); process.exit(fails.length ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
