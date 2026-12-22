import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Check, ChevronLeft, ChevronRight } from 'lucide-react';
import { closeMenu, useMenu, type MenuEntry, type MenuItem, type OpenMenu } from '../lib/menu';

export function ContextMenu() {
  const m = useMenu();
  return m ? <Menu key={`${m.x},${m.y},${m.title ?? ''}`} m={m} /> : null;
}

function Menu({ m }: { m: OpenMenu }) {
  const ref = useRef<HTMLDivElement>(null);
  const back = useRef<HTMLElement | null>(null);
  const [sub, setSub] = useState<MenuEntry | null>(null);
  const [pos, setPos] = useState({ x: m.x, y: m.y });
  const items: MenuItem[] = sub?.items ?? m.items;

  // always whole on screen
  useLayoutEffect(() => {
    const r = ref.current!.getBoundingClientRect();
    setPos({ x: Math.max(8, Math.min(m.x, innerWidth - r.width - 8)), y: Math.max(8, Math.min(m.y, innerHeight - r.height - 8)) });
  }, [m, sub]);
  const list = () => [...(ref.current?.querySelectorAll<HTMLButtonElement>('button:not(:disabled)') ?? [])];
  useEffect(() => { back.current = document.activeElement as HTMLElement | null; }, []);
  useEffect(() => { ref.current?.focus(); }, [sub]);
  useEffect(() => {
    const away = (e: Event) => { const t = e.target as Node; if (!ref.current?.contains(t) && !m.anchor?.contains(t)) closeMenu(); };
    const gone = () => closeMenu();
    // before the app's own shortcuts: Suppr or Espace must not act on the montage while a menu is open
    const key = (e: KeyboardEvent) => {
      e.stopPropagation();
      const l = list(), i = l.indexOf(document.activeElement as HTMLButtonElement);
      if (e.key === 'Escape' || e.key === 'Tab') { e.preventDefault(); closeMenu(); back.current?.focus?.(); }
      else if (e.key === 'ArrowDown') { e.preventDefault(); l[(i + 1) % l.length]?.focus(); }
      else if (e.key === 'ArrowUp') { e.preventDefault(); l[i <= 0 ? l.length - 1 : i - 1]?.focus(); }
      else if (e.key === 'ArrowLeft') { e.preventDefault(); setSub(null); }
      else if (e.key === 'ArrowRight') { e.preventDefault(); if (l[i]?.getAttribute('aria-haspopup')) l[i].click(); }
    };
    window.addEventListener('pointerdown', away, true); window.addEventListener('wheel', away, true);
    window.addEventListener('resize', gone); window.addEventListener('blur', gone); window.addEventListener('keydown', key, true);
    return () => {
      window.removeEventListener('pointerdown', away, true); window.removeEventListener('wheel', away, true);
      window.removeEventListener('resize', gone); window.removeEventListener('blur', gone); window.removeEventListener('keydown', key, true);
    };
  }, [m]);

  return (
    <div className="ctx-menu" role="menu" aria-label={sub?.label ?? m.title ?? 'Actions'} tabIndex={-1} ref={ref} style={{ left: pos.x, top: pos.y }} onContextMenu={(e) => e.preventDefault()}>
      {sub ? <button role="menuitem" className="ctx-back" onClick={() => setSub(null)}><ChevronLeft size={14} />{sub.label}</button> : m.title && <div className="ctx-title">{m.title}</div>}
      {items.map((it, i) => it === '-' ? <hr key={i} /> : (
        <button key={i} role={it.checked === undefined ? 'menuitem' : 'menuitemradio'} aria-checked={it.checked} aria-haspopup={it.items ? 'menu' : undefined}
          className={it.danger ? 'danger' : ''} disabled={it.disabled} title={it.title}
          onClick={() => { if (it.items) { setSub(it); return; } closeMenu(); it.run?.(); }}>
          <span className="ctx-check">{it.checked && <Check size={13} />}</span>
          <span className="ctx-label">{it.label}</span>
          {it.keys && <kbd>{it.keys}</kbd>}
          {it.items && <ChevronRight size={14} />}
        </button>
      ))}
    </div>
  );
}
