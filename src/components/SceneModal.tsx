import { useMemo, useState } from 'react';
import { Clapperboard, X } from 'lucide-react';
import { getState, setUI, update, useStore } from '../store';
import { toast } from './Toast';
import { explain, parseScene, playScene, SCENE_VERSION } from '../engine/sceneScript';

const EXAMPLE = '« une planète géante » : silence, puis révèle lentement son immensité, en profondeur. La musique repart d’un coup.\n« elle le regarde » : serre sur le visage, fond doux.';

/** the staging written in French: what Forge understands shows while typing, nothing is guessed */
export function SceneModal() {
  const project = useStore((s) => s.project);
  const [text, setText] = useState(project.scene?.text ?? '');
  const scene = useMemo(() => parseScene(text), [text]);
  const close = () => setUI({ sceneOpen: false });
  const apply = async () => {
    const { project: x, done, missed } = playScene(getState().project, scene);
    if (!done.length) { toast(missed[0] ?? 'Rien à appliquer.', 'error'); return; }
    update(() => ({ ...x, scene: { v: SCENE_VERSION, text } }), 'scene');
    toast(`${done.length} moment${done.length > 1 ? 's mis' : ' mis'} en scène (Ctrl+Z pour revenir).`);
    missed.forEach((q) => toast(q, 'error'));
    close();
    // the music comes back on its strong moments: the track is laid again on them
    const { musicOnStory } = await import('../lib/musicStory'), before = getState().project;
    const laid = scene.moments.some((m) => m.music?.includes('drop')) ? await musicOnStory(before).catch(() => null) : null;
    if (laid && getState().project === before) update(() => laid.project, 'scene');
  };
  return (
    <div className="modal-back" onClick={close}>
      <div className="modal auto-modal" role="dialog" aria-label="Mise en scène écrite" onClick={(e) => e.stopPropagation()}>
        <div className="modal-head">
          <div className="modal-title"><span className="modal-ico"><Clapperboard size={18} /></span><div><h2>Mise en scène écrite</h2><p>Une ligne par moment : les mots de ta voix entre « », puis ce que tu veux voir et entendre.</p></div></div>
          <button className="icon-btn ghost" onClick={close} aria-label="Fermer"><X size={16} /></button>
        </div>
        <textarea className="input" rows={7} value={text} placeholder={EXAMPLE} aria-label="Ta mise en scène" onChange={(e) => setText(e.target.value)} />
        {!text.trim() ? <p className="muted">Mots compris : révèle, avance, recule, glisse, immense, visage, plan fixe, lentement, vite, profondeur, fond doux, silence, la musique monte, baisse ou repart, impact, coupe franche, titre « … », onde de choc, éclair, braises, brume, rayons, débris, halo.</p> : (
          <ul className="learned" aria-label="Ce que Forge a compris">
            {scene.moments.map((m, i) => <li key={i}>{m.at ? <b>« {m.at} »</b> : <b>Au même endroit</b>} : {explain(m) || 'rien de compris'}</li>)}
            {scene.unread.map((u, i) => <li key={'u' + i} className="muted">Pas compris : {u}</li>)}
          </ul>
        )}
        <div className="modal-foot">
          {!text.trim() ? <button className="btn ghost sm" onClick={() => setText(EXAMPLE)}>Voir un exemple</button> : <span className="muted">Tes cases et ta voix ne changent pas.</span>}
          <button className="btn primary" disabled={!scene.moments.length || !project.shots.length} onClick={() => void apply()}>Mettre en scène</button>
        </div>
      </div>
    </div>
  );
}
