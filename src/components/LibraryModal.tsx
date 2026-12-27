import { useEffect, useRef, useState } from 'react';
import { Music2, X, Play, Square, Trash2, Plus, Loader2, Wand2, Package, Sparkles } from 'lucide-react';
import { amend, getState, setUI, update, useStore } from '../store';
import { deleteTrack, listTracks, MOOD_FR, pickTrack, saveTrack, storyMood, storyText, withMusic, type Mood, type Track } from '../engine/library';
import { recentMusic } from '../lib/identity';
import { addTrack, isPack, packMusic, unpackMusic } from '../lib/musicPack';
import { download } from '../lib/util';
import { ensureMedia, mediaBlob } from '../engine/media';
import { videoDuration } from '../engine/timeline';
import { energyOf } from '../engine/energy';
import { planOf } from '../engine/compose';
import { fetchPcMusic, pcMusic, type PcMusic } from '../lib/pcApp';
import { enqueue } from '../production/orchestrator';
import { toast } from './Toast';

const fmt = (s: number) => `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, '0')}`;

/** the user's music, analysed once, mixed into the edit at the right level */
export function LibraryModal() {
  const [tracks, setTracks] = useState<Track[] | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [playing, setPlaying] = useState<string | null>(null);
  const audio = useRef<HTMLAudioElement | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const profile = useStore((s) => s.project.direction?.profile);
  const current = useStore((s) => s.project.audio.find((c) => c.kind === 'music')?.mediaId);
  const reload = () => listTracks().then(setTracks).catch(() => setTracks([]));
  /** the PC app's own music engine; null in a browser, where nothing of it is shown */
  const [maker, setMaker] = useState<PcMusic | null>(null);
  const [wanted, setWanted] = useState<Mood | 'histoire'>(() => storyMood(storyText(getState().project)) ?? 'tension');
  useEffect(() => {
    const again = () => void reload();
    again(); void pcMusic().then(setMaker);
    window.addEventListener('forge-library', again);
    return () => { audio.current?.pause(); window.removeEventListener('forge-library', again); };
  }, []);
  const close = () => { audio.current?.pause(); setUI({ libraryOpen: false }); };

  const add = async (files: File[]) => {
    for (const [i, f] of files.entries()) {
      setBusy(`Analyse ${i + 1}/${files.length} : ${f.name}`);
      try {
        if (isPack(f)) {
          const r = await unpackMusic(f);
          toast(`${r.added} musique${r.added > 1 ? 's' : ''} ajoutée${r.added > 1 ? 's' : ''}${r.known ? `, ${r.known} déjà là` : ''}.`);
        } else await addTrack(f);
      } catch (e) { toast(`${f.name} : ${(e as Error).message}`, 'error'); }
    }
    setBusy(null);
    void reload();
  };
  const make = async () => {
    try {
      if (!maker?.ready) {
        setBusy('Installation de la musique…');
        await fetchPcMusic(new AbortController().signal, (mb) => setBusy(`Installation de la musique : ${(mb / 1000).toFixed(1).replace('.', ',')} / ${(maker!.bytes / 1e9).toFixed(1).replace('.', ',')} Go`));
        setMaker(await pcMusic());
      }
      // another colour each time: the pieces of this mood already made are counted, removed ones may come back
      const pr = getState().project, len = videoDuration(pr), mood: Mood = wanted === 'histoire' ? storyMood(storyText(pr)) ?? 'tension' : wanted;
      const plan = wanted === 'histoire' ? planOf(energyOf(pr), mood) : [];
      if (wanted === 'histoire' && !plan.length) return toast('Monte d’abord la vidéo : la musique suit ses moments forts et ses moments calmes.', 'error');
      const n = (await listTracks()).filter((t) => t.tags.includes(`demandée : ${mood}`)).length;
      enqueue('music.make', { mood, n, seconds: len || 60, ...(plan.length ? { plan } : {}) }, { force: true });
      toast('Musique en cours de création : elle arrive dans cette liste.');
    } catch (e) { toast((e as Error).message, 'error'); }
    setBusy(null);
  };
  const listen = async (t: Track) => {
    audio.current?.pause();
    if (playing === t.id) { setPlaying(null); return; }
    const b = await mediaBlob(t.mediaId);
    if (!b) return toast('Fichier introuvable', 'error');
    audio.current = new Audio(URL.createObjectURL(b));
    audio.current.currentTime = Math.min(30, t.duration * 0.3);
    void audio.current.play();
    setPlaying(t.id);
  };
  const use = (t: Track) => {
    const len = videoDuration(getState().project);
    if (len <= 0) return toast('Monte d’abord la vidéo : la musique se cale sur sa durée.', 'error');
    update((p) => withMusic(p, t, len), 'music');
    // joined on the right notes, hits in tune, lowered where it covers a sentence
    void ensureMedia(t.mediaId, 'audio').then(async () => { const { soundFinish } = await import('../lib/soundFinish'), was = getState().project, r = (await soundFinish(was)).project; amend((x) => (x.id === was.id && x.audio === was.audio ? { ...x, audio: r.audio, musicCurve: r.musicCurve, autoSfx: r.autoSfx, mix: x.mix && { ...x.mix, room: r.mix?.room } } : x)); }).catch(() => {});
    toast(`« ${t.name} » mixée : niveau calé sur sa mesure (${t.lufs.toFixed(1)} LUFS), baissée sous la voix, ${t.duration < len ? 'bouclée sur les mesures, ' : ''}fondu final.`);
  };
  const rename = (t: Track, name: string) => { if (name.trim() && name.trim() !== t.name) void saveTrack({ ...t, name: name.trim() }).then(reload); };
  const setMood = (t: Track, mood: Mood) => { void saveTrack({ ...t, mood }).then(reload); };

  return (
    <div className="modal-back" onMouseDown={(e) => e.target === e.currentTarget && close()}>
      <div className="modal library-modal" role="dialog" aria-labelledby="lib-title">
        <div className="modal-head">
          <div className="modal-title">
            <span className="modal-ico"><Music2 size={18} /></span>
            <div><h2 id="lib-title">Bibliothèque musicale</h2><p>Tes musiques, gardées d’un projet à l’autre. Volume, tempo et ambiance mesurés à l’ajout.</p></div>
          </div>
          <button className="icon-btn ghost" onClick={close} aria-label="Fermer"><X size={18} /></button>
        </div>
        <input ref={input} type="file" aria-label="Musiques à ajouter" accept="audio/*,video/*,.forgemusic" multiple hidden onChange={(e) => { void add([...(e.target.files ?? [])]); e.target.value = ''; }} />
        <div className="row-btns gap">
          <button className="btn sm primary" onClick={() => input.current?.click()} disabled={!!busy}><Plus size={14} /> Ajouter des musiques</button>
          <button className="btn sm" disabled={!tracks?.length || !!busy} onClick={() => { const pr = getState().project; const t = pickTrack(tracks!, profile, videoDuration(pr), storyMood(storyText(pr)), recentMusic(pr)); if (t) use(t); }}><Wand2 size={14} /> Choisir pour ce montage</button>
          <button className="btn sm ghost" disabled={!tracks?.length || !!busy} title="Un seul fichier avec toutes tes musiques, à garder ou à ajouter sur un autre ordinateur" onClick={() => { setBusy('Préparation du pack…'); void packMusic().then((b) => download(b, 'mes-musiques.forgemusic')).catch((e) => toast((e as Error).message, 'error')).finally(() => setBusy(null)); }}><Package size={14} /> Sauver le pack</button>
          {busy && <span className="muted"><Loader2 size={13} className="spin" /> {busy}</span>}
        </div>
        {maker && (
          <div className="row-btns gap">
            <select className="input sm" style={{ width: 'auto' }} aria-label="Ambiance de la musique à créer" value={wanted} onChange={(e) => setWanted(e.target.value as Mood | 'histoire')}><option value="histoire">Selon mon histoire</option>{(Object.keys(MOOD_FR) as Mood[]).map((m) => <option key={m} value={m}>{MOOD_FR[m]}</option>)}</select>
            <button className="btn sm" disabled={!!busy || !!maker.error} title="Une musique nouvelle, sans paroles, faite sur ton PC : elle n’est dans aucun catalogue" onClick={() => void make()}><Sparkles size={14} /> {maker.ready ? 'Créer une musique' : `Installer (${(maker.bytes / 1e9).toFixed(1).replace('.', ',')} Go) et créer une musique`}</button>
            {maker.error && <span className="muted">{maker.error}</span>}
          </div>
        )}
        {!tracks ? <p className="muted">Chargement…</p> : !tracks.length ? <p className="muted">Aucune musique : ajoute tes fichiers (MP3, WAV, M4A, OGG), une vidéo dont tu veux le son, ou un pack .forgemusic. Utilise des musiques dont tu as les droits (bibliothèque de la plateforme, libres de droits).</p> : (
          <table className="ai-table">
            <thead><tr><th></th><th>Titre</th><th>Ambiance</th><th>Tempo</th><th>Volume</th><th>Durée</th><th></th></tr></thead>
            <tbody>
              {tracks.map((t) => (
                <tr key={t.id} className={current === t.mediaId ? 'on' : ''}>
                  <td><button className="icon-btn sm ghost" onClick={() => void listen(t)} aria-label="Écouter">{playing === t.id ? <Square size={13} /> : <Play size={13} />}</button></td>
                  <td><input className="input sm" aria-label="Titre" defaultValue={t.name} key={t.name} onBlur={(e) => rename(t, e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur(); }} />{current === t.mediaId && <small>dans ce montage</small>}</td>
                  <td><select className="input sm" value={t.mood} onChange={(e) => setMood(t, e.target.value as Mood)}>{(Object.keys(MOOD_FR) as Mood[]).map((m) => <option key={m} value={m}>{MOOD_FR[m]}</option>)}</select></td>
                  <td>{t.bpm ? `${t.bpm} BPM` : '—'}</td>
                  <td>{t.lufs.toFixed(1)} LUFS</td>
                  <td>{fmt(t.duration)}</td>
                  <td className="row-btns"><button className="btn sm" onClick={() => use(t)}>Utiliser</button><button className="icon-btn sm ghost danger" onClick={() => { void deleteTrack(t.id).then(reload); }} aria-label="Retirer"><Trash2 size={13} /></button></td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}
