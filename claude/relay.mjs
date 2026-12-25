/**
 * THE LINK BETWEEN CLAUDE AND FORGE — Claude's app starts this program; Forge is a page in a browser (or the PC app).
 * They meet on this computer only: the program listens on 127.0.0.1, the Forge page comes and asks for work (long
 * polling), does it, and gives back the answer. Nothing is written to disk, nothing leaves by itself.
 * Only Forge's own pages are answered (Origin), and only under this very address (Host: no other name can stand for it).
 * Claude's app may start this program several times: the first one holds the door, the others hand it their requests,
 * and one of them takes its place when it stops.
 */
import http from 'node:http';
import { randomUUID } from 'node:crypto';

export const PROTO = 1;
const PAGES = ['https://lukecage2003.github.io', 'app://forge', 'http://localhost:5173', 'http://localhost:4173'];
// Claude's app waits about a minute for an answer: always given before that
const POLL_MS = 25_000, JOB_MS = 45_000, COME_MS = 4000, KNOWN_MS = 180_000, MAX = 24 * 1024 * 1024;
const text = (t, isError = false) => ({ content: [{ type: 'text', text: t }], ...(isError ? { isError: true } : {}) });
export const ABSENT = 'Forge n’est pas relié. Demande à la personne d’ouvrir Forge (https://lukecage2003.github.io/forge-studio/ ou l’application PC), puis Outils → « Monter avec Claude » → « Relier ». Ensuite, recommence.';
export const BUSY = 'Forge n’a pas répondu à temps : il est sans doute en plein calcul. Appelle forge_etat avec « attendre » avant de recommencer. Si cela dure plus de 5 minutes, demande à la personne si Forge est toujours ouvert.';

export function createRelay({ port = 7879, version = '0', origins = PAGES, timing = {} } = {}) {
  const T = { poll: POLL_MS, job: JOB_MS, come: COME_MS, ...timing };
  /** pages waiting for work: tab → { answer, seen } */
  const waiting = new Map();
  /** work given, not answered yet */
  const jobs = new Map();
  /** work nobody took yet */
  const queue = [];
  let server = null, lastPage = 0, closed = false;

  const give = () => {
    while (queue.length && waiting.size) {
      // several Forge tabs: the one touched last
      const [tab, w] = [...waiting].sort((a, b) => b[1].seen - a[1].seen)[0], job = queue.shift();
      if (job.over) continue;
      waiting.delete(tab); clearTimeout(w.timer); job.taken();
      w.send(200, { id: job.id, tool: job.tool, args: job.args });
    }
  };
  const run = (tool, args) => new Promise((done) => {
    const job = { id: randomUUID(), tool, args, over: false, taken: () => { clearTimeout(come); } };
    const end = (r) => { if (job.over) return; job.over = true; clearTimeout(come); clearTimeout(late); jobs.delete(job.id); done(r); };
    // no page there: said at once. One that came a moment ago is between two requests, or too busy with an edit to come back
    const come = setTimeout(() => { if (Date.now() - lastPage > KNOWN_MS) end(text(ABSENT, true)); }, T.come);
    const late = setTimeout(() => end({ ...text(BUSY, true), encore: true }), T.job);
    jobs.set(job.id, end); queue.push(job); give();
  });

  const body = (req) => new Promise((ok, no) => {
    const parts = []; let n = 0;
    req.on('data', (d) => { n += d.length; if (n > MAX) { no(new Error('trop gros')); req.destroy(); } else parts.push(d); });
    req.on('end', () => { try { ok(JSON.parse(Buffer.concat(parts).toString('utf8') || '{}')); } catch { no(new Error('illisible')); } });
    req.on('error', no);
  });

  async function handle(req, res) {
    const origin = req.headers.origin, url = new URL(req.url, 'http://127.0.0.1');
    const send = (code, o) => { if (res.writableEnded || res.destroyed) return; res.writeHead(code, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' }); res.end(o === undefined ? undefined : JSON.stringify(o)); };
    if (![`127.0.0.1:${port}`, `localhost:${port}`].includes(req.headers.host)) return send(403, { error: 'adresse' });
    // another copy of this program, never a web page: browsers always say where a request comes from
    if (url.pathname === '/call') {
      if (origin || req.headers['sec-fetch-site'] || req.headers['x-forge-claude'] !== '1' || req.method !== 'POST') return send(403, { error: 'refusé' });
      const { tool, args } = await body(req);
      return send(200, await run(String(tool), args ?? {}));
    }
    if (!origin || !origins.includes(origin)) return send(403, { error: 'origine' });
    res.setHeader('Access-Control-Allow-Origin', origin); res.setHeader('Vary', 'Origin');
    if (req.method === 'OPTIONS') {
      res.setHeader('Access-Control-Allow-Methods', 'GET, POST'); res.setHeader('Access-Control-Allow-Headers', 'content-type');
      // a page of the internet that talks to this computer: Chrome asks for this answer too
      res.setHeader('Access-Control-Allow-Private-Network', 'true'); res.setHeader('Access-Control-Max-Age', '600');
      res.writeHead(204); return res.end();
    }
    lastPage = Date.now();
    if (url.pathname === '/hello' && req.method === 'GET') return send(200, { forge: 'claude', proto: PROTO, version });
    if (url.pathname === '/next' && req.method === 'GET') {
      const tab = url.searchParams.get('tab') || 'tab', old = waiting.get(tab);
      if (old) { clearTimeout(old.timer); old.send(204); }
      const w = { send, seen: Number(url.searchParams.get('seen')) || 0, timer: setTimeout(() => { if (waiting.get(tab) === w) waiting.delete(tab); send(204); }, T.poll) };
      waiting.set(tab, w);
      // closed while it was waiting for work: the page is gone, not busy
      res.on('close', () => { if (waiting.get(tab) === w) { waiting.delete(tab); clearTimeout(w.timer); if (!waiting.size && !jobs.size) lastPage = 0; } });
      return give();
    }
    if (url.pathname === '/done' && req.method === 'POST') {
      const { id, result } = await body(req), end = jobs.get(id);
      if (end && Array.isArray(result?.content)) end(result);
      return send(204);
    }
    return send(404, { error: 'inconnu' });
  }

  /** true when this copy holds the door */
  const listen = () => new Promise((ok) => {
    if (server || closed) return ok(!!server);
    const s = http.createServer((q, r) => { handle(q, r).catch(() => { try { r.writeHead(400); r.end(); } catch { /* already answered */ } }); });
    s.once('error', () => ok(false));
    s.listen(port, '127.0.0.1', () => { server = s; ok(true); });
  });
  const ask = (tool, args) => new Promise((ok, no) => {
    const data = Buffer.from(JSON.stringify({ tool, args }));
    const r = http.request({ host: '127.0.0.1', port, path: '/call', method: 'POST', headers: { 'content-type': 'application/json', 'content-length': data.length, 'x-forge-claude': '1' }, timeout: T.job + 5000 }, (res) => {
      const parts = []; res.on('data', (d) => parts.push(d)); res.on('error', no);
      res.on('end', () => { try { const j = JSON.parse(Buffer.concat(parts).toString('utf8')); res.statusCode === 200 && Array.isArray(j.content) ? ok(j) : no(new Error('refusé')); } catch (e) { no(e); } });
    });
    r.on('error', no); r.on('timeout', () => r.destroy(new Error('délai'))); r.end(data);
  });

  return {
    listen,
    /** one request of Claude to Forge */
    async call(tool, args) {
      for (let k = 0; k < 3; k++) {
        if (await listen()) return run(tool, args);
        // the first copy may have stopped between the two: this one then takes its place
        try { return await ask(tool, args); } catch { await new Promise((r) => setTimeout(r, 200)); }
      }
      return text(`Le port ${port} de cet ordinateur est pris par un autre programme : la liaison avec Forge ne peut pas s’ouvrir. Redémarrer l’ordinateur suffit en général.`, true);
    },
    close() { closed = true; for (const w of waiting.values()) { clearTimeout(w.timer); w.send(204); } waiting.clear(); server?.close(); server?.closeAllConnections?.(); server = null; },
  };
}
