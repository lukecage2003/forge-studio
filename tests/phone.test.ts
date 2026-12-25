import { describe, expect, it } from 'vitest';
import { addressOf, meeting, newLink, readAddress } from '../src/engine/phoneLink';
import { exportSize, PHONE_SCALE } from '../src/engine/export';

const SITE = 'https://example.org/forge/';
describe('voir sur mon téléphone', () => {
  it('le téléphone relit exactement le lieu et la clé, tirés au hasard à chaque fois', () => {
    const l = newLink(), u = new URL(addressOf(l, 'https://a.github.io/forge-studio/', SITE));
    expect(u.pathname).toBe('/forge-studio/tel.html');
    expect(u.search).toBe('');
    expect(readAddress(u.hash, u.hostname)).toEqual(l);
    expect(newLink()).not.toEqual(l);
  });
  it('l’application PC, qui n’est pas sur le web, envoie le téléphone sur le site', () => {
    expect(addressOf(newLink(), 'app://forge/index.html', SITE).startsWith(`${SITE}tel.html#`)).toBe(true);
    expect(addressOf(newLink(), 'http://192.168.1.4:8080/', SITE).startsWith(SITE)).toBe(true);
    expect(addressOf(newLink(), 'http://localhost:5173/', SITE).startsWith('http://localhost:5173/tel.html#')).toBe(true);
  });
  it('un lien abîmé n’ouvre rien', () => {
    const l = newLink();
    for (const h of ['', '#', '#abc', `#${l.room}`, `#${l.room}.${l.key.slice(1)}`, `#${l.room}.${l.key}.x`]) expect(readAddress(h, 'a.org')).toBeNull();
  });
  it('un relais imposé par le lien ne compte que sur cet ordinateur', () => {
    const h = new URL(addressOf({ ...newLink(), port: 4567 }, 'http://localhost:1/', SITE)).hash;
    expect(meeting(readAddress(h, 'localhost')!).relayConfig?.urls).toEqual(['ws://127.0.0.1:4567']);
    expect(meeting(readAddress(h, 'a.github.io')!).relayConfig).toBeUndefined();
  });
  it('la vidéo du téléphone : 720 points de large, des tailles paires pour l’encodeur', () => {
    expect(exportSize('9:16', PHONE_SCALE)).toEqual({ W: 720, H: 1280 });
    for (const f of ['9:16', '16:9', '1:1', '4:5'] as const) { const { W, H } = exportSize(f, PHONE_SCALE); expect(W % 2 + H % 2).toBe(0); expect(exportSize(f, 2).W).toBe(exportSize(f).W * 2); }
  });
});
