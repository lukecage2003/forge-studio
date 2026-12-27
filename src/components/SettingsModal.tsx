import { livenessText } from '../lib/liveness';
import { useEffect, useState } from 'react';
import { Brain, KeyRound, Loader2, Settings2, X, CheckCircle2, Eye, EyeOff, Languages } from 'lucide-react';
import { DEFAULT_MODEL, getGoogle, setGoogle, testGoogle } from '../engine/google';
import { activeScope, brainAt, brainSummary, canUndoReset, currentScope, onBrain, resetBrain, undoReset, type BrainScope } from '../engine/brain';
import { setUI, update, useStore } from '../store';
import { setChannel, useChannel } from '../lib/channel';
import { hasKey, keyOf, masked, removeKey } from '../ai/vault';
import { clearJournal, journal } from '../lib/errors';
import { toast } from './Toast';
import { download } from '../lib/util';
import { APP_VERSION as APP_BUILD } from '../lib/schema';
import { Download, Gauge } from 'lucide-react';
import { lastBench, type BenchResult } from '../engine/bench';
import { lastExports, timesText } from '../engine/exportTimes';
import { autoInstallOn, install, installed, installText, setAutoInstall, useInstall } from '../lib/autoInstall';
import { forgeBusy } from '../production/orchestrator';
import { drawingCard, modelCores, smallCard } from '../engine/hardware';

/** the channel's habits (language of the videos, faceless) and this project's language */
function ChannelSection() {
  const ch = useChannel();
  const lang = useStore((s) => s.project.lang ?? 'fr');
  const seg = (on: boolean) => (on ? 'on' : '');
  return (
    <section className="set-section">
      <h3><Languages size={15} /> Ma chaîne</h3>
      <p className="help">L’application reste en français ; ce réglage change ce que la vidéo dit et affiche : transcription, sous-titres, chapitres, écran de fin, textes de publication et textes proposés par l’IA.</p>
      <label className="set-label">Langue des nouvelles vidéos</label>
      <div className="seg">
        <button className={seg(ch.lang === 'en')} onClick={() => setChannel({ lang: 'en' })}>Anglais</button>
        <button className={seg(ch.lang === 'fr')} onClick={() => setChannel({ lang: 'fr' })}>Français</button>
      </div>
      <label className="set-label">Langue de ce projet</label>
      <div className="seg">
        <button className={seg(lang === 'en')} onClick={() => update((p) => ({ ...p, lang: 'en' }))}>Anglais</button>
        <button className={seg(lang === 'fr')} onClick={() => update((p) => ({ ...p, lang: 'fr' }))}>Français</button>
      </div>
      <label className="toggle-line"><input type="checkbox" checked={ch.faceless} onChange={(e) => setChannel({ faceless: e.target.checked })} /> Chaîne faceless (pas de face caméra : le rush visage est replié, rien n’est supprimé)</label>
      <label className="toggle-line"><input type="checkbox" checked={!!ch.statsTool} onChange={(e) => setChannel({ statsTool: e.target.checked })} /> Lecteur de statistiques dans « Prêt à publier » (coupé par défaut)</label>
    </section>
  );
}

export function SettingsModal() {
  const projLang = useStore((s) => s.project.lang ?? 'fr');
  const [g, setG] = useState({ ...getGoogle(), apiKey: '' });
  const [show, setShow] = useState(false);
  const [test, setTest] = useState<'idle' | 'busy' | 'ok' | string>('idle');
  const [, bump] = useState(0);
  const [confirmReset, setConfirmReset] = useState<BrainScope | null>(null);
  useEffect(() => onBrain(() => bump((x) => x + 1)), []);
  const close = () => setUI({ settingsOpen: false });
  const clean = () => ({ ...g, apiKey: g.apiKey.startsWith('new:') ? g.apiKey.slice(4) : keyOf('gemini') ?? '' });
  const save = () => { setGoogle(clean()); setG({ ...clean(), apiKey: '' }); toast('Réglages Google enregistrés (clé chiffrée)'); };
  const runTest = async () => {
    setGoogle(clean());
    setTest('busy');
    try {
      await testGoogle();
      setTest('ok');
    } catch (e) {
      setTest((e as Error).message);
    }
  };
  const scopes: { id: BrainScope; label: string }[] = [
    { id: 'project', label: 'Ce projet' },
    { id: 'format', label: `Format ${currentScope().format}` },
    { id: 'general', label: 'Général' },
  ];
  const active = activeScope();

  return (
    <div className="modal-back" onMouseDown={(e) => e.target === e.currentTarget && close()}>
      <div className="modal settings-modal" role="dialog" aria-labelledby="set-title">
        <div className="modal-head">
          <div className="modal-title">
            <span className="modal-ico"><Settings2 size={18} /></span>
            <div><h2 id="set-title">Réglages</h2><p>Google AI, performance et apprentissage de Forge.</p></div>
          </div>
          <button className="icon-btn ghost" onClick={close} aria-label="Fermer"><X size={18} /></button>
        </div>

        <ChannelSection />

        <section className="set-section">
          <h3><KeyRound size={15} /> Google AI (Gemini)</h3>
          <p className="help">
            Optionnel. Avec une clé Gemini, Forge transcrit ton rush mot à mot <b>en gardant les « euh »</b> pour mieux les couper,
            place chaque case sur la phrase qu’elle illustre et propose des accroches. Crée une clé gratuite sur
            <b> aistudio.google.com</b> → « Get API key ». La clé reste dans ce navigateur et les appels partent directement vers Google.
          </p>
          <div className="field">
            <label htmlFor="gkey">Clé API (chiffrée, jamais réaffichée)</label>
            <div className="key-row">
              {hasKey('gemini') && !g.apiKey.startsWith('new:') ? (
                <>
                  <span className="key-masked">{masked('gemini')}</span>
                  <button className="btn sm ghost" onClick={() => { void removeKey('gemini').then(() => { setG({ ...g, apiKey: '' }); setTest('idle'); }); }}>Supprimer la clé</button>
                </>
              ) : (
                <>
                  <input id="gkey" className="input" type={show ? 'text' : 'password'} autoComplete="off" spellCheck={false}
                    placeholder="AIza…" value={g.apiKey.replace(/^new:/, '')} onChange={(e) => { setG({ ...g, apiKey: 'new:' + e.target.value.trim() }); setTest('idle'); }} />
                  <button className="icon-btn" onClick={() => setShow(!show)} aria-label={show ? 'Masquer' : 'Afficher'}>{show ? <EyeOff size={16} /> : <Eye size={16} />}</button>
                </>
              )}
            </div>
            <button className="link-btn" onClick={() => setUI({ settingsOpen: false, aiOpen: true })}>Toutes les IA (Groq, OpenRouter, Agnes, local…) : centre de contrôle IA</button>
          </div>
          <div className="two-col">
            <div className="field">
              <label htmlFor="gmodel">Modèle</label>
              <input id="gmodel" className="input" value={g.model} onChange={(e) => setG({ ...g, model: e.target.value.trim() || DEFAULT_MODEL })} />
            </div>
            <div className="field">
              <label htmlFor="glang">Langue de ce projet</label>
              {/* one source: the project's language (« Ma chaîne » above); Google transcribes in it */}
              <select id="glang" className="input" value={projLang} onChange={(e) => update((p) => ({ ...p, lang: e.target.value === 'en' ? 'en' : 'fr' }))}>
                <option value="fr">Français</option>
                <option value="en">Anglais</option>
              </select>
            </div>
          </div>
          <div className="row-btns gap">
            <button className="btn sm" onClick={runTest} disabled={(!g.apiKey && !hasKey('gemini')) || test === 'busy'}>
              {test === 'busy' ? <Loader2 size={14} className="spin" /> : null} Tester la connexion
            </button>
            <button className="btn sm primary" onClick={save}>Enregistrer</button>
            {test === 'ok' && <span className="ok-text"><CheckCircle2 size={14} /> Connecté à Google</span>}
          </div>
          {test !== 'idle' && test !== 'ok' && test !== 'busy' && <p className="error-box">{test}</p>}
        </section>

        <OfflineSection />
        <BenchSection />

        <section className="set-section">
          <h3>Journal des erreurs</h3>
          {journal().length ? (
            <>
              <p className="help">Les problèmes rencontrés sont évités et notés ici. Copie ce journal si tu veux me le transmettre.</p>
              <pre className="journal">{journal().slice(0, 8).map((e) => `${e.t.slice(0, 19).replace('T', ' ')} · ${e.where} · ${e.message}`).join('\n')}</pre>
              <div className="row-btns gap">
                <button className="btn sm" onClick={() => { void navigator.clipboard?.writeText(JSON.stringify(journal(), null, 1)).then(() => toast('Journal copié')).catch(() => {}); }}>Copier le journal des erreurs</button>
                <button className="btn sm ghost" onClick={() => { clearJournal(); bump((x) => x + 1); }}>Vider</button>
              </div>
            </>
          ) : <p className="muted">Aucune erreur enregistrée.</p>}
        </section>

        <section className="set-section">
          <h3><Brain size={15} /> Forge apprend de toi</h3>
          <p className="help">
            Chaque fois que tu corriges une décision du montage auto (durée d’un plan, mise en page, mouvement, une coupe rétablie
            ou ajoutée), Forge ajuste ses préférences. Le montage suivant part de ce qu’il a appris. Tout reste sur cet ordinateur.
          </p>
          <p className="help">Trois niveaux : ce projet, le format de la vidéo, et en général. Le montage auto utilise le plus précis qui a vu au moins 5 corrections.</p>
          {scopes.map((sc) => {
            const b = brainAt(sc.id);
            const learned = brainSummary(sc.id);
            return (
              <div key={sc.id} className={`brain-scope${active === sc.id ? ' on' : ''}`} aria-label={`Préférences : ${sc.label}`}>
                <div className="brain-scope-head">
                  <b>{sc.label}</b>
                  {active === sc.id && <span className="pill">utilisé maintenant</span>}
                  <span className="muted">{b.edits} correction{b.edits > 1 ? 's' : ''} · {b.montages} montage{b.montages > 1 ? 's' : ''} auto</span>
                  {b.edits > 0 && (confirmReset === sc.id
                    ? <><button className="btn sm" onClick={() => { resetBrain(sc.id); setConfirmReset(null); toast(`Préférences « ${sc.label} » effacées — tu peux annuler`); }}>Oui, effacer</button><button className="btn sm ghost" onClick={() => setConfirmReset(null)}>Non</button></>
                    : <button className="btn sm ghost" onClick={() => setConfirmReset(sc.id)}>Effacer</button>)}
                </div>
                {learned.length ? <ul className="learned">{learned.map((l) => <li key={l}>{l}</li>)}</ul> : <p className="muted">Rien d’appris à ce niveau.</p>}
              </div>
            );
          })}
          <TasteReport />
          {canUndoReset() && <button className="btn sm ghost" onClick={() => toast(undoReset() ? 'Effacement annulé : préférences rétablies' : 'Rien à rétablir', 'info')}>Annuler le dernier effacement</button>}
        </section>
      </div>
    </div>
  );
}

/** what the finished videos taught, whether it is used, and the file to train a language model outside Forge */
function TasteReport() {
  const [text, setText] = useState('Calcul…');
  const [n, setN] = useState(0);
  const [who, setWho] = useState(''), [mark, setMark] = useState('');
  useEffect(() => {
    void import('../engine/trust').then((t) => setWho(t.trustText()));
    void import('../engine/exam').then((t) => setMark(t.examText()));
    void import('../engine/taste').then(async (t) => setText(t.tasteText(await t.tasteReady()))).catch(() => setText('Indisponible'));
    void import('../lib/verdicts').then((v) => setN(v.verdicts().length));
  }, []);
  return (
    <div className="brain-scope" aria-label="Appris de tes vidéos finies">
      <div className="brain-scope-head"><b>Appris de tes vidéos finies</b>
        <button className="btn sm ghost" onClick={() => void import('../engine/taste').then((t) => { t.forgetChoices(); setText(t.tasteText({ n: 0, changed: 0, layout: null, motion: null })); })}>Effacer</button></div>
      <p className="muted">{text}</p>
      <div className="brain-scope-head"><b>La bonne case, vidéo après vidéo</b>
        <button className="btn sm ghost" onClick={() => void import('../engine/exam').then((t) => { t.forgetPapers(); setMark(t.examText()); })}>Effacer</button></div>
      <p className="muted">{mark}</p>
      <div className="brain-scope-head"><b>Quelle IA choisit le mieux tes cases</b>
        <button className="btn sm ghost" onClick={() => void import('../engine/trust').then((t) => { t.forgetTrust(); setWho(t.trustText()); })}>Effacer</button></div>
      <p className="muted">{who}</p>
      <div className="brain-scope-head"><b>Propositions de l’assistant</b><span className="muted">{n} acceptée{n > 1 ? 's' : ''} ou refusée{n > 1 ? 's' : ''}</span>
        <button className="btn sm" disabled={!n} title="Fichier à donner à l’outil d’entraînement (dossier outils/entrainement du dépôt)" onClick={() => void import('../lib/verdicts').then((v) => v.exportVerdicts())}>Exporter pour entraîner</button></div>
    </div>
  );
}

/** a plain-text report of this computer for Forge: measures, hardware, browser, room left; nothing is sent */
async function pcReport(r: BenchResult): Promise<string> {
  const { detectHardware, devicesInUse } = await import('../engine/hardware');
  const h = await detectHardware().catch(() => null);
  const est = await navigator.storage?.estimate?.().catch(() => null);
  const go = (b?: number) => (b == null ? '?' : `${(b / 1e9).toFixed(1)} Go`);
  const ua = navigator.userAgent;
  const browser = /Edg\//.test(ua) ? 'Edge' : /Chrome\//.test(ua) ? 'Chrome' : /Firefox\//.test(ua) ? 'Firefox' : /Safari\//.test(ua) ? 'Safari' : 'autre';
  const os = /Windows/.test(ua) ? 'Windows' : /Mac OS/.test(ua) ? 'macOS' : /Linux/.test(ua) ? 'Linux' : 'autre';
  const ms = (v: number | null) => (v == null ? 'indisponible' : `${Math.round(v)} ms`);
  return [
    'FORGE — DIAGNOSTIC DE CET ORDINATEUR', `Date : ${new Date().toLocaleString('fr-FR')}`, `Version de Forge : ${APP_BUILD}`, '',
    `Système : ${os} · navigateur : ${browser}`,
    `Processeurs : ${r.cores || '?'} · mémoire annoncée : ${r.memoryGb ?? '?'} Go`,
    `Carte graphique : ${h?.gpu || 'inconnue'} · WebGPU : ${r.webgpu ? 'oui' : 'non'} · WebGL : ${r.webgl ? 'oui' : 'non'} · niveau : ${h?.tier ?? '?'}`,
    `Dessin (aperçu, export) : ${drawingCard() || 'non précisé'} · cœurs par modèle local : ${modelCores()}`,
    `Stockage du navigateur : ${go(est?.usage)} utilisés sur ${go(est?.quota)} disponibles`, '',
    `Image 1080p : ${ms(r.frame1080)} · image 4K : ${ms(r.frame4k)} · transition GPU : ${ms(r.frameGl)} · 3D : ${ms(r.frame3d)}`,
    `Export : ${r.exportFactor == null ? 'impossible' : `${r.exportFactor.toFixed(2)} × la durée de la vidéo`}`,
    ...lastExports().map((t) => `Export réel du ${new Date(t.at).toLocaleDateString('fr-FR')} (${t.W}×${t.H}) : ${timesText(t)}`),
    `Encodeurs : H.264 ${r.h264 ? 'oui' : 'non'} · H.264 4K ${r.h264_4k ? 'oui' : 'non'} · AAC ${r.aac ? 'oui' : 'non'}`,
    `IA locale : ${r.ai ? `${ms(r.ai.ms)} sur ${r.ai.device}` : 'non mesurée'}`,
    `Aperçu : ${r.previewFps} images/s`,
    `Réponse aux clics (la plus lente, une sur cinquante mise à part) : ${livenessText()}`, '',
    'Carte graphique utilisée par (moteurs déjà lancés pendant cette session) :',
    ...(devicesInUse().length ? devicesInUse().map(([e, d]) => `- ${e} : ${d === 'webgpu' ? 'carte graphique' : 'processeur'}`) : ['- aucun moteur d’IA locale lancé pour l’instant : importe des planches ou lance une transcription, puis refais le rapport']),
    `- Export vidéo : encodeur ${r.h264 ? 'H.264 disponible' : 'H.264 absent'} (l’encodeur de la carte graphique est demandé en priorité)`, '', 'Conseils :', ...r.verdict.map((v) => `- ${v}`), '',
    'Ce rapport reste sur ton ordinateur : Forge n’envoie rien.',
  ].join('\n');
}

function OfflineSection() {
  const it = useInstall();
  const [st, setSt] = useState<Awaited<ReturnType<typeof import('../lib/offlineModels').offlineStatus>> | null>(null);
  const [packs, setPacks] = useState<{ id: string; label: string; mb: number; ready: boolean }[]>([]);
  const [auto, setAuto] = useState(autoInstallOn);
  // the list and the room taken, again each time a tool is ready
  useEffect(() => { void installed().then(setPacks).catch(() => {}); void import('../lib/offlineModels').then(async (m) => setSt(await m.offlineStatus())); }, [it.ready, it.state]);
  const going = ['checking', 'installing', 'waiting'].includes(it.state), missing = packs.some((x) => !x.ready);
  const go = (b: number) => `${(b / 1e9).toFixed(1).replace('.', ',')} Go`;
  return (
    <section className="set-section">
      <h3><Download size={15} /> Outils installés</h3>
      <p className="help">Les outils d’IA de Forge tournent sur ton ordinateur. Ils s’installent tout seuls, une seule fois, puis marchent sans connexion. Rien n’est envoyé.</p>
      {going ? (
        <div className="progress-wrap">
          <div className="progress"><div style={{ width: `${(it.mb / Math.max(1, it.mbTotal)) * 100}%` }} /></div>
          <div className="progress-label"><Loader2 size={15} className="spin" /><span>{installText(it)}</span></div>
        </div>
      ) : <p>{installText(it) || (packs.length ? `${packs.filter((x) => x.ready).length}/${packs.length} outils prêts.` : '')}</p>}
      <ul className="offline-packs">
        {packs.map((x) => <li key={x.id}>{x.ready ? <CheckCircle2 size={14} aria-label="installé" /> : <Download size={14} aria-label="à installer" />} <b>{x.label}</b> <span className="muted">· {x.ready ? 'installé' : `~${x.mb} Mo`}</span>{!x.ready && !going && <> <button className="link-btn" onClick={() => void install(forgeBusy, true, x.id)}>Installer</button></>}</li>)}
      </ul>
      <label className="toggle-line"><input type="checkbox" checked={auto} onChange={(e) => { setAuto(e.target.checked); setAutoInstall(e.target.checked, forgeBusy); }} /> Installer tout seul</label>
      {missing && !going && <button className="btn sm" onClick={() => void install(forgeBusy, true)}>Installer maintenant</button>}
      {st && (
        <p className="muted">
          Place prise : {go(st.models.bytes + st.hf.bytes)}{st.persisted ? ' · conservé par le navigateur' : ''}
          {' '}<button className="link-btn" disabled={going} onClick={() => void import('../lib/offlineModels').then(async (m) => { await m.clearModelCache(); await installed().then(setPacks); setSt(await m.offlineStatus()); toast('Outils effacés : ils se réinstalleront à la prochaine ouverture'); })}>Vider</button>
        </p>
      )}
    </section>
  );
}

function BenchSection() {
  const [r, setR] = useState<BenchResult | null>(lastBench());
  const [card] = useState(drawingCard);
  const [run, setRun] = useState<{ label: string; p: number } | null>(null);
  const start = async () => {
    setRun({ label: 'Préparation…', p: 0 });
    try {
      const { runBench } = await import('../engine/bench');
      setR(await runBench((label, p) => setRun({ label, p })));
    } catch (e) { toast('Mesure impossible : ' + (e as Error).message, 'error'); }
    setRun(null);
  };
  const ms = (v: number | null) => (v == null ? 'indisponible' : `${Math.round(v)} ms`);
  return (
    <section className="set-section">
      <h3><Gauge size={15} /> Performance de cet ordinateur</h3>
      <p className="help">Forge mesure le rendu, les transitions GPU, la 3D et un vrai export MP4 de 3 s, sur des pages de test. Ton projet n’est pas touché. Moins d’une minute.</p>
      {run ? (
        <div className="progress-wrap">
          <div className="progress"><div style={{ width: `${run.p * 100}%` }} /></div>
          <div className="progress-label"><Loader2 size={15} className="spin" /><span>{run.label}</span></div>
        </div>
      ) : <button className="btn sm" onClick={start}>{r ? 'Mesurer à nouveau' : 'Mesurer'}</button>}
      {r && !run && (
        <>
          <ul className="learned">{r.verdict.map((v) => <li key={v}>{v}</li>)}</ul>
          <table className="bench">
            <tbody>
              <tr><td>Image 1080p</td><td>{ms(r.frame1080)}</td></tr>
              <tr><td>Image 4K</td><td>{ms(r.frame4k)}</td></tr>
              <tr><td>Transition GPU</td><td>{ms(r.frameGl)}</td></tr>
              <tr><td>Scène 3D</td><td>{ms(r.frame3d)}</td></tr>
              <tr><td>Export (temps / durée vidéo)</td><td>{r.exportFactor == null ? 'impossible' : `× ${r.exportFactor.toFixed(2).replace('.', ',')}`}</td></tr>
              <tr><td>Encodeur H.264 · 4K · AAC</td><td>{[r.h264, r.h264_4k, r.aac].map((x) => (x ? 'oui' : 'non')).join(' · ')}</td></tr>
              <tr><td>Carte graphique utilisée</td><td>{card || 'non précisée'}</td></tr>
              {r.ai && <tr><td>IA locale (cases d’une page)</td><td>{ms(r.ai.ms)} · sur {r.ai.device === 'webgpu' ? 'la carte graphique' : 'le processeur'}</td></tr>}
              <tr><td>Cœurs par modèle local</td><td>{modelCores()} sur {r.cores || '?'}{self.crossOriginIsolated ? '' : ' (rouvre Forge pour en utiliser plus)'}</td></tr>
              <tr><td>Processeurs · WebGL · WebGPU</td><td>{r.cores || '?'} · {r.webgl ? 'oui' : 'non'} · {r.webgpu ? 'oui' : 'non'}</td></tr>
            </tbody>
          </table>
          {card && smallCard(card) && <p className="help"><b>Forge dessine avec {card}, la petite puce du processeur.</b> Si ton PC a aussi une carte NVIDIA ou AMD : Paramètres Windows → Système → Affichage → Graphiques, choisis ton navigateur (ou Forge) → Options → « Hautes performances », puis relance-le.</p>}
          <p className="muted">Mesuré le {new Date(r.date).toLocaleString('fr-FR')}.</p>
          <button className="btn sm primary" onClick={() => void pcReport(r).then((txt) => { void navigator.clipboard?.writeText(txt).catch(() => {}); download(new Blob([txt], { type: 'text/plain' }), 'forge-diagnostic.txt'); toast('Mesure copiée et enregistrée (forge-diagnostic.txt) : rien n’est envoyé'); })}>Copier la mesure de mon PC</button>
        </>
      )}
    </section>
  );
}
