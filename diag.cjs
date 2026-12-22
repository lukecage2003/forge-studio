const { spawnSync } = require('child_process'); const exe = require('path').resolve('desktop/dist/win-unpacked/Forge.exe'); let ok = 0;
for (let k = 0; k < 12; k++) { const r = spawnSync('node', ['tests/e2e/desktop.e2e.cjs', exe], { encoding: 'utf8', timeout: 150000 }); if (!r.status && /tout est bon/.test(r.stdout)) ok++; console.log('E2E', k, r.status, k ? (r.stdout.match(/✗.*/g) || []).join(' | ') : r.stdout, (r.stderr || '').slice(0, 900)); }
console.log('TOTAL', ok, '/ 12');
