import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { AUTO_FILES, dress, HAND, paletteOf, saidSound, SFX_FILES, SOUNDS, type SfxKind } from '../src/engine/sfxPack';
import { sfxEvents } from '../src/engine/sfx';
import { newProject } from '../src/store';
import type { Project } from '../src/types';

const proj = (id: string, words: { w: string; s: number; e: number }[] = []): Project => ({ ...newProject(), id,
  audio: words.length ? [{ id: 'v', kind: 'voice', name: 'v', mediaId: 'v', start: 0, offset: 0, duration: 60, sourceDuration: 60, volume: 1, fadeIn: 0, fadeOut: 0, words }] : [] }) as Project;
const hits = (kind: SfxKind, n: number) => Array.from({ length: n }, (_, i) => ({ t: 10 + i * 5, kind }));

describe('bruitages : des sons propres à chaque vidéo', () => {
  it('chaque son annoncé existe, avec sa source', () => {
    for (const f of SFX_FILES) expect(existsSync(`public/sfx/${f}.mp3`), f).toBe(true);
    expect(readFileSync('public/sfx/CREDITS.txt', 'utf8')).toMatch(/CC0/);
    expect(AUTO_FILES.length).toBeGreaterThan(20);
    for (const h of HAND) expect(SFX_FILES).toContain(h.sound.id);
  });
  it('jamais deux fois le même son de suite, et trois au plus par type', () => {
    for (const kind of Object.keys(SOUNDS) as SfxKind[]) for (const id of ['a', 'b', 'c', 'd']) {
      const ids = dress(proj(id), hits(kind, 12)).map((e) => e.sound.id);
      if (SOUNDS[kind].length > 1) ids.slice(1).forEach((x, i) => expect(x).not.toBe(ids[i]));
      expect(new Set(ids).size).toBeLessThanOrEqual(3);
    }
  });
  it('même projet, mêmes sons ; d’un projet à l’autre, ils changent', () => {
    const of = (id: string) => (['whoosh', 'impact', 'punch', 'boom'] as SfxKind[]).map((k) => paletteOf({ id }, k).map((x) => x.id).join()).join('|');
    expect(of('p1')).toBe(of('p1'));
    expect(new Set(Array.from({ length: 20 }, (_, i) => of(`p${i}`))).size).toBeGreaterThan(18);
  });
  it('le mot dit choisit le son grave, sans se tromper de sens', () => {
    expect(saidSound('Le tonnerre gronde')!.id).toBe('cinematic-thunder-big');
    expect(saidSound('Une armée entière arrive')!.id).toBe('cinematic-drum-big');
    expect(saidSound('La ville s’effondre')!.id).toBe('bass-sub-drop-medium');
    for (const t of ['Il porte un manteau', 'Il éclaire la pièce', 'Il part en silence', 'Elle est désarmée']) expect(saidSound(t), t).toBeNull();
  });
  it('le mot compte seulement au moment du son, et pas deux fois de suite', () => {
    const p = proj('x', [{ w: 'tonnerre', s: 10.2, e: 10.6 }, { w: 'tonnerre', s: 15.2, e: 15.6 }]);
    const ids = dress(p, hits('boom', 3)).map((e) => e.sound.id);
    expect(ids[0]).toBe('cinematic-thunder-big');
    expect(ids[1]).not.toBe('cinematic-thunder-big'); expect(ids[2]).not.toBe('cinematic-thunder-big');
  });
  it('aucun bruitage en plus : les moments restent ceux d’avant, chacun a son son', () => {
    const p = { ...proj('y'), autoSfx: { on: true, volume: 0.6 }, fx: [{ id: 'a', kind: 'punch' as const, start: 5, duration: 0.3 }, { id: 'b', kind: 'duo' as const, start: 10, duration: 2 }] } as Project;
    const ev = sfxEvents(p);
    expect(ev.map((e) => [e.kind, e.t])).toEqual([['punch', 5], ['whoosh', 9.5], ['boom', 10]]);
    for (const e of ev) expect(e.sound).toBeTruthy();
  });
});
