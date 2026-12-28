// Pages enlarged and a guideline learnt from corrections, end to end with stand-ins: no key, no network, no model.
//  1. the network is replaced by one that doubles the pixels: the task runs, the framing does not move, Ctrl+Z gives the page back;
//  2. a false Gemini that is wrong until told what the user prefers: the guideline is kept, shown, followed, forgotten.
//   node tests/e2e/six.e2e.cjs [port] [screenshot]
const { chromium } = require('playwright');
const { comicPages } = require('./fixtures.cjs');
const port = process.argv[2] || '5199';
const fails = [];
const check = (ok, what) => { console.log(`${ok ? '✓' : '✗'} ${what}`); if (!ok) fails.push(what); };
/** stands for onnxruntime: 256 px in, the 220 px of the middle out, each pixel four times */
const ORT = `export const env = { wasm: {} };
export class Tensor { constructor(t, data, dims) { this.data = data; this.dims = dims; } }
export const InferenceSession = { create: async () => ({ inputNames: ['x'], outputNames: ['y'], run: async ({ x }) => {
  const S = 440, d = new Float32Array(3 * S * S);
  for (let c = 0; c < 3; c++) for (let j = 0; j < S; j++) for (let i = 0; i < S; i++) d[(c * S + j) * S + i] = x.data[(c * 256 + (j >> 1) + 18) * 256 + (i >> 1) + 18];
  return { y: new Tensor('float32', d, [1, 3, S, S]) }; } }) };`;

(async () => {
  const b = await chromium.launch(); const ctx = await b.newContext({ viewport: { width: 1600, height: 900 } });
  const imgs = await comicPages(ctx, 4), head = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' };
  await ctx.route(/cdn\.jsdelivr\.net|tessdata\.projectnaptha\.com|huggingface\.co/, (r) => r.abort());
  await ctx.route(/onnxruntime-web@[\d.]+\/dist\/ort\.(webgpu|wasm)\.min\.mjs/, (r) => r.fulfill({ status: 200, headers: head, contentType: 'text/javascript', body: ORT }));
  await ctx.route(/huggingface\.co\/deepghs\/waifu2x_onnx\//, (r) => r.fulfill({ status: 200, headers: head, body: Buffer.alloc(64) }));
  const RULE = 'Préfère la case où l’action se voit plutôt qu’un simple décor.'; const prompts = [];
  await ctx.route('https://generativelanguage.googleapis.com/**', (r) => {
    if (r.request().method() === 'OPTIONS') return r.fulfill({ status: 200, headers: head });
    if (r.request().method() === 'GET') return r.fulfill({ status: 200, headers: head, json: { models: [{ name: 'models/gemini-flash-latest', supportedGenerationMethods: ['generateContent'] }] } });
    const parts = r.request().postDataJSON().contents[0].parts, text = parts[0].text;
    prompts.push({ text, images: parts.filter((x) => x.inline_data).length });
    // right everywhere with the guideline; without it, the next panel for the sentences 0, 1 and 3
    const say = /ERREUR 1/.test(text) ? { consigne: RULE } : { choix: /PHRASES DEMANDÉES : ([\d, ]+)/.exec(text)[1].split(', ').map(Number).map((i) => ({ phrase: i, raison: 'vu', cases: [`P${(!text.includes(RULE) && [0, 1, 3].includes(i) ? i + 1 : i) + 1}`], mouvement: 'glisser', sur: 0.9 })) };
    return r.fulfill({ status: 200, headers: head, json: { candidates: [{ content: { parts: [{ text: JSON.stringify(say) }] } }] } });
  });
  const p = await ctx.newPage(); const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  await p.goto(`http://localhost:${port}/`); await p.waitForFunction(() => !!globalThis.__forgeQueue, null, { timeout: 60000 });
  await p.evaluate(async (pages) => {
    const A = await import('/src/actions.ts'), V = await import('/src/ai/vault.ts');
    await A.importPages(pages.map((g) => new File([Uint8Array.from(atob(g.b64), (c) => c.charCodeAt(0))], g.name, { type: 'image/png' })));
    await V.setKey('gemini', 'AIza-FAUSSE-CLE-1234567890');
  }, imgs.map((g) => ({ name: g.name, b64: g.buffer.toString('base64') })));
  await p.waitForFunction(() => { const s = window.__forge.getState().project; return s.shots.filter((x) => x.pageId).length >= 9 && !s.pages.some((g) => g.analysing); }, null, { timeout: 60000 });

  /* 1. enlarged */
  await p.evaluate(async () => {
    const R = await import('/src/engine/render.ts');
    const c = document.createElement('canvas'); c.width = 1080; c.height = 1920;
    const x = c.getContext('2d', { willReadFrequently: true }), r = R.createRenderer(1080, 1920);
    globalThis.__shot = () => [0.6, 1.4, 5.2].map((t) => { r.draw(x, window.__forge.getState().project, t); return x.getImageData(0, 0, 1080, 1920).data; });
    globalThis.__plain = globalThis.__shot();
    await (await import('/src/actions.ts')).enlargePages();
  });
  await p.waitForFunction(() => window.__forge.getState().project.pages.some((g) => g.fine), null, { timeout: 60000 });
  const up = await p.evaluate(async () => {
    const M = await import('/src/engine/media.ts'), St = await import('/src/store.ts'), s = window.__forge.getState().project, g = s.pages.find((x) => x.fine), f = M.getImage(g.fine), now = globalThis.__shot();
    const gap = now.map((d, k) => { let t = 0; for (let i = 0; i < d.length; i += 4) t += Math.abs(d[i] - globalThis.__plain[k][i]) + Math.abs(d[i + 1] - globalThis.__plain[k][i + 1]) + Math.abs(d[i + 2] - globalThis.__plain[k][i + 2]); return t / (d.length / 4) / 3; });
    const n = s.pages.filter((x) => x.fine).length; St.undo();
    return { n, w: [g.width, f.width], h: [g.height, f.height], gap, back: window.__forge.getState().project.pages.every((x) => !x.fine), kept: !!M.getImage(g.mediaId) };
  });
  check(up.n >= 1 && up.w[1] === up.w[0] * 2 && up.h[1] === up.h[0] * 2, `pages agrandies : ${up.n}, copie deux fois plus grande (${up.w.join(' → ')})`);
  check(up.gap.every((x) => x < 2), `même cadrage, même image à l’écran (écart moyen ${up.gap.map((x) => x.toFixed(2)).join(' · ')} sur 255)`);
  check(up.back && up.kept, 'Ctrl+Z rend la page d’origine');

  /* 1b. « Case par case »: a small panel is drawn twice, then filmed from closer; a camera set by hand does not move */
  const near = await p.evaluate(async () => {
    const St = await import('/src/store.ts'), R = await import('/src/engine/render.ts'), was = St.getState().project;
    const small = was.shots.filter((x) => x.pageId).slice(0, 2).map((s) => { const r = { x: s.rect.x, y: s.rect.y, w: Math.min(300, s.rect.w), h: Math.min(300, s.rect.h) }, key = { cx: r.x + r.w / 2, cy: r.y + r.h / 2, vw: 1080 / 2.2, ease: 'smooth' }; return { ...s, duration: 2, rect: r, transition: 'cut', transitionDur: 0, relief: undefined, focus: undefined, path: [{ t: 0, ...key }, { t: 1, ...key }], stage: { treat: 'push', plain: true, aim: r } }; });
    small[0].auto = { duration: 2, layout: 'full', motion: 'auto', style: 'x' }; small[1].auto = undefined;
    St.update((x) => ({ ...x, staging: 'cases', effects: 'riches', background: 'chaine', shots: small }));
    globalThis.__see = () => { const q = St.getState().project; return q.shots.map((s) => s.rect.w / R.fullView(q, s, 0.5, 9 / 16).vw); };
    const before = globalThis.__see(); globalThis.__was = was; await (await import('/src/actions.ts')).enlargePages(small.map((s) => s.pageId).filter((x, i, l) => l.indexOf(x) === i)); return before;
  });
  await p.waitForFunction(() => window.__forge.getState().project.pages.some((g) => g.closer), null, { timeout: 60000 }); await p.waitForTimeout(600);
  const big = await p.evaluate(async () => {
    const St = await import('/src/store.ts'), M = await import('/src/engine/media.ts'), q = St.getState().project, g = q.pages.find((x) => x.closer), after = globalThis.__see(), f = M.getImage(g.fine);
    // the copy shows the same drawing at the same place, the panel drawn twice included
    const A = document.createElement('canvas'), B = document.createElement('canvas'), n = 200; for (const c of [A, B]) c.width = c.height = n;
    const r = q.shots[0].rect, one = M.getImage(q.pages.find((x) => x.id === q.shots[0].pageId).mediaId), k = f.width / g.width, a = A.getContext('2d'), b = B.getContext('2d'); a.drawImage(one.img, r.x, r.y, r.w, r.h, 0, 0, n, n); b.drawImage(f.img, r.x * k, r.y * k, r.w * k, r.h * k, 0, 0, n, n);
    const u = a.getImageData(0, 0, n, n).data, v = b.getImageData(0, 0, n, n).data; let gap = 0; for (let i = 0; i < u.length; i++) gap += Math.abs(u[i] - v[i]) / u.length;
    const out = { after, k, gap, closer: g.closer }; St.update(() => globalThis.__was); return out;
  });
  check(near[0] < 0.65 && big.after[0] > 0.93, `une petite case grandit une fois sa page agrandie (${near[0].toFixed(2)} → ${big.after[0].toFixed(2)} de la largeur)`);
  check(big.k > 2 && big.gap < 4, `la petite case dessinée deux fois est au même endroit, sur une copie ${big.k.toFixed(2)} fois plus grande (écart ${big.gap.toFixed(2)} sur 255)`);

  /* 2. learnt */
  await p.evaluate(async () => {
    const St = await import('/src/store.ts'), s = St.getState().project, panels = s.shots.filter((x) => x.pageId);
    const said = ['Le héros arrive enfin dans la grande ville.', 'Une silhouette noire traverse le vieux pont.', 'Personne ne remarque la porte ouverte.', 'Soudain la tour s’écroule sur la place.', 'Les soldats reculent devant la lumière.', 'Un enfant ramasse le marteau brisé.', 'La reine ferme les yeux sans répondre.', 'Alors le ciel devient rouge et silencieux.'];
    St.update((x) => ({ ...x, script: said.join(' '), fixes: said.map((t, i) => ({ said: t, pageId: panels[i].pageId, rect: panels[i].rect })) }));
    St.setUI({ aiOpen: true });
  });
  await p.getByRole('button', { name: 'Apprendre' }).click();
  await p.getByRole('button', { name: /Autoriser|Accepter|Envoyer/ }).first().click({ timeout: 30000 });
  const box = p.locator('.lesson'); await box.getByRole('button', { name: 'Oublier' }).waitFor({ timeout: 30000 });
  const txt = (await box.innerText()).replace(/\s+/g, ' ');
  const wrote = prompts.find((x) => /ERREUR 1/.test(x.text));
  check(txt.includes(RULE) && /8 bonnes cases sur 8, contre 5 avant/.test(txt), `consigne gardée parce qu’elle fait mieux (${txt.slice(0, 220)})`);
  check(prompts.length === 3 && wrote.images === 6 && !/ERREUR 4/.test(wrote.text), `trois demandes : refaire, comprendre (images par deux), revérifier (${prompts.length}, ${wrote?.images} images)`);
  if (process.argv[3]) await box.screenshot({ path: process.argv[3] });
  prompts.length = 0;
  const plan = () => p.evaluate(async () => { (await import('/src/ai/ledger.ts')).clearCache(); const { planStory } = await import('/src/engine/story.ts'), s = window.__forge.getState().project, panels = s.shots.filter((x) => x.pageId); await planStory({ ...s, fixes: [] }, panels, [{ text: 'Le héros arrive.', s: 0, e: 2, words: [] }, { text: 'Il voit la ville.', s: 2, e: 4, words: [] }], 'auto'); });
  await plan(); check(prompts[0]?.text.includes(RULE), 'le montage suivant suit la consigne');
  await box.getByRole('button', { name: 'Oublier' }).click(); prompts.length = 0; await plan();
  check(prompts.length > 0 && !prompts[0].text.includes(RULE), '« Oublier » la retire');
  // the timeline is made taller by its top edge, stays so after a reload, and a double click gives the usual height back
  await p.evaluate(async () => (await import('/src/store.ts')).setUI({ aiOpen: false }));
  const tall = () => p.evaluate(() => document.querySelector('.timeline').offsetHeight), grip = p.locator('.tl-grip');
  const usual = await tall(), g = await grip.boundingBox(), gx = g.x + g.width / 2, gy = g.y + g.height / 2;
  await p.mouse.move(gx, gy); await p.mouse.down(); await p.mouse.move(gx, gy - 70, { steps: 4 }); await p.mouse.up();
  const dragged = await tall(); await p.reload(); await grip.waitFor(); const kept = await tall();
  await grip.dblclick(); const back = await tall();
  check(Math.abs(dragged - usual - 70) <= 6 && kept === dragged && back === usual, `timeline réglable, hauteur gardée (${usual} → ${dragged}, rechargé ${kept}, remise ${back})`);
  check(!errs.length, `aucune erreur de page ${errs.join(' | ')}`);
  await b.close();
  if (fails.length) { console.error(`\n${fails.length} échec(s)`); process.exit(1); }
})().catch((e) => { console.error(e); process.exit(1); });
