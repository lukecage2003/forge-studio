import { describe, expect, it } from 'vitest';
import { newProject, newShot } from '../src/store';
import { RECALL, splitInTwo, splitPoint } from '../src/engine/parts';
import { matchVoice, measureBands, TARGET, voiceEqFilters } from '../src/engine/voiceMatch';
import { filter, rbj } from '../src/engine/voicepro';
import { makeTwin, pickFor, picturesBySentence, resolvePick } from '../src/engine/twin';
import { readiness, readyToExport } from '../src/engine/readiness';
import { buildPost } from '../src/engine/publish';
import { videoDuration } from '../src/engine/timeline';
import { rng, hashSeed } from '../src/engine/rng';
import type { Project } from '../src/types';

/* a 2-minute narrated edit: 24 sentences of 5 s, one shot each, one voice clip, music under it */
function longEdit(): Project {
  const p = newProject();
  p.name = 'Galactus';
  p.lang = 'en';
  const S = (i: number) => (i === 11 ? 'What could stop a god?' : i === 12 ? 'But five heroes had a plan.' : `Sentence number ${i} tells the story.`);
  p.script = Array.from({ length: 24 }, (_, i) => S(i)).join(' ');
  p.subtitles = Array.from({ length: 24 }, (_, i) => {
    const ws = S(i).split(' '), s0 = i * 5;
    return { s: s0, e: s0 + ws.length * 0.6, text: S(i), words: ws.map((w, k) => ({ w, s: s0 + k * 0.6, e: s0 + (k + 1) * 0.6 - 0.05 })) };
  });
  p.pages = [{ id: 'pg', name: 'p1', kind: 'story' } as never];
  p.shots = Array.from({ length: 24 }, (_, i) => newShot(p, { pageId: 'pg', duration: 5, rect: { x: (i % 4) * 0.25, y: Math.floor(i / 4) * 0.16, w: 0.24, h: 0.15 } }));
  p.audio = [
    { id: 'v', kind: 'voice', name: 'voix', mediaId: 'mv', start: 0, offset: 0, duration: 120, sourceDuration: 120, volume: 1, fadeIn: 0.01, fadeOut: 0.02 },
    { id: 'm', kind: 'music', name: 'musique', mediaId: 'mm', start: 0, offset: 0, duration: 120, sourceDuration: 200, volume: 0.3, fadeIn: 1, fadeOut: 2 },
  ];
  p.fx = [{ id: 'f1', kind: 'callout', start: 30, duration: 2, text: 'BOOM' }, { id: 'f2', kind: 'callout', start: 90, duration: 2, text: 'BAM' }];
  return p;
}

describe('Deux parties', () => {
  it('coupe près du milieu, après la question, juste avant « But… »', () => {
    const sp = splitPoint(longEdit())!;
    expect(sp).not.toBeNull();
    expect(sp.t).toBeGreaterThan(55);
    expect(sp.t).toBeLessThan(61);
    expect(sp.before.startsWith('But five heroes')).toBe(true);
  });
  it('rien ne se perd : durées, voix, musique, sous-titres et effets répartis sans trou ni doublon', () => {
    const p = longEdit(), sp = splitPoint(p)!;
    const [a, b] = splitInTwo(p, sp.t);
    // part 2 opens on the last picture of part 1 for RECALL s (no words), then the voice comes in
    expect(videoDuration(a) + videoDuration(b)).toBeCloseTo(videoDuration(p) + RECALL, 2);
    expect(b.shots[0].pageId).toBe(a.shots[a.shots.length - 1].pageId);
    expect(b.shots[0].rect).toEqual(a.shots[a.shots.length - 1].rect);
    expect(b.shots[0].caption.text).toBe('');
    const va = a.audio.find((c) => c.kind === 'voice')!, vb = b.audio.find((c) => c.kind === 'voice')!;
    expect(va.duration + vb.duration).toBeCloseTo(120, 2);
    expect(vb.start).toBe(RECALL);
    expect(vb.offset).toBeCloseTo(sp.t, 2); // part 2 plays the file from where part 1 stopped
    expect(b.audio.find((c) => c.kind === 'music')!.fadeIn).toBeGreaterThan(0.1);
    expect(a.subtitles.length + b.subtitles.length).toBe(24);
    expect(b.subtitles[0].text).toBe('But five heroes had a plan.');
    expect(b.subtitles[0].s).toBeGreaterThanOrEqual(0);
    expect(b.subtitles[0].s).toBeLessThan(1.5 + RECALL);
    expect(a.fx!.map((f) => f.text)).toEqual(['BOOM']);
    expect(b.fx![0].start).toBeCloseTo(90 - sp.t + RECALL, 2);
    expect(a.part).toEqual({ n: 1, of: 2 });
    expect(a.name).toBe('Galactus (part 1/2)');
    expect(a.loopEnd).toBe(false);
  });
  it('vidéo courte ou face caméra : pas de coupure proposée', () => {
    const p = longEdit();
    p.shots = p.shots.slice(0, 12);
    expect(splitPoint(p)).toBeNull();
  });
  it('le numéro de partie va dans le texte de publication, pas à l’écran', () => {
    const [a] = splitInTwo(longEdit(), splitPoint(longEdit())!.t);
    const post = buildPost(a, 'tiktok');
    expect(post.title).toMatch(/\(part 1\/2\)$/);
    expect(post.description).toMatch(/Part 2 is on my profile/);
    expect(a.fx!.some((f) => /part/i.test(f.text ?? ''))).toBe(false);
  });
});

describe('Voix réglée sur ta voix', () => {
  const sr = 48000;
  // a voice-like signal: pink-ish noise in 120 ms syllables with pauses (seeded)
  const voiceLike = (shape: (x: Float32Array) => Float32Array) => {
    const r = rng(hashSeed('voice-match'));
    const n = sr * 6, x = new Float32Array(n);
    let b0 = 0, b1 = 0, b2 = 0;
    for (let i = 0; i < n; i++) {
      const w = r() * 2 - 1;
      b0 = 0.99765 * b0 + w * 0.099; b1 = 0.963 * b1 + w * 0.2965; b2 = 0.57 * b2 + w * 1.0527;
      const on = Math.floor(i / (sr * 0.12)) % 3 !== 2;
      x[i] = on ? (b0 + b1 + b2 + w * 0.1848) * 0.05 : w * 0.0002;
    }
    return shape(x);
  };
  const run = (x: Float32Array, fs: ReturnType<typeof rbj>[]) => { let y = x; for (const f of fs) y = filter(y, f); return y; };
  const err = (b: number[]) => b.reduce((a, v, i) => a + Math.abs(v - TARGET[i]), 0);

  it('une prise terne retrouve sa présence, une prise « en boîte » perd son 800 Hz', () => {
    const g = (x: Float32Array, f: number) => matchVoice(x, sr)!.eq.find((b) => b.f === f)?.g ?? 0;
    const ref = voiceLike((x) => x);
    const dull = voiceLike((x) => run(x, [rbj('lp', 2200, sr), rbj('lp', 2200, sr)]));
    expect(g(dull, 3200) - g(ref, 3200)).toBeGreaterThan(1.5);
    const boxy = voiceLike((x) => run(x, [rbj('peak', 800, sr, 1.2, 8)]));
    expect(g(boxy, 800) - g(ref, 800)).toBeLessThan(-1.5);
  });
  it('après correction, la prise est plus proche d’une voix radio (mesuré)', () => {
    const dull = voiceLike((x) => run(x, [rbj('lp', 2200, sr), rbj('lp', 2200, sr)]));
    const m = matchVoice(dull, sr)!;
    const after = measureBands(run(dull, voiceEqFilters(m.eq, sr)), sr)!;
    expect(err(after)).toBeLessThan(err(m.bands) * 0.9);
  });
  it('corrections bornées à ±3 dB, silence ou prise trop courte : rien', () => {
    const dull = voiceLike((x) => run(x, [rbj('lp', 1000, sr), rbj('lp', 1000, sr), rbj('lp', 1000, sr)]));
    for (const b of matchVoice(dull, sr)!.eq) expect(Math.abs(b.g)).toBeLessThanOrEqual(3);
    expect(matchVoice(new Float32Array(sr), sr)).toBeNull();
  });
});

describe('Même vidéo dans l’autre langue', () => {
  it('chaque phrase garde l’image de la même phrase de l’original ; voix et textes de l’original retirés', () => {
    const p = longEdit();
    const picks = picturesBySentence(p);
    expect(picks.length).toBe(24);
    expect(picks[3]!.rect).toEqual(p.shots[3].rect);
    const fr = makeTwin(p, Array.from({ length: 24 }, (_, i) => `La phrase numéro ${i} raconte l’histoire.`).join(' '), 'fr');
    expect(fr.lang).toBe('fr');
    expect(fr.name).toBe('Galactus (FR)');
    expect(fr.audio.some((a) => a.kind === 'voice')).toBe(false);
    expect(fr.audio.some((a) => a.kind === 'music')).toBe(true);
    expect(fr.subtitles.length).toBe(0);
    expect(fr.fx!.length).toBe(0);
    expect(resolvePick(pickFor(fr.twin!.picks, 5, 24), fr.shots)).toBe(p.shots[5].id);
  });
  it('nombre de phrases différent : les images suivent l’ordre de l’histoire', () => {
    const picks = picturesBySentence(longEdit());
    expect(pickFor(picks, 0, 12)).toEqual(picks[0]);
    expect(pickFor(picks, 11, 12)).toEqual(picks[23]);
  });
});

describe('Prêt à publier', () => {
  it('sans voix : bloqué, avec la marche à suivre', () => {
    const p = newProject();
    const c = readiness(p);
    expect(readyToExport(c)).toBe(false);
    expect(c.find((x) => x.id === 'voice')!.action).toBe('record');
  });
  it('long : propose deux parties ; langue incohérente : erreur avec correction', () => {
    const p = longEdit();
    p.lang = 'fr';
    const c = readiness(p);
    expect(c.find((x) => x.id === 'length')!.action).toBe('split');
    const l = c.find((x) => x.id === 'lang')!;
    expect(l.level).toBe('error');
    expect(l.fix!.apply(p).lang).toBe('en');
  });
});
