// The music library, end to end: a sound and a video (only its sound is kept) added through the window, a title
// changed, everything saved in one pack, deleted, then brought back by that pack; a second drop adds nothing twice.
//   node tests/e2e/music.e2e.cjs [port]
const { chromium } = require('playwright');
const { toneWav } = require('./fixtures.cjs');
const port = process.argv[2] || '5199';
const fails = []; const T0 = Date.now();
const check = (ok, what) => { console.log(`${ok ? '✓' : '✗'} ${what}  [${((Date.now() - T0) / 1000).toFixed(0)} s]`); if (!ok) fails.push(what); };

(async () => {
  const b = await chromium.launch(); const ctx = await b.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true });
  const p = await ctx.newPage(); const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  await p.goto(`http://localhost:${port}/`); await p.waitForFunction(() => !!globalThis.__forge, null, { timeout: 150000 });
  // a small video with sound, made here (no file of anyone in the repository)
  const video = Buffer.from(await p.evaluate(async () => {
    return (await import('/tests/e2e/video-fixture.ts')).soundVideo();
  }), 'base64');
  await p.evaluate(() => import('/src/store.ts').then((s) => s.setUI({ libraryOpen: true })));
  const input = p.getByLabel('Musiques à ajouter');
  await input.setInputFiles([{ ...toneWav(12), name: 'Tambours.wav' }, { name: 'Clip.mp4', mimeType: 'video/mp4', buffer: video }]);
  const titles = () => p.getByLabel('Titre', { exact: true }).evaluateAll((a) => a.map((i) => i.value).sort());
  await p.waitForFunction(() => document.querySelectorAll('input[aria-label="Titre"]').length === 2, null, { timeout: 60000 });
  check((await titles()).join() === 'Clip,Tambours', 'un son et une vidéo ajoutés');
  const kept = await p.evaluate(async () => {
    const L = await import('/src/engine/library.ts'), M = await import('/src/engine/media.ts');
    const t = (await L.listTracks()).find((x) => x.name === 'Clip'), blob = await M.mediaBlob(t.mediaId);
    return { type: blob.type, size: blob.size, duration: t.duration, from: t.from, to: t.to };
  });
  check(kept.type === 'audio/mp4' && kept.size < video.length * 0.8 && Math.abs(kept.duration - 12) < 0.3, `de la vidéo, seul le son est gardé (${kept.size} octets sur ${video.length}, ${kept.duration} s)`);
  check(kept.from > 1.5 && kept.from < 2.1, `le silence du début est repéré (la musique part à ${kept.from} s)`);
  const one = p.getByLabel('Titre', { exact: true }).nth(await p.getByLabel('Titre', { exact: true }).evaluateAll((a) => a.findIndex((i) => i.value === 'Clip')));
  await one.fill('Nuit de pluie'); await one.press('Enter');
  await p.waitForFunction(() => [...document.querySelectorAll('input[aria-label="Titre"]')].some((i) => i.value === 'Nuit de pluie'));
  const dl = p.waitForEvent('download'); await p.getByRole('button', { name: 'Sauver le pack' }).click();
  const file = await dl, buf = require('node:fs').readFileSync(await file.path());
  check(/\.forgemusic$/.test(file.suggestedFilename()) && buf.length > 1000, `pack enregistré (${file.suggestedFilename()})`);
  await p.evaluate(async () => { const L = await import('/src/engine/library.ts'); for (const t of await L.listTracks()) await L.deleteTrack(t.id); });
  const pack = { name: 'mes-musiques.forgemusic', mimeType: 'application/octet-stream', buffer: buf };
  await input.setInputFiles([pack]);
  await p.waitForFunction(() => document.querySelectorAll('input[aria-label="Titre"]').length === 2, null, { timeout: 60000 });
  check((await titles()).join() === 'Nuit de pluie,Tambours', 'le pack ramène les musiques avec leurs titres');
  await input.setInputFiles([pack]); await p.locator('.toast', { hasText: '2 déjà là' }).waitFor({ timeout: 20000 });
  check((await titles()).length === 2, 'le même pack ajouté deux fois : aucun doublon');
  const played = await p.evaluate(async () => {
    const L = await import('/src/engine/library.ts'), M = await import('/src/engine/media.ts');
    const t = (await L.listTracks()).find((x) => x.name === 'Nuit de pluie'); await M.ensureMedia(t.mediaId, 'audio');
    return !!M.getAudio(t.mediaId) && L.musicClips(t, 20).every((c) => c.offset === t.from);
  });
  check(played, 'la musique du pack se lit, à partir de son vrai début');
  await input.setInputFiles([{ name: 'faux.forgemusic', mimeType: 'application/octet-stream', buffer: Buffer.from('rien') }]);
  await p.locator('.toast', { hasText: 'pack de musiques illisible' }).waitFor({ timeout: 20000 });
  check((await titles()).length === 2, 'un pack abîmé est refusé clairement, rien ne change');
  check(!errs.length, `aucune erreur (${errs.join(' ; ')})`);
  await b.close();
  if (fails.length) { console.log(`\n${fails.length} échec(s)`); process.exit(1); } console.log('\nmusiques : tout est bon');
})().catch((e) => { console.error(e); process.exit(1); });
