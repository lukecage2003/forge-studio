/**
 * The Encyclopédie Comics, a program of this computer (http://localhost:8777), read by the PC app itself: a web page
 * needs the browser's permission to reach the computer it is on, a program does not. Only reads, and only this computer.
 */
const HERE = /^(localhost|127(\.\d{1,3}){3}|\[::1\])$/;

/** the address asked for, when it is one of this computer; null otherwise */
function here(raw) {
  try { const u = new URL(raw); return u.protocol === 'http:' && HERE.test(u.hostname) && !u.username && !u.password ? u : null; } catch { return null; }
}

const say = (status, message) => new Response(JSON.stringify({ error: { message } }), { status, headers: { 'content-type': 'application/json' } });

/** app://forge/__encyclopedie/?u=<address>: its answer, when it is a script (JSON) or a page (image) */
async function encyclopedie(req) {
  if (req.method !== 'GET') return say(405, 'lecture seulement');
  const u = here(new URL(req.url).searchParams.get('u') ?? '');
  if (!u) return say(403, 'une adresse de ce PC seulement');
  let r;
  // a redirect could lead out of this computer: refused
  try { r = await fetch(u, { redirect: 'error', signal: AbortSignal.timeout(20000) }); } catch { return say(502, 'l’Encyclopédie ne répond pas'); }
  const type = r.headers.get('content-type') ?? '';
  if (r.ok && !/^(application\/json|application\/octet-stream|image\/)/i.test(type)) return say(415, 'ni un script ni une page');
  return new Response(r.body, { status: r.status, headers: { 'content-type': type || 'application/octet-stream', 'cache-control': 'no-store' } });
}
module.exports = { encyclopedie, here };
