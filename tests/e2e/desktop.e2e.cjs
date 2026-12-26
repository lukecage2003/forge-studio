// The PC app: opens from its own files, keeps the work between two starts, can encode a video, and never
// lets a page out of Forge into its window. Needs `npm run build` and `npm ci` in desktop/.
//   node tests/e2e/desktop.e2e.cjs [path of a packaged Forge.exe]
const { chromium } = require('playwright');
const { spawn } = require('child_process');
const fs = require('fs'), os = require('os'), path = require('path');
const { fileFor } = require('../../desktop/web.cjs');
const exe = process.argv[2]; const root = path.join(__dirname, '../../desktop');
process.exitCode = 1; // a run that stops before its last line is a failure
const fails = []; const check = (ok, what) => { console.log(`${ok ? '✓' : '✗'} ${what}`); if (!ok) fails.push(what); };
// the app's own AI, for real, with the smallest model that sees (280 MB, Apache 2.0) in place of the one Forge uses
const HF = 'https://huggingface.co/ggml-org/SmolVLM-256M-Instruct-GGUF/resolve/b9e4379657e1450d04d02eec8e345667265b0a00/';
const TINY = { id: 'essai', label: 'Essai', files: [
  { name: 'SmolVLM-256M-Instruct-Q8_0.gguf', url: `${HF}SmolVLM-256M-Instruct-Q8_0.gguf`, bytes: 175054528, sha256: '2a31195d3769c0b0fd0a4906201666108834848db768af11de1d2cef7cd35e65' },
  { name: 'mmproj-SmolVLM-256M-Instruct-Q8_0.gguf', url: `${HF}mmproj-SmolVLM-256M-Instruct-Q8_0.gguf`, bytes: 103769856, sha256: '7e943f7c53f0382a6fc41b6ee0c2def63ba4fded9ab8ed039cc9e2ab905e0edd' },
] };
const web = path.resolve('/srv/web');
check(fileFor(web, 'app://forge/') === path.join(web, 'index.html') && fileFor(web, 'app://forge/assets/a.js') === path.join(web, 'assets', 'a.js'), 'les adresses mènent aux fichiers de Forge');
check(['app://forge/%2e%2e/%2e%2e/etc/passwd', 'app://forge/..%5c..%5cx', 'app://forge/%2e%2e%2f%2e%2e%2fx'].every((u) => { const f = fileFor(web, u); return f === null || f.startsWith(web + path.sep); }), 'jamais un fichier hors de son dossier');
(async () => {
  const data = fs.mkdtempSync(path.join(os.tmpdir(), 'forge-pc-'));
  const links = path.join(data, 'liens.txt'); fs.writeFileSync(links, '');
  // started as a user starts it; the test joins only once the page is there. Attaching earlier would meet the
  // page as it changes process (it is cross-origin isolated), and on Windows the tool then waits forever.
  const start = async () => {
    const cmd = exe || require(path.join(root, 'node_modules/electron'));
    const c = spawn(cmd, ['--remote-debugging-port=0', ...(!exe && process.platform === 'linux' ? ['--no-sandbox'] : []), ...(exe ? [] : [root])], { env: { ...process.env, FORGE_DATA: data, FORGE_LINKS: links, FORGE_IA_MODEL: JSON.stringify(TINY) }, stdio: ['ignore', 'ignore', 'pipe'] });
    const ended = new Promise((f) => c.on('exit', f));
    let log = ''; c.stderr.on('data', (d) => { log += d; });
    const until = async (what, f) => { for (const t = Date.now(); Date.now() - t < 60000;) { const v = await f(); if (v) return v; await new Promise((r) => setTimeout(r, 200)); } c.kill(); throw new Error(`${what} : rien après 60 s\n${log}`); };
    const url = await until('démarrage', () => log.match(/ws:\/\/127\.0\.0\.1:(\d+)\/devtools\/browser\S+/));
    await until('page chargée', async () => (await (await fetch(`http://127.0.0.1:${url[1]}/json`)).json().catch(() => [])).some((t) => t.type === 'page' && t.url.startsWith('app://forge/') && /Forge/.test(t.title)));
    const b = await chromium.connectOverCDP(url[0]);
    const p = b.contexts()[0].pages().find((x) => x.url().startsWith('app://forge/')); await p.waitForSelector('.topbar', { timeout: 60000 });
    const close = async () => { const s = await b.newBrowserCDPSession(); void s.send('Browser.close').catch(() => {}); /* the answer may never come: only the end of the program counts */ await Promise.race([ended, new Promise((r) => setTimeout(r, 15000)).then(() => { c.kill(); throw new Error('Forge ne se ferme pas'); })]); };
    return [{ close }, p];
  };
  let [a, p] = await start(); const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  const r = await p.evaluate(async () => {
    const sw = await Promise.race([navigator.serviceWorker.ready.then(() => true), new Promise((f) => setTimeout(() => f(false), 10000))]);
    const enc = async (codec) => (await VideoEncoder.isConfigSupported({ codec, width: 1080, height: 1920, bitrate: 8e6, framerate: 30 })).supported;
    const m = await fetch('models/lama-512.onnx');
    return { url: location.href, secure: isSecureContext, sw, node: typeof window.require + typeof window.process, h264: await enc('avc1.640028').catch(() => false), vp9: await enc('vp09.00.40.08').catch(() => false), model: (await m.arrayBuffer()).byteLength, folder: 'showDirectoryPicker' in window };
  });
  console.log(JSON.stringify(r));
  check(r.url.startsWith('app://forge/') && r.secure && r.folder, 'Forge s’ouvre depuis le PC, dans un contexte sûr');
  check(r.node === 'undefinedundefined', 'la page n’a pas accès au système');
  check(r.sw && r.model > 50e6, 'les modèles sont là, leur cache fonctionne');
  check(r.h264 || r.vp9, `la vidéo peut être encodée (H.264 : ${r.h264}, VP9 : ${r.vp9})`);
  // several processor cores for the local models, and a real model that uses them, code and engine from the network
  const ai = await p.evaluate(async () => {
    const c = document.createElement('canvas'); c.width = 900; c.height = 1350; const g = c.getContext('2d');
    g.fillStyle = '#fff'; g.fillRect(0, 0, 900, 1350); g.lineWidth = 8;
    [[40, 40, 820, 600, '#5a86b8'], [40, 690, 400, 620, '#c0563c'], [470, 690, 390, 620, '#5f9464']].forEach(([x, y, w, h, f]) => { g.fillStyle = f; g.fillRect(x, y, w, h); g.strokeRect(x, y, w, h); });
    const t = performance.now(), r = await window.__forge.cutPageSmart('essai-pc', c, 900, 1350);
    return { isolated: self.crossOriginIsolated, by: r.by, n: r.rects.length, s: (performance.now() - t) / 1000 };
  });
  check(ai.isolated && ai.by === 'ia' && ai.n === 3, `les modèles locaux utilisent plusieurs cœurs (planche découpée par « ${ai.by} », ${ai.n} cases, ${ai.s.toFixed(1)} s)`);
  // its AI: downloaded from its own card in the AI center, asked a question with a picture, answers in the shape asked for
  await p.keyboard.press('Control+k'); await p.keyboard.type('Centre de contrôle IA'); await p.waitForTimeout(300); await p.keyboard.press('Enter');
  await p.locator('.ai-center').getByRole('button', { name: 'Fournisseurs' }).click();
  const card = p.locator('.prov').filter({ hasText: 'IA de ton PC' });
  await card.getByRole('button', { name: /^Installer/ }).click(); await card.getByText(/^Prêt \(/).waitFor({ timeout: 300000 }).catch(() => {});
  console.log(`  ${(await card.locator('.help').nth(1).innerText())} ${await card.locator('[aria-live]').innerText().catch(() => '')}`);
  const own = await p.evaluate(async () => {
    const c = document.createElement('canvas'); c.width = c.height = 512; const g = c.getContext('2d'); g.fillStyle = '#d01818'; g.fillRect(0, 0, 512, 512);
    const t = performance.now(), schema = { type: 'object', additionalProperties: false, required: ['couleur'], properties: { couleur: { type: 'string', enum: ['red', 'green', 'blue'] } } };
    const r = await fetch('/__ia/chat', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ temperature: 0, max_tokens: 40, messages: [{ role: 'user', content: [{ type: 'image_url', image_url: { url: c.toDataURL('image/jpeg') } }, { type: 'text', text: 'What colour is this picture?' }] }], response_format: { type: 'json_schema', json_schema: { name: 'r', strict: true, schema } } }) });
    const d = await r.json(), st = await (await fetch('/__ia/state')).json();
    const on = JSON.parse(localStorage.getItem('forge.ai') || '{}').providers?.pc?.enabled;
    return { says: d.choices?.[0]?.message?.content ?? JSON.stringify(d), s: (performance.now() - t) / 1000, running: st.running, on };
  });
  check(/"red"/.test(own.says) && own.running && own.on === true, `l’IA de l’application regarde une image et répond (${own.says}, ${own.s.toFixed(1)} s)`);
  if (process.env.SHOT_IA) await p.screenshot({ path: process.env.SHOT_IA });
  await p.locator('.ai-center .modal-head button').last().click();
  // its music: the engine is in the application, the model (6 GB) only comes when asked, so nothing is made here
  await p.keyboard.press('Control+k'); await p.keyboard.type('Bibliothèque musicale'); await p.waitForTimeout(300); await p.keyboard.press('Enter');
  const song = p.locator('.library-modal').getByRole('button', { name: /créer une musique/i }); await song.waitFor({ timeout: 10000 }).catch(() => {});
  const label = await song.innerText().catch(() => 'absent');
  check(/^Installer \(6,2 Go\)/.test(label.trim()) && await song.isEnabled(), `la création de musique est proposée, son moteur est là (${label.trim()})`);
  if (process.env.SHOT_MUSIQUE) await p.screenshot({ path: process.env.SHOT_MUSIQUE });
  await p.locator('.library-modal .modal-head button').last().click();
  await p.fill('.project-name', 'Essai PC'); await p.waitForTimeout(2500);
  await p.evaluate(() => { window.open('https://example.com/a'); location.href = 'https://example.com/b'; }); await p.waitForTimeout(1200);
  const out = fs.readFileSync(links, 'utf8').split('\n').filter(Boolean);
  check(p.url().startsWith('app://forge/') && out.length === 2, `un lien s’ouvre dans le navigateur, pas dans Forge (${out.join(', ')})`);
  await a.close(); [a, p] = await start(); await p.waitForTimeout(1500);
  check((await p.inputValue('.project-name')) === 'Essai PC', 'le travail est retrouvé au démarrage suivant');
  // the Encyclopédie, a program of this computer that allows no web page: the app reads its script and its pages by itself
  const sheet = Buffer.from(await p.evaluate(async () => { const c = document.createElement('canvas'); c.width = 600; c.height = 900; const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, 600, 900); g.fillStyle = '#a33'; g.fillRect(30, 30, 540, 840); return c.toDataURL('image/png').split(',')[1]; }), 'base64');
  const sent = { topic: 'essai', title: 'Essai reçu', lang: 'fr', narration: 'Le gardien arrive en ville. La tour tombe.', sources: [], sent_at: new Date().toISOString(), pages: [{ comic_id: 1, page: 4, label: 'Essai 1', name: 'Essai 1 p4', url: '/img/1/4?h=2000' }] };
  const ency = require('http').createServer((q, r) => { const img = q.url.startsWith('/img/'); r.setHeader('content-type', img ? 'image/png' : 'application/json'); r.end(img ? sheet : JSON.stringify(sent)); });
  await new Promise((f) => ency.listen(0, '127.0.0.1', f));
  await p.evaluate((port) => { localStorage.setItem('forge.encyclo', `http://127.0.0.1:${port}`); window.dispatchEvent(new Event('focus')); }, ency.address().port);
  await p.getByRole('button', { name: 'Prendre ce script' }).click({ timeout: 15000 }).catch(() => {});
  const came = await p.waitForFunction(() => { const x = window.__forge.getState().project; return x.script?.includes('La tour tombe') && x.pages.some((g) => g.name.startsWith('Essai 1 p4')); }, null, { timeout: 20000 }).then(() => true, () => false);
  check(came, 'le script envoyé par l’Encyclopédie est proposé dans l’application, et arrive avec sa page');
  if (process.env.SHOT_ENCY) await p.screenshot({ path: process.env.SHOT_ENCY });
  ency.close();
  check(!errs.length, `aucune erreur (${errs.join(' | ')})`);
  if (process.env.SHOT) await p.screenshot({ path: process.env.SHOT });
  await a.close(); try { fs.rmSync(data, { recursive: true, force: true }); } catch { /* Windows may still hold a file */ }
  console.log(fails.length ? `\nÉCHEC : ${fails.join(', ')}` : '\nApplication PC : tout est bon'); process.exit(fails.length ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
