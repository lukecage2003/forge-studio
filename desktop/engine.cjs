// Before the app is built (and before a test): the two programs of the PC app's own AIs, each from its official
// release, checked by its fingerprint, only the files Forge starts. Kept out of the repository: `node engine.cjs`
// puts them in desktop/engine/ (llama.cpp: looks at the pages) and desktop/engine-musique/ (audio.cpp: writes music).
const fs = require('node:fs'), path = require('node:path'), os = require('node:os');
const { createHash } = require('node:crypto');
const { execFileSync } = require('node:child_process');

const LLAMA = 'b13712', AUDIO = 'v0.9.9';
const ENGINES = [
  {
    out: 'engine', from: `https://github.com/ggml-org/llama.cpp/releases/download/${LLAMA}/`,
    /** the server, what it loads, and the licences; not the forty other programs */
    wanted: /^(llama-server(-impl)?\.(exe|dll)|llama-server|libllama-server-impl\.so.*|(lib)?(llama|llama-common|mtmd|ggml|ggml-base|ggml-vulkan|ggml-cpu-[\w-]+)\.(dll|so)[\d.]*|libomp\.dll|LICENSE.*)$/,
    win32: { file: `llama-${LLAMA}-bin-win-vulkan-x64.zip`, sha256: 'af10159ab94a14ed420f0b47107d6e912bf9385e6729e8991a0d27692c9e865b' },
    linux: { file: `llama-${LLAMA}-bin-ubuntu-vulkan-x64.tar.gz`, sha256: 'f6726919c8a77998565524a2e872303b9a4219947d20976e0867c845b98beb6b' },
  },
  {
    out: 'engine-musique', from: `https://github.com/0xShug0/audio.cpp/releases/download/${AUDIO}/`,
    /** the command-line program, what it loads (with Microsoft's own runtime files on Windows) and the licence */
    wanted: /^(audiocpp_cli(\.exe)?|(lib)?(ggml|ggml-base|ggml-vulkan|ggml-cpu-[\w-]+)\.(dll|so)[\d.]*|(msvcp|vcruntime|vcomp)140\w*\.dll|LICENSE.*)$/,
    win32: { file: `audio-${AUDIO}-bin-windows-x64-vulkan-portable.zip`, sha256: '99e8a05111441e504b9c3df7a4f8c4a3d79abc3fd2c4ea14e50d09e11718295f' },
    linux: { file: `audio-${AUDIO}-bin-ubuntu-x64-vulkan-portable.tar.gz`, sha256: '6c01ed5f6a6a6add1d15978ed91f4e229f0f10bbaa7f4a7eb1dd98f7ad8a4564' },
  },
];

async function put(e) {
  const b = e[process.platform], out = path.join(__dirname, e.out), mark = path.join(out, 'version.txt');
  if (process.arch !== 'x64' || !b) throw new Error(`pas de moteur prévu pour ${process.platform} ${process.arch}`);
  if (fs.existsSync(mark) && fs.readFileSync(mark, 'utf8') === b.sha256) { console.log(`${b.file} : déjà là`); return; }
  const r = await fetch(e.from + b.file);
  if (!r.ok) throw new Error(`${b.file} : ${r.status}`);
  const zip = Buffer.from(await r.arrayBuffer()), got = createHash('sha256').update(zip).digest('hex');
  if (got !== b.sha256) throw new Error(`${b.file} n’est pas le fichier attendu (${got})`);
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'forge-ia-')), f = path.join(tmp, b.file), all = path.join(tmp, 'tout');
  fs.writeFileSync(f, zip); fs.mkdirSync(all);
  // Windows' own tar opens zip files; the one of Git Bash does not
  execFileSync(process.platform === 'win32' ? path.join(process.env.SystemRoot, 'System32', 'tar.exe') : 'tar', ['-xf', f, '-C', all]);
  fs.rmSync(out, { recursive: true, force: true }); fs.mkdirSync(out);
  const files = fs.readdirSync(all, { recursive: true, withFileTypes: true }).filter((x) => !x.isDirectory() && e.wanted.test(x.name));
  for (const x of files) fs.cpSync(path.join(x.parentPath, x.name), path.join(out, x.name), { verbatimSymlinks: true });
  fs.writeFileSync(mark, b.sha256); fs.rmSync(tmp, { recursive: true, force: true });
  console.log(`${b.file} : ${files.length} fichiers dans ${out}`);
}
Promise.all(ENGINES.map(put)).catch((e) => { console.error(e.message); process.exit(1); });
