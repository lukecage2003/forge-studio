import { pickFiles } from '../lib/util';
import { X, Crown, Wand2, ImagePlus, Layers } from 'lucide-react';
import { setUI, update, useStore } from '../store';
import { brandOf } from '../engine/brand';
import { ThumbnailStudio } from './ThumbnailStudio';
import { GroundPicker } from './GroundPicker';

export function ChannelModal() {
  const project = useStore((s) => s.project);
  const b = brandOf(project);
  const set = (patch: Partial<typeof b>) => update((p) => ({ ...p, brand: { ...p.brand, ...patch } }));
  const close = () => setUI({ channelOpen: false });
  const uploadLogo = () => pickFiles('image/*', false, ([f]) => {
    const r = new FileReader();
    r.onload = () => set({ logo: r.result as string });
    r.readAsDataURL(f);
  });
  return (
    <div className="modal-back" onMouseDown={(e) => e.target === e.currentTarget && close()}>
      <div className="modal channel-modal" role="dialog" aria-labelledby="ch-title">
        <div className="modal-head">
          <div className="modal-title">
            <span className="modal-ico"><Crown size={18} /></span>
            <div><h2 id="ch-title">Ma chaîne</h2><p>Ton nom, le décor de tes vidéos, tes miniatures, ton intro.</p></div>
          </div>
          <button className="icon-btn ghost" onClick={close} aria-label="Fermer"><X size={18} /></button>
        </div>

        <section className="set-section">
          <h3><Layers size={15} /> Décor derrière les cases</h3>
          <GroundPicker />
          <p className="hint">Clique sur un décor pour l’utiliser. Tes prochains projets le garderont ; pour l’enlever : Réglages du projet → Arrière-plan.</p>
        </section>

        <section className="set-section">
          <h3><Wand2 size={15} /> Miniature et couverture</h3>
          <ThumbnailStudio />
        </section>

        <section className="set-section">
          <div className="brand-row">
            {!!b.logo && <img src={b.logo} alt="Logo de la chaîne" className="brand-logo" />}
            <div className="brand-fields">
              <label className="color-row"><input type="color" value={b.bg} onChange={(e) => set({ bg: e.target.value })} /><span>Fond · {b.bg}</span></label>
              <label className="color-row"><input type="color" value={b.ink} onChange={(e) => set({ ink: e.target.value })} /><span>Titres · {b.ink}</span></label>
              <div className="row-btns gap">
                <button className="btn sm ghost" onClick={uploadLogo}><ImagePlus size={14} /> {b.logo ? 'Changer le logo' : 'Ajouter mon logo'}</button>
                {!!b.logo && <button className="link-btn" onClick={() => set({ logo: undefined })}>Retirer le logo</button>}
              </div>
            </div>
          </div>
          <label className="toggle"><input type="checkbox" checked={b.intro} disabled={!b.logo && !b.name} onChange={(e) => set({ intro: e.target.checked })} /><span className="switch" /><span>Intro (1,2 s) au début de chaque vidéo<small>Ton logo, ou ton nom si tu n’en as pas</small></span></label>
          <label className="toggle"><input type="checkbox" checked={b.outro} onChange={(e) => set({ outro: e.target.checked })} /><span className="switch" /><span>Écran de fin YouTube (10 s)<small>Uniquement en 16:9</small></span></label>
        </section>
      </div>
    </div>
  );
}
