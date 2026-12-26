/**
 * FORGE FOR PC — the same Forge as the site, in its own window, its files on the
 * computer: it opens without internet. The page gets no access to the computer
 * beyond what a browser gives (no Node, sandboxed); links open in the browser.
 */
const { app, BrowserWindow, Menu, dialog, net, protocol, session, shell } = require('electron');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const fs = require('node:fs');
const { fileFor } = require('./web.cjs');
const { brain } = require('./brain.cjs');
const { music, noises } = require('./music.cjs');
const { encyclopedie } = require('./encyclopedie.cjs');

const HOME = 'app://forge/index.html';
const ROOT = path.resolve(app.isPackaged ? path.join(process.resourcesPath, 'web') : path.join(__dirname, '..', 'dist'));
if (process.env.FORGE_DATA) app.setPath('userData', process.env.FORGE_DATA); // tests only

// a real origin: storage, workers and the model cache work like on the site (Ollama accepts app:// by default)
protocol.registerSchemesAsPrivileged([{ scheme: 'app', privileges: { standard: true, secure: true, supportFetchAPI: true, allowServiceWorkers: true, stream: true, codeCache: true, corsEnabled: true } }]);

// the app's own AI on the graphics card (brain.cjs); a tiny model stands in for it in the tests only
const ia = brain({
  dir: path.join(app.getPath('userData'), 'ia'), engine: app.isPackaged ? path.join(process.resourcesPath, 'ia') : path.join(__dirname, 'engine'), fetch: (u, o) => net.fetch(u, o),
  ...(process.env.FORGE_DATA && process.env.FORGE_IA_MODEL ? { model: JSON.parse(process.env.FORGE_IA_MODEL) } : {}),
});
// its music engine: the card is given back first, both don't fit on a small one
const soundEngine = { engine: app.isPackaged ? path.join(process.resourcesPath, 'musique') : path.join(__dirname, 'engine-musique'), fetch: (u, o) => net.fetch(u, o), before: () => ia.rest() };
const song = music({ dir: path.join(app.getPath('userData'), 'musique'), ...soundEngine });
// the sound of a panel: the same program, another model
const noise = noises({ dir: path.join(app.getPath('userData'), 'bruitage'), ...soundEngine });
app.on('will-quit', () => { ia.close(); song.close(); noise.close(); });

const stateFile = () => path.join(app.getPath('userData'), 'window.json');
const readState = () => { try { return JSON.parse(fs.readFileSync(stateFile(), 'utf8')); } catch { return {}; } };
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.wasm': 'application/wasm', '.svg': 'image/svg+xml', '.webmanifest': 'application/manifest+json' };
const ours = (url) => { try { const u = new URL(url); return u.protocol === 'app:' && u.host === 'forge'; } catch { return false; } };
const outside = (url) => {
  if (!/^(https?|mailto):/i.test(url)) return;
  if (process.env.FORGE_LINKS) fs.appendFileSync(process.env.FORGE_LINKS, url + '\n'); // tests only: noted, not opened
  else void shell.openExternal(url);
};

let win = null;
function open() {
  const s = readState();
  win = new BrowserWindow({ width: s.width ?? 1440, height: s.height ?? 900, x: s.x, y: s.y, minWidth: 900, minHeight: 600, backgroundColor: '#0c0c0f', title: 'Forge', autoHideMenuBar: true,
    webPreferences: { contextIsolation: true, nodeIntegration: false, sandbox: true, backgroundThrottling: false } });
  if (s.max !== false) win.maximize();
  win.webContents.setWindowOpenHandler(({ url }) => {
    // a page Forge builds itself (print view, preview) stays in the app
    if (url === '' || url === 'about:blank' || url.startsWith('blob:app://forge/')) return { action: 'allow' };
    outside(url); return { action: 'deny' };
  });
  win.webContents.on('will-navigate', (e, url) => { if (!ours(url)) { e.preventDefault(); outside(url); } });
  // work not saved yet: a browser asks, a bare window would refuse to close without a word
  win.webContents.on('will-prevent-unload', (e) => {
    const quit = dialog.showMessageBoxSync(win, { type: 'question', buttons: ['Rester', 'Fermer quand même'], defaultId: 0, cancelId: 0, title: 'Forge', message: 'Un travail est encore en cours.' });
    if (quit === 1) e.preventDefault();
  });
  win.webContents.on('before-input-event', (_e, i) => {
    if (i.type !== 'keyDown') return;
    if (i.key === 'F11') win.setFullScreen(!win.isFullScreen());
    if (i.key === 'F12' || (i.control && i.shift && i.key.toLowerCase() === 'i')) win.webContents.toggleDevTools();
  });
  win.on('close', () => { try { fs.writeFileSync(stateFile(), JSON.stringify({ ...win.getNormalBounds(), max: win.isMaximized() })); } catch { /* the size is only a comfort */ } });
  win.on('closed', () => { win = null; });
  void win.loadURL(HOME);
}

/** a newer Forge: asked first, downloaded once accepted, installed on restart */
async function lookForUpdate() {
  if (!app.isPackaged || process.env.FORGE_DATA) return;
  try {
    const { autoUpdater } = require('electron-updater');
    autoUpdater.autoDownload = false;
    autoUpdater.on('error', () => { /* offline: nothing to say */ });
    const r = await autoUpdater.checkForUpdates();
    if (!r?.isUpdateAvailable || !win) return;
    const a = await dialog.showMessageBox(win, { type: 'info', buttons: ['Télécharger', 'Plus tard'], defaultId: 0, cancelId: 1, title: 'Forge', message: 'Une nouvelle version de Forge est disponible.', detail: 'Elle se télécharge pendant que tu travailles.' });
    if (a.response !== 0) return;
    await autoUpdater.downloadUpdate();
    if (!win) return;
    const b = await dialog.showMessageBox(win, { type: 'info', buttons: ['Redémarrer Forge', 'À la fermeture'], defaultId: 1, cancelId: 1, title: 'Forge', message: 'La nouvelle version est prête.', detail: 'Tes projets sont gardés.' });
    if (b.response === 0) autoUpdater.quitAndInstall();
  } catch { /* offline, or no release yet */ }
}

// a laptop with two graphics cards: the powerful one, for the preview, the export and the local models
app.commandLine.appendSwitch('force_high_performance_gpu');

if (!app.requestSingleInstanceLock()) app.quit();
else {
  app.on('second-instance', () => { if (win) { if (win.isMinimized()) win.restore(); win.focus(); } });
  app.on('window-all-closed', () => app.quit());
  void app.whenReady().then(() => {
    Menu.setApplicationMenu(null);
    protocol.handle('app', async (req) => {
      if (ours(req.url) && new URL(req.url).pathname.startsWith('/__ia/')) return ia.handle(req);
      if (ours(req.url) && new URL(req.url).pathname.startsWith('/__musique/')) return song.handle(req);
      if (ours(req.url) && new URL(req.url).pathname.startsWith('/__bruitage/')) return noise.handle(req);
      if (ours(req.url) && new URL(req.url).pathname.startsWith('/__encyclopedie/')) return encyclopedie(req);
      const f = ours(req.url) ? fileFor(ROOT, req.url) : null;
      if (!f || !fs.existsSync(f)) return new Response('introuvable', { status: 404 });
      const r = await net.fetch(pathToFileURL(f).href, { headers: req.headers });
      const h = new Headers(r.headers), t = TYPES[path.extname(f).toLowerCase()];
      if (t) h.set('content-type', t);
      // an isolated page may share memory between threads: the local AI models then use several processor cores
      h.set('cross-origin-opener-policy', 'same-origin'); h.set('cross-origin-embedder-policy', 'credentialless'); h.set('cross-origin-resource-policy', 'cross-origin');
      return new Response(r.body, { status: r.status, statusText: r.statusText, headers: h });
    });
    // microphone, folders, clipboard…: for Forge only, never for another page
    const ses = session.defaultSession;
    ses.setPermissionRequestHandler((wc, _p, done, d) => done(ours(d.requestingUrl || wc?.getURL() || '')));
    ses.setPermissionCheckHandler((wc, _p, origin) => ours(origin && origin !== 'null' ? origin : wc?.getURL() || ''));
    open();
    setTimeout(() => void lookForUpdate(), 8000);
  });
}
