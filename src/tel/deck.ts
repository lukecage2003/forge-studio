import { letGo, type PanelCard, type Verdict } from '../engine/swipe';

/** the panels checked with the thumb: to the right it stays, to the left Forge puts another one */
interface Held { card: PanelCard; url: string }
const el = <K extends keyof HTMLElementTagNameMap>(tag: K, cls = '', text = '') => { const e = document.createElement(tag); if (cls) e.className = cls; if (text) e.textContent = text; return e; };

export function makeDeck(root: HTMLElement, send: (v: Verdict) => void, change: () => void) {
  const deck = el('section', 'deck'), head = el('div', 'deck-head'), count = el('b'), film = el('button', '', 'Voir la vidéo'), pile = el('div', 'pile'), say = el('p', 'deck-say'), foot = el('div', 'deck-foot'), no = el('button', 'no', 'Changer'), back = el('button', 'back', 'Revenir'), yes = el('button', 'yes', 'Garder');
  for (const b of [film, no, back, yes]) b.type = 'button';
  deck.setAttribute('aria-label', 'Valider les cases'); say.setAttribute('role', 'status'); head.append(count, film); foot.append(no, back, yes); deck.append(head, pile, say, foot); deck.hidden = true; root.append(deck);
  const left: Held[] = [], done: Held[] = [], waiting = new Map<string, number>(), searching = () => [...waiting.values()].some((t) => Date.now() - t < 8000); let top: HTMLElement | null = null, filmReady = false, close = () => {};
  const paint = () => {
    const h = left[0]; count.textContent = h ? `${left.length} case${left.length > 1 ? 's' : ''} à regarder` : searching() ? 'Forge cherche une autre case…' : 'Toutes les cases sont vues';
    film.textContent = filmReady ? 'Voir la vidéo' : 'Fermer'; no.disabled = yes.disabled = !h; back.disabled = !done.length; pile.replaceChildren(); top = null;
    // the next one is already there, under the first
    for (const q of left.slice(0, 2).reverse()) {
      const c = el('figure', 'swipe'), img = el('img'), cap = el('figcaption'); img.src = q.url; img.alt = ''; img.draggable = false;
      cap.append(el('small', '', q.card.fresh ? `Plan ${q.card.n}, nouvelle case` : `Plan ${q.card.n}`), el('span', '', q.card.text ? `« ${q.card.text} »` : '')); c.append(img, cap, el('i', 'tag keep', 'Garder'), el('i', 'tag swap', 'Changer')); pile.append(c); if (q === h) top = c; else c.setAttribute('aria-hidden', 'true');
    }
    say.textContent = h ? '' : searching() ? '' : done.length ? 'C’est noté dans Forge.' : 'Rien à vérifier.'; change();
  };
  const decide = (ok: boolean, from = 0) => {
    const h = left[0], c = top; if (!h || !c) return;
    left.shift(); done.push(h); while (done.length > 30) URL.revokeObjectURL(done.shift()!.url);
    if (!ok && h.card.more > 0) { waiting.set(h.card.id, Date.now()); setTimeout(() => { if (waiting.has(h.card.id) && !left.length) paint(); }, 8100); }
    send({ id: h.card.id, ok }); top = null;
    c.style.transition = 'transform .22s ease-in, opacity .22s'; c.style.transform = `translate(${(ok ? 1 : -1) * innerWidth * 1.15}px, ${from}px) rotate(${ok ? 14 : -14}deg)`; c.style.opacity = '0.4';
    setTimeout(() => { paint(); if (!ok && !h.card.more) say.textContent = 'Pas d’autre case prête : c’est noté « à revoir » dans Forge.'; }, 200);
  };
  no.onclick = () => decide(false); yes.onclick = () => decide(true); film.onclick = () => close();
  back.onclick = () => { const h = done.pop(); if (!h) return; waiting.delete(h.card.id);
    // the panel that had replaced it goes with the answer taken back
    for (let i = left.length - 1; i >= 0; i--) if (left[i].card.id === h.card.id) URL.revokeObjectURL(left.splice(i, 1)[0].url);
    left.unshift(h); send({ id: h.card.id, ok: false, back: true }); paint(); };
  let from: { x: number; y: number; t: number; id: number } | null = null, last = { x: 0, t: 0 }, speed = 0;
  pile.onpointerdown = (e) => { if (!top || from) return; from = { x: e.clientX, y: e.clientY, t: e.timeStamp, id: e.pointerId }; last = { x: e.clientX, t: e.timeStamp }; speed = 0; pile.setPointerCapture(e.pointerId); top.style.transition = 'none'; };
  pile.onpointermove = (e) => { if (!from || e.pointerId !== from.id || !top) return; const dx = e.clientX - from.x, dy = (e.clientY - from.y) * 0.35, dt = e.timeStamp - last.t; if (dt > 0) speed = speed * 0.4 + ((e.clientX - last.x) / dt) * 0.6; last = { x: e.clientX, t: e.timeStamp }; top.style.transform = `translate(${dx}px, ${dy}px) rotate(${dx * 0.045}deg)`; top.style.setProperty('--keep', String(Math.min(1, Math.max(0, dx / 90)))); top.style.setProperty('--swap', String(Math.min(1, Math.max(0, -dx / 90)))); };
  const up = (e: PointerEvent) => { if (!from || e.pointerId !== from.id) return; const dx = e.clientX - from.x, dy = (e.clientY - from.y) * 0.35, v = e.type === 'pointercancel' ? null : letGo(dx, speed, pile.clientWidth); from = null; if (v) decide(v === 'garde', dy); else if (top) { top.style.transition = 'transform .25s cubic-bezier(.2,1.3,.4,1)'; top.style.transform = ''; top.style.setProperty('--keep', '0'); top.style.setProperty('--swap', '0'); } };
  pile.onpointerup = up; pile.onpointercancel = up;
  return {
    /** a card from the computer; the one that replaces a refused panel is shown at once */
    add(card: PanelCard, blob: Blob) { if (card.fresh && !waiting.has(card.id)) return; const old = left.findIndex((h) => h.card.id === card.id); if (old >= 0) { URL.revokeObjectURL(left[old].url); left.splice(old, 1); } const h = { card, url: URL.createObjectURL(blob) }; waiting.delete(card.id); if (card.fresh) left.unshift(h); else left.push(h); if (from && top) { count.textContent = `${left.length} cases à regarder`; return; } paint(); },
    /** cards of a new meeting take the place of the earlier ones */
    clear() { for (const h of [...left, ...done]) URL.revokeObjectURL(h.url); left.length = done.length = 0; waiting.clear(); paint(); },
    open(onClose: () => void) { close = () => { deck.hidden = true; onClose(); }; deck.hidden = false; paint(); },
    get left() { return left.length; }, get shown() { return !deck.hidden; }, set film(on: boolean) { filmReady = on; film.textContent = on ? 'Voir la vidéo' : 'Fermer'; },
  };
}
