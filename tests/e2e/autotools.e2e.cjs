// The tools the automatic edit uses by itself (on an explanation; a story keeps to its drawings): the scene of what the voice describes, laid on the very words; small
// pages kept and drawn twice as large in the background (network: waifu2x, 5 MB), without an undo step of their own.
//   node tests/e2e/autotools.e2e.cjs [port]
const { chromium } = require('playwright');
const { comicPages, toneWav } = require('./fixtures.cjs');
const port = process.argv[2] || '5199';
const fails = []; const T0 = Date.now();
const check = (ok, what) => { console.log(`${ok ? '✓' : '✗'} ${what}  [${((Date.now() - T0) / 1000).toFixed(0)} s]`); if (!ok) fails.push(what); };

(async () => {
  const b = await chromium.launch(), ctx = await b.newContext({ viewport: { width: 1600, height: 900 } });
  const imgs = await comicPages(ctx, 2), p = await ctx.newPage(), errs = []; p.on('pageerror', (e) => errs.push(e.message));
  await p.goto(`http://localhost:${port}/`); await p.waitForFunction(() => !!globalThis.__forgeQueue, null, { timeout: 60000 });
  const S = ['Un homme marche seul dans la nuit.', 'Personne ne le regarde.', 'Sauf un sauf un homme seul.', 'Ce soir les deux planètes se heurtent dans le noir.', 'Il ne reste que lui.'], words = [];
  let t = 0.2; for (const sen of S) { for (const w of sen.split(' ')) { words.push({ w, s: +t.toFixed(2), e: +(t + 0.4).toFixed(2) }); t += 0.5; } t += 0.3; }
  await p.evaluate(async ({ b64, words }) => {
    const D = await import('/src/lib/direct.ts'), St = await import('/src/store.ts');
    await D.importAudioAuto([new File([Uint8Array.from(atob(b64), (c) => c.charCodeAt(0))], 'DJI_01.WAV', { type: 'audio/wav' })]);
    St.update((x) => ({ ...x, subject: 'explication', audio: x.audio.map((c) => ({ ...c, words })) }));
  }, { b64: toneWav(Math.ceil(t) + 1).buffer.toString('base64'), words });
  await p.evaluate(async (pages) => {
    const dt = new DataTransfer(), bin = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
    for (const pg of pages) dt.items.add(new File([bin(pg.b64)], pg.name, { type: 'image/png' }));
    window.dispatchEvent(new DragEvent('drop', { dataTransfer: dt, cancelable: true }));
  }, imgs.map((i) => ({ name: i.name, b64: i.buffer.toString('base64') })));
  for (let i = 0; i < 480; i++) { const s = await p.evaluate(() => import('/src/lib/direct.ts').then((D) => D.directState())); if (s.step === 'fini' || s.error) break; await p.waitForTimeout(500); }
  const r = await p.evaluate(async () => {
    const { layoutShots } = await import('/src/engine/timeline.ts'), { createRenderer } = await import('/src/engine/render.ts'), D = await import('/src/lib/direct.ts'), x = window.__forge.getState().project, tl = layoutShots(x), d = tl.find((q) => q.shot.diagram);
    const c = document.createElement('canvas'); c.width = 270; c.height = 480; const g = c.getContext('2d', { willReadFrequently: true });
    let lit = 0; if (d) { createRenderer(270, 480).draw(g, x, (d.start + d.end) / 2); const q = g.getImageData(0, 0, 270, 480).data; for (let i = 0; i < q.length; i += 4) if (q[i] + q[i + 1] + q[i + 2] > 150) lit++; }
    return { err: D.directState().error, at: d?.start, kind: d?.shot.diagram.comp, why: d?.shot.why, lit, end: tl.at(-1).end, ...(await import('/src/engine/narration.ts').then((N) => { const ws = N.narrationWords(x); return { said: ws.find((w) => w.w === 'deux')?.s, last: ws.at(-1).e }; })), skipped: x.pages.filter((g2) => g2.skip).length, past: window.__forge.getState().past.length, restore: D.canRestore() };
  });
  check(!r.err && r.kind === 'collision' && Math.abs(r.at - r.said) < 1, `deux mondes qui se heurtent, sur les mots mêmes (${r.at?.toFixed(1)} s, dit à ${r.said?.toFixed(1)} s) : ${r.why}`);
  check(r.lit > 4000, `la scène est dessinée (${r.lit} points clairs)`);
  check(r.end >= r.last - 0.05, `la vidéo couvre toute la voix, nettoyée (${r.end.toFixed(1)} s pour ${r.last.toFixed(1)} s)`);
  check(r.skipped === 0, 'les petites pages restent dans le montage, Forge peut les agrandir');
  const toast = await p.locator('.toast', { hasText: 'Forge a aussi fait' }).innerText().catch(() => '');
  check(/schéma posé sur ta voix/.test(toast) && /en cours d’agrandissement/.test(toast), `Forge dit ce qu’il a fait (${toast.trim()})`);
  await p.waitForFunction(() => window.__forge.getState().project.pages.some((g) => g.fine), null, { timeout: 240000, polling: 1000 }).catch(() => undefined);
  const f = await p.evaluate(async () => { const s = window.__forge.getState(), D = await import('/src/lib/direct.ts'); return { fine: s.project.pages.filter((g) => g.fine).length, past: s.past.length, restore: D.canRestore() }; });
  check(f.fine > 0, `pages agrandies en arrière-plan (${f.fine})`);
  check(f.past === r.past && f.restore === r.restore && r.restore, 'sans étape d’annulation en plus : « Remettre » marche toujours (' + [r.past, f.past, r.restore, f.restore].join(', ') + ')');
  await p.evaluate(() => import('/src/store.ts').then((s) => { s.undo(); })); 
  check(await p.evaluate(() => window.__forge.getState().project.pages.some((g) => g.fine)), 'annuler autre chose garde la page nette');
  check(!errs.length, `aucune erreur de page ${errs.join(' | ')}`);
  await b.close(); console.log(fails.length ? `\n${fails.length} échec(s)` : '\nTout est bon'); process.exit(fails.length ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
