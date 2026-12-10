/**
 * Encyclopédie Comics → Forge, the path without network permission: the Studio window opens Forge and hands
 * over the script and the page images (postMessage). Needs the Encyclopédie running on http://localhost:8777
 * and a build in dist/ (served here in place of the GitHub page, same address).
 *   npm run build && node tests/e2e/encyclopedie.e2e.cjs
 */
const { chromium } = require('playwright');
const fs = require('node:fs');
const path = require('node:path');

const DIST = path.join(__dirname, '..', '..', 'dist');
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml',
  '.png': 'image/png', '.webmanifest': 'application/manifest+json', '.wasm': 'application/wasm', '.onnx': 'application/octet-stream' };

(async () => {
  const b = await chromium.launch().catch(() => chromium.launch({ channel: 'chrome' })); // Chrome du PC si Playwright n'a pas le sien
  const ctx = await b.newContext();
  // the GitHub page, answered from the local build
  await ctx.route('https://lukecage2003.github.io/forge-studio/**', (route) => {
    let rel = new URL(route.request().url()).pathname.replace(/^\/forge-studio\/?/, '') || 'index.html';
    let f = path.join(DIST, rel);
    if (!fs.existsSync(f) || fs.statSync(f).isDirectory()) f = path.join(DIST, 'index.html');
    route.fulfill({ status: 200, body: fs.readFileSync(f), headers: { 'content-type': TYPES[path.extname(f)] || 'application/octet-stream' } });
  });
  // no network from Forge to the Encyclopédie (as when the browser refuses « accès au réseau local »)
  await ctx.route('http://127.0.0.1:8777/**', (route) => route.abort());
  const page = await ctx.newPage();
  await page.goto("http://localhost:8777/#/studio/qui%20a%20tu%C3%A9%20T'Chaka");
  await page.getByRole('button', { name: 'Envoyer à Forge' }).waitFor({ timeout: 60000 });
  const [forge] = await Promise.all([ctx.waitForEvent('page'), page.getByRole('button', { name: 'Envoyer à Forge' }).click()]);
  await forge.waitForLoadState('domcontentloaded');
  await forge.getByText(/Black Panther .*p\d+/).first().waitFor({ timeout: 60000 });
  const names = await forge.getByText(/ p\d+$/).allTextContents();
  console.log(`OK : ${names.length} pages reçues dans Forge — ${names.slice(0, 3).join(' · ')}`);
  await b.close();
})().catch((e) => { console.error('ÉCHEC :', e.message); process.exit(1); });
