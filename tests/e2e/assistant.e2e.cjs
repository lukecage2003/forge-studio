// A real conversation with the assistant, offline: question, problems with their fix, « oui » applies,
// a plain-French order opens the right tool, the exchange is kept when the window is closed.
//   node tests/e2e/assistant.e2e.cjs [port]
const { chromium } = require('playwright');
const port = process.argv[2] || '5199';
const fails = []; const check = (ok, what) => { console.log(`${ok ? '✓' : '✗'} ${what}`); if (!ok) fails.push(what); };
(async () => {
  const b = await chromium.launch(); const p = await b.newPage({ viewport: { width: 1440, height: 900 } }); const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  await p.goto(`http://localhost:${port}/`); await p.waitForFunction(() => !!globalThis.__forgeQueue, null, { timeout: 150000 });
  await p.evaluate(async () => {
    const S = await import('/src/store.ts');
    S.update((x) => ({ ...x, shots: [S.newShot(x, { id: 'a', duration: 4, caption: { ...S.newShot(x, {}).caption, text: 'Thor' } }), S.newShot(x, { id: 'b', duration: 9 }), S.newShot(x, { id: 'c', duration: 3 })],
      pages: x.pages.length ? x.pages : [{ id: 'pg', name: 'p', mediaId: 'none', width: 10, height: 10 }],
      subtitles: [{ id: 's1', s: 1, e: 3, text: 'Thor perd son marteau.', words: [] }], subtitleStyle: { ...x.subtitleStyle, on: false } }));
    S.setUI({ assistantOpen: true });
  });
  const box = p.getByLabel('Demande à l’assistant'); await box.waitFor();
  const say = async (t) => { const n = await p.locator('.chat-forge').count(); await box.fill(t); await box.press('Enter'); await p.waitForFunction((k) => document.querySelectorAll('.chat-forge').length > k, n, { timeout: 30000 }); return p.locator('.chat-forge').last(); };
  const proj = (f) => p.evaluate(f);
  check((await (await say('combien de plans ?')).innerText()).includes('3 plans'), 'une question a sa réponse');
  let m = await say('qu’est-ce qui ne va pas ?');
  check((await m.innerText()).includes('Pas encore de voix') && await m.getByText('Afficher les sous-titres').count() > 0, 'les vrais problèmes, avec leur correction');
  if (process.env.SHOT) await p.screenshot({ path: process.env.SHOT });
  m = await say('plan 2 : 5 s, transition fondu');
  check(await m.locator('.sg').count() === 2, 'une demande précise donne deux propositions');
  check((await proj(async () => (await import('/src/store.ts')).getState().project.shots[1].duration)) === 9, 'rien ne change avant l’accord');
  await say('oui vas-y');
  const s = await proj(async () => { const x = (await import('/src/store.ts')).getState().project.shots[1]; return [x.duration, x.transition]; });
  check(s[0] === 5 && s[1] === 'fade', '« oui » applique les deux');
  m = await say('plan 1 : 6 s et plan 3 : 2 s, puis exporte ma vidéo');
  check(await m.locator('.sg').count() + await m.locator('.chat-cmd').count() >= 3, 'plusieurs demandes dans une phrase : un plan en étapes');
  const long = () => proj(async () => (await import('/src/store.ts')).getState().project.shots.map((x) => x.duration).join());
  const was = await long(); m = await say('oui vas-y'); const now = await long();
  check(was !== now && now.startsWith('6,') && now.endsWith(',2') && /La vidéo passe de/.test(await m.innerText()), `tout est appliqué puis contrôlé (${was} → ${now})`);
  await proj(async () => (await import('/src/store.ts')).undo());
  check(await long() === was, 'un seul Ctrl+Z annule tout le plan');
  m = await say('raconte-moi pourquoi Odin a banni Thor');
  check(/sans IA|pas sûr/.test(await m.innerText()), 'une question hors du montage : il le dit, sans inventer');
  await p.getByRole('button', { name: 'Fermer' }).first().click();
  await proj(async () => (await import('/src/store.ts')).setUI({ assistantOpen: true }));
  check(await p.locator('.chat-me').count() === 7, 'la conversation est gardée');
  m = await say('exporte ma vidéo'); await m.locator('.chat-cmd').first().click();
  check(await proj(async () => !!(await import('/src/store.ts')).getState().ui.exportOpen), 'une demande en français ouvre le bon outil');
  check(!errs.length, `aucune erreur (${errs.join(' | ')})`);
  await b.close(); console.log(fails.length ? `\nÉCHEC : ${fails.join(', ')}` : '\nConversation : tout est bon'); process.exit(fails.length ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
