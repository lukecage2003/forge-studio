// The PC app: opens from its own files, keeps the work between two starts, can encode a video, and never
// lets a page out of Forge into its window. Needs `npm run build` and `npm ci` in desktop/.
//   node tests/e2e/desktop.e2e.cjs [path of a packaged Forge.exe]
const { _electron } = require('playwright');
const fs = require('fs'), os = require('os'), path = require('path');
const { fileFor } = require('../../desktop/web.cjs');
const exe = process.argv[2]; const root = path.join(__dirname, '../../desktop');
const fails = []; const check = (ok, what) => { console.log(`${ok ? '✓' : '✗'} ${what}`); if (!ok) fails.push(what); };
const web = path.resolve('/srv/web');
check(fileFor(web, 'app://forge/') === path.join(web, 'index.html') && fileFor(web, 'app://forge/assets/a.js') === path.join(web, 'assets', 'a.js'), 'les adresses mènent aux fichiers de Forge');
check(['app://forge/%2e%2e/%2e%2e/etc/passwd', 'app://forge/..%5c..%5cx', 'app://forge/%2e%2e%2f%2e%2e%2fx'].every((u) => { const f = fileFor(web, u); return f === null || f.startsWith(web + path.sep); }), 'jamais un fichier hors de son dossier');
(async () => {
  const data = fs.mkdtempSync(path.join(os.tmpdir(), 'forge-pc-'));
  const start = async () => {
    const a = await _electron.launch({ ...(exe ? { executablePath: exe, args: [] } : { executablePath: require(path.join(root, 'node_modules/electron')), args: [...(process.platform === 'linux' ? ['--no-sandbox'] : []), root] }), env: { ...process.env, FORGE_DATA: data, FORGE_TEST: '1' }, timeout: 60000 });
    await a.evaluate(async () => { for (let i = 0; !globalThis.forgeOpen && i < 200; i++) await new Promise((r) => setTimeout(r, 50)); globalThis.forgeOpen(); });
    const p = await a.firstWindow(); await p.waitForSelector('.topbar', { timeout: 60000 }); return [a, p];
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
  await p.fill('.project-name', 'Essai PC'); await p.waitForTimeout(2500);
  await a.evaluate(({ shell }) => { globalThis.__out = []; shell.openExternal = async (u) => { globalThis.__out.push(u); }; });
  await p.evaluate(() => { window.open('https://example.com/a'); location.href = 'https://example.com/b'; }); await p.waitForTimeout(1200);
  const out = await a.evaluate(() => globalThis.__out);
  check(p.url().startsWith('app://forge/') && out.length === 2, `un lien s’ouvre dans le navigateur, pas dans Forge (${out.join(', ')})`);
  await a.close(); [a, p] = await start(); await p.waitForTimeout(1500);
  check((await p.inputValue('.project-name')) === 'Essai PC', 'le travail est retrouvé au démarrage suivant');
  check(!errs.length, `aucune erreur (${errs.join(' | ')})`);
  if (process.env.SHOT) await p.screenshot({ path: process.env.SHOT });
  await a.close(); try { fs.rmSync(data, { recursive: true, force: true }); } catch { /* Windows may still hold a file */ }
  console.log(fails.length ? `\nÉCHEC : ${fails.join(', ')}` : '\nApplication PC : tout est bon'); process.exit(fails.length ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
