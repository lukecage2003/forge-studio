/**
 * Big model files of the PC app: downloaded once from a pinned address, going on where they stopped, and given their
 * name only once their fingerprint is the expected one (their size is then enough to know they are the right ones).
 * Shared by the AI that looks at the pages (brain.cjs) and the one that writes music (music.cjs).
 */
const fs = require('node:fs');
const path = require('node:path');
const { createHash } = require('node:crypto');

const sizeOf = (f) => { try { return fs.statSync(f).size; } catch { return 0; } };

/** what: « l’IA locale », for the messages. dir: the folder, which holds nothing but these files. */
function depot({ dir, files, fetch: get, what }) {
  const at = (f) => path.join(dir, f.name), bytes = files.reduce((a, f) => a + f.bytes, 0);
  const ready = () => files.every((f) => sizeOf(at(f)) === f.bytes);
  const got = () => files.reduce((a, f) => a + (sizeOf(at(f)) === f.bytes ? f.bytes : Math.min(f.bytes, sizeOf(at(f) + '.part'))), 0);
  let work = null, stop = null, error = '';

  async function one(f, signal) {
    const part = at(f) + '.part';
    if (sizeOf(at(f)) === f.bytes) return;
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
    fs.renameSync(part, at(f));
  }
  function install() {
    if (work || ready()) return;
    const c = (stop = new AbortController()); error = '';
    work = (async () => {
      fs.mkdirSync(dir, { recursive: true });
      const missing = bytes - got(), { bavail, bsize } = fs.statfsSync(dir);
      if (bavail * bsize < missing + 2e9) throw new Error(`il faut ${Math.ceil((missing + 2e9) / 1e9)} Go libres sur le disque`);
      for (const f of files) await one(f, c.signal);
      // the model of an earlier version of Forge
      for (const n of fs.readdirSync(dir)) if (!files.some((f) => n === f.name)) fs.rmSync(path.join(dir, n), { recursive: true, force: true });
    })().catch((e) => { if (!c.signal.aborted) error = `Téléchargement de ${what} : ${e.message}.`; }).finally(() => { work = stop = null; });
  }
  const cancel = async () => { stop?.abort(); await work; };
  return {
    bytes, at, ready, install, cancel, abort: () => stop?.abort(),
    state: () => ({ bytes, got: got(), ready: ready(), downloading: !!work, error }),
    remove: () => fs.rmSync(dir, { recursive: true, force: true }),
  };
}

const json = (v, status = 200) => new Response(JSON.stringify(v), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } });
const fail = (message, status) => json({ error: { message } }, status);
module.exports = { depot, json, fail };
