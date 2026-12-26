import { describe, expect, it } from 'vitest';
import { strToU8, unzipSync, zipSync } from 'fflate';
import { bigZip, readZip } from '../src/lib/bigZip';
import { readProjectFile } from '../src/lib/projectFile';

describe('an archive that never sits in memory', () => {
  const film = new Blob([new Uint8Array(300000).map((_, i) => (i * 7) & 255)], { type: 'video/mp4' });
  it('is a normal zip for the others', async () => {
    const z = await bigZip({ 'montage.mp4': film, 'légende é.txt': 'Bonjour\nà tous' }), got = unzipSync(new Uint8Array(await z.arrayBuffer()));
    expect(Object.keys(got)).toEqual(['montage.mp4', 'légende é.txt']);
    expect(got['montage.mp4']).toEqual(new Uint8Array(await film.arrayBuffer())); expect(new TextDecoder().decode(got['légende é.txt'])).toBe('Bonjour\nà tous');
  });
  it('reads its own archives and the ones of an earlier Forge, compressed or not', async () => {
    const old = new Blob([zipSync({ 'project.json': strToU8('{"a":"' + 'b'.repeat(5000) + '"}'), 'media/m1': [new Uint8Array([1, 2, 3]), { level: 0 }] }) as Uint8Array<ArrayBuffer>]);
    for (const z of [old, await bigZip({ 'project.json': '{"a":"' + 'b'.repeat(5000) + '"}', 'media/m1': new Uint8Array([1, 2, 3]) })]) {
      const e = (await readZip(z))!;
      expect(e.map((x) => [x.name, x.size])).toEqual([['project.json', 5008], ['media/m1', 3]]);
      expect(JSON.parse(await e[0].text()).a.length).toBe(5000);
      const m = await e[1].blob('image/png'); expect(m.type).toBe('image/png'); expect([...new Uint8Array(await m.arrayBuffer())]).toEqual([1, 2, 3]);
    }
  });
  it('says so when the file was cut short, instead of opening half a project', async () => {
    const z = await bigZip({ 'project.json': '{}', 'media/m1': film });
    expect(await readZip(z.slice(0, z.size - 40))).toBeNull(); expect(await readZip(new Blob(['PK pas une archive']))).toBeNull();
    await expect(readProjectFile(z.slice(0, 5000))).rejects.toThrow(/incomplet/);
  });
});
