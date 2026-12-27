import { addressOf, meeting, newLink, type Film, type PhoneLink, type PhoneNews } from '../engine/phoneLink';
import type { Project, Shot } from '../types';
import { layoutShots, videoDuration } from '../engine/timeline';
import { getState, update } from '../store';
import { withMark, withoutMark } from '../engine/marks';
import { cardKey, cardsOf, type PanelCard, type Verdict } from '../engine/swipe';
import { uid } from './util';

/** the published Forge: the PC application is not on the web, the phone opens this page instead */
const SITE = 'https://lukecage2003.github.io/forge-studio/';
export interface PhoneState { address: string; /** phones connected */ phones: number; step: 'attend' | 'prepare' | 'envoie' | 'joue' | 'erreur'; x: number; note?: string; /** no relay answers: this network forbids them */ alone?: boolean; /** moments noted on the phone since the window opened */ marks?: number; /** panels kept, and changed, from the phone */ checked?: number; changed?: number }
const NONE: PhoneState = { address: '', phones: 0, step: 'attend', x: 0 };
let state = NONE;
const ears = new Set<() => void>();
export const phoneState = () => state;
export const onPhone = (f: () => void) => { ears.add(f); return () => { ears.delete(f); }; };
const set = (s: Partial<PhoneState>) => { state = { ...state, ...s }; ears.forEach((f) => f()); };

/** the same code as long as Forge stays open: the phone that scanned it once gets the next versions by itself */
let link: PhoneLink | null = null;
/** the last meeting place, left for good before another one opens */
let gone: Promise<unknown> = Promise.resolve();
const films = new WeakMap<Project, Blob>();
let session: { stop(): void } | null = null;

/** opens the meeting place, prepares the film, and gives it to each phone that comes */
export async function openPhone(): Promise<void> {
  if (session) return;
  const port = Number(new URLSearchParams(location.search).get('relais')) || undefined;
  link ??= { ...newLink(), ...(port ? { port } : {}) };
  set({ ...NONE, address: addressOf(link, location.href.split(/[?#]/)[0], SITE), step: 'prepare' });
  let over = false, leave = () => {}; session = { stop: () => { over = true; leave(); } };
  const { joinRoom, getRelaySockets } = await import('@trystero-p2p/nostr');
  await gone;
  if (over) return;
  const room = joinRoom(meeting(link), link.room), news = room.makeAction<{ step: string; x: number; note?: string }>('etat'), film = room.makeAction<Blob>('film'), note = room.makeAction<{ t: number; seconds: number }>('revoir'), panel = room.makeAction<Blob>('case'), verdict = room.makeAction<{ id: string; ok: boolean; back?: boolean }>('avis');
  const had = new Map<string, Blob>(), people = new Set<string>();
  let wait = new AbortController(), wanted: Project | null = null, redo = 0;
  /** the edit whose film is being made, after notes that do not change it */
  const twins = new Set<Project>();
  const tell = (n: PhoneNews, target?: string) => { if (people.size) void news.send({ step: n.step, x: n.x, ...(n.note ? { note: n.note } : {}) }, target ? { target } : undefined).catch(() => {}); };
  const settle = () => set({ phones: people.size, step: !people.size ? 'attend' : state.step === 'joue' ? 'joue' : state.step });
  const give = async (id: string, p: Project, blob: Blob) => {
    if (had.get(id) === blob) { set({ step: 'joue' }); return; }
    had.set(id, blob); set({ step: 'envoie', x: 0 });
    const card: Film = { name: p.name, who: p.watermark ?? '', format: p.format, seconds: videoDuration(p), size: blob.size };
    try { await film.send(blob, { target: id, metadata: { ...card }, onProgress: (x: number) => { if (had.get(id) === blob) set({ step: 'envoie', x }); } }); if (had.get(id) === blob) set({ step: 'joue', x: 1 }); }
    catch { had.delete(id); if (people.has(id)) set({ step: 'erreur', note: 'L’envoi s’est interrompu. Rouvre le lien sur ton téléphone.' }); }
  };
  const prepare = async () => {
    const p = getState().project; if (wanted === p) return; wanted = p;
    wait.abort(); wait = new AbortController(); const { signal } = wait; twins.clear();
    let blob = films.get(p);
    if (!blob) try {
      set({ step: 'prepare', x: 0, note: undefined });
      const { phoneFilm } = await import('../production/kinds');
      blob = await phoneFilm(signal, (x, note) => { if (!signal.aborted) { set({ step: 'prepare', x, note }); tell({ step: 'prepare', x }); } });
      for (const q of [p, ...(signal.aborted ? [] : twins)]) films.set(q, blob);
    } catch (e) { if (!signal.aborted) { wanted = null; const note = (e as Error).message; set({ step: 'erreur', note }); tell({ step: 'erreur', x: 0, note }); } return; }
    // a panel was just changed on the phone: this film is already the old one
    if (signal.aborted || over || redo) return;
    set({ step: people.size ? 'envoie' : 'attend', x: 0, note: undefined });
    await Promise.all([...people].map((id) => give(id, p, blob!)));
  };
  // the film on the phone is still this edit: a note or a panel kept does not make it a new one, even while it is being made
  const quietly = (f: () => void) => { const was = getState().project; f(); const now = getState().project; if (now === was || wanted !== was) return; const b = films.get(was); if (b) films.set(now, b); else twins.add(now); wanted = now; };
  // a moment noted on the phone: kept in the project when it is still the film that was sent
  note.onMessage((n) => {
    const { t, seconds } = n as unknown as { t: number; seconds: number }, p = getState().project;
    if (!Number.isFinite(t) || !wanted || wanted.id !== p.id || t < 0 || t > Math.min(seconds, videoDuration(wanted)) + 1) return;
    const x = withMark(p, t, 'tel', uid('r_')); if (x === p) return;
    quietly(() => update(() => x));
    set({ marks: (state.marks ?? 0) + 1 });
  });
  // the panels to check, one by one: small pictures, sent while the film is being made
  const show = async (c: PanelCard, left: number, target: string) => {
    const s = getState().project.shots.find((x) => x.id === c.id); if (!s?.pageId) return;
    const [{ panelThumb }, { ensureMedia }] = await Promise.all([import('../engine/auto'), import('../engine/media')]), p = getState().project, pg = p.pages.find((g) => g.id === s.pageId); if (!pg) return;
    await ensureMedia(pg.mediaId, 'image').catch(() => null);
    const data = panelThumb(p, s.pageId, s.stage?.aim ?? s.rect, 900); if (!data) return;
    const bytes = Uint8Array.from(atob(data.includes(',') ? data.split(',')[1] : data), (x) => x.charCodeAt(0));
    await panel.send(new Blob([bytes], { type: 'image/jpeg' }), { target, metadata: { ...c, left } }).catch(() => {});
  };
  const deal = async (id: string) => { const l = cardsOf(getState().project); for (const [i, c] of l.entries()) { if (over || !people.has(id)) return; await show(c, l.length - i, id); } };
  // panels changed: the film is made again once the thumb rests
  const again = () => { clearTimeout(redo); redo = window.setTimeout(() => { redo = 0; if (!over) void prepare(); }, 2500); };
  /** each answer can be taken back: the shot as it was, and the note it left */
  const answers = new Map<string, { shot: Shot; mark?: string }[]>();
  verdict.onMessage((v, { userId }) => {
    const { id, ok, back } = v as unknown as Verdict;
    void import('../actions').then(async (A) => {
      const p = getState().project, shot = p.shots.find((x) => x.id === id); if (!shot?.pageId) return;
      if (redo) again();
      if (back) {
        const was = answers.get(id)?.pop(); if (!was) return;
        const put = () => update((q) => { const x = { ...q, shots: q.shots.map((s) => (s.id === id ? was.shot : s)) }; return was.mark ? withoutMark(x, was.mark) : x; });
        if (cardKey({ ...p, shots: [was.shot] }, id) === cardKey(p, id)) quietly(put); else { put(); again(); }
        return;
      }
      const l = answers.get(id) ?? [], mine: { shot: Shot; mark?: string } = { shot }; l.push(mine); answers.set(id, l);
      if (ok) { if (shot.match) quietly(() => A.confirmMatch(id)); set({ checked: (state.checked ?? 0) + 1 }); return; }
      const x = A.otherPanel(p, id);
      if (x) { update(() => x); again(); set({ changed: (state.changed ?? 0) + 1 }); const card = cardsOf(getState().project).find((c) => c.id === id); await show({ ...(card ?? { id, n: p.shots.indexOf(shot) + 1, text: '', more: 0 }), fresh: true }, 1, userId); return; }
      // nothing else to offer: noted, to be chosen by hand in Forge
      const at = layoutShots(p).find((q) => q.shot.id === id), mark = uid('r_'); if (!at) return; quietly(() => update((q) => withMark(q, at.start + 0.05, 'tel', mark))); mine.mark = mark; set({ marks: (state.marks ?? 0) + 1 });
    });
  });
  room.onUserJoin(({ userId }) => { people.add(userId); settle(); void deal(userId); const p = wanted, b = p && films.get(p); if (b) void give(userId, p, b); else tell({ step: 'prepare', x: state.x }, userId); });
  room.onUserLeave(({ userId }) => { people.delete(userId); had.delete(userId); settle(); if (!people.size && state.step !== 'prepare') set({ step: 'attend', x: 0 }); });
  // the relays only introduce the two machines; a network that blocks them all is said, not left waiting
  const look = window.setInterval(() => { const l = Object.values(getRelaySockets()), alone = !people.size && l.length > 0 && !l.some((s) => s.readyState === WebSocket.OPEN); if (alone !== !!state.alone) set({ alone }); }, 4000);
  leave = () => { window.clearInterval(look); clearTimeout(redo); wait.abort(); gone = room.leave().catch(() => {}); };
  await prepare();
}
export function closePhone() { session?.stop(); session = null; set(NONE); }
