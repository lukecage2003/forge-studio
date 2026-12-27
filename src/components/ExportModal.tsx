import { useEffect, useMemo, useRef, useState } from 'react';
import { Download, X, Captions, ImageDown, Loader2, CheckCircle2, ListOrdered } from 'lucide-react';
import { FORMATS } from '../types';
import { getState, setUI, useStore } from '../store';
import { download, encoderSupport, exportSrt, youtubeChapters, type CodecPref } from '../engine/export';
import { toast } from './Toast';
import { checkProject } from '../engine/qc';
import { DISGUISES } from '../engine/disguise';
import { setDisguise } from '../lib/disguise';
import { TRAIT_FR } from '../engine/identity';
import { makeDifferent, tooClose } from '../lib/identity';
import { update } from '../store';
import { AlertTriangle, XCircle, CheckCheck } from 'lucide-react';
import { createRenderer, loadFonts } from '../engine/render';
import { videoDuration } from '../engine/timeline';
import { pause } from '../engine/transport';
import { fmtShort } from '../lib/util';
import { exported, exportSize, partOpts, videoBitrate, type SyncCheck } from '../engine/export';
import type { MixInfo } from '../engine/audio';
import { FileCheck2, Clapperboard, Share2 } from 'lucide-react';
import type { FileReport } from '../engine/delivery';
import { timesText, type ExportTimes } from '../engine/exportTimes';
import { mayNotify, roomLeft, timeLeft } from '../production/onDuty';

/** the computer's own sharing window (phone by Bluetooth or proximity, messages…), when the browser offers it */
const asFile = (b: Blob, name: string) => new File([b], `${name}.mp4`, { type: 'video/mp4' });
const canShare = (b: Blob, name: string) => { try { return !!navigator.canShare?.({ files: [asFile(b, name)] }); } catch { return false; } };
async function share(b: Blob, name: string) {
  try { await navigator.share({ files: [asFile(b, name)], title: name }); }
  catch (e) { if ((e as Error).name !== 'AbortError') toast('Partage impossible ici : télécharge le fichier.', 'error'); }
}
/** what the finished file shows once read back: nothing to say when all is well, else what and where */
function FileVerdict({ r, format }: { r: FileReport; format: string }) {
  const [list, setList] = useState<string[] | null>(null);
  useEffect(() => {
    void import('../engine/delivery').then((D) => {
      const pf = { ...D.PLATFORMS.tiktok, w: r.width, h: r.height, maxSec: 1e9 };
      setList(D.checkDelivery(r, format === '9:16' ? { ...pf, maxSec: D.PLATFORMS.tiktok.maxSec } : { ...pf, label: 'Le réseau' }).filter((x) => x.level !== 'ok').map((x) => x.text));
    });
  }, [r, format]);
  if (!list) return null;
  return list.length ? <div className="error-box">{list.map((x) => <p key={x}>{x}</p>)}</div>
    : <p className="muted">Fichier relu : ni noir, ni image figée, ni saturation{r.picture ? `, image fidèle au montage (${Math.round(r.picture.like * 100)} %)` : ''}.</p>;
}

/** the finished video listened to again: a word swallowed by a cut, the music or a sound effect is named, with where it is */
function WordsVerdict({ file }: { file: Blob }) {
  const [r, setR] = useState<{ lost: { t: number; word: string; why: string }[]; words: number } | null>(null);
  useEffect(() => {
    let on = true;
    void import('../lib/relisten').then((L) => L.relisten(getState().project, file)).then((x) => { if (on) setR(x); }).catch(() => undefined);
    return () => { on = false; };
  }, [file]);
  if (!r) return null;
  return r.lost.length ? (
    <div className="error-box">
      <p>{r.lost.length > 1 ? `${r.lost.length} mots ne s’entendent plus bien` : 'Un mot ne s’entend plus bien'} dans la vidéo finie :</p>
      {r.lost.slice(0, 8).map((x) => <p key={x.t}><button className="link-btn" onClick={() => setUI({ playhead: Math.max(0, x.t - 1), exportOpen: false })}>{fmtShort(x.t)}</button> « {x.word} » : {x.why === 'coupé' ? 'la prise s’arrête avant la fin du mot' : 'couvert par un autre son, ou coupé'}</p>)}
    </div>
  ) : <p className="muted">Vidéo réécoutée : les {r.words} mots s’entendent.</p>;
}

export function ExportModal() {
  const project = useStore((s) => s.project);
  const [quality, setQuality] = useState<'publish' | 'high' | 'max'>('high');
  const [fps, setFps] = useState(30);
  const [scale, setScale] = useState<1 | 2>(1);
  const [codec, setCodec] = useState<CodecPref>('avc');
  const [support, setSupport] = useState<Record<CodecPref, { ok: boolean; hardware: boolean }> | null>(null);
  const [burn, setBurn] = useState(true);
  const [pubs, setPubs] = useState<('tiktok' | 'shorts' | 'reels')[]>(['tiktok', 'shorts', 'reels']);
  const [sync, setSync] = useState<SyncCheck | null>(null);
  const [enc, setEnc] = useState<{ codec: string; mbps: number; hardware: boolean; audio: string | null } | null>(null);
  const [mixInfo, setMixInfo] = useState<MixInfo | null>(null);
  const [side, setSide] = useState<string | null>(null);
  const mix = project.mix ?? { voiceClean: true, target: -14 };
  const setMix = (m: Partial<typeof mix>) => update((x) => ({ ...x, mix: { ...mix, ...m } }));
  const size = exportSize(project.format, scale);
  useEffect(() => { let on = true; void encoderSupport(size.W, size.H, fps).then((r) => on && setSupport(r)); return () => { on = false; }; }, [size.W, size.H, fps]);
  const [prog, setProg] = useState<{ p: number; label: string; left?: string } | null>(null);
  const [result, setResult] = useState<{ url: string; size: number; blob: Blob; report?: FileReport | null; times?: ExportTimes } | null>(null);
  const [err, setErr] = useState('');
  // the same export, stopped earlier: how much of it is already drawn
  const [had, setHad] = useState<number | null>(null);
  const idle = !prog;
  useEffect(() => {
    if (!idle) return;
    let on = true;
    void import('../engine/exportParts').then(async (m) => m.resumable(await m.exportKey(exported(project, burn), partOpts({ quality, fps, scale, codec, burnSubtitles: burn })))).then((x) => on && setHad(x)).catch(() => on && setHad(null));
    return () => { on = false; };
  }, [idle, project, quality, fps, scale, codec, burn]);
  const abort = useRef<AbortController | null>(null);
  // room for the film twice (its parts, then the file), the mixed sound of a long one (engine/longMix), and a little air
  const [short, setShort] = useState(0);
  const need = (videoBitrate(size.W, size.H, fps, quality) / 8) * videoDuration(project) * 2 + (videoDuration(project) > 600 ? 0.384 * videoDuration(project) : 0) + 60;
  useEffect(() => { let on = true; if (idle) void roomLeft().then((b) => on && setShort(b != null && b / 1e6 < need ? Math.max(1, Math.round(b / 1e6)) : 0)); return () => { on = false; }; }, [idle, need]);
  const f = FORMATS[project.format];
  const dur = videoDuration(project);
  const busy = !!prog && !result;
  const fileBase = (project.name || 'forge').replace(/[^\w\- ]+/g, '').trim() || 'forge';

  const taskId = useRef<string | null>(null);
  const close = () => {
    // the render is a task: it goes on in the background, the file waits in the task queue
    if (busy) toast('Le rendu continue dans la file de tâches : tu pourras télécharger le fichier depuis là');
    if (result) URL.revokeObjectURL(result.url);
    setUI({ exportOpen: false });
  };

  const run = async () => {
    pause();
    if (dur > 20) mayNotify();
    setErr('');
    setResult(null);
    setProg({ p: 0, label: 'Dans la file de tâches…' });
    // the render runs as a production task: pause, cancel, priority, and the interface stays usable
    const { renderVideo, renderHooks } = await import('../production/kinds');
    const t = await renderVideo({ name: `${fileBase}-${getState().project.format.replace(':', 'x')}.mp4`, quality, fps, scale, burn, codec });
    taskId.current = t.id;
    renderHooks.set(t.id, { onCheck: setSync, onEncoder: setEnc, onMix: setMixInfo });
    await follow(t.id);
  };
  const follow = async (id: string) => {
    const { renders, renderHooks } = await import('../production/kinds');
    const { queue } = await import('../production/orchestrator');
    taskId.current = id;
    const look = () => {
      const x = queue.get(id);
      if (!x) return;
      if (x.state === 'running' || x.state === 'paused') setProg({ p: x.progress, label: x.state === 'paused' ? 'En pause' : (x.note ?? 'Rendu…'), left: timeLeft(x) });
      if (x.state === 'done') {
        off(); renderHooks.delete(id);
        const blob = renders.get(id), made = x.result as { report?: FileReport; times?: ExportTimes } | undefined;
        if (blob) setResult({ url: URL.createObjectURL(blob), size: blob.size, blob, report: made?.report, times: made?.times });
        setProg({ p: 1, label: `Rendu en ${((x.ms ?? 0) / 1000).toFixed(1)} s` });
      }
      if (x.state === 'failed' || x.state === 'cancelled') {
        off(); renderHooks.delete(id);
        setProg(null);
        if (x.state === 'failed') setErr(x.error?.message ?? 'Échec du rendu');
      }
    };
    const off = queue.subscribe(look);
    look();
  };
  // opened again: the render under way (relaunched by the queue after a closed tab, for instance) is shown here,
  // and an export stopped before its end brings its own settings back
  useEffect(() => {
    void (async () => {
      const { queue } = await import('../production/orchestrator');
      const p = getState().project, t = queue.active(p.id).find((x) => x.kind === 'render');
      const o = t ? (t.params as { quality: typeof quality; fps: number; scale: 1 | 2; burn: boolean; codec?: CodecPref }) : await (await import('../engine/exportParts')).unfinished((s) => exported(p, s.burn));
      if (taskId.current || !o) return;
      setQuality(o.quality as typeof quality); setFps(o.fps); setScale(o.scale as 1 | 2); setBurn(o.burn); setCodec((o.codec as CodecPref | undefined) ?? 'avc');
      if (t) { setProg({ p: t.progress, label: t.note ?? 'Dans la file de tâches…' }); await follow(t.id); }
    })().catch(() => {});
  }, []);
  const kit = async () => {
    const { deliver } = await import('../production/kinds');
    await deliver({ name: `${fileBase}-9x16.mp4`, quality, fps, burn, platforms: pubs });
    toast('Rendu et kit de publication ajoutés à la file de tâches');
    setUI({ exportOpen: false, tasksOpen: true });
  };
  const cancel = async () => {
    const { queue } = await import('../production/orchestrator');
    if (taskId.current) queue.cancel(taskId.current);
    abort.current?.abort();
  };

  const thumb = async () => {
    await loadFonts();
    const { w, h } = f;
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    createRenderer(w, h).draw(c.getContext('2d')!, getState().project, getState().ui.playhead);
    c.toBlob((b) => b && download(b, `${fileBase}-miniature.png`), 'image/png');
  };

  return (
    <div className="modal-back" onMouseDown={(e) => e.target === e.currentTarget && close()}>
      <div className="modal export-modal" role="dialog" aria-labelledby="exp-title">
        <div className="modal-head">
          <div className="modal-title">
            <span className="modal-ico"><Download size={18} /></span>
            <div>
              <h2 id="exp-title">Exporter</h2>
              <p>{f.label} · {size.W}×{size.H} · {fmtShort(dur)} · {f.hint}</p>
            </div>
          </div>
          <button className="icon-btn ghost" onClick={close} aria-label="Fermer"><X size={18} /></button>
        </div>

        {!result && !prog && <QualityCheck />}

        {!result && (
          <>
            <div className="field">
              <label>Qualité</label>
              <div className="seg full">
                <button className={quality === 'publish' ? 'on' : ''} onClick={() => setQuality('publish')} disabled={busy}>Publication · {videoBitrate(size.W, size.H, fps, 'publish')} Mb/s, fichier léger</button>
                <button className={quality === 'high' ? 'on' : ''} onClick={() => setQuality('high')} disabled={busy}>Haute · {videoBitrate(size.W, size.H, fps, 'high')} Mb/s</button>
                <button className={quality === 'max' ? 'on' : ''} onClick={() => setQuality('max')} disabled={busy}>Maximale · {videoBitrate(size.W, size.H, fps, 'max')} Mb/s, sans perte visible</button>
              </div>
            </div>
            <div className="field">
              <label>Définition</label>
              <div className="seg full">
                <button className={scale === 1 ? 'on' : ''} onClick={() => setScale(1)} disabled={busy}>1080p · recommandé</button>
                <button className={scale === 2 ? 'on' : ''} onClick={() => setScale(2)} disabled={busy}>4K · rendu 4 fois plus long</button>
              </div>
            </div>
            <div className="field">
              <label>Volume</label>
              <div className="seg full">
                <button className={mix.target === -14 ? 'on' : ''} onClick={() => setMix({ target: -14 })} disabled={busy} title="Niveau de YouTube, TikTok et Instagram">−14 LUFS · réseaux</button>
                <button className={mix.target === -16 ? 'on' : ''} onClick={() => setMix({ target: -16 })} disabled={busy}>−16 LUFS · plus doux</button>
                <button className={mix.target == null ? 'on' : ''} onClick={() => setMix({ target: null })} disabled={busy}>Tel quel</button>
              </div>
            </div>
            <div className="field">
              <label>Réduction du bruit de la voix</label>
              <div className="seg full">
                {([['auto', 'Auto · selon la prise'], ['light', 'Légère'], ['strong', 'Forte'], ['off', 'Aucune']] as const).map(([v, l]) => (
                  <button key={v} className={(mix.denoise ?? 'auto') === v ? 'on' : ''} onClick={() => setMix({ denoise: v })} disabled={busy}>{l}</button>
                ))}
              </div>
            </div>
            <div className="field">
              <label>Voix</label>
              <div className="seg full">
                {([['radio', 'Radio · pro'], ['natural', 'Naturelle'], ['off', 'Brute']] as const).map(([v, l]) => (
                  <button key={v} className={(mix.voice ?? (mix.voiceClean === false ? 'off' : 'radio')) === v ? 'on' : ''} onClick={() => setMix({ voice: v, voiceClean: v !== 'off' })} disabled={busy}>{l}</button>
                ))}
              </div>
              {(mix.voice ?? 'radio') === 'radio' && (
                <div className="seg full" role="radiogroup" aria-label="Micro">
                  {([['studio', 'Micro de studio'], ['lav', 'Micro-cravate (DJI Mic…)']] as const).map(([v, l]) => (
                    <button key={v} role="radio" aria-checked={(mix.mic ?? 'studio') === v} className={(mix.mic ?? 'studio') === v ? 'on' : ''} onClick={() => setMix({ mic: v })} disabled={busy}>{l}</button>
                  ))}
                </div>
              )}
              {(mix.voice ?? 'radio') === 'radio' && (
                <label className="toggle">
                  <input type="checkbox" checked={!!mix.rich} onChange={(e) => setMix({ rich: e.target.checked })} disabled={busy} />
                  <span className="switch" /><span>Voix d’antenne<small>Timbre réglé sur ta voix, silence net entre les phrases (clics et souffles retirés), voix plus chaude et plus dense</small></span>
                </label>
              )}
              <p className="help">Radio : graves parasites coupés, voix plus présente, « s » adoucis, phrases fortes et faibles égalisées, compression. Musique et bruitages baissent quand tu parles, dans tous les cas.</p>
            </div>
            <div className="field">
              <label>Masquer ma voix (anonymat)</label>
              <div className="seg full" role="radiogroup" aria-label="Anonymat de la voix">
                {([undefined, 'naturelle', 'masquee', 'grave'] as const).map((v) => (
                  <button key={v ?? 'non'} role="radio" aria-checked={mix.disguise === v} className={mix.disguise === v ? 'on' : ''} title={v ? DISGUISES[v].desc : 'Ta voix telle que tu l’as enregistrée'} onClick={() => setDisguise(v)} disabled={busy}>{v ? DISGUISES[v].label : 'Ma voix'}</button>
                ))}
              </div>
              {mix.disguise && <p className="help">Ta prise d’origine reste intacte. Un proche peut encore reconnaître ta façon de parler, et le fichier du projet contient toujours ta vraie voix : ne le partage pas.</p>}
            </div>
            {project.subtitles.length > 0 && (
              <label className="toggle">
                <input type="checkbox" checked={burn} onChange={(e) => setBurn(e.target.checked)} disabled={busy} />
                <span className="switch" /><span>Sous-titres incrustés dans l’image<small>Sinon, livre-les à part (.srt ou .ass ci-dessous) et ajoute-les sur la plateforme</small></span>
              </label>
            )}
            <div className="field">
              <label>Images par seconde</label>
              <div className="seg full">
                {[24, 30, 60].map((v) => (
                  <button key={v} className={fps === v ? 'on' : ''} onClick={() => setFps(v)} disabled={busy}>{v} i/s</button>
                ))}
              </div>
              {fps === 60 && <p className="muted">60 i/s : mouvements de caméra plus fluides (YouTube et TikTok le gardent), rendu deux fois plus long.</p>}
            </div>
            <div className="field">
              <label>Codec vidéo</label>
              <div className="seg full">
                {([['avc', 'H.264'], ['hevc', 'H.265'], ['av1', 'AV1']] as const).map(([v, l]) => (
                  <button key={v} className={codec === v ? 'on' : ''} onClick={() => setCodec(v)} disabled={busy || (!!support && !support[v].ok)} title={support && !support[v].ok ? 'Pas d’encodeur sur cet ordinateur' : undefined}>
                    {l}{support?.[v].hardware ? ' · carte graphique' : ''}
                  </button>
                ))}
              </div>
              <p className="muted">{codec === 'avc' ? 'H.264 : se lit partout (conseillé pour TikTok et Reels).' : codec === 'hevc' ? 'H.265 : même image, fichier plus léger ; accepté par YouTube et TikTok.' : 'AV1 : le plus efficace, accepté par YouTube ; encodage lent sans carte graphique récente.'}</p>
            </div>
          </>
        )}

        {project.format === '9:16' && !busy && (
          <div className="field pub-field">
            <label>Publications</label>
            <div className="pub-row">
              {(['tiktok', 'shorts', 'reels'] as const).map((id) => (
                <label key={id} className="pub-check"><input type="checkbox" checked={pubs.includes(id)} onChange={(e) => setPubs((x) => (e.target.checked ? [...x, id] : x.filter((y) => y !== id)))} /> {({ tiktok: 'TikTok', shorts: 'Shorts', reels: 'Reels' })[id]}</label>
              ))}
              <button className="btn sm" disabled={!pubs.length || !project.shots.length} onClick={() => void kit()}>Préparer le kit de publication</button>
            </div>
            <p className="help">Un seul rendu pour les trois (même format 1080×1920), puis un dossier par vidéo : le MP4, la couverture, les sous-titres, le texte proposé pour chaque plateforme et le contrôle technique du fichier. Rien n’est publié automatiquement.</p>
          </div>
        )}

        {prog && (
          <div className="progress-wrap">
            <div className="progress"><div style={{ width: `${prog.p * 100}%` }} /></div>
            <div className="progress-label">
              {result ? <CheckCircle2 size={15} className="ok" /> : <Loader2 size={15} className="spin" />}
              <span>{prog.label}</span>
              <span className="muted">{Math.round(prog.p * 100)} %{prog.left && !result ? ` · ${prog.left}` : ''}</span>
            </div>
          </div>
        )}
        {had != null && !prog && <p className="help" role="status"><b>Export interrompu : {Math.max(1, Math.floor(had * 100))} % des images sont déjà prêtes.</b> Relance-le avec les mêmes réglages, il reprend à cet endroit. Si tu changes le montage ou un réglage, il repart du début.</p>}
        {short > 0 && !prog && <p className="help" role="status"><b>Il reste peu de place sur ce disque</b> ({short} Mo) : libère-en avant d’exporter, sinon l’export ne pourra pas reprendre s’il est coupé.</p>}
        {err && <p className="error-box">{err}</p>}

        {result && (
          <div className="result">
            <video src={result.url} controls playsInline className={`result-video r${project.format.replace(':', '-')}`} />
            <p className="muted">MP4 · {(result.size / 1048576).toFixed(1)} Mo — prêt pour TikTok, Shorts et YouTube.</p>
            {enc && <p className="muted">Encodage : {enc.codec.toUpperCase()} {enc.mbps} Mb/s{enc.hardware ? ' · carte graphique' : ' · processeur'} · son {enc.audio === 'aac' ? 'AAC 256 kb/s' : enc.audio === 'opus' ? 'Opus 256 kb/s' : 'aucun'}</p>}
            {sync && (
              <p className={sync.ok ? 'muted' : 'error-box'}>
                {sync.ok ? 'Son et image synchronisés' : 'Attention : son et image désynchronisés'} · image {sync.video.toFixed(2)} s{sync.audio != null ? ` · son ${sync.audio.toFixed(2)} s · décalage au départ ${(sync.startGap * 1000).toFixed(0)} ms` : ' · pas de son'}
              </p>
            )}
            {result.times && <p className="muted">Temps : {timesText(result.times)}</p>}
            {result.report && <FileVerdict r={result.report} format={project.format} />}
            <WordsVerdict file={result.blob} />
            {mixInfo && Number.isFinite(mixInfo.after) && (
              <p className="muted">Volume : {mixInfo.after.toFixed(1)} LUFS{mixInfo.target != null && Number.isFinite(mixInfo.before) ? ` (était ${mixInfo.before.toFixed(1)})` : ''} · crête {mixInfo.peakDb.toFixed(1)} dBFS</p>
            )}
          </div>
        )}

        <footer className="modal-foot">
          <div className="foot-extra">
            <button className="btn sm ghost" onClick={() => download(new Blob([exportSrt(project)], { type: 'text/plain' }), `${fileBase}.srt`)}
              disabled={!project.shots.some((s) => s.caption.text.trim())} title="Fichier de sous-titres pour YouTube">
              <Captions size={15} /> Sous-titres .srt
            </button>
            <button className="btn sm ghost" title="Chapitres pour la description YouTube (couvertures, schémas, cartons)"
              onClick={async () => {
                const ch = youtubeChapters(getState().project);
                if (!ch) { toast('Il faut au moins 3 chapitres espacés de 10 s (couvertures, schémas ou cartons titres).', 'error'); return; }
                try { await navigator.clipboard.writeText(ch); toast('Chapitres copiés : colle-les dans la description YouTube'); }
                catch { download(new Blob([ch], { type: 'text/plain' }), `${fileBase}-chapitres.txt`); }
              }}>
              <ListOrdered size={15} /> Chapitres YouTube
            </button>
            <button className="btn sm ghost" disabled={!project.subtitles.length} title="Sous-titres animés mot à mot (karaoké), mots-clés en couleur : DaVinci, VLC, FFmpeg"
              onClick={async () => {
                const [{ exportAss }, { keywordsOf, keyToken }] = await Promise.all([import('../engine/export'), import('../engine/scriptIntel')]);
                const pr = getState().project;
                const keys = pr.subtitleStyle.keywords === false ? undefined : keywordsOf(pr.subtitles.map((x) => x.text), pr.shots.flatMap((x) => x.chars ?? []));
                download(new Blob([exportAss(pr, keys, keyToken)], { type: 'text/plain' }), `${fileBase}.ass`);
              }}>
              <Captions size={15} /> Sous-titres .ass
            </button>
            <button className="btn sm ghost" disabled={!!side || busy} title="Rythme, effets, volume mesuré, sous-titres, zones sûres : une page à garder"
              onClick={async () => {
                setSide('Mesure du volume…');
                try {
                  const pr = getState().project;
                  const [{ buildReport, reportHtml }, { masterMix }] = await Promise.all([import('../engine/report'), import('../engine/audio')]);
                  const { ensureMedia } = await import('../engine/media');
                  await Promise.all(pr.audio.map((a) => ensureMedia(a.mediaId, 'audio')));
                  const hasSound = pr.audio.length > 0 || !!pr.aroll;
                  const info = hasSound ? (await masterMix(pr, Math.max(0.5, videoDuration(pr)))).info : null;
                  const r = buildReport(pr, info);
                  download(new Blob([reportHtml(r)], { type: 'text/html' }), `${fileBase}-controle-qualite.html`);
                  toast(`Rapport qualité : ${r.score} / 100`);
                } catch (e) { toast('Rapport impossible : ' + (e as Error).message, 'error'); }
                setSide(null);
              }}>
              {side?.startsWith('Mesure') ? <Loader2 size={15} className="spin" /> : <FileCheck2 size={15} />} Rapport qualité
            </button>
            <button className="btn sm ghost" disabled={!!side || busy || !project.shots.length} title="Timeline OpenTimelineIO + médias, à ouvrir dans DaVinci Resolve"
              onClick={async () => {
                setSide('Préparation…');
                try {
                  const pr = getState().project;
                  const { exportOtioBundle } = await import('../engine/otio');
                  download(await exportOtioBundle(pr, exportSrt(pr)), `${fileBase}-davinci.zip`);
                  toast('Montage exporté : ouvre timeline.otio dans DaVinci Resolve');
                } catch (e) { toast('Export impossible : ' + (e as Error).message, 'error'); }
                setSide(null);
              }}>
              {side?.startsWith('Prép') ? <Loader2 size={15} className="spin" /> : <Clapperboard size={15} />} DaVinci (.otio)
            </button>
            <button className="btn sm ghost" onClick={thumb} title="Image de l’instant affiché, en pleine définition">
              <ImageDown size={15} /> Miniature .png
            </button>
          </div>
          {result && canShare(result.blob, fileBase) && <button className="btn lg" onClick={() => void share(result.blob, fileBase)}><Share2 size={17} /> Partager</button>}
          {result ? (
            <button className="btn primary lg" onClick={() => download(result.blob, `${fileBase}-${project.format.replace(':', 'x')}.mp4`)}>
              <Download size={17} /> Télécharger le MP4
            </button>
          ) : busy ? (
            <button className="btn lg" onClick={() => void cancel()}>Annuler</button>
          ) : (
            <button className="btn primary lg" onClick={run} disabled={!project.shots.length}>
              <Download size={17} /> Exporter en MP4
            </button>
          )}
        </footer>
      </div>
    </div>
  );
}

function QualityCheck() {
  const project = useStore((s) => s.project);
  const issues = checkProject(project);
  const near = useMemo(() => tooClose(project), [project]);
  if (near) issues.push({
    level: 'warn', text: `Trop semblable à « ${near.like.name || 'ta vidéo précédente'} » (${Math.round(near.score * 100)} %) : ${near.same.map((t) => TRAIT_FR[t]).join(', ')}.`,
    act: { label: 'Rendre différent', run: () => { void makeDifferent(getState().project).then((x) => {
      update(() => x); const now = tooClose(x);
      toast(now ? `Un peu plus différent (${Math.round(now.score * 100)} %). ${now.same.includes('music') ? 'Ajoute une autre musique à ta bibliothèque pour aller plus loin.' : 'Même récit, mêmes cases : c’est le maximum.'}` : 'Montage rendu différent : même voix, mêmes cases (Ctrl+Z pour revenir).');
    }); } },
  });
  if (!issues.length) return <p className="qc-ok"><CheckCheck size={15} /> Contrôle qualité : tout est bon.</p>;
  return (
    <div className="qc">
      <span className="qc-title">Contrôle qualité · {issues.length} point{issues.length > 1 ? 's' : ''}</span>
      {issues.map((i, k) => (
        <div key={k} className={`qc-row ${i.level}`}>
          {i.level === 'error' ? <XCircle size={15} /> : <AlertTriangle size={15} />}
          <span>{i.text}</span>
          {i.fix && <button className="btn sm" onClick={() => update(i.fix!.apply)}>{i.fix.label}</button>}
          {i.act && <button className="btn sm" onClick={i.act.run}>{i.act.label}</button>}
        </div>
      ))}
    </div>
  );
}
