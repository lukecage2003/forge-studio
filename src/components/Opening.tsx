import { useEffect, useState, useSyncExternalStore } from 'react';
import { onOpening, openingStep } from '../lib/opening';
import { Mark } from '../brand/Logo';

/** the logo while Forge opens; after a few seconds, what is being waited for and a way out */
export function Opening() {
  const step = useSyncExternalStore(onOpening, openingStep), [long, setLong] = useState(false);
  useEffect(() => { const t = window.setTimeout(() => setLong(true), 6000); return () => window.clearTimeout(t); }, []);
  return (
    <div className="boot">
      <div className="boot-mark"><Mark size={56} /></div>
      {long && <div className="boot-wait" role="status">
        <p>Forge s’ouvre{step ? ` : ${step}` : ''}…</p>
        <button className="btn sm" onClick={() => location.reload()}>Recharger</button>
      </div>}
    </div>
  );
}
