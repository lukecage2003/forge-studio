import { useEffect, useRef, useState } from 'react';
import { Loader2 } from 'lucide-react';
import { HAND_FONT, hasHand } from '../engine/livingSubs';
import { download } from '../lib/util';

const TRY = 'Tout a commencé ce soir-là, à 3 h 27 !';

/** the big words in the user's own handwriting: a sheet to print, a photo of it, and that's all */
export function MyHand({ onKept, onGone }: { onKept: () => void; onGone: () => void }) {
  const file = useRef<HTMLInputElement>(null), [busy, setBusy] = useState(false), [msg, setMsg] = useState(''), [n, setN] = useState(0);
  const read = async (f: File) => {
    setBusy(true); setMsg('');
    try {
      const H = await import('../engine/myHand'), img = await createImageBitmap(f, { imageOrientation: 'from-image' });
      // the page is drawn once more before the long work, so that the wait is seen
      await new Promise((ok) => setTimeout(ok, 30));
      const r = await H.keepHand(H.readSheet(img, img.width, img.height)); img.close();
      setMsg(r.missing.length ? `${r.n} lettres lues. Restées vides : ${r.missing.slice(0, 20).join(' ')}` : `${r.n} lettres lues, tout y est.`); setN((x) => x + 1); onKept();
    } catch (e) { setMsg(`Pas réussi : ${(e as Error).message}.`); }
    setBusy(false);
  };
  const has = hasHand();
  useEffect(() => { if (has) void import('../engine/myHand').then((m) => m.loadHand()); }, [has]);
  return (
    <details className="my-hand">
      <summary>{has ? 'Refaire « Mon écriture »' : 'Les mots forts avec ton écriture'}</summary>
      {has && <p key={n} className="my-hand-try" style={{ fontFamily: `"${HAND_FONT}", "Comic Neue", cursive` }}>{TRY}</p>}
      <p className="hint">Imprime la feuille, écris au feutre noir, une photo : Forge en fait ta police. Tout reste sur cet ordinateur.</p>
      <div className="row-gap">
        <button className="btn sm" onClick={() => void import('../engine/myHand').then(async (m) => download(await m.sheetPdf(), 'forge-mon-ecriture.pdf'))}>1. La feuille</button>
        <button className="btn sm primary" disabled={busy} onClick={() => file.current?.click()}>{busy ? <><Loader2 size={13} className="spin" /> Lecture…</> : '2. Ma photo'}</button>
        {has && <button className="btn sm ghost danger" onClick={() => void import('../engine/myHand').then((m) => { m.forgetHand(); setMsg(''); setN((x) => x + 1); onGone(); })}>Oublier</button>}
      </div>
      <input ref={file} type="file" accept="image/*" hidden aria-label="Photo de la feuille d’écriture" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) void read(f); }} />
      {msg && <p className="hint" role="status">{msg}</p>}
    </details>
  );
}
