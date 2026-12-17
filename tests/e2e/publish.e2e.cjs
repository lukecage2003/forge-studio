// « Prêt à publier », end to end against the dev server: a 2-minute narrated edit gets its checks,
// its publication texts, two parts (the full project kept), and the same video in the other language
// with the same pictures sentence by sentence (the prompter then opens).
//   node tests/e2e/publish.e2e.cjs [port] [screenshot.png]
const { chromium } = require('playwright');
const { comicPages } = require('./fixtures.cjs');
const port = process.argv[2] || '5199';
const shot = process.argv[3];
const fails = []; const T0 = Date.now();
const check = (ok, what) => { console.log(`${ok ? '✓' : '✗'} ${what}  [${((Date.now() - T0) / 1000).toFixed(0)} s]`); if (!ok) fails.push(what); };

(async () => {
  const b = await chromium.launch(); const ctx = await b.newContext({ viewport: { width: 1896, height: 870 } });
  const imgs = await comicPages(ctx, 4);
  const p = await ctx.newPage(); const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  await p.goto(`http://localhost:${port}/`); await p.waitForFunction(() => !!globalThis.__forgeQueue, null, { timeout: 60000 });
  await p.locator('input[type=file][accept*="pdf"]').setInputFiles(imgs);
  await p.waitForFunction(() => { const q = globalThis.__forgeQueue; const pr = window.__forge.getState().project; return pr.shots.length > 0 && q.active(pr.id).length === 0; }, null, { timeout: 180000, polling: 250 });
  // a narrated 2-minute edit in English: 24 sentences of 5 s, one shot each
  await p.evaluate(() => import('/src/store.ts').then((s) => s.update((x) => {
    const S = (i) => (i === 11 ? 'What could stop a god?' : i === 12 ? 'But five heroes had a plan.' : `Sentence number ${i} tells the story.`);
    const panels = x.shots.filter((sh) => sh.pageId);
    const shots = Array.from({ length: 24 }, (_, i) => ({ ...panels[i % panels.length], id: `sh${i}`, duration: 5, transition: 'cut', motion: 'zoom-in' }));
    const subtitles = Array.from({ length: 24 }, (_, i) => { const ws = S(i).split(' '), s0 = i * 5; return { s: s0, e: s0 + ws.length * 0.6, text: S(i), words: ws.map((w, k) => ({ w, s: s0 + k * 0.6, e: s0 + (k + 1) * 0.6 - 0.05 })) }; });
    return { ...x, name: 'Galactus', lang: 'en', script: Array.from({ length: 24 }, (_, i) => S(i)).join(' '), shots, subtitles,
      audio: [{ id: 'v', kind: 'voice', name: 'voix', mediaId: 'none', start: 0, offset: 0, duration: 120, sourceDuration: 120, volume: 1, fadeIn: 0.01, fadeOut: 0.02 }] };
  })));
  await p.getByRole('button', { name: /^Publier$/ }).click();
  await p.locator('.publish-modal').waitFor({ timeout: 15000 });
  const txt = await p.locator('.publish-modal').innerText();
  check(/Voix enregistrée/.test(txt) && /Langue : anglais/.test(txt), 'contrôles affichés (voix, langue)');
  check(/120 s : long pour TikTok/.test(txt) && /Coupure à 5\d s/.test(txt), 'vidéo longue : deux parties proposées près du milieu');
  check(await p.getByRole('button', { name: 'Exporter la vidéo et les textes' }).isEnabled(), 'export possible (aucun point bloquant)');
  await p.getByRole('tab', { name: 'Instagram Reels' }).click();
  check(/#/.test(await p.locator('.pub-post').innerText()), 'texte de publication Reels avec hashtags');
  if (shot) await p.screenshot({ path: shot });
  // hook variants: copies saved next to the project (or a clear message when no other strong panel exists)
  await p.getByRole('button', { name: 'Créer les accroches B et C' }).click();
  const said = await p.getByText(/Accroches? B.* créées|Pas d’autre image assez forte/).first().innerText({ timeout: 20000 });
  const hookNames = await p.evaluate(async () => (await (await import('/src/lib/studio.ts')).listProjects()).map((m) => m.name).filter((n) => /accroche/.test(n)));
  // either copies were saved, or the message says why none could be made (never a silent nothing)
  check(/créées/.test(said) ? hookNames.length >= 1 : /Pas d’autre image/.test(said) && hookNames.length === 0, `accroches : ${hookNames.join(' · ') || said}`);
  check(await p.evaluate(() => window.__forge.getState().project.name) === 'Galactus', 'le projet ouvert reste celui d’origine après les accroches');
  // two parts: part 1 opened, part 2 saved, the full project kept
  const fullId = await p.evaluate(() => window.__forge.getState().project.id);
  await p.getByRole('button', { name: 'Créer les deux parties' }).click();
  await p.waitForFunction(() => /part 1\/2/.test(window.__forge.getState().project.name), null, { timeout: 20000 });
  const names = await p.evaluate(async () => (await (await import('/src/lib/studio.ts')).listProjects()).map((m) => m.name));
  check(names.some((n) => /Galactus \(part 2\/2\)/.test(n)) && names.some((n) => n === 'Galactus'), `partie 2 enregistrée, projet complet gardé (${names.join(' · ')})`);
  const part1 = await p.evaluate(() => { const x = window.__forge.getState().project; return { subs: x.subtitles.length, last: x.subtitles[x.subtitles.length - 1].text, id: x.id }; });
  check(part1.subs === 12 && part1.last === 'What could stop a god?' && part1.id !== fullId, `la partie 1 finit sur la question (${part1.subs} phrases)`);
  // the same video in French: same pictures, the prompter opens
  await p.locator('.publish-modal textarea').fill(Array.from({ length: 12 }, (_, i) => `La phrase numéro ${i} raconte l’histoire.`).join(' '));
  check(/12 phrases \(12 dans l’original\)/.test(await p.locator('.publish-modal').innerText()), 'même nombre de phrases annoncé');
  await p.getByRole('button', { name: 'Créer la version FR' }).click();
  await p.locator('.rec-modal').waitFor({ timeout: 20000 });
  const fr = await p.evaluate(() => { const x = window.__forge.getState().project; return { name: x.name, lang: x.lang, voice: x.audio.filter((a) => a.kind === 'voice').length, picks: x.twin?.picks.length }; });
  check(fr.lang === 'fr' && /\(FR\)$/.test(fr.name) && fr.voice === 0 && fr.picks === 12, `version française : ${JSON.stringify(fr)}`);
  check(/La phrase numéro 0/.test(await p.locator('.rec-modal').innerText()), 'le prompteur affiche le script français');
  check(errs.length === 0, `aucune erreur de page ${errs.slice(0, 2).join(' | ')}`);
  await b.close();
  if (fails.length) { console.error('✗ ' + fails.length + ' échec(s)'); process.exit(1); }
})().catch((e) => { console.error('✗ ÉCHEC', e.message); process.exit(1); });
