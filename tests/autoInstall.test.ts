import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { installText, Refused, sameCut, tryAgainIn, type Install } from '../src/lib/autoInstall';
import { cacheOf, keyOf, toolPacks } from '../src/lib/toolFiles';

const PC = { gpu: true, f16: true, memoryGb: 16 }, OFFICE = { gpu: false, f16: false, memoryGb: 8 }, SMALL = { gpu: false, f16: false, memoryGb: 2 };
const files = (m: typeof PC) => toolPacks(m, 'https://forge.test/').flatMap((p) => p.files), mb = (m: typeof PC) => toolPacks(m, '/').reduce((a, p) => a + p.mb, 0);

describe('outils installés tout seuls', () => {
  it('les adresses sont celles que les moteurs utilisent', () => {
    const src = readdirSync('src/engine').filter((f) => f.endsWith('.ts')).map((f) => readFileSync(`src/engine/${f}`, 'utf8')).join('\n'), all = files(PC).join('\n');
    // every model the engines pin to a revision is in the list, at that revision
    for (const m of src.matchAll(/hfUrl\('([^']+)', '([0-9a-f]{40})', '([^']+)'\)/g)) if (!/base-960h/.test(m[1])) expect(all, m[1]).toContain(`${m[1]}/resolve/${m[2]}/${m[3]}`);
    // (the translators of the second subtitle, 110 MB each, come only when someone asks for two languages)
    for (const m of src.matchAll(/repo: '([^']+)', rev: '([0-9a-f]{40})'/g)) if (!/opus-mt/.test(m[1])) expect(files(PC).concat(files(SMALL)).join('\n'), m[1]).toContain(`${m[1]}/resolve/${m[2]}/`);
    // and the same versions of the libraries
    for (const m of src.matchAll(/https:\/\/cdn\.jsdelivr\.net\/npm\/((?:@[\w.-]+\/)?[\w.-]+@\d+\.\d+\.\d+)/g)) expect(all, m[1]).toContain(m[1]);
    for (const own of ['forge-panels-1024', 'comic-balloons-640', 'silero-vad-v5', 'ocr-det-v3', 'ocr-rec-en-v5', 'lama-512']) { expect(all).toContain(`models/${own}`); expect(readdirSync('public/models').join()).toContain(own); }
  });
  it('chaque machine reçoit la version faite pour elle', () => {
    expect(files({ ...PC, memoryGb: 4 }).join()).toContain('onnx/encoder_model.onnx'); expect(files(PC).join()).toMatch(/cohere-transcribe-2\.0-nano-ONNX\/resolve\/[0-9a-f]{40}\/onnx\/encoder_model_q4\.onnx_data/); expect(files(OFFICE).join()).toContain('cohere-transcribe'); expect(toolPacks(PC, '/').find((p) => p.id === 'whisper')!.old!.test('https://huggingface.co/onnx-community/whisper-large-v3-turbo_timestamped/resolve/main/config.json')).toBe(true); expect(files(PC).join()).toContain('vision_model_fp16.onnx');
    expect(files({ ...OFFICE, memoryGb: 4 }).join()).toContain('onnx/encoder_model_quantized.onnx'); expect(files(OFFICE).join()).not.toContain('BiRefNet');
    expect(files(SMALL).join()).toContain('whisper-base'); expect(files(SMALL).join()).not.toContain('wav2vec2'); expect(files(SMALL).join()).not.toContain('bge-m3');
    expect(mb(PC)).toBeLessThan(3000); expect(mb(SMALL)).toBeLessThan(950);
    expect(cacheOf('https://huggingface.co/x')).toBe('transformers-cache'); expect(keyOf('https://huggingface.co/a/b/resolve/main/tokenizer_config.json')).toMatch(/tokenizer_config\.json\?__transformersjs_cache_version=1$/); expect(keyOf('https://huggingface.co/a/b/resolve/main/config.json')).toMatch(/\/config\.json$/); expect(keyOf('https://huggingface.co/a/b/resolve/main/x/tokenizer_config.json')).toMatch(/\/x\/tokenizer_config\.json$/); expect(cacheOf('https://forge.test/models/a')).toBe('forge-models-v1');
  });
  it('dit où il en est, et pourquoi il ne peut pas', () => {
    const i: Install = { state: 'installing', label: 'Relief 2.5D', ready: 8, total: 16, mb: 1000, mbTotal: 2600, failed: [] };
    expect(installText(i)).toBe('Installation des outils : Relief 2.5D · 8/16 prêts · encore 1,6 Go. Tu peux travailler.');
    expect(installText({ ...i, state: 'private' })).toMatch('Navigation privée'); expect(installText({ ...i, state: 'full' })).toMatch('1,6 Go'); expect(installText({ ...i, state: 'failed', failed: ['Bruitages'] })).toMatch('Bruitages');
  });
  it('une coupure ou « trop de demandes » : il attend puis réessaie ; un fichier absent : il n’insiste pas', () => {
    expect(tryAgainIn(new Refused(429, 60), 1)).toBe(60); expect(tryAgainIn(new Refused(429, 9999), 1)).toBe(300); expect(tryAgainIn(new Refused(503), 2)).toBe(15);
    expect(tryAgainIn(new TypeError('Failed to fetch'), 1)).toBe(3); expect(tryAgainIn(new Refused(404), 1)).toBeNull();
    // the same megabyte twice is a full disk, not a bad line
    expect(sameCut(220.3, 220.5)).toBe(true); expect(sameCut(220.3, 91)).toBe(false); expect(sameCut(0, 0)).toBe(false);
    expect(tryAgainIn(new TypeError('Failed to fetch'), 5)).toBeNull(); expect(tryAgainIn(Object.assign(new Error(), { name: 'UnknownError' }), 1)).toBeNull();
  });
});
