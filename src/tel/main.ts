import './tel.css';
import { joinRoom } from '@trystero-p2p/nostr';
import { makeDeck } from './deck';
import type { PanelCard } from '../engine/swipe';
import { meeting, readAddress, type Film, type PhoneNews } from '../engine/phoneLink';

/**
 * THE PHONE'S PAGE (tel.html) — opened by the code Forge shows (Fichier → Voir sur mon téléphone). It receives the film
 * straight from the computer, keeps it in memory only, and plays it under what TikTok or Shorts lay over a video: what
 * their buttons and texts hide is seen on the real screen, held in the hand. Nothing else of Forge is loaded here.
 */
const root = document.getElementById('tel')!;
const el = <K extends keyof HTMLElementTagNameMap>(tag: K, cls = '', text = '') => { const e = document.createElement(tag); if (cls) e.className = cls; if (text) e.textContent = text; return e; };
const icon = (d: string) => { const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg'), p = document.createElementNS('http://www.w3.org/2000/svg', 'path'); s.setAttribute('viewBox', '0 0 24 24'); p.setAttribute('d', d); s.append(p); return s; };
const HEART = 'M12 21s-7.5-4.6-9.6-9.2C.8 8.2 3 4.5 6.6 4.5c2.2 0 4 1.2 5.4 3.2 1.4-2 3.2-3.2 5.4-3.2 3.6 0 5.8 3.7 4.2 7.3C19.5 16.4 12 21 12 21z';
const TALK = 'M12 3C6.5 3 2 6.7 2 11.3c0 2.7 1.5 5 3.9 6.5L5.5 21.5l4.2-2.2c.7.1 1.5.2 2.3.2 5.5 0 10-3.7 10-8.2S17.5 3 12 3z';
const KEEP = 'M6 3h12a1 1 0 0 1 1 1v17l-7-4.5L5 21V4a1 1 0 0 1 1-1z';
const SEND = 'M13.5 4v4.5C6 9.5 3 14.5 2 20c2.7-3.9 6.2-5.6 11.5-5.6V19L22 11.5z';

const stage = el('div', 'stage'), frame = el('div', 'frame'), video = el('video'), over = el('div', 'over'), card = el('div', 'card'), title = el('h1', '', 'Forge'), text = el('p'), bar = el('div', 'bar'), fill = el('i'), play = el('button', 'play');
video.playsInline = true; video.loop = true; video.preload = 'auto';
play.type = 'button'; play.append(icon('M7 4.5v15l13-7.5z')); play.setAttribute('aria-label', 'Lire la vidéo'); play.hidden = true;
bar.append(fill); card.append(title, text, bar); card.setAttribute('role', 'status');
/** what the application lays over the film; « Rien » shows it bare */
const LOOKS = [['tiktok', 'TikTok'], ['shorts', 'Shorts'], ['nu', 'Rien']] as const;
const looks = el('div', 'looks'), mark = el('button', 'mark', 'À revoir ici'), who = el('b'), name = el('span'), line = el('div', 'line');
for (const [id, label] of LOOKS) { const b = el('button', '', label); b.type = 'button'; b.onclick = () => { root.dataset.look = id; for (const o of looks.children) o.setAttribute('aria-pressed', String(o === b)); }; b.setAttribute('aria-pressed', String(id === 'tiktok')); looks.append(b); }
{
  const top = el('div', 'top'); for (const t of ['Abonnements', 'Pour toi']) top.append(el('span', '', t));
  const side = el('div', 'side'); side.append(el('i', 'face')); for (const [d, t] of [[HEART, 'J’aime'], [TALK, 'Avis'], [KEEP, 'Favoris'], [SEND, 'Partager']]) { const s = el('span'); s.append(icon(d), el('small', '', t)); side.append(s); } side.append(el('i', 'disc'));
  const low = el('div', 'low'); low.append(who, name, el('span', 'tune', '♪ son original'));
  over.setAttribute('aria-hidden', 'true'); over.append(top, side, low, line);
}
frame.append(video, over); stage.append(frame, play); root.dataset.look = 'tiktok'; mark.type = 'button'; root.append(stage, card, looks, mark); looks.hidden = mark.hidden = true;

/** the panels to check: offered while the film is being made, and again when it is stopped */
let answer: (v: { id: string; ok: boolean; back?: boolean }) => void = () => {};
const sort = el('button', 'sort'); sort.type = 'button'; sort.hidden = true; root.append(sort);
const offer = () => { sort.hidden = !deck.left || deck.shown || (!!video.src && !video.paused); sort.classList.toggle('film', !!video.src); sort.textContent = `Valider les cases (${deck.left})`; };
const deck = makeDeck(root, (v) => answer(v), () => offer());
sort.onclick = () => { video.pause(); deck.open(() => { offer(); if (video.src) start(); }); offer(); };

const say = (t: string, x?: number) => { text.textContent = t; bar.hidden = x == null; if (x != null) fill.style.width = `${Math.round(x * 100)}%`; card.hidden = false; root.dataset.busy = video.src ? 'fin' : 'plein'; };
const quiet = () => { card.hidden = true; delete root.dataset.busy; };

/** the film whole, as large as the screen allows, and what covers it at the same scale: the browser's own bars change neither */
const fit = () => { const a = video.videoWidth / video.videoHeight || 9 / 16, w = Math.min(stage.clientWidth, stage.clientHeight * a); frame.style.width = `${w}px`; frame.style.height = `${w / a}px`; };
addEventListener('resize', fit); video.onloadedmetadata = fit;
video.ontimeupdate = () => { line.style.setProperty('--x', String(video.duration ? video.currentTime / video.duration : 0)); };
// the choice of the application only shows on a stopped film: nothing of Forge covers it while it plays
let tall = false, /** the computer listens: a moment can be noted */ linkedUp = false;
video.onplay = () => { play.hidden = looks.hidden = mark.hidden = true; offer(); }; video.onpause = () => { play.hidden = false; looks.hidden = !tall; mark.hidden = !linkedUp; offer(); };
video.onerror = () => say('Ce téléphone ne sait pas lire cette vidéo. Mets-le à jour, ou essaie avec un autre navigateur.');
const start = () => { void video.play().catch(() => { play.hidden = false; }); };
stage.onclick = () => {
  if (!video.src) return;
  if (!video.paused) { video.pause(); return; }
  // the whole screen where the phone allows it (not on an iPhone)
  if (!document.fullscreenElement && matchMedia('(pointer: coarse)').matches) void document.documentElement.requestFullscreen?.().catch(() => {});
  start();
};

/** the screen stays lit while the film arrives: a sleeping phone cuts the link */
let lamp: WakeLockSentinel | null = null;
const light = async () => { try { if (!lamp && document.visibilityState === 'visible') { lamp = await navigator.wakeLock.request('screen'); lamp.addEventListener('release', () => { lamp = null; }); } } catch { /* not on this phone */ } };
document.addEventListener('visibilitychange', () => void light());

const link = readAddress(location.hash, location.hostname);
if (!link) say('Ce lien n’est pas complet. Scanne de nouveau le code affiché par Forge sur ton ordinateur.');
else {
  say('Je cherche ton ordinateur…'); void light();
  const room = joinRoom(meeting(link), link.room), news = room.makeAction<{ step: string; x: number; note?: string }>('etat'), film = room.makeAction<Blob>('film'), note = room.makeAction<{ t: number; seconds: number }>('revoir'), panel = room.makeAction<Blob>('case'), verdict = room.makeAction<{ id: string; ok: boolean; back?: boolean }>('avis');
  answer = (v) => void verdict.send(v).catch(() => {});
  panel.onMessage((data, { metadata }) => { const c = metadata as unknown as PanelCard; deck.add(c, new Blob([data as unknown as BlobPart], { type: 'image/jpeg' })); offer(); });
  let linked = false, url = '';
  const slow = window.setTimeout(() => { if (!linked) say('Je ne trouve pas ton ordinateur. Laisse la fenêtre du code ouverte dans Forge, et mets le téléphone sur le même Wi-Fi.'); }, 25_000);
  room.onUserJoin(() => { linked = linkedUp = true; deck.clear(); clearTimeout(slow); if (!video.src) say('Relié à Forge.'); });
  room.onUserLeave(() => { linked = linkedUp = false; mark.hidden = true; if (video.src) quiet(); else say('Forge s’est fermé. Rouvre la fenêtre du code sur ton ordinateur.'); });
  news.onMessage((n) => {
    const s = n as unknown as PhoneNews;
    if (s.step === 'erreur') say(`Forge n’a pas pu préparer la vidéo. ${s.note ?? ''}`);
    else if (s.step === 'prepare') say(video.src ? 'Nouvelle version en préparation…' : 'Forge prépare ta vidéo…', s.x);
  });
  // paused where something is wrong: the moment goes back to the timeline, and the film goes on
  mark.onclick = () => { const t = video.currentTime; mark.disabled = true; void note.send({ t, seconds: video.duration }).then(() => { mark.textContent = 'Noté dans Forge'; setTimeout(() => { mark.textContent = 'À revoir ici'; mark.disabled = false; start(); }, 700); }, () => { mark.disabled = false; mark.textContent = 'Pas envoyé, réessaie'; }); };
  film.onReceiveProgress((x) => say(video.src ? 'La nouvelle version arrive…' : 'Ta vidéo arrive…', x));
  film.onMessage((data, { metadata }) => {
    const f = metadata as unknown as Film, bytes = data as unknown as BlobPart;
    if (url) URL.revokeObjectURL(url);
    url = URL.createObjectURL(new Blob([bytes], { type: 'video/mp4' }));
    who.textContent = f.who ? (f.who.startsWith('@') ? f.who : `@${f.who}`) : '@ta_chaine'; name.textContent = f.name;
    // a wide film is not shown under these buttons
    tall = f.format === '9:16'; root.toggleAttribute('data-wide', !tall);
    video.src = url; quiet(); deck.film = true; play.hidden = false; looks.hidden = !tall; mark.hidden = !linkedUp;
    // the panels being checked are not interrupted: the film waits behind
    if (!deck.shown) start();
  });
}
