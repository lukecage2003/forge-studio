import { useEffect, useState } from 'react';

import { onToast, type ToastItem as T } from '../lib/toast';

export function Toasts() {
  const [items, setItems] = useState<T[]>([]);
  useEffect(() => {
    return onToast((t) => {
      setItems((x) => [...x, t]);
      setTimeout(() => setItems((x) => x.filter((i) => i.id !== t.id)), t.tone === 'error' ? 6000 : 3200);
    });
  }, []);
  return (
    <div className="toasts" role="status" aria-live="polite">
      {items.map((t) => (
        <div key={t.id} className={`toast ${t.tone}`}>{t.text}</div>
      ))}
    </div>
  );
}
