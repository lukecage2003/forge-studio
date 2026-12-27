import { useMemo, useState } from 'react';
import { AlertTriangle, BarChart3, CalendarDays, CheckCircle2, Copy, Download, Images, Languages, Loader2, Rocket, Scissors, Split, Wand2, X, XCircle } from 'lucide-react';
import { getState, setUI, update, useStore } from '../store';
import { toast } from './Toast';
import { readiness, readyToExport, type Check } from '../engine/readiness';
import { splitInTwo, splitPoint } from '../engine/parts';
import { makeTwin } from '../engine/twin';
import { buildPost, postText } from '../engine/publish';
import { detectLang, langOf } from '../engine/lang';
import { scriptSentences } from '../engine/narration';
import type { PlatformId } from '../engine/delivery';
import { addWins, hookLesson, hookTests, readStats, type HookTest } from '../engine/hookStats';
import { toIcs, weekPlan, type Slot } from '../engine/schedule';
import { getChannel, setChannel } from '../lib/channel';
import { videoDuration } from '../engine/timeline';
import { pinnedComments } from '../engine/pinned';
import type { Carousel } from '../lib/carousel';

/**
 * READY TO PUBLISH — the end of the road from the prompter: every check of the video (engine/readiness)
 * with its fix, the export for TikTok and Reels with their publication texts, then what makes the
 * channel grow: hook variants to test, two parts for a long video, the same video in the other language.
 * Everything that makes a new project leaves the open one as it is.
 */
const PF: { id: PlatformId; label: string }[] = [{ id: 'tiktok', label: 'TikTok' }, { id: 'reels', label: 'Instagram Reels' }, { id: 'shorts', label: 'YouTube Shorts' }];

export function PublishModal() {
  const project = useStore((s) => s.project);
  const [busy, setBusy] = useState('');
  const [pfs, setPfs] = useState<PlatformId[]>(['tiktok', 'reels']);
  const [tab, setTab] = useState<PlatformId>('tiktok');
  const other = langOf(project) === 'en' ? 'fr' : 'en';
  const [otherScript, setOtherScript] = useState('');
  const checks = useMemo(() => readiness(project), [project]);
  const sp = useMemo(() => splitPoint(project), [project]);
  const post = useMemo(() => buildPost(project, tab), [project, tab]);
  const ok = readyToExport(checks);
  const pinned = useMemo(() => pinnedComments(project), [project]);
  const [pin, setPin] = useState(0), said = pinned[pin % Math.max(1, pinned.length)];
  // a long video can give three Shorts with it; not a video that is one already
  const long = !project.short && !project.aroll && videoDuration(project) >= 120;
  const [alsoShorts, setAlsoShorts] = useState(() => !!getChannel().shortsToo);
  const [photos, setPhotos] = useState<Carousel | null>(null);
  const [tests, setTests] = useState<HookTest[] | null>(null);
  const [wins, setWins] = useState(() => getChannel().hooks?.wins ?? { A: 0, B: 0, C: 0 });
  const lesson = hookLesson(wins);
  const [hours, setHours] = useState(() => getChannel().postHours ?? { fr: '18:00', en: '23:00' });
  const [plan, setPlan] = useState<Slot[] | null>(null);
  const close = () => { if (!busy) setUI({ publishOpen: false }); };

  const run = async (label: string, f: () => Promise<void>) => {
    setBusy(label);
    try { await f(); } catch (e) { toast(`${label} : ${(e as Error).message}`, 'error'); } finally { setBusy(''); }
  };

  const action = (c: Check) => {
    if (c.action === 'record') return setUI({ publishOpen: false, recordOpen: true });
    if (c.action === 'edit') return void run('Montage sur ta voix', async () => {
      const { autoMontage } = await import('../engine/auto');
      const { withProFinish } = await import('../engine/pro');
      const p = getState().project;
      const hasVoice = p.audio.some((a) => a.kind === 'voice') || !!p.aroll;
      const { project: x } = await autoMontage(p, { style: 'dynamic', length: hasVoice ? 'voice' : 'auto', hook: '', redetect: false, beatSync: false, captionStyle: true, subtitles: true, story: 'local' });
      update(() => withProFinish(x));
      toast('Montage fait : chaque phrase a sa case. Ctrl+Z annule.');
    });
    if (c.action === 'measure') return void run('Mesure de ta voix', async () => { const { measureMyVoice } = await import('../actions'); await measureMyVoice(); });
    if (c.action === 'split') document.getElementById('pub-parts')?.scrollIntoView({ behavior: 'smooth' });
  };

  const exportNow = () => run('Export', async () => {
    const K = await import('../production/kinds');
    const p = getState().project;
    const name = `${p.name.replace(/[\\/:*?"<>|]/g, '_')}.mp4`;
    if (long && alsoShorts) {
      // the long one first: the Shorts open their own projects, one after the other
      setBusy('Export de la vidéo'); setUI({ tasksOpen: true });
      await K.deliverAndWait({ name, quality: 'high', fps: 30, burn: true, platforms: pfs });
      const { exportShorts } = await import('../actions'), n = await exportShorts(pfs, setBusy);
      toast(`La vidéo et ${n} Shorts sont dans « exports », chacun avec ses textes. Les Shorts sont aussi dans tes projets.`);
      return;
    }
    await K.deliver({ name, quality: 'high', fps: 30, burn: true, platforms: pfs });
    toast(`Export lancé pour ${pfs.map((x) => PF.find((y) => y.id === x)!.label).join(', ')} : la vidéo et les textes arrivent dans « exports ». Suis la progression dans les tâches.`);
    setUI({ publishOpen: false, tasksOpen: true });
  });

  const hooks = () => run('Accroches', async () => {
    const { withHookVariant } = await import('../engine/pro');
    const { saveAsNewProject } = await import('../lib/studio');
    const p = getState().project;
    const made: string[] = [];
    for (const [rank, letter] of [[1, 'B'], [2, 'C']] as const) {
      const v = withHookVariant(p, rank);
      if (v && (await saveAsNewProject({ ...v, name: `${p.name} (accroche ${letter})` }))) made.push(letter);
    }
    toast(made.length ? `Accroches ${made.join(' et ')} créées dans tes projets : même vidéo, autre première image. Publie-les à des jours différents et garde celle qui retient le plus.` : 'Pas d’autre image assez forte pour une deuxième accroche.', made.length ? undefined : 'error');
  });

  const carousel = () => run('Carrousel', async () => {
    const { makeCarousel } = await import('../lib/carousel'), { download } = await import('../lib/util'), c = await makeCarousel(getState().project, 8, (k) => setBusy(`Carrousel : ${Math.round(k * 100)} %`));
    setPhotos(c); download(c.zip, c.name);
    toast(`Carrousel de ${c.slides.length} photos enregistré, en format TikTok et Instagram, avec le texte à coller.`);
  });

  const parts = () => run('Deux parties', async () => {
    if (!sp) return;
    const { openAsNewProject, saveAsNewProject } = await import('../lib/studio');
    const [a, b] = splitInTwo(getState().project, sp.t);
    await saveAsNewProject(b);
    await openAsNewProject(a);
    toast('Deux parties créées : la partie 1 est ouverte, la partie 2 est dans tes projets. Le projet complet reste intact.');
  });

  const twin = () => run('Autre langue', async () => {
    const { openAsNewProject } = await import('../lib/studio');
    const t = makeTwin(getState().project, otherScript.trim(), other);
    await openAsNewProject(t);
    setUI({ publishOpen: false, recordOpen: true });
    toast(`Version ${other === 'en' ? 'anglaise' : 'française'} créée avec les mêmes images, phrase par phrase : le prompteur est prêt.`);
  });

  /* ---- which hook won: the statistics exported from TikTok / Instagram, read here only */
  const readCsv = (f: File | undefined) => f && run('Statistiques', async () => {
    const rows = readStats(await f.text());
    if (!rows.length) { toast('Fichier non reconnu : exporte les statistiques des vidéos (CSV) depuis TikTok Studio ou Instagram.', 'error'); return; }
    const t = hookTests(rows);
    setTests(t);
    const prev = getChannel().hooks ?? { wins: { A: 0, B: 0, C: 0 }, seen: [] };
    const next = addWins(prev, t);
    setChannel({ hooks: next }); setWins(next.wins);
    toast(t.length ? `${rows.length} vidéos lues, ${t.length} test${t.length > 1 ? 's' : ''} d’accroche trouvé${t.length > 1 ? 's' : ''}. Rien n’a quitté ton ordinateur.` : `${rows.length} vidéos lues, aucun test d’accroche (même texte publié plusieurs fois).`);
  });
  const applyLesson = () => {
    if (!lesson?.rank) return;
    void import('../engine/pro').then(({ withHookVariant }) => {
      const v = withHookVariant(getState().project, lesson.rank);
      if (!v) { toast('Pas d’autre image assez forte pour cette accroche.', 'error'); return; }
      update(() => ({ ...v, name: getState().project.name }));
      toast('La vidéo s’ouvre maintenant comme l’accroche qui gagne sur ta chaîne (Ctrl+Z annule).');
    });
  };

  /* ---- the week of posts */
  const makePlan = () => run('Planning', async () => {
    const { listProjects } = await import('../lib/studio');
    // the open project as it is now (its last save may be older), the others as saved
    const here = getState().project;
    const list = [{ id: here.id, name: here.name }, ...(await listProjects()).filter((m) => m.id !== here.id && m.status !== 'publie' && m.shots > 0)];
    const tomorrow = new Date(); tomorrow.setDate(tomorrow.getDate() + 1);
    setChannel({ postHours: hours });
    const chLang = getChannel().lang;
    setPlan(weekPlan(list.map((m) => ({ id: m.id, name: m.name })), tomorrow, hours, (i) => (i.id === here.id ? langOf(here) : chLang)));
  });
  const saveIcs = () => {
    if (!plan?.length) return;
    const stamp = new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d+/, '');
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([toIcs(plan, stamp)], { type: 'text/calendar' }));
    a.download = 'planning-publications.ics'; a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  };

  /* ---- both languages in one click: this video, then its copy in the other language */
  const bothLangs = () => run('Export des deux langues', async () => {
    const S = await import('../lib/studio');
    const K = await import('../production/kinds');
    const here = getState().project;
    let otherId: string | null = here.twin?.from ?? null;
    if (!otherId) {
      const base = here.name.replace(/\s*\((FR|EN)\)$/i, '').trim().toLowerCase();
      for (const m of await S.listProjects()) {
        if (m.id === here.id || m.name.replace(/\s*\((FR|EN)\)$/i, '').trim().toLowerCase() !== base) continue;
        const r = await S.workspace()?.readProject(m.id);
        if (r?.project.twin?.from === here.id) { otherId = m.id; break; }
      }
    }
    if (!otherId) { toast('Pas encore de version dans l’autre langue : crée-la ci-dessous, enregistre sa voix, puis reviens ici.', 'error'); return; }
    const file = (p: { name: string }) => `${p.name.replace(/[\\/:*?"<>|]/g, '_')}.mp4`;
    setBusy(`Export de « ${here.name} »`);
    await K.deliverAndWait({ name: file(here), quality: 'high', fps: 30, burn: true, platforms: pfs });
    if (!(await S.openProject(otherId))) throw new Error('version dans l’autre langue introuvable');
    const there = getState().project;
    try {
      if (!readyToExport(readiness(there))) { toast(`« ${there.name} » n’est pas prête (voix ou montage manquant) : elle est ouverte, règle les points en rouge.`, 'error'); return; }
      setBusy(`Export de « ${there.name} »`);
      await K.deliverAndWait({ name: file(there), quality: 'high', fps: 30, burn: true, platforms: pfs });
      await S.openProject(here.id);
      toast(`Les deux langues sont exportées : « ${here.name} » et « ${there.name} », avec leurs textes, dans « exports ».`);
    } catch (e) { await S.openProject(here.id); throw e; }
  });

  const otherLang = otherScript.trim() ? detectLang(otherScript) : null;
  const otherN = otherScript.trim() ? scriptSentences(otherScript).length : 0;
  const hereN = project.script ? scriptSentences(project.script).length : 0;
  const icon = (c: Check) => (c.level === 'ok' ? <CheckCircle2 size={15} className="ok" /> : c.level === 'warn' ? <AlertTriangle size={15} className="warn" /> : <XCircle size={15} className="err" />);
  const sorted = [...checks].sort((a, b) => ({ error: 0, warn: 1, ok: 2 })[a.level] - ({ error: 0, warn: 1, ok: 2 })[b.level]);
  // the publication checks first; the review's detailed remarks folded (open by itself when one blocks)
  const main = sorted.filter((c) => c.id !== 'review'), review = sorted.filter((c) => c.id === 'review');
  const row = (c: Check, i: number) => (
    <li key={i} className={c.level}>
      {icon(c)}<span>{c.text}</span>
      {c.fix && <button className="btn sm" disabled={!!busy} onClick={() => { update((x) => c.fix!.apply(x)); toast(`${c.fix!.label} : fait (Ctrl+Z annule).`); }}>{c.fix.label}</button>}
      {c.act && <button className="btn sm" disabled={!!busy} onClick={c.act.run}>{c.act.label}</button>}
      {c.action && <button className="btn sm" disabled={!!busy} onClick={() => action(c)}>{({ record: 'Enregistrer', edit: 'Monter', measure: 'Mesurer ma voix', split: 'Voir' } as const)[c.action]}</button>}
    </li>
  );

  return (
    <div className="modal-back" onMouseDown={(e) => e.target === e.currentTarget && close()}>
      <div className="modal publish-modal" role="dialog" aria-label="Prêt à publier">
        <div className="modal-head">
          <div className="modal-title">
            <span className="modal-ico"><Rocket size={18} /></span>
            <div><h2>Prêt à publier</h2><p>Les contrôles de la vidéo, l’export pour TikTok et Instagram avec leurs textes, puis de quoi faire grandir la chaîne.</p></div>
          </div>
          <button className="icon-btn ghost" onClick={close} disabled={!!busy} aria-label="Fermer"><X size={18} /></button>
        </div>
        <div className="publish-grid">
          <section className="pub-col">
            <h3>Contrôles</h3>
            <div className="pub-export">
              <div className="pub-pf">{PF.map((x) => <label key={x.id}><input type="checkbox" checked={pfs.includes(x.id)} onChange={(e) => setPfs((s) => (e.target.checked ? [...s, x.id] : s.filter((y) => y !== x.id)))} /> {x.label}</label>)}</div>
              <button className="btn primary lg" disabled={!ok || !pfs.length || !!busy} onClick={() => void exportNow()} title={ok ? '' : 'Règle d’abord les points en rouge'}><Rocket size={16} /> Exporter la vidéo et les textes</button>
              {long && <label className="pub-also"><input type="checkbox" checked={alsoShorts} onChange={(e) => { setAlsoShorts(e.target.checked); setChannel({ shortsToo: e.target.checked }); }} /> Et 3 Shorts tirés de cette vidéo</label>}
              {!ok && <p className="warn">Règle d’abord les points en rouge.</p>}
            </div>
            <ul className="pub-checks">{main.map(row)}</ul>
            {review.length > 0 && (
              <details className="pub-review" open={review.some((c) => c.level === "error")}>
                <summary>{review.length} remarque{review.length > 1 ? 's' : ''} de la revue ({review.filter((c) => c.level === 'error').length} bloquante{review.filter((c) => c.level === 'error').length > 1 ? 's' : ''})</summary>
                <ul className="pub-checks">{review.map(row)}</ul>
              </details>
            )}
          </section>
          <section className="pub-col">
            <h3>Texte de publication</h3>
            <div className="seg" role="tablist">{PF.map((x) => <button key={x.id} role="tab" aria-selected={tab === x.id} className={tab === x.id ? 'on' : ''} onClick={() => setTab(x.id)}>{x.label}</button>)}</div>
            <div className="pub-post">
              <b>{post.title}</b>
              <p>{post.description}</p>
            </div>
            <button className="btn sm" onClick={() => void navigator.clipboard.writeText(`${post.title}\n\n${post.description}`).then(() => toast('Texte copié : colle-le dans l’application.'), () => toast('Copie refusée par le navigateur : sélectionne le texte à la main.', 'error'))}><Copy size={13} /> Copier titre et description</button>
            {said && <div className="pub-pin">
              <b>Commentaire à épingler</b>
              <p>{said.text}</p>
              <small className="muted">D’après {said.why}.</small>
              <div className="pub-pin-row">
                <button className="btn sm" onClick={() => void navigator.clipboard.writeText(said.text).then(() => toast('Commentaire copié : épingle-le sous ta vidéo.'), () => toast('Copie refusée par le navigateur : sélectionne le texte à la main.', 'error'))}><Copy size={13} /> Copier</button>
                {pinned.length > 1 && <button className="btn sm ghost" onClick={() => setPin((k) => k + 1)}>Un autre</button>}
              </div>
            </div>}
            <details className="pub-src"><summary>D’où vient ce texte</summary><pre>{postText(post).split('D’OÙ VIENT CE TEXTE')[1]?.trim()}</pre></details>
          </section>
          <section className="pub-col">
            <h3>Faire grandir la chaîne</h3>
            <div className="pub-card">
              <b><Images size={14} /> Carrousel de photos</b>
              <p>Tes meilleures cases en photos à faire défiler, avec les phrases de ta voix et une question à la fin.</p>
              {photos && <div className="pub-slides">{photos.look.map((u, i) => <img key={i} src={u} alt={photos.slides[i].text} title={photos.slides[i].text} />)}</div>}
              <button className="btn sm" disabled={!!busy || !project.shots.length} onClick={() => void carousel()}>{photos ? 'Refaire le carrousel' : 'Créer le carrousel'}</button>
            </div>
            <div className="pub-card">
              <b><Wand2 size={14} /> Accroches à tester</b>
              <p>Deux copies de la vidéo qui s’ouvrent sur une autre case forte. Publie-les à des jours différents et garde celle qui retient le plus.</p>
              <button className="btn sm" disabled={!!busy || !project.shots.length} onClick={() => void hooks()}>Créer les accroches B et C</button>
              {getChannel().statsTool && <>
              <p className="muted"><BarChart3 size={12} /> Quelle accroche a gagné ? Exporte les statistiques de tes vidéos (CSV) depuis TikTok Studio ou Instagram et ouvre le fichier ici : il est lu sur ton ordinateur, rien n’est envoyé. Les publications au même texte sont comptées dans l’ordre A, B, C.</p>
              <label className="btn sm ghost"><input type="file" accept=".csv,text/csv" hidden onChange={(e) => { void readCsv(e.target.files?.[0]); e.target.value = ''; }} />Lire mes statistiques…</label>
              {tests?.map((t, i) => <p key={i} className="ok">« {t.title.slice(0, 40)} » : l’accroche <b>{t.winner}</b> gagne{t.gain > 0.03 ? ` (+${Math.round(t.gain * 100)} % de ${t.by})` : ' de peu (égalité, non comptée)'}.</p>)}
              {lesson && <p className={lesson.rank ? 'ok' : 'muted'}>{lesson.text}</p>}
              {!!lesson?.rank && <button className="btn sm" disabled={!!busy} onClick={applyLesson}>Ouvrir cette vidéo comme l’accroche {'ABC'[lesson.rank]}</button>}
              </>}
            </div>
            <div className="pub-card" id="pub-parts">
              <b><Split size={14} /> Deux parties</b>
              {sp ? <>
                <p>Coupure à {sp.t.toFixed(0)} s, {sp.why}. La partie 2 s’ouvre un instant sur la dernière image de la partie 1, puis : « {sp.before.slice(0, 60)}… ». Rien n’est écrit à l’écran, le numéro va dans le texte.</p>
                <button className="btn sm" disabled={!!busy} onClick={() => void parts()}><Scissors size={13} /> Créer les deux parties</button>
              </> : <p className="muted">Pour une vidéo de plus de 90 s sans face caméra. Celle-ci n’en a pas besoin.</p>}
            </div>
            <div className="pub-card">
              <b><Languages size={14} /> Même vidéo en {other === 'en' ? 'anglais' : 'français'}</b>
              <p>Colle le script en {other === 'en' ? 'anglais' : 'français'} : la copie garde les mêmes images phrase par phrase, et le prompteur s’ouvre pour ta voix.</p>
              <textarea className="input" rows={4} placeholder={other === 'en' ? 'Script in English…' : 'Script en français…'} value={otherScript} onChange={(e) => setOtherScript(e.target.value)} />
              {otherScript.trim() && <p className={otherLang && otherLang !== other ? 'warn' : 'muted'}>
                {otherLang && otherLang !== other ? `Ce texte semble en ${otherLang === 'en' ? 'anglais' : 'français'}, comme la vidéo actuelle.` : `${otherN} phrases (${hereN} dans l’original)${otherN && hereN && otherN !== hereN ? ' : les images suivront l’ordre de l’histoire' : ' : une image par phrase, comme l’original'}.`}
              </p>}
              <button className="btn sm" disabled={!!busy || otherN < 1 || (!!otherLang && otherLang !== other)} onClick={() => void twin()}>Créer la version {other.toUpperCase()}</button>
              <button className="btn sm ghost" disabled={!!busy || !ok || !pfs.length} title="Cette vidéo puis sa version dans l’autre langue, chacune avec ses textes" onClick={() => void bothLangs()}><Rocket size={13} /> Exporter les deux langues</button>
            </div>
            <div className="pub-card">
              <b><CalendarDays size={14} /> Planning de la semaine</b>
              <p>Une vidéo par jour et par langue : la partie 2 le lendemain de la partie 1, le français et l’anglais le même jour, les accroches les jours suivants. Heures à ajuster selon tes statistiques.</p>
              <div className="pub-hours">
                <label>FR <input type="time" className="input" value={hours.fr} onChange={(e) => setHours((h) => ({ ...h, fr: e.target.value }))} /></label>
                <label>EN <input type="time" className="input" value={hours.en} onChange={(e) => setHours((h) => ({ ...h, en: e.target.value }))} /></label>
                <button className="btn sm" disabled={!!busy} onClick={() => void makePlan()}>Préparer</button>
              </div>
              {plan && <ul className="pub-plan">{plan.map((x, i) => <li key={i}><span className="mono">{new Date(`${x.date}T00:00`).toLocaleDateString('fr-FR', { weekday: 'short', day: 'numeric', month: 'short' })} {x.time}</span> {x.name} <em className="muted">· {x.why}</em></li>)}</ul>}
              {!!plan?.length && <button className="btn sm" onClick={() => void Promise.all([import('../lib/calendar'), import('../engine/calendar')]).then(([c, e]) => { c.setCalendar((l) => e.keepSlots(l, plan)); setUI({ publishOpen: false, calendarOpen: true }); })}>Garder dans le calendrier</button>}
              {!plan && <button className="btn sm ghost" onClick={() => setUI({ publishOpen: false, calendarOpen: true })}>Ouvrir le calendrier</button>}
              {!!plan?.length && <button className="btn sm ghost" onClick={saveIcs}><Download size={13} /> Ajouter à mon agenda (.ics)</button>}
            </div>
          </section>
        </div>
        {busy && <div className="pub-busy"><Loader2 size={15} className="spin" /> {busy}…</div>}
      </div>
    </div>
  );
}
