// The AI that looks at the pages (engine/eye), end to end with stand-ins for the services: no key, no network.
//  1. Gemini answers everything: one request, the pages in large, its panels and moves in the edit, credited;
//  2. Gemini at its limit: Groq takes over; both stopped: the local match finishes; nothing is asked twice;
//  3. the user refuses to send the pages: asked once, the edit is made locally.
//   node tests/e2e/eye.e2e.cjs [port]
const { chromium } = require('playwright');
const { comicPages } = require('./fixtures.cjs');
const port = process.argv[2] || '5199';
const fails = [];
const check = (ok, what) => { console.log(`${ok ? '✓' : '✗'} ${what}`); if (!ok) fails.push(what); };

(async () => {
  const b = await chromium.launch(); const ctx = await b.newContext({ viewport: { width: 1600, height: 900 } });
  const imgs = await comicPages(ctx, 3);
  // no model to download: the words and the order of the story make the local match
  await ctx.route(/cdn\.jsdelivr\.net|tessdata\.projectnaptha\.com|huggingface\.co/, (r) => r.abort());
  let gemini = 'ok', groq = 'ok'; const calls = [];
  const answer = (text) => {
    const ask = /PHRASES DEMANDÉES : ([\d, ]+)/.exec(text)[1].split(', ').map(Number);
    return { ask, json: JSON.stringify({ choix: ask.map((i) => ({ phrase: i, raison: `vu ${i}`, cases: [`P${2 + i}`], mouvement: i % 2 ? 'approcher' : 'reculer', sur: 0.9 })) }) };
  };
  const head = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' };
  await ctx.route('https://generativelanguage.googleapis.com/**', (r) => {
    if (r.request().method() === 'OPTIONS') return r.fulfill({ status: 200, headers: head });
    if (r.request().method() === 'GET') return r.fulfill({ status: 200, headers: head, json: { models: [{ name: 'models/gemini-flash-latest', supportedGenerationMethods: ['generateContent'] }] } });
    if (gemini === 'quota') { calls.push({ by: 'gemini', quota: true }); return r.fulfill({ status: 429, headers: { ...head, 'retry-after': '600' }, json: { error: { message: 'quota' } } }); }
    const parts = r.request().postDataJSON().contents[0].parts, a = answer(parts[0].text);
    calls.push({ by: 'gemini', ask: a.ask, images: parts.filter((x) => x.inline_data).map((x) => x.inline_data.data) });
    return r.fulfill({ status: 200, headers: head, json: { candidates: [{ content: { parts: [{ text: a.json }] } }] } });
  });
  await ctx.route('https://api.groq.com/**', (r) => {
    if (r.request().method() === 'OPTIONS') return r.fulfill({ status: 200, headers: head });
    if (/models$/.test(r.request().url())) return r.fulfill({ status: 200, headers: head, json: { data: [{ id: 'un-modele-vision', context_window: 131072 }] } });
    if (groq === 'quota') { calls.push({ by: 'groq', quota: true }); return r.fulfill({ status: 429, headers: { ...head, 'retry-after': '600' }, json: { error: { message: 'quota' } } }); }
    const a = answer(r.request().postDataJSON().messages[0].content[0].text);
    calls.push({ by: 'groq', ask: a.ask });
    return r.fulfill({ status: 200, headers: head, json: { choices: [{ message: { content: a.json } }] } });
  });
  const p = await ctx.newPage(); const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  await p.goto(`http://localhost:${port}/`); await p.waitForFunction(() => !!globalThis.__forgeQueue, null, { timeout: 60000 });
  await p.evaluate(async (pages) => {
    const A = await import('/src/actions.ts'), V = await import('/src/ai/vault.ts');
    await A.importPages(pages.map((g) => new File([Uint8Array.from(atob(g.b64), (c) => c.charCodeAt(0))], g.name, { type: 'image/png' })));
    await V.setKey('gemini', 'AIza-FAUSSE-CLE-1234567890'); await V.setKey('groq', 'gsk_FAUSSECLE1234567890');
  }, imgs.map((g) => ({ name: g.name, b64: (g.buffer ?? g.b64).toString('base64') })));
  await p.waitForFunction(() => { const s = window.__forge.getState().project; return s.shots.filter((x) => x.pageId).length >= 6 && !s.pages.some((g) => g.analysing); }, null, { timeout: 60000 });
  const edit = () => p.evaluate(async () => {
    const { planStory } = await import('/src/engine/story.ts'); const s = window.__forge.getState().project;
    const said = ['Le héros arrive.', 'Il voit la ville.', 'Personne ne bouge.', 'Alors il avance.'];
    const panels = s.shots.filter((x) => x.pageId), r = await planStory(s, panels, said.map((text, i) => ({ text, s: i * 2, e: i * 2 + 1.8, words: [] })), 'auto');
    return { by: r.by, engine: r.engine, fallback: r.fallback, at: r.assign.map((a) => panels.findIndex((x) => x.id === a.shotId)), moves: r.assign.map((a) => a.seen?.move), all: r.assign.every((a) => a.shotId) };
  });
  const allow = async (yes) => { const d = p.getByRole('button', { name: yes ? /Autoriser|Accepter|Envoyer/ : /Refuser|Ne pas/ }); await d.first().waitFor({ timeout: 60000 }); await d.first().click(); };
  const fresh = () => p.evaluate(async () => { const L = await import('/src/ai/ledger.ts'); L.clearCache(); ['gemini', 'groq'].forEach((x) => L.clearCool(x)); });

  let run = edit(); await allow(true); let r = await run;
  const g = calls.filter((c) => c.by === 'gemini');
  check(g.length === 1 && g[0].images.length === 3 && g[0].ask.length === 4, `Gemini : une seule demande, les 3 pages en images (${g.length} demande, ${g[0]?.images.length} images)`);
  check(r.at.join() === '1,2,3,4' && r.moves.join() === 'open,push,open,push' && /Gemini \(4 phrases\)$/.test(r.by), `ses cases et ses mouvements sont suivis (${JSON.stringify(r)})`);
  if (process.argv[3]) require('fs').writeFileSync(process.argv[3], Buffer.from(g[0].images[0], 'base64'));
  await edit(); check(calls.length === 1, 'refait sans rien changer : la réponse gardée sert, aucune nouvelle demande');

  await fresh(); calls.length = 0; gemini = 'quota';
  run = edit(); await allow(true); r = await run;
  check(calls[0].quota && calls.filter((c) => c.by === 'gemini').length === 1 && calls.some((c) => c.by === 'groq' && c.ask), `limite de Gemini : une demande refusée, pas d’insistance, Groq prend la suite (${JSON.stringify(calls.map((c) => c.by))})`);
  check(/^Groq/.test(r.by) && r.all, `dit qui a choisi : ${r.by}`);

  await fresh(); calls.length = 0; groq = 'quota'; r = await edit();
  check(r.engine === 'local' && r.all && /quota/i.test(r.fallback), `tout est à la limite : l’IA locale fait le montage et le dit (${r.fallback})`);
  calls.length = 0; r = await edit();
  check(calls.length === 0 && r.all, 'pendant la pause demandée : aucun appel, le local directement');

  await fresh(); calls.length = 0; gemini = groq = 'ok';
  await p.evaluate(async () => { const C = await import('/src/ai/config.ts'); C.setConfig({ consent: {} }); });
  run = edit(); await allow(false); r = await run;
  check(calls.length === 0 && r.engine === 'local' && r.all, `envoi refusé : rien n’est parti, demandé une seule fois (${r.engine})`);
  await edit(); check(calls.length === 0, 'et la question ne revient pas au montage suivant');
  // an AI of this computer (Ollama), no key, nothing known about it yet: found and used, even after « non »
  let local = 0;
  await ctx.route('http://localhost:11434/**', (r) => {
    if (r.request().method() === 'OPTIONS') return r.fulfill({ status: 200, headers: head });
    if (/models$/.test(r.request().url())) return r.fulfill({ status: 200, headers: head, json: { data: [{ id: 'texte:7b' }, { id: 'qwen3-vl:4b' }] } });
    const q = r.request().postDataJSON(); if (q.model === 'qwen3-vl:4b') local++;
    return r.fulfill({ status: 200, headers: head, json: { choices: [{ message: { content: answer(q.messages[0].content[0].text).json } }] } });
  });
  await p.evaluate(async () => { const C = await import('/src/ai/config.ts'); C.setConfig((c) => ({ ...c, providers: { ...c.providers, ollama: { ...c.providers.ollama, enabled: true } } })); });
  r = await edit();
  check(local === 1 && calls.length === 0 && /^Ollama/.test(r.by), `Ollama sur l’ordinateur : trouvé tout seul, son modèle qui voit est pris (${r.by})`);
  // corrected by hand: kept by the next edit, and that sentence is asked to nobody
  const asked = [];
  await ctx.route('http://localhost:11434/v1/chat/**', (r) => { if (r.request().method() === 'OPTIONS') return r.fulfill({ status: 200, headers: head }); const a = answer(r.request().postDataJSON().messages[0].content[0].text); asked.push(...a.ask); return r.fulfill({ status: 200, headers: head, json: { choices: [{ message: { content: a.json } }] } }); });
  await p.evaluate(async () => {
    const St = await import('/src/store.ts'), A = await import('/src/actions.ts'), list = St.getState().project.shots.filter((x) => x.pageId);
    St.update((x) => ({ ...x, shots: x.shots.map((s) => (s.id === list[0].id ? { ...s, match: { sentence: 'Il voit la ville.', conf: 0.4, alts: [], source: 'local' } } : s)) }));
    globalThis.__was = list[0]; A.swapPanel(list[0].id, list[5].pageId, list[5].rect);
    // the panel shot itself goes back to its own frame: only the memory of the choice must act
    St.update((x) => ({ ...x, shots: x.shots.map((s) => (s.id === list[0].id ? globalThis.__was : s)) }));
  });
  r = await edit();
  check(r.at[1] === 5 && r.at[0] === 1 && !asked.includes(1) && asked.length === 3, `case corrigée à la main : gardée au montage suivant, plus demandée (cases ${r.at}, phrases demandées ${asked})`);
  // the check-up says who will work, without calling a service on pause
  await p.evaluate(async () => { const L = await import('/src/ai/ledger.ts'); L.coolDown('groq', 'quota', 600, 'trop de requêtes'); (await import('/src/store.ts')).setUI({ aiOpen: true }); });
  calls.length = 0; let pinged = 0; p.on('request', (q) => { if (/api\.groq\.com/.test(q.url())) pinged++; });
  await p.getByRole('button', { name: 'Tout vérifier' }).click(); await p.locator('.checkup li').first().waitFor({ timeout: 30000 });
  const said = await p.locator('.checkup').innerText();
  check(/Prochain montage :\s+Ollama → IA locale de Forge/.test(said) && /Envoi des pages : tu l’as refusé/.test(said) && /Groq.*en pause encore 10 min/.test(said) && !pinged && !calls.length, `diagnostic : l’ordre du prochain montage, Groq en pause pas sollicité (${said.replace(/\s+/g, ' ').slice(0, 420)})`);
  if (process.argv[4]) await p.locator('.ai-center').screenshot({ path: process.argv[4] });
  check(!errs.length, `aucune erreur de page ${errs.join(' | ')}`);
  await b.close();
  if (fails.length) { console.error(`\n${fails.length} échec(s)`); process.exit(1); }
})().catch((e) => { console.error(e); process.exit(1); });
