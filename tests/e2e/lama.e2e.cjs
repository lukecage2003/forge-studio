// The scenery behind a 2.5D character is redrawn by LaMa, in the real browser: the hole gets lines
// and shapes, everything around it stays the drawing itself, « Flou simple » still works.
// The cut-out is given (its model is not what is tested here).
//   node tests/e2e/lama.e2e.cjs [port] [folder for the pictures]
const { chromium } = require('playwright');
const fs = require('fs'), path = require('path');
const port = process.argv[2] || '5199', out = process.argv[3];
const fails = []; const T0 = Date.now();
const check = (ok, what) => { console.log(`${ok ? '✓' : '✗'} ${what}  [${((Date.now() - T0) / 1000).toFixed(0)} s]`); if (!ok) fails.push(what); };
(async () => {
  const b = await chromium.launch(); const p = await b.newPage(); const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  p.on('console', (m) => { if (/Décor redessiné/.test(m.text())) console.log('·', m.text()); });
  await p.goto(`http://localhost:${port}/`); await p.waitForFunction(() => !!globalThis.__forgeQueue, null, { timeout: 150000 });
  const r = await p.evaluate(async () => {
    const W = 800, H = 1300, R = { x: 40, y: 40, w: 720, h: 720 };
    const mk = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return [c, c.getContext('2d', { willReadFrequently: true })]; };
    const [pg, x] = mk(W, H); x.fillStyle = '#f4efe4'; x.fillRect(0, 0, W, H);
    // a panel: sky, a street of identical buildings with windows, power lines
    x.fillStyle = '#e8944a'; x.fillRect(R.x, R.y, R.w, R.h); x.strokeStyle = '#111';
    for (let i = 0; i < 6; i++) { const bx = R.x + i * 120, by = R.y + 180; x.fillStyle = i % 2 ? '#2b4460' : '#5a2f4c'; x.lineWidth = 6; x.fillRect(bx, by, 120, 540); x.strokeRect(bx, by, 120, 540); x.fillStyle = '#f7d770'; for (let v = 0; v < 13; v++) for (let u = 0; u < 3; u++) x.fillRect(bx + 18 + u * 32, by + 22 + v * 39, 18, 22); }
    // the character
    const body = (g, c) => { g.fillStyle = c; g.beginPath(); g.ellipse(400, 330, 62, 72, 0, 0, 7); g.fill(); g.fillRect(310, 395, 180, 300); };
    body(x, '#c81e28');
    const blob = await new Promise((f) => pg.toBlob(f, 'image/png'));
    const M = await import('/src/engine/media.ts'), S = await import('/src/store.ts'), D = await import('/src/lib/db.ts'), L = await import('/src/engine/layers.ts'), A = await import('/src/actions.ts');
    const dt = new File([blob], 'ville.png', { type: 'image/png' });
    await A.importPages([dt]);
    const pr0 = S.getState().project, page = pr0.pages[0]; void M;
    const [dc, dx] = mk(R.w, R.h); dx.translate(-R.x, -R.y); dx.fillStyle = '#000'; dx.fillRect(R.x, R.y, R.w, R.h); body(dx, '#fff');
    const k = `${page.mediaId}:${R.x}:${R.y}:${R.w}:${R.h}`;
    await D.idb.put('media', 'depth:cut:' + k, await new Promise((f) => dc.toBlob(f, 'image/png')));
    const shot = { id: 't', pageId: page.id, layout: 'full', rect: R, balloons: [] };
    const at = async (fill) => {
      const proj = { ...pr0, look: { ...pr0.look, parallax: true, parallaxCut: 'cutout', parallaxFill: fill } };
      const t = performance.now(); await L.ensureLayers(proj, shot); const l = L.layersFor(proj, shot);
      return { l, s: (performance.now() - t) / 1000 };
    };
    const blur = await at('blur'), lama = await at('lama');
    const read = (c, a, bb, w, h) => c.getContext('2d').getImageData(a, bb, w, h).data;
    /** how much the picture changes from one pixel to the next: a blur has almost none */
    const detail = (c) => { const d = read(c, 290, 380, 140, 240); let e = 0; for (let i = 0; i + 4 < d.length; i += 4) e += Math.abs(d[i] - d[i + 4]); return e / (d.length / 4); };
    const far = (c) => { const d = read(c, 0, 0, 100, 700), o = read(pg, R.x, R.y, 100, 700); let m = 0; for (let i = 0; i < d.length; i++) m = Math.max(m, Math.abs(d[i] - o[i])); return m; };
    const red = (c) => { const d = read(c, 290, 380, 140, 240); let n = 0; for (let i = 0; i < d.length; i += 4) if (d[i] > 150 && d[i + 1] < 70 && d[i + 2] < 80) n++; return n; };
    return { ok: !!blur.l && !!lama.l, flags: [!!blur.l?.redrawn, !!lama.l?.redrawn], dBlur: detail(blur.l.bg), dLama: detail(lama.l.bg), far: far(lama.l.bg), red: red(lama.l.bg), s: lama.s, a: blur.l.bg.toDataURL(), b: lama.l.bg.toDataURL() };
  });
  if (out) for (const k of ['a', 'b']) fs.writeFileSync(path.join(out, `decor-${k === 'a' ? 'flou' : 'lama'}.png`), Buffer.from(r[k].split(',')[1], 'base64'));
  check(r.ok, 'les deux décors sont prêts');
  check(!r.flags[0] && r.flags[1], `le décor redessiné est signalé, le flou non (${r.s.toFixed(0)} s)`);
  check(r.dLama > r.dBlur * 3, `le décor caché a des traits, pas un flou (${r.dLama.toFixed(1)} contre ${r.dBlur.toFixed(1)})`);
  check(r.red === 0, 'aucune trace du personnage dans le décor');
  check(r.far === 0, `le dessin autour n’est pas touché (écart ${r.far})`);
  check(!errs.length, `aucune erreur (${errs.join(' | ')})`);
  await b.close();
  console.log(fails.length ? `\nÉCHEC : ${fails.join(', ')}` : '\nDécor redessiné : tout est bon'); process.exit(fails.length ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
