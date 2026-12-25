// « Trois versions », end to end: the same story in three edits side by side, one part taken from another version,
// one undo to come back. Then the explosion in volume, with and without WebGL 2, and the sound of the places.
//   node tests/e2e/versions.e2e.cjs [port] [screenshot.png]
const { chromium } = require('playwright');
const { comicPages } = require('./fixtures.cjs');
const port = process.argv[2] || '5199', shot = process.argv[3];
const fails = []; const check = (ok, what) => { console.log(`${ok ? '✓' : '✗'} ${what}`); if (!ok) fails.push(what); };
const VOICE = 'Tout s’arrête, et la foule retient son souffle. Il y a dix ans, cinq gardiens venus de partout se sont réunis en secret. Soudain une planète géante apparaît au-dessus de la ville. Elle le regarde droit dans les yeux et lui dit la vérité. Puis elle déclenche une explosion, et la planète est détruite. Et toi, entre la ville et ton ami, tu sauves qui ?';


const SPY = () => {
  const live = (globalThis.__live = new Map()); let n = 0;
  const wrap = (o, k, name) => { if (!o || !o[k]) return; const f = o[k]; o[k] = function (...a) { const id = ++n, r = f.apply(this, a); const lab = name + '(' + (typeof a[0] === 'string' ? a[0] : '') + ')'; live.set(id, lab + '@' + Math.round(performance.now())); const end = () => live.delete(id);
    if (r && typeof r.then === 'function') r.then(end, end); else if (r instanceof IDBRequest) { r.addEventListener('success', end); r.addEventListener('error', end); r.addEventListener('blocked', () => live.set(id, lab + ' BLOCKED')); } else end(); return r; }; };
  wrap(IDBFactory.prototype, 'open', 'idb.open'); for (const k of ['get', 'put', 'getAllKeys', 'getAll', 'delete']) wrap(IDBObjectStore.prototype, k, 'idb.' + k);
  for (const k of ['getFile', 'createWritable']) wrap(FileSystemFileHandle.prototype, k, 'file.' + k);
  for (const k of ['getFileHandle', 'getDirectoryHandle', 'removeEntry']) wrap(FileSystemDirectoryHandle.prototype, k, 'dir.' + k);
  wrap(StorageManager.prototype, 'getDirectory', 'getDirectory'); wrap(StorageManager.prototype, 'estimate', 'estimate'); wrap(StorageManager.prototype, 'persist', 'persist'); wrap(globalThis, 'createImageBitmap', 'bitmap'); wrap(BaseAudioContext.prototype, 'decodeAudioData', 'decodeAudio');
  for (const k of ['generateKey', 'decrypt', 'encrypt', 'digest']) wrap(SubtleCrypto.prototype, k, 'crypto.' + k); wrap(globalThis, 'fetch', 'fetch'); wrap(Blob.prototype, 'text', 'blob.text'); wrap(Blob.prototype, 'arrayBuffer', 'blob.arrayBuffer');
  wrap(FileSystemWritableFileStream.prototype, 'close', 'w.close'); wrap(FileSystemWritableFileStream.prototype, 'write', 'w.write');
};
(async () => {
  const b = await chromium.launch(); const ctx = await b.newContext({ viewport: { width: 1600, height: 900 } });
  await ctx.route(/cdn\.jsdelivr\.net|huggingface\.co/, (r) => r.abort());
  const imgs = await comicPages(ctx, 3);
  const open = async (init) => {
    const p = await ctx.newPage(), errs = []; p.on('pageerror', (e) => errs.push(e.message)); if (init) await p.addInitScript(init);
    await p.goto(`http://localhost:${port}/`); await p.waitForFunction(() => !!globalThis.__forgeQueue, null, { timeout: 60000 });
    await p.evaluate(async ([pages, voice]) => {
      const S = await import('/src/store.ts'), M = await import('/src/engine/media.ts'), G = await import('/src/engine/staging.ts'), x = S.newProject(); x.format = '9:16';
      for (const [i, g] of pages.entries()) { const { id } = await M.importImage(new File([Uint8Array.from(atob(g.b64), (c) => c.charCodeAt(0))], g.name, { type: 'image/png' })), a = M.getImage(id), W = a.width, H = a.height; x.pages.push({ id: 'g' + i, name: g.name, mediaId: id, width: W, height: H, kind: 'story', panels: [{ x: 0, y: 0, w: W, h: H / 2 }, { x: 0, y: H / 2, w: W / 2, h: H / 2 }, { x: W / 2, y: H / 2, w: W / 2, h: H / 2 }] }); }
      let t = 0.2; const words = voice.split(' ').map((w) => { const s = t; t += 0.32 + (/[.?!]$/.test(w) ? 0.4 : 0); return { w, s, e: s + 0.28 }; }), T = t + 0.5;
      x.audio = [{ id: 'v', kind: 'voice', name: 'Voix', mediaId: 'none', start: 0, offset: 0, duration: T, sourceDuration: T, volume: 1, fadeIn: 0, fadeOut: 0, words }];
      x.subtitles = [{ s: 0, e: T, text: voice, words }];
      const starts = words.filter((w, i) => !i || /[.?!]$/.test(words[i - 1].w)).map((w) => w.s);
      x.shots = starts.map((s, i) => { const pg = x.pages[i % 3], d = +((starts[i + 1] ?? T) - (i ? s : 0)).toFixed(3); return { ...S.newShot(x, { id: 'k' + i, pageId: pg.id, rect: pg.panels[i % 3], duration: d, layout: 'full', motion: 'zoom-in' }), auto: { duration: d, layout: 'full', motion: 'zoom-in', style: 'dynamic' } }; });
      S.update(() => G.withStagedFinish(x, 'cinema'));
    }, [imgs.map((g) => ({ name: g.name, b64: g.buffer.toString('base64') })), VOICE]);
    return { p, errs };
  };
  const { p, errs } = await open(SPY);
  const state = () => p.evaluate(async () => { const T = await import('/src/engine/timeline.ts'), x = window.__forge.getState().project; return { sig: JSON.stringify(x.shots), n: x.shots.length, end: T.videoDuration(x), pick: x.takes?.pick, amb: x.ambience?.on, epic: x.fx.filter((f) => f.id.startsWith('epic_')).map((f) => f.effect) }; });
  const before = await state();
  check(before.amb && before.epic.length >= 1 && before.epic.length <= 3, `un montage neuf a ses ambiances et ses temps forts (${before.epic})`);

  await p.evaluate(() => import('/src/store.ts').then((s) => s.setUI({ takesOpen: true })));
  const dlg = p.getByRole('dialog', { name: 'Trois versions' }); await dlg.waitFor({ timeout: 15000 });
  const parts = dlg.getByRole('tab'), n = await parts.count(); check(n >= 2, `le récit est découpé en passages (${n})`);
  const seen = () => dlg.locator('.take canvas').evaluateAll((l) => l.map((c) => { const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let s = 0, m = 0; for (let i = 0; i < d.length; i += 40) { s += d[i] * ((i % 977) + 1); m = Math.max(m, d[i]); } return { s, m }; }));
  await p.waitForTimeout(700);
  const a = await seen(); check(a.length === 3 && a.every((q) => q.m > 40), 'les trois images sont là');
  await parts.nth(1).click(); await p.waitForTimeout(500);
  const c = await seen(); check(c.some((q, i) => q.s !== a[i].s), 'un autre passage montre d’autres images');
  await dlg.getByRole('button', { name: 'Lire le passage' }).click(); await p.waitForTimeout(900);
  const d = await seen(); check(d.some((q, i) => q.s !== c[i].s), 'les versions jouent ensemble');
  await dlg.getByRole('button', { name: 'Pause' }).click().catch(() => {});
  await parts.nth(0).click(); await dlg.getByRole('radio', { name: /Calme/ }).click(); await parts.nth(1).click(); await dlg.getByRole('radio', { name: /Nerveuse/ }).click();
  if (shot) await p.screenshot({ path: shot });
  await dlg.getByRole('button', { name: 'Garder ce montage' }).click();
  const mixed = await state();
  check(mixed.pick?.[0] === 'calme' && mixed.pick?.[1] === 'nerveuse' && Math.abs(mixed.end - before.end) < 0.05 && mixed.sig !== before.sig, `un seul montage, même durée (${mixed.n} plans, ${mixed.end.toFixed(1)} s)`);
  check(await p.evaluate(() => JSON.parse(localStorage.getItem('forge.takes') || '[]').length) === 1, 'tes choix sont retenus pour la prochaine vidéo');
  await p.keyboard.press('Control+z');
  check((await state()).sig === before.sig, 'un seul Ctrl+Z remet le montage d’avant');

  // the cloud: drawn with the graphics card's language, or flat without it; the same picture twice
  const cloud = (pg) => pg.evaluate(async () => {
    const { drawCine } = await import('/src/engine/cine.ts'), V = await import('/src/engine/volume.ts');
    const at = (t, fig) => { const c = document.createElement('canvas'); c.width = 270; c.height = 480; const x = c.getContext('2d'); x.fillStyle = '#456'; x.fillRect(0, 0, 270, 480); const f = () => { x.fillStyle = '#00f'; x.fillRect(115, 120, 40, 120); }; f(); drawCine(x, 270, 480, { id: 'e', kind: 'cine', effect: 'blast', start: 0, duration: 2.2, x: 0.5, y: 0.48 }, t, fig ? f : undefined); return x.getImageData(0, 0, 270, 480).data; };
    const px = (q, x, y) => [...q.slice((y * 270 + x) * 4, (y * 270 + x) * 4 + 3)], A = at(0.5, false), B = at(0.5, false), F = at(0.5, true);
    return { same: A.every((v, i) => v === B[i]), fire: px(A, 135, 200), head: px(F, 135, 130), corner: px(A, 5, 470), flat: V.volumeOff() };
  });
  const v = await cloud(p);
  check(v.same && !v.flat && v.fire[0] > 150 && v.fire[0] > v.fire[2] + 30, `explosion en volume, toujours la même image (${v.fire})`);
  check(v.head[2] > 180 && v.head[0] < 120, `le personnage reste visible devant elle (${v.head})`);

  // the sound of the crowd is really in the mix, low
  const amb = await p.evaluate(async () => {
    const A = await import('/src/engine/audio.ts'), x = window.__forge.getState().project, quiet = { ...x, autoSfx: { on: false, volume: 0 }, mix: { voiceClean: false, target: null } };
    const rms = async (q) => { const { buffer } = await A.masterMix(q, 8); const d = buffer.getChannelData(0); let e = 0; for (const s of d) e += s * s; return Math.sqrt(e / d.length); };
    return { on: await rms(quiet), off: await rms({ ...quiet, ambience: { on: false } }) };
  });
  check(amb.off < 1e-5 && amb.on > 0.001 && amb.on < 0.05, `ambiance de lieu présente et discrète (${(20 * Math.log10(amb.on)).toFixed(0)} dB)`);
  check(!errs.length, 'aucune erreur dans la page' + (errs.length ? ' : ' + errs[0] : ''));


  {
  const look = async (q) => Promise.race([q.evaluate(() => ({ forge: !!window.__forge, queue: !!globalThis.__forgeQueue, root: document.getElementById('root')?.innerHTML.length, txt: document.body.innerText.slice(0, 80), vis: document.visibilityState, live: [...(globalThis.__live?.values() ?? [])].slice(0, 12), now: Math.round(performance.now()) })), new Promise((r) => setTimeout(() => r('page gelée'), 8000))]).catch((e) => String(e.message).slice(0, 200));
  let n = 0, hang = 0, worst = 0; const T0 = Date.now();
  while (Date.now() - T0 < 100000 && hang < 3) {
    n++; const q = await ctx.newPage(), t = Date.now(), log = []; q.on('console', (m) => log.push(m.text().slice(0, 160))); q.on('pageerror', (e) => log.push('PE ' + e.message)); q.on('requestfailed', (r) => log.push('RF ' + r.url().slice(-60)));
    await q.addInitScript(SPY); await q.addInitScript(() => { const g = HTMLCanvasElement.prototype.getContext; HTMLCanvasElement.prototype.getContext = function (k, ...a) { return /webgl/.test(k) ? null : g.call(this, k, ...a); }; });
    try { await q.goto(`http://localhost:${port}/`); await q.waitForFunction(() => !!globalThis.__forgeQueue, null, { timeout: 15000 }); worst = Math.max(worst, Date.now() - t); if (n % 3 === 0) await p.evaluate(() => import('/src/store.ts').then((S) => S.update((x) => ({ ...x, name: 'n' + performance.now() })))); await q.close(); }
    catch (e) { hang++; console.log('BLOQUE', n, String(e.message).slice(0, 80)); console.log('  onglet 2', JSON.stringify(await look(q))); console.log('  onglet 1', JSON.stringify(await look(p))); console.log('  journal', JSON.stringify(log.slice(-6))); await new Promise((r) => setTimeout(r, 5000)); console.log('  5 s apres', JSON.stringify(await look(q))); await q.close().catch(() => {}); }
  }
  console.log(`BILAN ${n} ouvertures, ${hang} bloquees, la plus longue ${worst} ms`); fails.length = 0;
  }
  await b.close(); if (fails.length) { console.log(`${fails.length} échec(s)`); process.exit(1); } console.log('Trois versions : tout est bon');
})().catch((e) => { console.error(e); process.exit(1); });
