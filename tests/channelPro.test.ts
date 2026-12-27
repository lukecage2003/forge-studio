import { describe, expect, it } from 'vitest';
import { newProject, newShot } from '../src/store';
import { FORMATS, dullMoments, fairUseIssues, formatScript, lowResPages, sourceLabel } from '../src/engine/channelPro';
import { castMatches } from '../src/engine/cast';
import { shortClips } from '../src/engine/polish';
import type { Project } from '../src/types';

const page = (id: string, o: Record<string, unknown> = {}) => ({ id, mediaId: id, name: id, width: 2000, height: 3000, kind: 'story', ...o }) as never;
function proj(over: Partial<Project> = {}): Project {
  const p = newProject();
  return { ...p, pages: [page('p1', { source: 'Watchmen 003 (1986).cbz', srcIndex: 11, srcCount: 28 })], shots: [newShot(p, { id: 'a', pageId: 'p1', rect: { x: 0, y: 0, w: 900, h: 600 }, duration: 5, motion: 'static' })], ...over };
}

describe('outils de chaîne', () => {
  it('modèles de format dans la langue de la vidéo', () => {
    const who = FORMATS.find((f) => f.id === 'who')!;
    expect(formatScript(who, 'en')).toMatch(/^Most fans think they know \[CHARACTER\]/);
    expect(formatScript(who, 'fr')).toMatch(/^Tout le monde croit/);
  });
  it('moments ennuyeux : image fixe trop longue, avec correction', () => {
    const iss = dullMoments(proj());
    expect(iss[0].text).toMatch(/Image fixe 5\.0 s/);
    expect(iss[0].fix!.apply(proj()).shots[0].motion).toBe('zoom-in');
  });
  it('source à l’écran tirée du fichier', () => {
    const p = proj();
    expect(sourceLabel(p, p.pages[0])).toBe('Watchmen #3');
    const loose = { ...p, name: 'Watchmen 3', pages: [page('q', { name: 'issue3 p07', source: 'images' })] };
    expect(sourceLabel(loose, loose.pages[0])).toBe('Watchmen #3');
  });
  it('usage raisonnable : page entière trop longue, pas de voix', () => {
    const p = proj({ shots: [newShot(newProject(), { id: 'w', pageId: 'p1', rect: { x: 0, y: 0, w: 2000, h: 3000 }, duration: 9 })] });
    const t = fairUseIssues(p).map((i) => i.text).join(' ');
    expect(t).toMatch(/en entier plus de 6 s/);
    expect(t).toMatch(/pas de voix off/);
  });
  it('scans trop petits repérés', () => {
    expect(lowResPages(proj({ pages: [page('s', { width: 1100 })] }))).toHaveLength(1);
    expect(lowResPages(proj())).toHaveLength(0);
  });
  it('galerie : nom ajouté quand la case ressemble nettement à un seul personnage', () => {
    // real Watchmen measures: unrelated panels 0.84–0.88; a match stands above both the bar and the background
    const m = castMatches([[0.95, 0.70], [0.88, 0.875], [0.84, 0.62], [0.85, 0.6]], ['Rorschach', 'Comedian'], ['s1', 's2', 's3', 's4'], [[], [], [], []]);
    expect(m).toEqual([{ shotId: 's1', name: 'Rorschach', sim: 0.95 }]);
    expect(castMatches([[0.882], [0.875], [0.864], [0.863]], ['Rorschach'], ['a', 'b', 'c', 'd'], [[], [], [], []])).toEqual([]);
    expect(castMatches([[0.95], [0.8], [0.8]], ['Rorschach'], ['a', 'b', 'c'], [['Rorschach'], [], []])).toEqual([]);
  });
  it('une vidéo longue donne plusieurs Shorts qui ne se chevauchent pas', () => {
    const sentences = Array.from({ length: 24 }, (_, i) => (i % 5 === 2 ? `Nobody knows the secret number ${i}?` : `This is sentence number ${i} of the story.`));
    const words = sentences.flatMap((s, i) => s.split(' ').map((w, k) => ({ w, s: i * 6 + k * 0.6, e: i * 6 + k * 0.6 + 0.5 })));
    const p = { ...proj(), aroll: null, audio: [{ id: 'v', kind: 'voice' as const, name: 'v', mediaId: 'm', start: 0, offset: 0, duration: 150, sourceDuration: 150, volume: 1, fadeIn: 0, fadeOut: 0, words }] };
    const c = shortClips(p, 3);
    expect(c).toHaveLength(3);
    for (let i = 0; i < c.length; i++) for (let j = i + 1; j < c.length; j++) expect(c[i].e <= c[j].s || c[j].e <= c[i].s).toBe(true);
    for (const x of c) expect(x.e - x.s).toBeLessThanOrEqual(46);
  });
  it('un Short se comprend seul : il ne commence pas sur « Elle… » ou « Sauf que… », ni ne finit sur une annonce', () => {
    const say = ['Le roi garde une cité cachée depuis toujours.', 'Elle est protégée par un mur.', 'Il ne le dit à personne.', 'Sauf que ce soir le mur tombe.', 'Une armée entre dans la cité et détruit tout.', 'Elle ne laisse rien debout.', 'Le roi regarde sa ville disparaître.', 'Regarde bien sa main.', 'Et puis il leur dit: Venez!', 'Encore plus près!', 'Elle avance vers lui.', 'Personne ne sait ce qui arrive ensuite.'];
    let t = 0; const words = say.flatMap((s) => { const o = s.split(' ').map((w, k) => ({ w, s: t + k * 0.5, e: t + k * 0.5 + 0.45 })); t = o.at(-1)!.e + 0.4; return o; });
    const p = { ...proj(), aroll: null, audio: [{ id: 'v', kind: 'voice' as const, name: 'v', mediaId: 'm', start: 0, offset: 0, duration: 60, sourceDuration: 60, volume: 1, fadeIn: 0, fadeOut: 0, words }] };
    const c = shortClips(p, 1, 24), said = words.filter((w) => w.s >= c[0].s && w.e <= c[0].e).map((w) => w.w).join(' ');
    expect(say.some((s) => said.startsWith(s))).toBe(true); expect(said).toMatch(/^(Le roi|Une armée|Personne)/); expect(said).not.toMatch(/(main\.|Venez!)$/); expect(c[0].why).toContain('se comprend seule');
  });
});
