import react from '@vitejs/plugin-react'
import { defineConfig, type Plugin } from 'vite'

/**
 * Each production build has an id (the commit in CI, FORGE_BUILD in tests, else the time).
 * It is compiled into the page and written to version.json: an open tab compares the two
 * and offers to reload when a newer Forge was published (src/lib/staleVersion.ts).
 */
const build = process.env.FORGE_BUILD || process.env.GITHUB_SHA?.slice(0, 12) || `local-${Date.now().toString(36)}`
const versionFile = (): Plugin => ({
  name: 'forge-version',
  apply: 'build',
  generateBundle() { this.emitFile({ type: 'asset', fileName: 'version.json', source: JSON.stringify({ build, at: new Date().toISOString() }) }) },
})

/** the extension « Forge » for Claude's app (claude/), offered by Outils → Monter avec Claude: made with each build, and on demand while developing */
const claudeExtension = (): Plugin => {
  const make = async () => (await import('./scripts/claude-extension.mjs')).claudeExtension()
  return {
    name: 'forge-claude',
    async generateBundle() { this.emitFile({ type: 'asset', fileName: 'forge-claude.mcpb', source: (await make()).bytes }) },
    configureServer(server) { server.middlewares.use('/forge-claude.mcpb', (_req, res, next) => { make().then(({ bytes }) => { res.setHeader('content-type', 'application/octet-stream'); res.end(bytes) }, next) }) },
  }
}

// https://vite.dev/config/
export default defineConfig(({ command }) => ({
  // relative paths: the same build works at / and under /forge-studio/ (GitHub Pages)
  base: './',
  plugins: [react(), versionFile(), claudeExtension()],
  // dev server only: libarchive finds its WebAssembly file next to itself, and a library discovered
  // late would reload the page in the middle of an import
  optimizeDeps: { exclude: ['libarchive.js'], include: ['signalsmith-stretch', 'ml-random-forest', '@trystero-p2p/nostr', 'uqr'] },
  define: { 'import.meta.env.VITE_FORGE_BUILD': JSON.stringify(command === 'build' ? build : 'dev') },
  build: {
    // list of every file of the build and of what each one imports: checked by scripts/check-build.mjs
    manifest: true,
    rolldownOptions: {
      // the application, and the page the phone opens to watch the film (tel.html, src/tel)
      input: { index: 'index.html', tel: 'tel.html' },
      output: {
        // tests only (tests/e2e/update.e2e.cjs): FORGE_TEST_RENAME gives every module a new file name,
        // like a publication that changed the code; unset in every real build
        ...(process.env.FORGE_TEST_RENAME ? { chunkFileNames: `assets/[name]-[hash]-${process.env.FORGE_TEST_RENAME}.js` } : {}),
        // libraries in their own files: they stay cached between two versions of Forge
        codeSplitting: {
          groups: [
            { name: 'react', test: /node_modules[\\/](react|react-dom|scheduler)[\\/]/ },
            { name: 'mediabunny', test: /node_modules[\\/]mediabunny[\\/]/ },
            { name: 'icons', test: /node_modules[\\/]lucide-react[\\/]/ },
            { name: 'fflate', test: /node_modules[\\/]fflate[\\/]/ },
          ],
        },
      },
    },
  },
}))
