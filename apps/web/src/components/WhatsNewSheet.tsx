import { useEffect, useState } from 'react';
import { WHATS_NEW_ITEMS, WHATS_NEW_VERSION } from '../content/whatsNew.ts';
import { useData } from '../store/data.ts';
import { useT } from '../i18n/index.ts';
import { Sheet } from './Sheet.tsx';

export function WhatsNewSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const t = useT();
  const hideWhatsNew = useData((s) => !!s.settings.hideWhatsNew);
  const updateSettings = useData((s) => s.updateSettings);
  const [dontShowAgain, setDontShowAgain] = useState(hideWhatsNew);

  useEffect(() => {
    if (open) setDontShowAgain(hideWhatsNew);
  }, [open, hideWhatsNew]);

  const dismiss = () => {
    updateSettings({
      seenWhatsNewVersion: WHATS_NEW_VERSION,
      hideWhatsNew: dontShowAgain,
    });
    onClose();
  };

  return (
    <Sheet open={open} onClose={dismiss} title={t('whatsNew.title')} maxHeight="86dvh">
      <div className="stack" style={{ gap: 14 }}>
        <span className="kicker">{t('whatsNew.version', { version: WHATS_NEW_VERSION })}</span>
        <ul className="stack" style={{ margin: 0, paddingLeft: 20, gap: 8 }}>
          {WHATS_NEW_ITEMS.map((key) => (
            <li key={key}>{t(key)}</li>
          ))}
        </ul>
        <label className="row" style={{ gap: 10, alignItems: 'center', minHeight: 48, cursor: 'pointer' }}>
          <input
            type="checkbox"
            checked={dontShowAgain}
            onChange={(e) => setDontShowAgain(e.target.checked)}
            style={{ width: 20, height: 20, accentColor: 'var(--enamel-amber)' }}
          />
          <span className="small">{t('whatsNew.dontShowAgain')}</span>
        </label>
        <button type="button" className="btn primary big block" onClick={dismiss}>
          {t('whatsNew.close')}
        </button>
      </div>
    </Sheet>
  );
}
