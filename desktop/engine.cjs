// Before the app is built (and before a test): llama.cpp's own server, from its official release, checked by its
// fingerprint, only the files Forge starts. Kept out of the repository: `node engine.cjs` puts it in desktop/engine/.
const fs = require('node:fs'), path = require('node:path'), os = require('node:os');
const { createHash } = require('node:crypto');
const { execFileSync } = require('node:child_process');

const TAG = 'b13712', FROM = `https://github.com/ggml-org/llama.cpp/releases/download/${TAG}/`;
const BUILDS = {
  win32: { file: `llama-${TAG}-bin-win-vulkan-x64.zip`, sha256: 'af10159ab94a14ed420f0b47107d6e912bf9385e6729e8991a0d27692c9e865b' },
  linux: { file: `llama-${TAG}-bin-ubuntu-vulkan-x64.tar.gz`, sha256: 'f6726919c8a77998565524a2e872303b9a4219947d20976e0867c845b98beb6b' },
};
/** the server, what it loads, and the licences; not the forty other programs */
const WANTED = /^(llama-server(-impl)?\.(exe|dll)|llama-server|libllama-server-impl\.so.*|(lib)?(llama|llama-common|mtmd|ggml|ggml-base|ggml-vulkan|ggml-cpu-[\w-]+)\.(dll|so)[\d.]*|libomp\.dll|LICENSE.*)$/;

(async () => {
  const b = BUILDS[process.platform], out = path.join(__dirname, 'engine'), mark = path.join(out, 'version.txt');
  if (process.arch !== 'x64' || !b) throw new Error(`pas de moteur prévu pour ${process.platform} ${process.arch}`);
  if (fs.existsSync(mark) && fs.readFileSync(mark, 'utf8') === b.sha256) { console.log('moteur déjà là'); return; }
  const r = await fetch(FROM + b.file);
  if (!r.ok) throw new Error(`${b.file} : ${r.status}`);
  const zip = Buffer.from(await r.arrayBuffer()), got = createHash('sha256').update(zip).digest('hex');
  if (got !== b.sha256) throw new Error(`${b.file} n’est pas le fichier attendu (${got})`);
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'forge-ia-')), f = path.join(tmp, b.file), all = path.join(tmp, 'tout');
  fs.writeFileSync(f, zip); fs.mkdirSync(all);
  // Windows' own tar opens zip files; the one of Git Bash does not
  execFileSync(process.platform === 'win32' ? path.join(process.env.SystemRoot, 'System32', 'tar.exe') : 'tar', ['-xf', f, '-C', all]);
  fs.rmSync(out, { recursive: true, force: true }); fs.mkdirSync(out);
  const files = fs.readdirSync(all, { recursive: true, withFileTypes: true }).filter((e) => !e.isDirectory() && WANTED.test(e.name));
  for (const e of files) fs.cpSync(path.join(e.parentPath, e.name), path.join(out, e.name), { verbatimSymlinks: true });
  fs.writeFileSync(mark, b.sha256); fs.rmSync(tmp, { recursive: true, force: true });
  console.log(`moteur ${TAG} : ${files.length} fichiers dans ${out}`);
})().catch((e) => { console.error(e.message); process.exit(1); });
