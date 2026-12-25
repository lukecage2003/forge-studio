/**
 * THE PC APP'S MUSIC — a new instrumental piece from a few words, on the graphics card (ACE-Step 1.5, MIT), made by
 * audio.cpp's own program (Apache-2.0, Vulkan). One run per piece: it starts, writes the sound and leaves, so the card
 * is free again at once and nothing listens on the network. The page asks through app://forge/__musique/…
 * The part of the model that plans songs with words is not loaded (its authors advise so under 6 GB): Forge gives the
 * tempo, the key and the length itself. No Electron here: the tests run it as it is.
 */
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawn } = require('node:child_process');
const { depot, json, fail } = require('./depot.cjs');

const MODEL = require('./music.json');

/** the request of the page, or null when something in it is not what Forge sends */
function wish(b) {
  const n = (v, lo, hi) => (Number.isInteger(v) && v >= lo && v <= hi ? v : null);
  const w = { text: typeof b?.text === 'string' && b.text.length <= 900 ? b.text.trim() : '', /** its parts, one tag each: never words, they would be sung */ plan: /^(\[[\w -]{1,40}\]\s*){1,8}$/.test(b?.plan) ? b.plan : null, seconds: n(b?.seconds, 10, 240), seed: n(b?.seed, 0, 2147483647), bpm: n(b?.bpm, 40, 220), key: /^[A-G][#b]? (major|minor)$/.test(b?.key) ? b.key : null };
  return w.text && Object.values(w).every((v) => v !== null) ? w : null;
}
const argsOf = (w, model, card, out) => ['--task', 'gen', '--family', 'ace_step', '--model', model, '--backend', card ? 'vulkan' : 'cpu', '--task-route', 'text2music',
  '--text', w.text, '--lyrics', w.plan, '--duration-seconds', String(w.seconds), '--seed', String(w.seed),
  ...['enable_thinking=false', 'use_cot_metas=false', 'use_cot_caption=false', 'use_cot_language=false', 'timesignature=4', 'shift=3', `bpm=${w.bpm}`, `keyscale=${w.key}`].flatMap((o) => ['--request-option', o]),
  // the sound may go past full scale and would be cut flat there (measured: 1,200 samples of one piece): written lower, in
  // 24 bits. Forge sets the level of a music itself.
  '--output-gain-db', '-6', '--out-format', 'pcm24', '--session-option', 'ace_step.mem_saver=true', '--threads', String(Math.max(2, Math.min(8, os.cpus().length >> 1))), '--out', out];

/** before: called just before the card is needed (the other AI gives it back) */
function music({ dir, engine, fetch, model = MODEL, origin = 'app://forge', before = () => {} }) {
  const exe = path.join(engine, process.platform === 'win32' ? 'audiocpp_cli.exe' : 'audiocpp_cli');
  const env = { ...process.env, ...(process.platform === 'linux' ? { LD_LIBRARY_PATH: engine } : {}) };
  const store = depot({ dir, files: model.files, fetch, what: 'la musique' });
  let child = null, busy = false;
  const state = () => { const f = store.state(); return { model: model.id, label: model.label, ...f, making: busy, error: fs.existsSync(exe) ? f.error : 'Cette version de Forge n’a pas le moteur de musique.' }; };

  const run = (args) => new Promise((ok) => {
    let log = '';
    const p = (child = spawn(exe, args, { env, cwd: engine, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] }));
    const keep = (d) => { log = (log + d).slice(-4000); }; p.stdout.on('data', keep); p.stderr.on('data', keep);
    p.on('error', (e) => { child = null; ok({ code: -1, log: e.message }); });
    p.on('close', (code) => { child = null; ok({ code, log }); });
  });

  async function make(w, signal) {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'forge-musique-')), out = path.join(tmp, 'musique.wav');
    const off = () => child?.kill(); signal?.addEventListener('abort', off, { once: true });
    busy = true;
    try {
      await before();
      let r;
      // no card, or not enough memory on it: the processor makes the same piece, more slowly
      for (const card of [true, false]) {
        if (signal?.aborted) return fail('arrêté', 499);
        fs.rmSync(out, { force: true });
        r = await run(argsOf(w, store.at(model.files[0]), card, out));
        if (signal?.aborted) return fail('arrêté', 499);
        if (r.code === 0 && fs.existsSync(out)) return new Response(fs.readFileSync(out), { headers: { 'content-type': 'audio/wav', 'cache-control': 'no-store', 'x-forge-card': card ? '1' : '0' } });
      }
      const last = r.log.split('\n').map((l) => l.trim()).filter((l) => /error|fail/i.test(l)).pop();
      return fail(`La musique n’a pas pu être créée${last ? ` (${last.slice(0, 160)})` : ''}.`, 503);
    } finally { busy = false; signal?.removeEventListener('abort', off); fs.rmSync(tmp, { recursive: true, force: true }); }
  }

  async function handle(req) {
    const from = req.headers.get('origin'), what = new URL(req.url).pathname.replace(/^\/__musique\//, '');
    if (from && from !== origin) return fail('refusé', 403);
    if (what === 'state') return json(state());
    if (req.method !== 'POST') return fail('refusé', 405);
    switch (what) {
      case 'install': store.install(); return json(state());
      case 'cancel': await store.cancel(); return json(state());
      case 'remove': await store.cancel(); child?.kill(); store.remove(); return json(state());
      case 'make': {
        if (!store.ready()) return fail('La musique n’est pas installée.', 409);
        if (busy) return fail('Une musique est déjà en cours.', 409);
        const w = wish(await req.json().catch(() => null));
        return w ? make(w, req.signal) : fail('demande illisible', 400);
      }
      default: return fail('introuvable', 404);
    }
  }
  return { handle, state, close: () => { store.abort(); child?.kill(); } };
}
module.exports = { music, wish, argsOf };
