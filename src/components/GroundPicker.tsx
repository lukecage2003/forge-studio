import { useEffect, useRef, useState } from 'react';
import { useStore } from '../store';
import { groundOf } from '../engine/brand';
import { drawGround, GROUNDS, type GroundLook } from '../engine/ground';
import { loadFonts } from '../engine/render';
import { dropMyGround, setGroundLife, setMyGround } from '../lib/myGround';

function Thumb({ look }: { look: GroundLook }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const [ready, setReady] = useState(false);
  useEffect(() => { let on = true; void loadFonts().then(() => on && setReady(true)); return () => { on = false; }; }, []);
  useEffect(() => {
    const c = ref.current, x = c?.getContext('2d');
    if (!c || !x) return;
    drawGround(x, c.width, c.height, look, 0);
    // a panel's place, so that what stays visible is understood
    x.fillStyle = '#2a2a31'; x.strokeStyle = look.tint; x.lineWidth = 1.5;
    x.beginPath(); x.rect(c.width * 0.065, c.height * 0.19, c.width * 0.87, c.height * 0.5); x.fill(); x.stroke();
  }, [look.id, look.name, look.tint, ready]);
  return <canvas ref={ref} width={162} height={288} aria-hidden="true" />;
}

/** the set of the channel: the account's name, one of the drawings, its colour */
export function GroundPicker() {
  const p = useStore((s) => s.project), g = groundOf(p), on = p.background === 'chaine';
  return (
    <div className="ground-picker">
      <input className="input" value={p.brand?.name ?? ''} maxLength={24} placeholder="Ton nom sur les réseaux" aria-label="Ton nom sur les réseaux" onChange={(e) => setMyGround({ name: e.target.value })} />
      <div className="ground-list" role="radiogroup" aria-label="Décor derrière les cases">
        {GROUNDS.map((d) => (
          <button key={d.id} role="radio" aria-checked={on && g.id === d.id} className={on && g.id === d.id ? 'on' : ''} title={d.desc} onClick={() => setMyGround({ id: d.id })}>
            <Thumb look={{ ...g, id: d.id }} /><span>{d.label}</span>
          </button>
        ))}
      </div>
      <label className="color-row"><input type="color" value={g.tint} onChange={(e) => setMyGround({ tint: e.target.value })} aria-label="Couleur du décor" /><span>Couleur · {g.tint}</span></label>
      {on && <label className="check-row"><input type="checkbox" checked={!!p.brand?.follow} onChange={(e) => setGroundLife({ follow: e.target.checked })} />La lumière prend la couleur de la case</label>}
      {on && p.audio.some((a) => a.kind === 'music') && <label className="check-row"><input type="checkbox" checked={!!p.brand?.pulse} onChange={(e) => setGroundLife({ pulse: e.target.checked })} />Le décor bat avec les basses</label>}
      {on && <button className="link-btn" onClick={dropMyGround}>Enlever le décor</button>}
    </div>
  );
}
