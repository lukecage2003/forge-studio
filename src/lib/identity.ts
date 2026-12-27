/**
 * What makes each video its own, on this computer: the memory of the last ones (`forge.videos`), and the choices
 * it leads to (opening, colour and movement of the subtitles, music, silences). The engine is `engine/identity`.
 */
import { TYPE_VOICES, voiceFor, type TypeVoice } from '../engine/livingSubs';
import { storyMood, storyText } from '../engine/library';
import { hashSeed } from '../engine/rng';
import { isAngleId, rankAngles } from '../engine/angle';
import { accentFrom, closest, comicHues, fingerprint, openingsFor, saidFirst, SUB_ANIMS, TOO_CLOSE, withBreaths, withOpening, type Fingerprint, type OpeningId, type Trait } from '../engine/identity';
import { getImage } from '../engine/media';
import { simplyTold } from '../engine/alternate';
import { openedOn, themesOf } from '../engine/staging';
import { videoDuration } from '../engine/timeline';
import { newProject } from '../store';
import type { CaptionAnim, Project } from '../types';
import { noteAngle, withAngle } from './stagingChoice';

const KEY = 'forge.videos';
/** the last videos made here, latest first */
export function pastVideos(): Fingerprint[] {
  try { const a = JSON.parse(localStorage.getItem(KEY) || '[]'); return Array.isArray(a) ? a.filter((q) => q && typeof q.p === 'string' && q.moves && q.trans) : []; } catch { return []; }
}
/** this video as it is now, once per project */
export function noteVideo(p: Project) {
  if (!p.shots.length || !p.staging) return;
  try { localStorage.setItem(KEY, JSON.stringify([fingerprint(p, new Date().toISOString()), ...pastVideos().filter((q) => q.p !== p.id)].slice(0, 20))); } catch { /* storage off */ }
}
const others = (p: Project) => pastVideos().filter((q) => q.p !== p.id);
/** the music of the last videos, latest first */
export const recentMusic = (p: Project): string[] => others(p).slice(0, 4).flatMap((q) => (q.music ? [q.music] : []));

/** the most telling opening this edit can have among those not seen lately: one never used first, else the oldest */
const ORDER: OpeningId[] = ['question', 'image', 'detail', 'fin', 'direct'];
export function openingFor(p: Project, avoid: string[] = []): OpeningId {
  // the first words are a character's own: the panel where they are said opens the video, nothing laid before or over it
  if (saidFirst(p) && !avoid.includes('direct')) return 'direct';
  const can = openingsFor(p), used = others(p).slice(0, 6).map((q) => q.opening ?? 'direct'), list = ORDER.filter((o) => can.includes(o) && !avoid.includes(o));
  const age = (o: OpeningId) => { const i = used.indexOf(o); return i < 0 ? 99 : i; };
  return list.length ? list.reduce((a, o) => (age(o) > age(a) ? o : a)) : 'direct';
}
const animFor = (p: Project, avoid: string[] = []): CaptionAnim => { const used = others(p).slice(0, 2).map((q) => q.anim), list = SUB_ANIMS.filter((a) => !avoid.includes(a)); return list.find((a) => !used.includes(a)) ?? list.find((a) => a !== used[0]) ?? 'pop'; };

/** the vivid hues of the pages this video shows */
export function huesOf(p: Project): number[] {
  const ids = [...new Set(p.shots.map((s) => s.pageId))].slice(0, 24), px: Uint8ClampedArray[] = [];
  for (const id of ids) {
    const pg = p.pages.find((x) => x.id === id), im = pg && getImage(pg.mediaId);
    if (!im) continue;
    const c = document.createElement('canvas'); c.width = 48; c.height = 72;
    const g = c.getContext('2d', { willReadFrequently: true }); if (!g) return [];
    g.drawImage(im.img, 0, 0, 48, 72); px.push(g.getImageData(0, 0, 48, 72).data);
  }
  return comicHues(px);
}
/** the colour is Forge's to choose: not the channel's, not an art direction's, not one set by hand */
const freeAccent = (p: Project) => !p.art && !p.brand && (p.autoAccent ? p.accent === p.autoAccent : p.accent === newProject().accent);

const nextVoice = (v: TypeVoice = 'affiche') => v === 'main' ? v : TYPE_VOICES[(TYPE_VOICES.findIndex((x) => x.id === v) + 1) % TYPE_VOICES.length].id;
/** the identity of a fresh staged edit; what the user already chose stays */
export function withIdentity(p: Project): Project {
  if (!p.staging) return p;
  const accent = freeAccent(p) ? accentFrom(huesOf(p), others(p).map((q) => q.accent)) : null;
  let x: Project = { ...p, subtitleStyle: p.subtitleStyle.mode === 'lettreur' ? p.subtitleStyle : { ...p.subtitleStyle, anim: animFor(p), type: p.subtitleStyle.type ?? voiceFor(storyMood(storyText(p)), hashSeed(p.id)) }, ...(accent ? { accent, autoAccent: accent } : {}) };
  const can = openingsFor(x);
  // an opening set by hand stays; one Forge chose for an earlier edit gives way to the panel where the first words are said
  // a story opens large: on the page where a character says the first words, else on the greatest drawing of the issue
  const great = p.staging !== 'cases' || !simplyTold(x) ? null : saidFirst(x) ? (can.includes('page') ? 'page' as const : null) : can.includes('splash') ? 'splash' as const : null;
  const mine = p.opening && can.includes(p.opening) && !((saidFirst(x) || great) && (!p.autoOpening || p.opening === p.autoOpening)), o = mine ? p.opening! : great ? great : p.staging === 'cases' ? 'direct' : openingFor(x);
  return withBreaths({ ...openedOn(x, o), autoOpening: mine ? p.autoOpening : o });
}

/** how close this edit is to the last ones; null while there is nothing to compare */
export const nearest = (p: Project) => (p.staging && p.shots.length ? closest(fingerprint(p, ''), others(p)) : null);
export const tooClose = (p: Project) => { const n = nearest(p); return n && n.score >= TOO_CLOSE ? n : null; };

/** changes only what this edit shares with the closest one, one undo step; the voice and the panels stay */
export async function makeDifferent(p: Project): Promise<Project> {
  const n = nearest(p); if (!n) return p;
  const has = (t: Trait) => n.same.includes(t), q = n.like;
  let x = p;
  if (has('moves') || has('trans') || has('pace')) { const past = others(p).flatMap((o) => (isAngleId(o.angle) ? [o.angle] : [])); x = withAngle(x, rankAngles(themesOf(x), past).find((a) => a !== p.angle && a !== q.angle)); }
  // « Case par case » opens on its first panel, plainly: that is the style, not a recipe worn out
  if (has('opening') && p.staging !== 'cases') x = withOpening(x, openingFor(x, [p.opening ?? 'direct', q.opening ?? 'direct']));
  if (has('subs')) {
    const accent = freeAccent(x) ? accentFrom(huesOf(x), [q.accent, ...others(p).map((o) => o.accent)]) : null;
    x = { ...x, ...(accent ? { accent, autoAccent: accent } : {}), subtitleStyle: x.subtitleStyle.mode === 'lettreur' ? x.subtitleStyle : { ...x.subtitleStyle, anim: animFor(x, [q.anim]), type: nextVoice(x.subtitleStyle.type) } };
  }
  if (has('music')) {
    const L = await import('../engine/library'), len = videoDuration(x), now = x.audio.find((c) => c.kind === 'music')?.mediaId;
    const t = L.pickTrack((await L.listTracks()).filter((k) => k.mediaId !== now), undefined, len, L.storyMood(L.storyText(x)), recentMusic(x));
    if (t) { const { ensureMedia } = await import('../engine/media'); await ensureMedia(t.mediaId, 'audio'); x = L.withMusic(x, t, len); }
  }
  noteAngle(x);
  return x;
}
