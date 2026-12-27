// Right-click menus, end to end: shot, sound, page, panel, preview, empty timeline; keyboard; edges of the window.
//   node tests/e2e/menus.e2e.cjs [port] [screenshot folder]
const { chromium } = require('playwright');
const { comicPages } = require('./fixtures.cjs');
const port = process.argv[2] || '5199', out = process.argv[3];
const fails = []; const T0 = Date.now();
const check = (ok, what) => { console.log(`${ok ? '✓' : '✗'} ${what}  [${((Date.now() - T0) / 1000).toFixed(0)} s]`); if (!ok) fails.push(what); };

(async () => {
  const b = await chromium.launch(); const ctx = await b.newContext({ viewport: { width: 1440, height: 900 } });
  const imgs = await comicPages(ctx, 3);
  const p = await ctx.newPage(); const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  const st = (f) => p.evaluate(`(() => { const s = window.__forge.getState(); return (${f})(s.project, s.ui); })()`);
  const item = (name) => p.locator('.ctx-menu').getByRole('menuitem', { name });
  const radio = (name) => p.locator('.ctx-menu').getByRole('menuitemradio', { name, exact: true });
  const shot = (n) => (out ? p.screenshot({ path: `${out}/${n}.png` }) : null);
  await p.goto(`http://localhost:${port}/`); await p.waitForFunction(() => !!globalThis.__forgeQueue, null, { timeout: 60000 });
  await p.locator('input[type=file][accept*="pdf"]').setInputFiles(imgs);
  await p.waitForFunction(() => { const q = globalThis.__forgeQueue; const pr = window.__forge.getState().project; return pr.shots.length > 2 && q.active(pr.id).length === 0; }, null, { timeout: 180000, polling: 250 });
  await p.locator('.toast').first().waitFor({ state: 'detached', timeout: 15000 }).catch(() => {});

  /* a shot */
  const n0 = await st('(p) => p.shots.length');
  const blocks = p.locator('.shot-block');
  await blocks.nth(1).click({ button: 'right', position: { x: 20, y: 25 } });
  check(await p.locator('.ctx-menu').isVisible() && (await st('(p, u) => u.selection.id === p.shots[1].id')), 'clic droit sur un plan : le menu s’ouvre et le plan est choisi');
  await shot('plan');
  await item('Caméra').click(); await radio('Zoom arrière').click();
  await p.waitForFunction(() => window.__forge.getState().project.shots[1].motion === 'zoom-out');
  check(!(await p.locator('.ctx-menu').count()), 'caméra changée depuis le menu, qui se ferme');
  await blocks.nth(1).click({ button: 'right', position: { x: 20, y: 25 } });
  await item('Caméra').click(); check(await radio('Zoom arrière').getAttribute('aria-checked') === 'true', 'le choix en cours est coché');
  await p.keyboard.press('Escape');
  await blocks.nth(1).click({ button: 'right', position: { x: 20, y: 25 } }); await item('Dupliquer').click();
  check(await st('(p) => p.shots.length') === n0 + 1, 'dupliquer');
  await blocks.nth(1).click({ button: 'right', position: { x: 20, y: 25 } }); await item('Supprimer').click();
  check(await st('(p) => p.shots.length') === n0, 'supprimer');
  await p.keyboard.press('Control+z'); check(await st('(p) => p.shots.length') === n0 + 1, 'Ctrl+Z annule');
  const [i0, i1] = await st('(p) => [p.shots[0].id, p.shots[1].id]');
  await blocks.nth(1).click({ button: 'right', position: { x: 20, y: 25 } }); await item('Déplacer avant').click();
  check((await st('(p) => [p.shots[0].id, p.shots[1].id]')).join() === [i1, i0].join(), 'déplacer avant');

  /* « Case par case »: another style on one panel, and back */
  check(await (async () => { await blocks.nth(1).click({ button: 'right', position: { x: 20, y: 25 } }); const n = await item('Style de la case').count(); await p.keyboard.press('Escape'); return n === 0; })(), 'hors « Case par case », pas de style de case dans le menu');
  await p.evaluate(async () => { const s = await import('/src/store.ts'); s.update((q) => ({ ...q, shots: q.shots.map((x) => ({ ...x, stage: { treat: 'case', plain: true, aim: x.rect } })) })); });
  const style = async (name) => { await blocks.nth(1).click({ button: 'right', position: { x: 20, y: 25 } }); await item('Style de la case').click(); await shot(`style-${name}`); await radio(name).click(); };
  await style('Face à face'); await p.waitForFunction(() => window.__forge.getState().project.shots[1].stage.mix?.kind === 'duo');
  check(await st('(p) => p.shots[2].stage.mix?.i === 1 && p.shots[1].stage.mix.own'), 'face à face : la case et la suivante sont montrées ensemble');
  await style('Case seule'); await p.waitForFunction(() => !window.__forge.getState().project.shots.some((s) => s.stage?.mix)); check(true, 'case seule : les deux reviennent à leur plan');
  await style('Mur des cases'); check(await p.locator('.toast', { hasText: 'ne convient pas' }).first().waitFor({ timeout: 5000 }).then(() => true, () => false), 'une case qui ne s’y prête pas : c’est dit, rien ne change');
  /* a strong moment on one panel, seen in the preview, its light touches, and back */
  const open = async (name) => { await blocks.nth(1).click({ button: 'right', position: { x: 20, y: 25 } }); await item(name).click(); }, moment = () => st('(p) => { const m = p.shots[1].stage?.moment; return m ? { kind: m.kind, wet: m.wet, place: m.place, pause: !!m.pause } : null; }');
  const start = await p.evaluate(async () => { const { layoutShots } = await import('/src/engine/timeline.ts'); return layoutShots(window.__forge.getState().project)[1].start; });
  const vivid = async (t) => { await p.evaluate(async (x) => (await import('/src/engine/transport.ts')).seek(x), start + t); await p.waitForTimeout(500); return p.evaluate(() => { const c = document.querySelector('.screen canvas'), d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let n = 0; for (let i = 0; i < d.length; i += 16) if (Math.max(d[i], d[i + 1], d[i + 2]) - Math.min(d[i], d[i + 1], d[i + 2]) > 90) n++; return n; }); };
  await p.keyboard.press('3'); await open('Moment fort'); await shot('moments'); await radio('La couleur qui arrive').click(); await p.waitForFunction(() => window.__forge.getState().project.shots[1].stage.moment?.kind === 'couleur');
  const grey = await vivid(0.03), full = await vivid(1.6); check(full > grey * 1.5 + 50, `la couleur arrive dans l’aperçu (${grey} → ${full} points vifs)`);
  await open('Ambiance de la case'); await p.locator('.ctx-menu').getByText('Sol mouillé qui reflète la case').click(); await open('Ambiance de la case'); await p.locator('.ctx-menu').getByText('Ma voix dans une grotte').click();
  await p.waitForFunction(() => { const m = window.__forge.getState().project.shots[1].stage.moment; return m?.wet && m.place; }, null, { timeout: 5000 }).catch(() => {}); const m1 = await moment(); check(m1.kind === 'couleur' && m1.wet && m1.place === 'grotte', 'sol mouillé et voix dans une grotte s’ajoutent au moment');
  await open('Moment fort'); await radio('La saga vue de loin').click(); check(await p.locator('.toast', { hasText: 'trois numéros' }).first().waitFor({ timeout: 5000 }).then(() => true, () => false) && (await moment()).kind === 'couleur', 'la saga avec un seul comics : Forge dit pourquoi, rien ne change');
  await open('Moment fort'); await radio('La page déchirée').click(); await p.waitForFunction(() => window.__forge.getState().project.shots[1].transition === 'dechire'); check(true, 'la page déchirée');
  /* the magnifying glass: the detail is framed on the picture, and everything stops before it comes */
  const long0 = await st('(p) => p.shots[1].duration'); await open('Moment fort'); await radio('« Tu l’as vu ? »').click(); const pen = p.locator('.hand-pen'); await pen.waitFor({ timeout: 5000 });
  const pb = await pen.boundingBox(); await p.mouse.move(pb.x + pb.width * 0.4, pb.y + pb.height * 0.42); await p.mouse.down(); await p.mouse.move(pb.x + pb.width * 0.55, pb.y + pb.height * 0.52, { steps: 6 }); await p.mouse.up();
  await p.waitForFunction(() => window.__forge.getState().project.shots[1].stage.moment?.kind === 'loupe', null, { timeout: 5000 }).catch(() => {}); const long1 = await st('(p) => p.shots[1].duration');
  check((await moment())?.kind === 'loupe' && (await moment()).pause && long1 > long0 + 2, `« Tu l’as vu ? » : le détail encadré à la main, puis l’image s’arrête (${long0.toFixed(1)} → ${long1.toFixed(1)} s)`);
  await vivid(long1 - 0.3); await shot('loupe');
  /* the panel that comes alive, with someone in it or not; then what happens in it, and what floats, shown on the picture */
  const who = (on) => p.evaluate(async (x) => { const s = await import('/src/store.ts'); s.update((q) => { const r = q.shots[1].rect; return { ...q, pages: q.pages.map((g) => (g.id === q.shots[1].pageId ? { ...g, bodies: [], faces: x ? [{ x: r.x + r.w * 0.4, y: r.y + r.h * 0.2, w: r.w * 0.2, h: r.h * 0.4, s: 1 }] : [] } : g)) }; }); }, on);
  const alive = () => st('(p) => p.shots[1].stage?.moment?.alive ?? null'); await ctx.route(/huggingface|xethub|hf\.co/, (r) => r.abort());
  await who(false); await blocks.nth(1).click({ button: 'right', position: { x: 20, y: 25 } }); await item('Donner vie à cette case').click();
  await p.waitForFunction(() => window.__forge.getState().project.shots[1].stage.moment?.kind === 'vit', null, { timeout: 5000 }).catch(() => {}); check((await moment()).kind === 'vit', 'donner vie à une case sans personnage : sa lumière et sa profondeur vivent');
  await open('Case vivante'); await p.locator('.ctx-menu').getByText('Une alarme rouge tourne').click(); await p.waitForFunction(() => window.__forge.getState().project.shots[1].stage.moment.alive?.lamp === 'alerte', null, { timeout: 5000 }).catch(() => {}); check((await alive())?.lamp === 'alerte', 'une alarme rouge tourne dans la case');
  await open('Case vivante'); await p.locator('.ctx-menu').getByText('La case redevient fixe').click(); await p.waitForFunction(() => window.__forge.getState().project.shots[1].stage.moment?.kind !== 'vit', null, { timeout: 5000 }).catch(() => {});
  await who(true); await blocks.nth(1).click({ button: 'right', position: { x: 20, y: 25 } }); await item('Donner vie à cette case').click(); await p.waitForFunction(() => window.__forge.getState().project.shots[1].stage.moment?.kind === 'vit', null, { timeout: 5000 }).catch(() => {}); check((await moment()).kind === 'vit', 'la case prend vie');
  await open('Case vivante'); await shot('vivante'); await p.locator('.ctx-menu').getByText('Les yeux s’allument').click(); await p.waitForFunction(() => window.__forge.getState().project.shots[1].stage.moment.alive?.eyes !== undefined, null, { timeout: 5000 }).catch(() => {}); check((await alive())?.eyes > 0, 'les yeux s’allument à l’instant choisi');
  await open('Case vivante'); await item('Toucher ce qui bouge').click(); await item('Ce qui flotte').click(); await pen.waitFor({ timeout: 5000 }); const fb = await pen.boundingBox(); await p.mouse.click(fb.x + fb.width * 0.5, fb.y + fb.height * 0.45); await p.waitForFunction(() => window.__forge.getState().project.shots[1].stage.moment.alive?.taps?.length === 1, null, { timeout: 5000 }).catch(() => {}); check((await alive())?.taps?.length === 1, 'un clic sur l’image montre ce qui flotte');
  await open('Case vivante'); await p.locator('.ctx-menu').getByText('La case redevient fixe').click(); await p.waitForFunction(() => window.__forge.getState().project.shots[1].stage.moment?.kind !== 'vit', null, { timeout: 5000 }).catch(() => {}); check((await moment())?.kind !== 'vit', 'la case redevient fixe'); await ctx.unroute(/huggingface|xethub|hf\.co/);
  /* the great moment: laid, changed, its light touched on the picture, taken away */
  const big = () => st('(p) => { const s = p.shots[1], m = s.stage?.moment; return { kind: m?.kind, act: m?.act, at: m?.at, light: m?.lightAt, screen: s.stage?.mix?.screen, path: JSON.stringify(s.path ?? null), never: !!m?.never }; }'), settled = (f) => p.waitForFunction(f, null, { timeout: 5000 }).catch(() => {});
  await open('Moment fort'); await radio('Grand moment en plein écran').click(); check(await p.locator('.toast', { hasText: 'floue en plein écran' }).first().waitFor({ timeout: 5000 }).then(() => true, () => false) && (await big()).kind !== 'grand', 'une petite case serait floue : Forge le dit, rien ne change');
  await p.evaluate(async () => { const s = await import('/src/store.ts'); s.update((q) => { const g = q.pages.find((x) => x.id === q.shots[1].pageId), r = { x: 0, y: 0, w: g.width, h: g.height }, v = { cx: r.w / 2, cy: r.h / 2, vw: Math.max(r.w, r.h * 9 / 16), ease: 'smooth' }; return { ...q, shots: q.shots.map((x, i) => (i === 1 ? { ...x, rect: r, path: [{ t: 0, ...v }, { t: 1, ...v, vw: v.vw * 0.96 }], stage: { ...x.stage, aim: r } } : x)) }; }); });
  const plainPath = (await big()).path; await open('Moment fort'); await radio('Grand moment en plein écran').click(); await settled(() => window.__forge.getState().project.shots[1].stage.moment?.kind === 'grand');
  check((await big()).kind === 'grand' && !!(await big()).screen, 'grand moment : la case s’ouvre en plein écran'); await vivid(((await big()).at ?? 0) + 0.25); await shot('grand');
  await open('Grand moment'); await shot('grand-menu'); await radio('Le coup tombe').click(); await settled(() => window.__forge.getState().project.shots[1].stage.moment?.act === 'coup'); check((await big()).act === 'coup', 'le coup tombe, au même mot');
  await open('Grand moment'); await item('Toucher d’où vient la lumière').click(); await pen.waitFor({ timeout: 5000 }); const gb = await pen.boundingBox(); await p.mouse.click(gb.x + gb.width * 0.6, gb.y + gb.height * 0.4); await settled(() => !!window.__forge.getState().project.shots[1].stage.moment?.lightAt); check(!!(await big()).light, 'la lumière vient de l’endroit touché');
  await open('Grand moment'); await item('La case redevient simple').click(); await settled(() => window.__forge.getState().project.shots[1].stage.moment?.kind !== 'grand'); check((await big()).kind !== 'grand' && (await big()).never && (await big()).path === plainPath, 'la case redevient simple, avec sa caméra d’avant');
  await open('Moment fort'); await radio('Aucun').click(); await p.waitForFunction((d) => { const s = window.__forge.getState().project.shots[1]; return !s.stage.moment?.kind && Math.abs(s.duration - d) < 0.01; }, long0, { timeout: 5000 }).catch(() => {});
  check(Math.abs(await st('(p) => p.shots[1].duration') - long0) < 0.01 && !(await moment())?.kind, 'aucun : le plan retrouve sa durée exacte');
  await p.evaluate(async () => { const s = await import('/src/store.ts'); s.update((q) => ({ ...q, shots: q.shots.map((x) => ({ ...x, stage: undefined, point: undefined })) })); });

  /* keyboard: the app's shortcuts sleep while a menu is open */
  await blocks.nth(1).click({ button: 'right', position: { x: 20, y: 25 } });
  await p.keyboard.press('Delete'); check(await st('(p) => p.shots.length') === n0 + 1, 'Suppr n’efface rien tant que le menu est ouvert');
  const r0 = await st('(p) => JSON.stringify(p.shots.map((s) => s.rect))'); await p.keyboard.press('ArrowDown'); check(await p.evaluate(() => !!document.activeElement?.closest('.ctx-menu button')), 'flèches : on se déplace dans le menu');
  check(await st('(p) => JSON.stringify(p.shots.map((s) => s.rect))') === r0, 'les flèches du menu ne déplacent pas la case');
  await p.keyboard.press('Escape'); check(!(await p.locator('.ctx-menu').count()), 'Échap ferme');
  await p.locator('.tl-toolbar').getByRole('button', { name: 'Actions' }).click();
  check(await item('Dupliquer').isVisible(), 'le bouton « Actions » ouvre le même menu, sans clic droit');
  await p.mouse.click(700, 300); check(!(await p.locator('.ctx-menu').count()), 'cliquer ailleurs ferme');

  /* empty place of the timeline, near the bottom: the menu stays on screen */
  const lane = await p.locator('.tl-scroll').boundingBox();
  await p.mouse.click(lane.x + 300, lane.y + lane.height - 12, { button: 'right' });
  const box = await p.locator('.ctx-menu').boundingBox();
  check(box && box.y >= 0 && box.y + box.height <= 900 && box.x + box.width <= 1440, 'le menu reste entier à l’écran');
  await item('Placer le curseur ici').click(); check(await st('(p, u) => u.playhead > 0'), 'placer le curseur');

  /* a page, then a panel on its page */
  await p.locator('.page-item').nth(1).click({ button: 'right' }); await shot('planche');
  await item('Écarter du montage').click(); check(await st('(p) => !!p.pages[1].skip'), 'écarter une planche');
  await p.locator('.page-item').nth(1).click({ button: 'right' }); await item('Remettre dans le montage').click();
  await p.locator('.page-item').nth(1).click();
  await p.locator('.panel-rect').last().click({ button: 'right' }); await shot('case');
  const m0 = await st('(p) => p.shots.length');
  await item('Corriger la case').click(); await item('Couper en haut / bas').click();
  check(await st('(p) => p.shots.length') === m0 + 1, 'couper une case depuis la planche');

  /* preview: the frame, at the size of the export */
  await p.keyboard.press('3'); await p.locator('.screen canvas').click({ button: 'right' }); await shot('apercu');
  const [dl] = await Promise.all([p.waitForEvent('download'), item('Enregistrer cette image').click()]);
  const png = require('fs').readFileSync(await dl.path());
  check(png.readUInt32BE(16) === 1080 && png.readUInt32BE(20) === 1920, 'image enregistrée en 1080 × 1920');

  /* a circle drawn by hand on the picture */
  const at = await p.evaluate(async () => { const { layoutShots } = await import('/src/engine/timeline.ts'), s = window.__forge.getState(), t = layoutShots(s.project).find((q) => q.shot.layout === 'full' && !q.shot.diagram && q.shot.duration > 1.4); (await import('/src/engine/transport.ts')).seek(t.start + 0.4); return { id: t.shot.id, end: t.end - 0.15 }; });
  await p.locator('.screen canvas').click({ button: 'right' }); await item('Dessiner sur l’image').click(); await item('Entourer').click();
  const sc = await p.locator('.hand-pen').boundingBox(), px = (fx, fy) => [sc.x + sc.width * fx, sc.y + sc.height * fy];
  await p.mouse.move(...px(0.4, 0.45)); await p.mouse.down(); await p.mouse.move(...px(0.5, 0.5), { steps: 4 }); await shot('crayon'); await p.mouse.move(...px(0.6, 0.55), { steps: 4 }); await p.mouse.up();
  const drawn = await p.evaluate((id) => window.__forge.getState().project.shots.find((s) => s.id === id).point, at.id);
  check(drawn?.length === 1 && drawn[0].form === 'cercle' && drawn[0].own && !(await p.locator('.hand-pen').count()), 'dessiner sur l’image : le détail encadré est gardé, le crayon se range');
  await p.evaluate(async (t) => (await import('/src/engine/transport.ts')).seek(t), at.end);
  const ink = () => p.evaluate(() => { const c = document.querySelector('.screen canvas'), w = Math.round(c.width * 0.5), h = Math.round(c.height * 0.3), d = c.getContext('2d').getImageData(Math.round(c.width * 0.25), Math.round(c.height * 0.35), w, h).data; let n = 0; for (let i = 0; i < d.length; i += 4) if (d[i] > 215 && d[i + 1] > 60 && d[i + 1] < 140 && d[i + 2] < 90) n++; return n; });
  await p.waitForTimeout(500); const lit = await ink(); await shot('entoure');
  await p.keyboard.press('Control+z'); await p.waitForTimeout(500); const bare = await ink();
  check(lit > bare + 60, `le cercle se voit dans l’aperçu, Ctrl+Z l’enlève (${lit} / ${bare})`);

  /* top bar */
  await p.getByRole('button', { name: 'Fichier' }).click(); await item('Format : 9:16').click(); await p.locator('.ctx-menu').getByRole('menuitemradio', { name: /^16:9/ }).click();
  check(await st('(p) => p.format') === '16:9', 'format changé depuis « Fichier »');
  /* one main button, one « Ajouter », settings folded and kept as left */
  check((await p.locator('.topbar .btn.primary').first().innerText()).trim() === 'Ajouter ma voix' && await p.locator('.topbar .btn.primary').count() === 2, 'un seul bouton principal : la prochaine chose à faire');
  await p.getByRole('button', { name: 'Ajouter', exact: true }).click();
  const add = await item('Planches').isVisible() && await item('Musique').isVisible() && await item('Rush face caméra').isVisible(); await item('Voix').click();
  check(add && await item('M’enregistrer au prompteur').isVisible(), '« Ajouter » : planches, voix, musique, rush');
  await p.keyboard.press('Escape'); await p.keyboard.press('Escape');
  await p.evaluate(async () => (await import('/src/store.ts')).setUI({ selection: null }));
  const audio = p.locator('.insp-fold', { hasText: 'Audio' });
  check(await audio.getAttribute('aria-expanded') === 'false', 'réglages secondaires repliés'); await audio.click();
  check(await p.getByText('Volume des bruitages').isVisible() && await p.evaluate(() => JSON.parse(localStorage.getItem('forge.folds')).Audio === true), 'un clic les ouvre, Forge s’en souvient');
  await p.getByRole('button', { name: 'Outils' }).click(); await item('Réglages').click();
  check(await p.locator('.modal').first().waitFor({ timeout: 10000 }).then(() => true, () => false), 'Outils → Réglages');
  check(!errs.length, `aucune erreur (${errs.join(' | ')})`);
  await b.close();
  console.log(fails.length ? `\n${fails.length} échec(s)` : '\nMenus : tout est bon'); process.exit(fails.length ? 1 : 0);
})().catch((e) => { console.error('ÉCHEC', e.message); process.exit(1); });
