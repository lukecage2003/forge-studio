import { describe, expect, it } from 'vitest';
import { newProject, newShot } from '../src/store';
import { mergeFaces, faceFocus } from '../src/engine/pageFaces';
import { PRO_ALL, withFaceAim, withPageReveal, spotlights, withHookVariant, withColdOpen, withProFinish } from '../src/engine/pro';
import { openLoops, loopAdvice } from '../src/engine/voiceCoach';
import { storyMood, pickTrack, type Track } from '../src/engine/library';
import { sfxEvents } from '../src/engine/sfx';
import { rememberLines } from '../src/engine/paddleOcr';
import { finishTouches } from '../src/components/LiveModal';
import type { Motion, Project } from '../src/types';

const auto = (d = 4, motion: Motion = 'zoom-in') => ({ duration: d, layout: 'full' as const, motion, style: 'x' });
const panels = [{ x: 0, y: 0, w: 500, h: 700 }, { x: 500, y: 0, w: 500, h: 700 }, { x: 0, y: 750, w: 1000, h: 700 }];
function proj(): Project {
  const p = newProject();
  const pg = (id: string, kind = 'story') => ({ id, mediaId: 'm' + id, name: id, width: 1000, height: 1500, kind, panels }) as never;
  const shots = [
    newShot(p, { id: 'a', pageId: 'p1', rect: panels[0], duration: 4, motion: 'zoom-in', transition: 'cut', auto: auto() }),
    newShot(p, { id: 'b', pageId: 'p1', rect: panels[1], duration: 4, motion: 'zoom-in', auto: auto() }),
    newShot(p, { id: 'c', pageId: 'p2', rect: panels[2], duration: 4, motion: 'zoom-in', auto: auto(), balloons: [{ x: 100, y: 800, w: 300, h: 150 }] }),
    newShot(p, { id: 'd', pageId: 'p3', rect: { x: 0, y: 0, w: 1000, h: 1500 }, duration: 4, motion: 'zoom-in', auto: auto() }),
  ];
  return { ...p, format: '9:16', pages: [pg('p1'), pg('p2'), pg('p3', 'splash')], shots };
}

describe('caméra sur les visages dessinés', () => {
  it('un visage trouvé à deux échelles est gardé, un emblème vu une fois à 0,73 est écarté', () => {
    const f = mergeFaces([{ x: 100, y: 100, w: 80, h: 80, s: 0.98 }, { x: 104, y: 98, w: 78, h: 84, s: 0.84 }, { x: 300, y: 400, w: 100, h: 90, s: 0.73 }, { x: 600, y: 100, w: 50, h: 50, s: 0.9 }]);
    expect(f.map((x) => [x.x, x.n])).toEqual([[100, 2], [600, 1]]);
  });
  it('la visée tombe sur les yeux du plus grand visage de la case', () => {
    const r = faceFocus({ x: 0, y: 0, w: 500, h: 700 }, [{ x: 200, y: 100, w: 100, h: 100, s: 0.9, n: 2 }, { x: 20, y: 600, w: 30, h: 30, s: 0.9, n: 2 }])!;
    expect(r.x).toBeCloseTo(0.5, 2); expect(r.y).toBeCloseTo(142 / 700, 2);
    expect(faceFocus({ x: 600, y: 0, w: 100, h: 100 }, [{ x: 200, y: 100, w: 100, h: 100, s: 0.9, n: 2 }])).toBeNull();
  });
  it('les plans automatiques visent le visage, un plan retouché garde sa visée', () => {
    const p = proj();
    p.pages[0] = { ...p.pages[0], faces: [{ x: 200, y: 100, w: 100, h: 100, s: 0.9, n: 2 }] };
    p.shots[1] = { ...p.shots[1], motion: 'static' };
    const x = withFaceAim(p);
    expect(x.shots[0].focus).toEqual({ x: 0.5, y: 0.203 });
    expect(x.shots[0].why).toContain('visage');
    expect(x.shots[1]).toBe(p.shots[1]);
  });
});

describe('page puis plongée', () => {
  it('une nouvelle page s’ouvre sur la planche entière, puis la caméra plonge dans la case ; la durée totale ne change pas', () => {
    const p = proj();
    const x = withPageReveal(p);
    const rev = x.shots.find((s) => s.id === 'c_page')!;
    expect(rev).toBeTruthy();
    expect(rev.rect).toEqual({ x: 0, y: 0, w: 1000, h: 1500 });
    expect(rev.path![0].vw).toBeGreaterThan(rev.path![1].vw);
    expect(rev.path![1].vw).toBeLessThan(800);
    expect(x.shots.find((s) => s.id === 'a_page')).toBeUndefined(); // never on the first shot
    expect(x.shots.find((s) => s.id === 'd_page')).toBeUndefined(); // a splash is not a story page
    const sum = (q: Project) => q.shots.reduce((k, s) => k + s.duration, 0);
    expect(sum(x)).toBeCloseTo(sum(p), 3);
  });
});

describe('bulle citée par la voix', () => {
  it('quand la voix dit les mots d’une bulle de la case, la bulle s’allume le temps de la phrase', () => {
    const p = proj();
    rememberLines('mp2', [{ text: 'WE ARE THE LAST ONES', conf: 0.9, x: 120, y: 820, w: 260, h: 40 }, { text: 'STANDING HERE', conf: 0.9, x: 150, y: 870, w: 200, h: 40 }]);
    const words = ['and', 'he', 'says', 'we', 'are', 'the', 'last', 'ones', 'standing'].map((w, i) => ({ w, s: 8.2 + i * 0.3, e: 8.4 + i * 0.3 }));
    const x = { ...p, subtitles: [{ s: 8.2, e: 11, text: words.map((w) => w.w).join(' '), words }] };
    const sp = spotlights(x);
    expect(sp).toHaveLength(1);
    expect(sp[0].anchor).toBe('c');
    expect(sp[0].rect).toEqual({ x: 100, y: 800, w: 300, h: 150 });
    expect(sp[0].start).toBeCloseTo(9.3, 2);
  });
});

describe('accroches A/B', () => {
  it('la variante B ouvre sur une autre image forte, et défait l’ouverture A sans changer la durée', () => {
    const p = proj();
    p.shots[0] = { ...p.shots[0], rect: { x: 0, y: 0, w: 200, h: 200 } };
    const a = withColdOpen(p);
    const b = withHookVariant(a, 1);
    const open = (q: Project) => q.shots.find((s) => s.id.endsWith('_open'));
    expect(open(a)!.pageId).toBe('p3');
    expect(b).not.toBeNull();
    expect(open(b!)!.pageId).not.toBe('p3');
    const sum = (q: Project) => q.shots.reduce((k, s) => k + s.duration, 0);
    expect(sum(b!)).toBeCloseTo(sum(p), 3);
    expect(b!.shots.filter((s) => s.id.endsWith('_open'))).toHaveLength(1);
  });
});

describe('boucles ouvertes du script', () => {
  it('une question sans réponse est signalée ; avec sa réponse plus loin, non', () => {
    const open = ['Nobody knew why Captain America froze in the Arctic.', 'He was a soldier.', 'He fought the war.'];
    expect(openLoops(open).unpaid).toHaveLength(1);
    const paid = [...open.slice(0, 2), 'It turns out the Arctic ice saved Captain America because the serum slowed his heart.', 'The end.'];
    expect(openLoops(paid).unpaid).toHaveLength(0);
  });
  it('un long script sans question au début reçoit un conseil', () => {
    const s = Array.from({ length: 10 }, (_, i) => `Sentence number ${i} about heroes.`);
    expect(loopAdvice(s).join(' ')).toContain('Aucune question ouverte');
  });
});

describe('musique selon l’histoire', () => {
  it('l’humeur vient des mots du script et passe devant le profil', () => {
    expect(storyMood('He was murdered. The secret died with him. Nobody knew the truth.')).toBe('tension');
    expect(storyMood('A quiet day.')).toBeNull();
    expect(storyMood('Tout meurt. La Terre va être détruite, et ils sont condamnés.')).toBe('tension');
    expect(storyMood('Le roi quitte la planète. Un autre univers. Il meurt, sa fin est un secret.')).toBe('tension');
    const t = (id: string, mood: Track['mood']): Track => ({ id, name: id, mediaId: id, duration: 200, lufs: -20, bpm: 90, energy: 0.5, dynamics: 0.5, mood, tags: [], added: '' });
    expect(pickTrack([t('calm', 'calme'), t('dark', 'tension')], 'premium', 60, 'tension')!.id).toBe('dark');
    expect(pickTrack([t('calm', 'calme'), t('dark', 'tension')], 'premium', 60, null)!.id).toBe('calm');
  });
});

describe('vrais bruitages', () => {
  it('un mot choc frappe (punch), un moment sombre est annoncé par un souffle puis un grondement', () => {
    const p = { ...proj(), autoSfx: { on: true, volume: 0.6 }, fx: [{ id: 'punch_0', kind: 'punch' as const, start: 5, duration: 0.35 }, { id: 'duo_0', kind: 'duo' as const, start: 10, duration: 2 }] };
    const ev = sfxEvents(p).map((e) => [e.kind, e.t]);
    expect(ev).toContainEqual(['punch', 5]);
    expect(ev).toContainEqual(['whoosh', 9.5]);
    expect(ev).toContainEqual(['boom', 10]);
  });
});

describe('montage en direct', () => {
  it('la finition dit ce qu’elle a ajouté', () => {
    const p = proj();
    p.pages[1] = { ...p.pages[1], faces: [{ x: 200, y: 900, w: 100, h: 100, s: 0.9, n: 2 }] };
    const t = finishTouches(withProFinish(p));
    expect(t.join(' ')).toMatch(/visage|plongée/);
  });
});

describe('caméra vers la bulle citée', () => {
  it('le plan rejoint la bulle quand la voix la cite, et la garde', () => {
    const p = proj();
    rememberLines('mp2', [{ text: 'WE ARE THE LAST ONES', conf: 0.9, x: 120, y: 820, w: 260, h: 40 }, { text: 'STANDING HERE', conf: 0.9, x: 150, y: 870, w: 200, h: 40 }]);
    const words = ['and', 'he', 'says', 'we', 'are', 'the', 'last', 'ones', 'standing'].map((w, i) => ({ w, s: 8.2 + i * 0.3, e: 8.4 + i * 0.3 }));
    const x = withProFinish({ ...p, subtitles: [{ s: 8.2, e: 11, text: words.map((w) => w.w).join(' '), words }] }, { ...PRO_ALL, quickCuts: false, pageReveal: false, coldOpen: false });
    const spot = x.fx!.find((f) => f.kind === 'spot')!;
    const c = x.shots.find((s) => s.id === spot.anchor)!;
    expect(c.why).toContain('bulle citée');
    const end = c.path![c.path!.length - 1];
    expect(end.cx).toBeGreaterThan(spot.rect!.x); expect(end.cx).toBeLessThan(spot.rect!.x + spot.rect!.w + 400);
    expect(end.cy).toBeGreaterThan(750); // the balloon's half of the panel
  });
});
