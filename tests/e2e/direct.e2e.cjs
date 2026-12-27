// Montage direct, end to end: the user drops their comics and a recording named like a DJI Mic file. The
// recording is filed as the voice (never as music), the chest-mic EQ is set, and the edit is made by itself
// as soon as voice and pages are both there; it is one undoable change.
// (The transcription itself is checked on a real take by hand: here the words are given, so CI never
// downloads the 80 MB speech model.)
//   node tests/e2e/direct.e2e.cjs [port] [screenshot.png]
const { chromium } = require('playwright');
const { comicPages, toneWav } = require('./fixtures.cjs');
const port = process.argv[2] || '5199';
const shot = process.argv[3];
const fails = []; const T0 = Date.now();
const check = (ok, what) => { console.log(`${ok ? '✓' : '✗'} ${what}  [${((Date.now() - T0) / 1000).toFixed(0)} s]`); if (!ok) fails.push(what); };

(async () => {
  const b = await chromium.launch(); const ctx = await b.newContext({ viewport: { width: 1896, height: 870 } });
  const imgs = await comicPages(ctx, 3);
  const p = await ctx.newPage();
  // FORGE_OFFLINE=1: no model can be downloaded (every CDN refused); FORGE_OFFLINE=langues: Tesseract itself
  // arrives but not its language files. The edit must still finish, without the balloons.
  const off = process.env.FORGE_OFFLINE;
  if (off) await ctx.route(off === 'langues' ? /@tesseract\.js-data|tessdata\.projectnaptha\.com|onnxruntime-web|huggingface/ : /cdn\.jsdelivr\.net|tessdata\.projectnaptha\.com|huggingface\.co/, (r) => r.abort());
  const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  await p.goto(`http://localhost:${port}/`); await p.waitForFunction(() => !!globalThis.__forgeQueue, null, { timeout: 60000 });
  await p.locator('.welcome-slots').waitFor({ timeout: 20000 });
  const w = await p.locator('.welcome-card').innerText();
  check(/Ta voix/.test(w) && /Tes planches/.test(w) && !/rush face caméra/.test(w), 'accueil : « Ta voix » et « Tes planches », plus de « rush face caméra »');
  // the voice first (from the welcome slot), named like a DJI Mic 2 recording
  // the words of that voice (what the transcription gives): one misheard, a restart (« Sauf un… sauf un
  // homme seul. ») and a long blank after the first sentence; the sound has voice under the words only
  const S = ['Galactus arrive sur Terre.', 'Personne ne peut l’arrêter.', 'Sauf un sauf un homme seul.', 'Il va tout risquer.'];
  const heard = []; { let t = 0.2; for (const sen of S) { for (const ww of sen.split(' ')) { heard.push({ w: ww === 'l’arrêter.' ? 'la rêter.' : ww, s: +t.toFixed(2), e: +(t + 0.4).toFixed(2) }); t += 0.5; } if (sen.startsWith('Galactus')) t += 1.4; } }
  const tone = toneWav(10);
  for (let i = 0, sr = 44100; i < 10 * sr; i++) { const t = i / sr; if (!heard.some((w) => t >= w.s && t < w.e + 0.04)) tone.buffer.writeInt16LE(0, 44 + i * 2); }
  await p.evaluate(async ({ b64 }) => {
    const D = await import('/src/lib/direct.ts');
    await D.importAudioAuto([new File([Uint8Array.from(atob(b64), (c) => c.charCodeAt(0))], 'DJI_28_20261218_195527.WAV', { type: 'audio/wav' })]);
  }, { b64: tone.buffer.toString('base64') });
  const a = await p.evaluate(() => { const x = window.__forge.getState().project; return { kinds: x.audio.map((c) => c.kind), mic: x.mix?.mic, voice: x.mix?.voice }; });
  check(a.kinds.join() === 'voice' && a.mic === 'lav' && a.voice === 'radio', `fichier DJI rangé comme voix, micro-cravate, voix radio (${JSON.stringify(a)})`);
  // the words of that voice (what the transcription gives), then the comics dropped on the window
  await p.evaluate((words) => import('/src/store.ts').then((s) => s.update((x) => ({ ...x, audio: x.audio.map((c) => ({ ...c, words })) }))), heard);
  await p.evaluate(async (pages) => {
    const dt = new DataTransfer(); const bin = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
    for (const pg of pages) dt.items.add(new File([bin(pg.b64)], pg.name, { type: 'image/png' }));
    window.dispatchEvent(new DragEvent('drop', { dataTransfer: dt, cancelable: true }));
  }, imgs.map((i) => ({ name: i.name, b64: i.buffer.toString('base64') })));
  await p.locator('.direct-steps').first().waitFor({ timeout: 30000 });
  check(/Lecture des planches|Montage phrase par phrase|Écoute de ta voix/.test(await p.locator('.direct-steps').first().innerText()), 'les étapes du montage s’affichent');
  for (let i = 0; i < 480; i++) {
    const s = await p.evaluate(() => import('/src/lib/direct.ts').then((D) => D.directState()));
    if (s.step === 'fini' || s.error) break;
    await p.waitForTimeout(500);
  }
  const st = await p.evaluate(async () => { const D = await import('/src/lib/direct.ts'); const x = window.__forge.getState().project; return { st: D.directState(), shots: x.shots.filter((s) => s.match).length, subs: x.subtitles.length, mode: window.__forge.getState().ui.mode }; });
  check(st.st.step === 'fini' && !st.st.error, `montage fait tout seul (${st.st.detail || st.st.error})`);
  if (off) check(await p.locator('.toast', { hasText: 'Bulles non lues' }).count() > 0, 'hors ligne : Forge dit que les bulles n’ont pas été lues');
  check(st.shots >= 4 && st.subs > 0 && st.mode === 'preview', `chaque phrase a sa case, sous-titres, aperçu ouvert (${st.shots} plans associés, ${st.subs} sous-titres)`);
  // the staging: each idea filmed in its page, in different ways; then « Classique » puts one panel per shot back, as one undo step
  const staged = await p.evaluate(() => { const x = window.__forge.getState().project; return { id: x.staging, treats: x.shots.map((s) => s.stage?.treat), rich: x.mix?.rich, why: x.shots[0].why, plain: x.shots.every((s) => s.stage?.plain && s.shake === 0), over: (x.overlays || []).filter((o) => o.auto).length }; });
  check(staged.id === 'cases' && staged.treats.every(Boolean) && staged.plain && staged.over === 0 && /^(Mise en scène|Ouverture)/.test(staged.why), `mise en scène « Case par case » : chaque case découpée, rien par-dessus, expliquée (${staged.treats.join(', ')})`);
  check(staged.rich === true, 'voix d’antenne activée sur une prise donnée telle quelle');
  await p.locator('.finishing button', { hasText: 'Style' }).click();
  const pick = p.locator('label.alone', { hasText: 'Mise en scène' }).locator('select');
  // the angle: chosen from the story and remembered; another one gives another edit on the same voice, one undo step
  const angle = p.locator('label.alone', { hasText: 'Parti pris' }).locator('select');
  const look = () => p.evaluate(() => { const x = window.__forge.getState().project; return { angle: x.angle, id: x.id, dur: x.shots.reduce((n, s) => n + s.duration, 0), sig: x.shots.map((s) => `${s.stage?.treat}${JSON.stringify(s.path)}`).join('|'), used: JSON.parse(localStorage.getItem('forge.angles') || '[]') }; });
  const an0 = await look(), next = an0.angle === 'intime' ? 'voyage' : 'intime';
  check(!!an0.angle && await angle.inputValue() === an0.angle && an0.used[0]?.a === an0.angle && an0.used[0]?.p === an0.id, `parti pris choisi selon l’histoire et retenu (${an0.angle})`);
  await angle.selectOption(next); const an1 = await look();
  check(an1.angle === next && an1.sig !== an0.sig && Math.abs(an1.dur - an0.dur) < 0.05 && an1.used.length === 1 && an1.used[0].a === next, `autre parti pris (${next}) : autre montage, même durée`);
  await p.keyboard.press('Control+z'); const an2 = await look();
  check(an2.angle === an0.angle && an2.sig === an0.sig, 'parti pris : Ctrl+Z rend le montage d’avant');
  // the identity: an opening chosen and remembered, changed from the menu, undone; the alert before the export
  // when the last video had the same recipe, and the button that makes this one different
  const opening = p.locator('label.alone', { hasText: 'Ouverture' }).locator('select');
  const own = () => p.evaluate(() => { const x = window.__forge.getState().project; return { op: x.opening, dur: +x.shots.reduce((n, s) => n + s.duration, 0).toFixed(2), back: x.shots.at(-1)?.back ?? 0, sig: JSON.stringify(x.shots), fx: x.fx.some((f) => f.id === 'opn_question'), past: JSON.parse(localStorage.getItem('forge.videos') || '[]') }; });
  const op0 = await own(), free = await opening.locator('option:not([disabled])').evaluateAll((o) => o.map((x) => x.value));
  check(!!op0.op && await opening.inputValue() === op0.op && op0.past.length === 1 && op0.past[0].opening === op0.op, `ouverture choisie et vidéo retenue (${op0.op} ; possibles : ${free.join(', ')})`);
  const other = free.find((o) => o !== op0.op);
  check(!!other, 'une autre ouverture est possible');
  if (other) {
    await opening.selectOption(other); const op1 = await own();
    check(op1.op === other && op1.dur === op0.dur && (op1.sig !== op0.sig || op1.fx !== op0.fx), `autre ouverture (${other}) : même durée`);
    await p.keyboard.press('Control+z'); check((await own()).sig === op0.sig, 'ouverture : Ctrl+Z rend le montage d’avant');
  }
  await p.evaluate(async () => {
    const { fingerprint } = await import('/src/engine/identity.ts'), x = window.__forge.getState().project;
    localStorage.setItem('forge.videos', JSON.stringify([{ ...fingerprint(x, ''), p: 'autre', name: 'Ma dernière vidéo' }]));
    (await import('/src/store.ts')).setUI({ exportOpen: true });
  });
  const near = p.locator('.qc-row', { hasText: 'Trop semblable à « Ma dernière vidéo »' }); await near.waitFor({ timeout: 15000 });
  await near.getByRole('button', { name: 'Rendre différent' }).click();
  await p.waitForFunction((sig) => JSON.stringify(window.__forge.getState().project.shots) !== sig, op0.sig, { timeout: 15000 });
  const op2 = await own();
  check(op2.dur === op0.dur && op2.sig !== op0.sig && op2.op === 'direct', `« Rendre différent » : autres mouvements, même durée, toujours ouvert sur sa première case (${op2.op})`);
  await p.evaluate(() => import('/src/store.ts').then((s) => { s.undo(); s.setUI({ exportOpen: false }); }));
  check((await own()).sig === op0.sig, '« Rendre différent » : une seule annulation rend tout');
  // another staging from the menu: the ideas filmed in their pages, one undo step
  await pick.selectOption('cinema');
  const cine = await p.evaluate(() => { const x = window.__forge.getState().project; return { id: x.staging, treats: x.shots.map((s) => s.stage?.treat), dur: +x.shots.reduce((n, s) => n + s.duration, 0).toFixed(2) }; });
  // the way back to the first picture (engine/loop) is written on the last shot: « Case par case » alone has it
  check(cine.id === 'cinema' && cine.treats.every(Boolean) && new Set(cine.treats).size >= 2 && Math.abs(cine.dur - (op0.dur - op0.back)) < 0.02, `mise en scène « Cinéma » : variée, même durée (${cine.treats.join(', ')})`);
  await p.keyboard.press('Control+z'); check((await own()).sig === op0.sig, 'mise en scène : Ctrl+Z rend « Case par case »');
  await pick.selectOption('classique');
  // the panel alone: in the middle of every shot, one panel colour only (each panel of a test page has its own)
  const seen = await p.evaluate(async () => {
    const x = window.__forge.getState().project;
    const { createRenderer } = await import('/src/engine/render.ts'), { layoutShots } = await import('/src/engine/timeline.ts');
    const rd = createRenderer(360, 640), c = document.createElement('canvas'); c.width = 360; c.height = 640;
    const g = c.getContext('2d', { willReadFrequently: true });
    const plain = { ...x, subtitles: [], fx: [], overlays: [], look: { ...x.look, vignette: 0, grain: 0, grade: 'natural' } };
    const COL = [[217, 83, 43], [47, 98, 201], [58, 154, 91], [166, 63, 181]];
    return { alone: x.alone, moves: x.shots.filter((q) => q.inPage).length, shots: layoutShots(x).filter((t) => t.shot.pageId && !t.shot.inPage).map((t) => {
      rd.draw(g, plain, t.start + t.shot.duration * 0.8);
      const d = g.getImageData(0, 0, 360, 640).data, n = [0, 0, 0, 0];
      for (let i = 0; i < d.length; i += 4) { const k = COL.findIndex((q) => Math.abs(d[i] - q[0]) + Math.abs(d[i + 1] - q[1]) + Math.abs(d[i + 2] - q[2]) < 40); if (k >= 0) n[k]++; }
      return n.filter((v) => v > 60).length;
    }) };
  });
  check(seen.alone === true && seen.shots.length > 0 && seen.shots.every((n) => n === 1), `« Classique » : une seule case à l’écran, sauf quand la caméra voyage dans la page (cases visibles par plan : ${seen.shots.join(', ')} ; ${seen.moves} voyage(s))`);
  await p.keyboard.press('Control+z');
  check(await p.evaluate(() => window.__forge.getState().project.staging) === 'cases' && await pick.inputValue() === 'cases', 'mise en scène : après « Classique », Ctrl+Z la rend');
  await p.evaluate(() => localStorage.removeItem('forge.staging'));
  if (shot) await p.screenshot({ path: shot });
  // the voice cleaned by itself: the restart and the long blank are gone, and « Remettre » gives them back
  // (one more piece for each strong panel held back: the voice waits an instant before it)
  await p.locator('.finishing .cleaned').waitFor({ timeout: 10000 });
  const cl = await p.locator('.finishing .cleaned').innerText();
  const v1 = await p.evaluate(() => { const x = window.__forge.getState().project; return { voice: x.audio.filter((a) => a.kind === 'voice').length, held: x.shots.filter((q) => q.stage?.moment?.still).length, subs: x.subtitles.map((y) => y.text).join(' ') }; });
  check(/1 répétition/.test(cl) && /1 blanc/.test(cl) && v1.voice === 3 + v1.held && !/[Ss]auf un sauf un/.test(v1.subs) && /Sauf un homme seul/.test(v1.subs), `voix nettoyée toute seule : « ${cl.replace(/\s+/g, ' ')} », sous-titres « …${v1.subs.slice(40, 100)}… »`);
  await p.locator('.finishing .cleaned button', { hasText: 'Remettre' }).click();
  await p.waitForFunction(() => window.__forge.getState().project.audio.filter((a) => a.kind === 'voice').length === 1, null, { timeout: 5000 }).catch(() => undefined);
  const v2 = await p.evaluate(() => window.__forge.getState().project.audio.filter((a) => a.kind === 'voice').length);
  check(v2 === 1, `« Remettre » rend la voix telle qu’enregistrée (${v2} morceau)`);
  // then one more step back: before the edit
  await p.evaluate(() => import('/src/store.ts').then((s) => s.undo()));
  check(await p.evaluate(() => !window.__forge.getState().project.shots.some((s) => s.match)), 'Ctrl+Z revient ensuite à l’état d’avant le montage');
  await p.evaluate(() => import('/src/store.ts').then((s) => s.redo()));
  // finishing: your text, the blanks, your voice before / after
  await p.locator('.finishing').waitFor({ timeout: 10000 });
  const fin = await p.locator('.finishing').innerText();
  check(/Coller mon texte/.test(fin) && /Resserrer 2 passages/.test(fin) && /Avant/.test(fin) && /Après/.test(fin), `bandeau Finitions : texte, blancs, avant / après (${fin.replace(/\s+/g, ' ').slice(0, 120)})`);
  await p.locator('.finishing .ab button', { hasText: 'Avant' }).click();
  const raw = await p.evaluate(() => import('/src/engine/audio.ts').then((A) => A.rawVoicePreview()));
  await p.locator('.finishing .ab button', { hasText: 'Après' }).click();
  check(raw && !(await p.evaluate(() => import('/src/engine/audio.ts').then((A) => A.rawVoicePreview()))), 'Avant / Après bascule l’écoute de la voix (aperçu seulement)');
  await p.locator('.finishing button', { hasText: 'Coller mon texte' }).click();
  await p.locator('.finishing textarea').fill('Galactus arrive sur Terre. Personne ne peut l’arrêter. Sauf un homme seul. Il va tout risquer.');
  await p.locator('.finishing button', { hasText: 'Utiliser mon texte' }).click();
  await p.waitForTimeout(300);
  const subs = await p.evaluate(() => window.__forge.getState().project.subtitles.map((x) => x.text).join(' '));
  check(/l’arrêter/.test(subs) && !/rêter/.test(subs.replace('l’arrêter', '')), `sous-titres recalés sur ton texte (« ${subs.slice(0, 90)} »)`);
  const rev = await p.evaluate(() => window.__forge.getState().project.shots.filter((x) => x.match).map((x) => x.match.sentence).join(' | '));
  check(!/la rêter/.test(rev) && /l’arrêter/.test(rev), `les phrases à vérifier lisent ton texte aussi (« ${rev.slice(0, 80)} »)`);
  const before = await p.evaluate(() => import('/src/engine/timeline.ts').then((T) => T.videoDuration(window.__forge.getState().project)));
  await p.locator('.finishing button', { hasText: /Resserrer 2 passages/ }).click();
  await p.locator('.tight-list button.primary').click();
  const after = await p.evaluate(() => import('/src/engine/timeline.ts').then((T) => { const x = window.__forge.getState().project; return { d: T.videoDuration(x), voice: x.audio.filter((a) => a.kind === 'voice').length }; }));
  check(before - after.d > 1.5 && after.voice === 3, `blanc et répétition resserrés à la main : ${before.toFixed(1)} s → ${after.d.toFixed(1)} s, voix coupée dans le blanc seulement`);
  if (shot) await p.screenshot({ path: shot.replace(/\.png$/, '-finitions.png') });
  // closing the bar leaves the editor in place (it used to blank the whole app)
  await p.locator('.finishing .close').click();
  await p.locator('.finishing').waitFor({ state: 'detached', timeout: 5000 }).catch(() => undefined);
  check(await p.locator('.finishing').count() === 0 && await p.locator('.timeline').count() > 0 && await p.locator('.crash').count() === 0, 'la croix ferme le bandeau Finitions, l’éditeur reste affiché');
  // « Exporter » stays inside the window at the usual widths
  const cut = [];
  for (const w of [1280, 1366, 1440, 1536, 1600, 1680, 1920]) { await p.setViewportSize({ width: w, height: 870 }); const r = await p.locator('.topbar .next-btn').boundingBox(); if (!r || r.x + r.width > w) cut.push(w); }
  check(cut.length === 0, `« Exporter » entier de 1280 à 1920 px ${cut.join(', ')}`);
  check(errs.length === 0, `aucune erreur de page ${errs.slice(0, 2).join(' | ')}`);
  await b.close();
  if (fails.length) { console.error('✗ ' + fails.length + ' échec(s)'); process.exit(1); }
})().catch((e) => { console.error('✗ ÉCHEC', e.message); process.exit(1); });
