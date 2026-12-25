import * as fc from 'fast-check';
import { expect, it } from 'vitest';
import { partsOf } from '../src/engine/exportParts';
import { sfxEvents } from '../src/engine/sfx';
import { layoutShots } from '../src/engine/timeline';
import { validateProject } from '../src/engine/validate';
import { planWall, timeWall } from '../src/engine/viz/wall';
import { newProject, newShot } from '../src/store';
import type { Diagram, Project, Shot } from '../src/types';

/**
 * Hundreds of invented cases: what must stay true whatever is typed or read back from a file.
 * The seed is fixed, the same cases come back on every machine; a failure prints the smallest case that breaks.
 */
const run = (n: number) => ({ numRuns: n, seed: 20261225 });
const num = fc.double({ min: -5, max: 90, noNaN: true });

it('tableau d’enquête : des places toujours calculables, quels que soient les textes', () => fc.assert(fc.property(
  fc.array(fc.string(), { minLength: 1, maxLength: 9 }), fc.boolean(), (labels, tall) => {
    const d = { kind: 'network', items: labels.map((label) => ({ label })), links: labels.slice(1).map((_, i) => ({ a: i, b: i + 1, label: 'x' })) } as unknown as Diagram;
    for (const c of planWall(d, { w: tall ? 1080 : 1920, h: tall ? 1920 : 1080 }, tall).cards as unknown as Record<string, unknown>[]) for (const k of ['x', 'y', 'w', 'h']) if (k in c) expect(Number.isFinite(c[k])).toBe(true);
  }), run(300)), 30000);

it('tableau d’enquête : les cases arrivent dans l’ordre, quels que soient les temps', () => fc.assert(fc.property(
  fc.integer({ min: 1, max: 9 }), fc.double({ min: 0.3, max: 60, noNaN: true }), fc.array(fc.option(num, { nil: undefined }), { minLength: 9, maxLength: 9 }), (n, dur, at) => {
    const t = timeWall({ kind: 'network', items: Array.from({ length: n }, (_, i) => ({ label: 'a', at: at[i], stamp: 'X', stampAt: at[8 - i] })) } as unknown as Diagram, dur);
    t.at.forEach((x, i) => { expect(Number.isFinite(x)).toBe(true); if (i) expect(x).toBeGreaterThanOrEqual(t.at[i - 1] - 1e-9); });
  }), run(500)), 30000);

it('projet abîmé : réparé, avec des plans dans l’ordre et des bruitages placés', () => fc.assert(fc.property(
  fc.array(fc.record({
    duration: fc.oneof(num, fc.constant(NaN), fc.constant(undefined), fc.string()), transitionDur: fc.oneof(num, fc.constant(NaN)), shake: num,
    transition: fc.constantFrom('cut', 'glide', 'whip', 'inconnue'), sfx: fc.constantFrom('auto', 'none', 'impact', 'whoosh'),
  }), { maxLength: 8 }), (bad) => {
    const p = newProject();
    const q = validateProject({ ...p, shots: bad.map((s) => ({ ...newShot(p, {}), ...s }) as unknown as Shot) } as Project).project;
    for (const t of layoutShots(q)) { expect(Number.isFinite(t.start)).toBe(true); expect(t.end).toBeGreaterThan(t.start); }
    for (const e of sfxEvents({ ...q, autoSfx: { on: true, volume: 0.6 } })) expect(Number.isFinite(e.t)).toBe(true);
  }), run(500)), 30000);

it('export : les morceaux couvrent chaque image une fois', () => fc.assert(fc.property(
  fc.integer({ min: 1, max: 40000 }), fc.constantFrom(24, 25, 30, 60), (frames, fps) => {
    let at = 0;
    for (const [a, b] of partsOf(frames, fps)) { expect(a).toBe(at); expect(b).toBeGreaterThan(a); at = b; }
    expect(at).toBe(frames);
  }), run(500)), 30000);
