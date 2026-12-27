// Visual systems of the diagrams and cinema effects, end to end: add, style, composition, voice, moments, check, file, export.
//   node tests/e2e/visuals.e2e.cjs [port] [screenshot folder]
const { chromium } = require('playwright');
const { comicPages } = require('./fixtures.cjs');
const port = process.argv[2] || '5199', out = process.argv[3];
const fails = []; const T0 = Date.now();
const check = (ok, what) => { console.log(`${ok ? '✓' : '✗'} ${what}  [${((Date.now() - T0) / 1000).toFixed(0)} s]`); if (!ok) fails.push(what); };

(async () => {
  const b = await chromium.launch(); const ctx = await b.newContext({ viewport: { width: 1500, height: 1000 } });
  const imgs = await comicPages(ctx, 3);
  const p = await ctx.newPage(); const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  const net = []; p.on('request', (r) => { if (!/localhost|^data:|^blob:/.test(r.url())) net.push(r.url()); });
  const st = (f) => p.evaluate(`(() => { const s = window.__forge.getState(); return (${f})(s.project, s.ui); })()`);
  const pick = '(p, u) => p.shots.find((s) => s.id === u.selection.id)';
  const d = (f) => st(`(p, u) => { const d = p.shots.find((s) => s.id === u.selection.id)?.diagram; return d && (${f})(d); }`);
  const shot = (n) => (out ? p.screenshot({ path: `${out}/${n}.png` }) : null);
  const add = async (label) => { await p.keyboard.press('Control+k'); await p.keyboard.type(label); await p.keyboard.press('Enter'); await p.waitForTimeout(300); };
  await p.goto(`http://localhost:${port}/`); await p.waitForFunction(() => !!globalThis.__forgeQueue, null, { timeout: 60000 });
  await p.locator('input[type=file][accept*="pdf"]').setInputFiles(imgs);
  await p.waitForFunction(() => { const q = globalThis.__forgeQueue, pr = window.__forge.getState().project; return pr.shots.length > 2 && q.active(pr.id).length === 0; }, null, { timeout: 180000, polling: 250 });
  await p.locator('.toast').first().waitFor({ state: 'detached', timeout: 15000 }).catch(() => {});

  /* a world map, with real places */
  await add('un globe ou un planisphère');
  check(await d('(d) => d.kind === "world" && d.items.length === 3 && d.items.every((i) => i.lat != null)'), 'globe ajouté, avec de vrais lieux');
  check(await p.locator('.viz-pick').count() === 4, 'quatre styles proposés, dessinés avec la scène');
  // without a graphics card the first globe is painted by the processor: many seconds on a test machine
  await p.locator('.viz-check').waitFor({ timeout: 60000 });
  check(/Lisible|réserves/.test(await p.locator('.viz-check').innerText()), 'la scène de départ passe le contrôle de lisibilité');
  const place = p.locator('.dia-item input').first(); await place.fill('Nairobi');
  check(await d('(d) => Math.abs(d.items[0].lat + 1.3) < 1 && Math.abs(d.items[0].lon - 36.8) < 1'), 'un lieu écrit est placé à ses coordonnées');
  await shot('globe');

  /* style, composition */
  await p.locator('.viz-pick').nth(1).click(); check(await d('(d) => d.visual') === 'documentaire', 'style changé');
  await p.getByRole('button', { name: 'Planisphère', exact: true }).click(); check(await d('(d) => d.comp') === 'planisphere', 'composition changée');
  await p.getByRole('button', { name: 'Auto', exact: true }).first().click(); check(await d('(d) => d.comp === undefined'), 'retour au choix automatique, expliqué');
  check(/Auto : « .+ », .+/.test(await p.locator('.insp-section .help').filter({ hasText: 'Auto : «' }).innerText()), 'la raison du choix est écrite');

  /* figures that change, with a moment */
  await add('une courbe'); check(await d('(d) => d.kind === "chart"'), 'courbe ajoutée');
  check(await d('(d) => d.visual') === 'documentaire', 'elle prend le style déjà dans la vidéo');
  const moments = p.locator('.insp-fold', { hasText: 'Moments' }); await moments.click(); await p.getByRole('button', { name: '+ Ajouter un moment' }).click();
  await p.locator('.viz-state input.input').fill('4 ; 3 ; 2 ; 1'); await p.locator('.viz-state input.input').blur();
  check((await d('(d) => d.states[0].values')).join() === '4,3,2,1', 'un moment change les valeurs');
  await p.locator('.dia-item input').nth(1).fill('pas un nombre'); await p.waitForTimeout(900);
  check(/nombre|valeur|chiffre/.test(await p.locator('.viz-check').innerText()), 'une valeur qui n’est pas un nombre est signalée');
  await p.keyboard.press('Escape'); await p.locator('.viz-check').click();
  await p.keyboard.press('Control+z'); await p.waitForTimeout(150);
  check(!(await d('(d) => d.items[0].sub === "pas un nombre"')), 'Ctrl+Z revient en arrière');

  /* on the voice */
  net.length = 0; // the panel detector reads its own files: only what this screen asks for counts
  await p.evaluate(async () => { const { update } = await import('/src/store.ts'); const s = window.__forge.getState(); let t = 0; const at = {}; for (const x of s.project.shots) { at[x.id] = t; t += x.duration; } const t0 = at[s.ui.selection.id]; const words = 'Alpha puis Beta puis Gamma enfin Delta'.split(' ').map((w, i) => ({ w, s: t0 + 0.4 + i * 0.4, e: t0 + 0.7 + i * 0.4 })); update((q) => ({ ...q, subtitles: [{ id: 'v', start: t0, end: t0 + 3, words }] })); });
  for (const [i, n] of ['Alpha', 'Beta', 'Gamma', 'Delta'].entries()) await p.locator('.dia-item').nth(i).locator('input').first().fill(n);
  await p.getByRole('button', { name: 'Sur la voix' }).click(); await p.waitForFunction(() => { const s = window.__forge.getState(); return s.project.shots.find((x) => x.id === s.ui.selection.id).diagram.reveal === 'voix'; }, null, { timeout: 5000 }).catch(() => {});
  const at = await d('(d) => d.items.map((i) => i.at)');
  check(at.every((x, i) => typeof x === 'number' && (!i || x > at[i - 1])), `les éléments arrivent quand la voix les nomme (${at.join(' ')})`);
  await shot('courbe');

  /* cinema effects */
  await add('Effet cinéma : onde de choc');
  check(await st('(p, u) => u.selection.kind === "fx" && p.fx.some((f) => f.kind === "cine" && f.effect === "shock")'), 'onde de choc ajoutée à la tête de lecture');
  await p.getByRole('button', { name: 'Faille', exact: true }).click(); check(await st('(p) => p.fx.find((f) => f.kind === "cine").effect') === 'rift', 'effet changé depuis le panneau');

  /* the export holds them, the same frame drawn twice is the same frame */
  const same = await p.evaluate(async () => {
    const R = await import('/src/engine/render.ts'), V = await import('/src/engine/viz/index.ts'), T = await import('/src/engine/timeline.ts'); const pr = window.__forge.getState().project; await V.ensureViz(pr.shots);
    const c = document.createElement('canvas'); c.width = 270; c.height = 480; const x = c.getContext('2d'), rd = R.createRenderer(270, 480), grab = (t) => { rd.draw(x, pr, t); return x.getImageData(0, 0, 270, 480).data.slice(); };
    const fx = pr.fx.find((f) => f.kind === 'cine'), w = T.layoutShots(pr).filter((q) => q.shot.diagram).map((q) => q.start + q.shot.duration * 0.7), ts = [fx.start + fx.duration / 2, ...w];
    const first = ts.map(grab), again = [...ts].reverse().map(grab).reverse();
    const off = document.createElement('canvas'); off.width = 270; off.height = 480; const y = off.getContext('2d'); R.createRenderer(270, 480).draw(y, { ...pr, fx: [] }, ts[0]); const bare = y.getImageData(0, 0, 270, 480).data;
    return { same: first.every((f, i) => f.every((v, k) => v === again[i][k])), seen: first[0].some((v, k) => Math.abs(v - bare[k]) > 40), n: ts.length };
  });
  check(same.same, `une image redessinée est identique (${same.n} instants)`); check(same.seen, 'l’effet se voit dans l’image rendue');
  check(net.length === 0, `rien n’est demandé à Internet pour les cartes et les polices${net.length ? ' : ' + net[0] : ''}`);
  check(errs.length === 0, `aucune erreur de page ${errs[0] ?? ''}`);
  await b.close();
  console.log(fails.length ? `✗ ${fails.length} échec(s)` : 'Tout est bon'); process.exit(fails.length ? 1 : 0);
})().catch((e) => { console.log('✗ ' + e.message); process.exit(1); });
