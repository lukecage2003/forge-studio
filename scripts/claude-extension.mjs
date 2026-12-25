/**
 * The extension « Forge » for Claude's app (forge-claude.mcpb): claude/ bundled in one file with the official MCP kit,
 * its manifest and its icon, zipped. Made by the build and by the development server (vite.config.ts), or by hand:
 *   node scripts/claude-extension.mjs forge-claude.mcpb
 * Its version is the one of claude/manifest.json, raised by hand when claude/ changes.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { strToU8, zipSync } from 'fflate';
import { build } from 'vite';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..'), DIR = path.join(ROOT, 'claude');
const read = (...f) => fs.readFileSync(path.join(...f));
const PKGS = ['@modelcontextprotocol/server', '@modelcontextprotocol/core', '@opentelemetry/api', 'zod'];

export async function claudeExtension() {
  const base = JSON.parse(read(DIR, 'manifest.json').toString('utf8')), { version } = base;
  const out = await build({
    configFile: false, root: ROOT, logLevel: 'error', publicDir: false, define: { 'globalThis.__FORGE_CLAUDE_VERSION__': JSON.stringify(version) }, ssr: { noExternal: true },
    build: { ssr: path.join(DIR, 'server.mjs'), write: false, minify: false, target: 'node20', rolldownOptions: { output: { format: 'es', codeSplitting: false, entryFileNames: 'index.mjs' } } },
  });
  const code = (Array.isArray(out) ? out[0] : out).output.filter((o) => o.type === 'chunk');
  if (code.length !== 1) throw new Error(`extension Claude : ${code.length} fichiers au lieu d’un`);
  const { TOOLS, PROMPT } = await import(pathToFileURL(path.join(DIR, 'tools.mjs')).href);
  const manifest = { ...base,
    tools: TOOLS.map((t) => ({ name: t.name, description: t.title })), prompts: [{ name: PROMPT.name, description: PROMPT.description, arguments: [], text: PROMPT.text }] };
  const licences = PKGS.map((p) => { const d = path.join(ROOT, 'node_modules', p), f = fs.readdirSync(d).find((x) => /^licen[cs]e/i.test(x)), j = JSON.parse(read(d, 'package.json').toString('utf8')); return `===== ${p} ${j.version} (${j.license})\n\n${f ? read(d, f).toString('utf8') : ''}`; }).join('\n\n');
  const at = new Date('2026-01-01T12:00:00Z');
  return { version, bytes: zipSync({
    'manifest.json': strToU8(JSON.stringify(manifest, null, 2)), 'icon.png': new Uint8Array(read(ROOT, 'public', 'icons', 'icon-512.png')),
    'server/index.mjs': strToU8(code[0].code), 'LICENCES.txt': strToU8(licences),
  }, { level: 9, mtime: at }) };
}
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { version, bytes } = await claudeExtension(), to = process.argv[2] ?? 'forge-claude.mcpb';
  fs.writeFileSync(to, bytes); console.log(`${to} : version ${version}, ${Math.round(bytes.length / 1024)} Ko`);
}
