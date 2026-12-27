// Every file the build refers to must exist: entry of index.html, the files listed in the
// manifest with their static and dynamic imports, and every "./X-hash.js" a script imports.
//   node scripts/check-build.mjs dist                       (local build)
//   node scripts/check-build.mjs https://host/forge-studio/  (published site; also checks the kept older files)
import fs from 'node:fs';
import path from 'node:path';

const target = process.argv[2] ?? 'dist';
const remote = /^https?:/.test(target);
const base = remote ? target.replace(/\/?$/, '/') : target;
// a connection that drops is tried again (3 times); a file the site answers « not found » for is missing at once
const ask = async (rel, init) => { for (let k = 1; ; k++) try { const r = await fetch(base + rel, { cache: 'no-store', ...init }); return { ok: r.ok, text: await r.text() }; } catch (e) { if (k === 3) throw e; await new Promise((f) => setTimeout(f, 500 * k)); } };
const get = async (rel) => {
  if (remote) { const r = await ask(rel); return r.ok ? (/\.(js|html|json|css)$/.test(rel) ? r.text : 'ok') : null; }
  const f = path.join(base, rel); return fs.existsSync(f) ? (/\.(js|html|json|css)$/.test(rel) ? fs.readFileSync(f, 'utf8') : 'ok') : null;
};
// the published site is read sixteen files at a time: the older files kept for open tabs are thousands, and one by
// one they took longer than the 25 minutes the publication gives this check
const pool = async (list, job) => { let i = 0; await Promise.all(Array.from({ length: remote ? 16 : 1 }, async () => { while (i < list.length) await job(list[i++]); })); };
const problems = [];
const seen = new Set();
// files a script loads: Vite writes them as "./Name-hash.js" (same folder) or "assets/Name-hash.js"
const refsIn = (code) => [...new Set([...code.matchAll(/["'`](?:\.\/|assets\/)([\w.-]+-[\w-]{6,}\.(?:js|css))["'`]/g)].map((m) => 'assets/' + m[1]))];
async function walk(files, from) {
  for (let wave = files.map((f) => [f, from]); wave.length;) {
    const next = [];
    await pool(wave, async ([rel, by]) => {
      if (seen.has(rel)) return;
      seen.add(rel);
      const body = await get(rel);
      if (body == null) problems.push(`${rel} manquant (demandé par ${by})`);
      else if (rel.endsWith('.js')) for (const r of refsIn(body)) next.push([r, rel]);
    });
    wave = next;
  }
}
const linked = (page) => [...page.matchAll(/(?:src|href)="\.\/(assets\/[^"]+)"/g)].map((m) => m[1]);
const html = await get('index.html');
if (!html) { console.error('index.html introuvable'); process.exit(1); }
if (/(src|href)="\/assets\//.test(html)) problems.push('index.html utilise des chemins absolus « /assets/… » : cassé sous /forge-studio/');
await walk(linked(html), 'index.html');
// the page the phone opens (Fichier → Voir sur mon téléphone)
const tel = await get('tel.html');
if (!tel) problems.push('tel.html absent (Voir sur mon téléphone)');
else { if (/(src|href)="\/assets\//.test(tel)) problems.push('tel.html utilise des chemins absolus « /assets/… » : cassé sous /forge-studio/'); await walk(linked(tel), 'tel.html'); }
const manifest = await get('.vite/manifest.json');
if (manifest) {
  const man = JSON.parse(manifest);
  for (const [src, e] of Object.entries(man)) {
    await walk([e.file, ...(e.css ?? [])], `manifeste (${src})`);
    for (const d of e.dynamicImports ?? []) if (!man[d]) problems.push(`import dynamique ${d} absent du manifeste (${src})`);
  }
} else if (!remote) problems.push('.vite/manifest.json absent : build.manifest doit rester activé');
const version = await get('version.json');
if (!version) problems.push('version.json absent');
if (!(await get('forge-claude.mcpb'))) problems.push('forge-claude.mcpb absent (Outils → Monter avec Claude)');
// older files kept for open tabs: they must be reachable too
const ages = await get('assets-ages.json');
let kept = 0;
if (ages) await pool(Object.keys(JSON.parse(ages)).filter((f) => !seen.has('assets/' + f)), async (f) => {
  kept++;
  // only that it is there: its headers are enough
  if (!(remote ? (await ask('assets/' + f, { method: 'HEAD' })).ok : await get('assets/' + f))) problems.push(`assets/${f} listé dans assets-ages.json mais absent`);
});
console.log(`${remote ? 'Site publié' : 'Build'} ${target} : ${seen.size} fichiers vérifiés depuis index.html et le manifeste${ages ? `, ${kept} fichiers de versions précédentes` : ''}${version ? `, version ${JSON.parse(version).build}` : ''}`);
if (problems.length) { console.error(problems.map((p) => '✗ ' + p).join('\n')); process.exit(1); }
console.log('✓ Toutes les références sont présentes');
