import { describe, it, expect } from 'vitest';
import { picturePdf } from '../src/lib/pdf';
import { sheetShots } from '../src/lib/contactSheet';
import { newProject } from '../src/store';

describe('planche contact', () => {
  it('écrit un PDF dont la table des objets tombe juste', async () => {
    const jpeg = Uint8Array.from([255, 216, 1, 2, 3, 255, 217]), b = new Uint8Array(await picturePdf([{ jpeg, w: 100, h: 200 }, { jpeg, w: 100, h: 200 }], 'Été').arrayBuffer());
    const t = Array.from(b, (c) => String.fromCharCode(c)).join('');
    expect(t.startsWith('%PDF-1.4')).toBe(true); expect(t.trimEnd().endsWith('%%EOF')).toBe(true); expect(t).toContain('/Count 2');
    const xref = +/startxref\n(\d+)/.exec(t)![1]; expect(t.slice(xref, xref + 4)).toBe('xref');
    [...t.slice(xref).matchAll(/^(\d{10}) 00000 n /gm)].forEach((m, i) => expect(t.slice(+m[1], +m[1] + 8)).toContain(`${i + 1} 0 obj`));
    expect(t).toContain('/Title <FEFF00C9007400E9>');
  });
  it('donne à chaque plan ses mots, aucun deux fois', () => {
    const shot = (id: string, start: number, duration: number) => ({ id, start, duration, caption: { text: '' }, rect: { x: 0, y: 0, w: 1, h: 1 }, layout: 'full', transition: 'cut', transitionDur: 0 }) as never;
    const words = ['un', 'deux', 'trois', 'quatre'].map((w, i) => ({ w, s: i + 0.1, e: i + 0.9 }));
    const p = { ...newProject(), shots: [shot('a', 0, 2), shot('b', 2, 2)], audio: [{ id: 'v', kind: 'voice', name: 'v', mediaId: 'm', start: 0, offset: 0, duration: 4, sourceDuration: 4, volume: 1, fadeIn: 0, fadeOut: 0, words } as never] };
    const l = sheetShots(p);
    expect(l.map((x) => x.n)).toEqual([1, 2]);
    expect(l.flatMap((x) => x.said.split(' '))).toEqual(['un', 'deux', 'trois', 'quatre']);
    expect(l.every((x) => x.at >= x.start && x.at < x.end)).toBe(true);
  });
});
