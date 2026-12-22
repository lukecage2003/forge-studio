// Which file of the packaged Forge answers an address (app://forge/…): never one outside its folder.
const path = require('node:path');

function fileFor(root, url) {
  let p;
  try { p = decodeURIComponent(new URL(url).pathname); } catch { return null; }
  if (p.includes('\0')) return null;
  const f = path.resolve(root, '.' + path.posix.normalize('/' + p.replace(/\\/g, '/')));
  const rel = path.relative(root, f);
  if (rel.startsWith('..') || path.isAbsolute(rel)) return null;
  return rel === '' ? path.join(root, 'index.html') : f;
}
module.exports = { fileFor };
