/**
 * THE PC APP'S OWN AI — a model that reads text and looks at pictures, on the real graphics card.
 *
 * The browser part of Forge can only reach the card through WebGPU, where no model able to look at the pages runs
 * well. Here llama.cpp's own server (MIT, Vulkan: NVIDIA, AMD and Intel cards) does the work, started only when Forge
 * asks something and put to sleep when it is left alone. The page talks to it through app://forge/__ia/…, which only
 * this window can reach; the server itself listens on this computer only, on a port and with a key drawn at each start.
 * The model comes down once, from a pinned address, and is only used if its fingerprint is the expected one.
 * No Electron here: the network and the folders are given, so the tests run it as it is.
 */
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const net = require('node:net');
const { createHash, randomBytes } = require('node:crypto');
const { spawn } = require('node:child_process');
const { Readable } = require('node:stream');

const MODEL = require('./model.json');
/** what the longest question of Forge needs: three pages, the balloons read on them and the answer */
const CONTEXT = 16384;

/** the cards llama.cpp sees: « Vulkan0: NVIDIA GeForce RTX 3050 Laptop GPU (3962 MiB, 3500 MiB free) » */
function cardsOf(text) {
  return [...text.matchAll(/^\s*\w+\d+: (.+) \((\d+) MiB, (\d+) MiB free\)\s*$/gm)].map((m) => ({ name: m[1].trim(), gb: Math.round(Number(m[2]) / 102.4) / 10 }));
}
/** Windows' own answer when a file of « Visual C++ » is missing */
const NO_RUNTIME = 3221225781;
const why = (code, log) => {
  if (code === NO_RUNTIME) return 'Il manque un composant gratuit de Microsoft : installe « Visual C++ » (https://aka.ms/vs/17/release/vc_redist.x64.exe), puis rouvre Forge.';
  if (/out of memory|OutOfDeviceMemory|failed to allocate|unable to allocate/i.test(log)) return 'Pas assez de mémoire libre pour ce modèle : ferme les autres programmes, puis réessaie.';
  const last = log.split('\n').map((l) => l.trim()).filter((l) => /error|fail/i.test(l)).pop();
  return `Le modèle n’a pas démarré${last ? ` (${last.slice(0, 160)})` : ''}.`;
};
const json = (v, status = 200) => new Response(JSON.stringify(v), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } });
const fail = (message, status) => json({ error: { message } }, status);
const freePort = () => new Promise((ok, no) => { const s = net.createServer(); s.once('error', no); s.listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => ok(port)); }); });
const sizeOf = (f) => { try { return fs.statSync(f).size; } catch { return 0; } };

/**
 * dir: where the model is kept. engine: folder of llama-server. fetch: the network (Electron's, which knows the
 * computer's proxy). origin: the only page that may ask.
 */
function brain({ dir, engine, fetch: get, model = MODEL, origin = 'app://forge' }) {
  const exe = path.join(engine, process.platform === 'win32' ? 'llama-server.exe' : 'llama-server');
  const file = (f) => path.join(dir, f.name), total = model.files.reduce((a, f) => a + f.bytes, 0);
  const env = { ...process.env, ...(process.platform === 'linux' ? { LD_LIBRARY_PATH: engine } : {}) };
  // a file is only given its name once its fingerprint is right: its size is enough to know it is the one
  const ready = () => model.files.every((f) => sizeOf(file(f)) === f.bytes);
  let child = null, port = 0, key = '', starting = null, download = null, stop = null, error = '', cards = null;

  /** asked once: which cards, and whether the engine starts at all on this computer */
  const look = () => (cards ??= new Promise((ok) => {
    if (!fs.existsSync(exe)) return ok({ list: [], error: 'Cette version de Forge n’a pas le moteur de l’IA locale.' });
    let out = '';
    const p = spawn(exe, ['--list-devices'], { env, windowsHide: true });
    const t = setTimeout(() => p.kill(), 30_000);
    p.stdout.on('data', (d) => { out += d; }); p.stderr.on('data', (d) => { out += d; });
    p.on('error', (e) => { clearTimeout(t); ok({ list: [], error: `Le moteur de l’IA locale ne démarre pas (${e.code ?? e.message}).` }); });
    p.on('close', (code) => { clearTimeout(t); ok(code === 0 ? { list: cardsOf(out) } : { list: [], error: why(code, out) }); });
  }));

  async function state() {
    const c = await look(), here = model.files.reduce((a, f) => a + (sizeOf(file(f)) === f.bytes ? f.bytes : Math.min(f.bytes, sizeOf(file(f) + '.part'))), 0);
    return { model: model.id, label: model.label, bytes: total, got: here, ready: ready(), downloading: !!download, running: !!child, cards: c.list, error: c.error ?? error };
  }

  /** goes on where it stopped; a file that is not the expected one is thrown away */
  async function fetchFile(f, signal) {
    const part = file(f) + '.part';
    if (sizeOf(file(f)) === f.bytes) return;
    if (sizeOf(part) > f.bytes) fs.rmSync(part);
    for (let tries = 0; sizeOf(part) < f.bytes; tries++) {
      const from = sizeOf(part);
      try {
        const r = await get(f.url, { signal, headers: from ? { range: `bytes=${from}-` } : {} });
        if (!r.ok || !r.body) throw new Error(`refusé (${r.status})`);
        const out = fs.createWriteStream(part, { flags: from && r.status === 206 ? 'a' : 'w' });
        try { for await (const b of r.body) { signal.throwIfAborted(); if (!out.write(b)) await new Promise((ok, no) => { out.once('drain', ok); out.once('error', no); }); } }
        finally { await new Promise((ok) => out.end(ok)); }
        if (sizeOf(part) < f.bytes) throw new Error('connexion coupée');
      } catch (e) {
        if (signal.aborted) throw e;
        if (e.code === 'ENOSPC') throw new Error('plus de place sur le disque');
        // a connection that moves forward is given as many tries as it takes
        if (sizeOf(part) > from) tries = 0;
        if (tries >= 3) throw e;
        await new Promise((ok) => setTimeout(ok, 1500 * (tries + 1)));
      }
    }
    const h = createHash('sha256');
    for await (const b of fs.createReadStream(part, { highWaterMark: 4 << 20 })) { signal.throwIfAborted(); h.update(b); }
    if (h.digest('hex') !== f.sha256) { fs.rmSync(part); throw new Error('fichier abîmé, à retélécharger'); }
    fs.renameSync(part, file(f));
  }
  function install() {
    if (download || ready()) return;
    const c = (stop = new AbortController()); error = '';
    download = (async () => {
      fs.mkdirSync(dir, { recursive: true });
      const missing = total - (await state()).got, { bavail, bsize } = fs.statfsSync(dir);
      if (bavail * bsize < missing + 2e9) throw new Error(`il faut ${Math.ceil((missing + 2e9) / 1e9)} Go libres sur le disque`);
      for (const f of model.files) await fetchFile(f, c.signal);
      // the model of an earlier version of Forge
      for (const n of fs.readdirSync(dir)) if (!model.files.some((f) => n === f.name)) fs.rmSync(path.join(dir, n), { recursive: true, force: true });
    })().catch((e) => { if (!c.signal.aborted) error = `Téléchargement de l’IA locale : ${e.message}.`; }).finally(() => { download = stop = null; });
  }

  /** the server, started if it is not; everyone who asks meanwhile waits for the same start */
  const start = () => (child && !starting ? Promise.resolve() : (starting ??= (async () => {
    const c = await look();
    if (c.error) throw new Error(c.error);
    port = await freePort(); key = randomBytes(24).toString('hex');
    const [m, eye] = model.files; let log = '', ended = null;
    // the key goes through the environment: a command line can be read by the other programs
    const p = (child = spawn(exe, ['--host', '127.0.0.1', '--port', String(port), '-m', file(m), '--mmproj', file(eye), '-c', String(CONTEXT), '-np', '1', '-cram', '0', '--reasoning', 'off',
      '--offline', '--no-ui', '--no-slots', '--sleep-idle-seconds', '240'], { env: { ...env, LLAMA_API_KEY: key }, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] }));
    const keep = (d) => { log = (log + d).slice(-6000); }; p.stdout.on('data', keep); p.stderr.on('data', keep);
    p.on('error', () => { ended = -1; }); p.on('close', (code) => { ended = code ?? -1; if (child === p) child = null; });
    for (const t = Date.now(); Date.now() - t < 240_000;) {
      if (ended !== null) throw new Error(why(ended, log));
      const ok = await new Promise((f) => { http.get({ host: '127.0.0.1', port, path: '/health', timeout: 2000 }, (r) => { r.resume(); f(r.statusCode === 200); }).on('error', () => f(false)).on('timeout', function () { this.destroy(); }); });
      if (ok) return;
      await new Promise((f) => setTimeout(f, 250));
    }
    p.kill(); throw new Error('Le modèle met trop de temps à démarrer.');
  })().finally(() => { starting = null; })));
  const rest = () => { const p = child; child = null; p?.kill(); };

  /** one question; the answer may take minutes on a slow computer, so no time limit is set here */
  const ask = (body, signal) => new Promise((ok, no) => {
    const q = http.request({ host: '127.0.0.1', port, path: '/v1/chat/completions', method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${key}`, 'content-length': body.length } }, (r) => {
      ok(new Response(Readable.toWeb(r), { status: r.statusCode, headers: { 'content-type': r.headers['content-type'] ?? 'application/json', 'cache-control': 'no-store' } }));
    });
    // the page gave up: the card stops working for nothing
    const off = () => q.destroy(new Error('arrêté')); signal?.addEventListener('abort', off, { once: true });
    q.on('error', no); q.on('close', () => signal?.removeEventListener('abort', off)); q.end(body);
  });

  async function handle(req) {
    const from = req.headers.get('origin'), what = new URL(req.url).pathname.replace(/^\/__ia\//, '');
    if (from && from !== origin) return fail('refusé', 403);
    if (what === 'state') return json(await state());
    if (req.method !== 'POST') return fail('refusé', 405);
    switch (what) {
      case 'install': install(); return json(await state());
      case 'cancel': stop?.abort(); await download; return json(await state());
      case 'rest': rest(); return json(await state());
      case 'remove': stop?.abort(); await download; rest(); await new Promise((f) => setTimeout(f, 300)); fs.rmSync(dir, { recursive: true, force: true }); return json(await state());
      case 'chat': {
        if (!ready()) return fail('Le modèle n’est pas installé.', 409);
        const body = Buffer.from(await req.arrayBuffer());
        try { await start(); return await ask(body, req.signal); } catch (e) { return fail(e.message, 503); }
      }
      default: return fail('introuvable', 404);
    }
  }
  return { handle, state, install, close: () => { stop?.abort(); rest(); } };
}
module.exports = { brain, cardsOf, why };
