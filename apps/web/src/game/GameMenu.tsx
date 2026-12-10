import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useT } from '../i18n/index.ts';
import { useData } from '../store/data.ts';
import { SettingsBody } from '../screens/Settings.tsx';
import { RulesBody } from '../screens/Rules.tsx';

export function GameMenu({
  open,
  onClose,
  onUndo,
  canUndo,
  showUndo = true,
  extra,
  quit,
}: {
  open: boolean;
  onClose: () => void;
  onUndo: () => void;
  canUndo: boolean;
  showUndo?: boolean;
  extra?: ReactNode;
  quit: { label: string; confirm: string; run: () => void } | null;
}) {
  const t = useT();
  const lang = useData((s) => s.settings.lang);
  const ref = useRef<HTMLDialogElement>(null);
  const [view, setView] = useState<'main' | 'rules' | 'settings'>('main');

  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) {
      setView('main');
      d.showModal();
    }
    if (!open && d.open) d.close();
  }, [open]);

  return (
    <dialog ref={ref} aria-labelledby="menu-title" onClose={onClose} style={{ maxHeight: '86dvh' }}>
      <div className="row" style={{ marginBottom: 12 }}>
        {view !== 'main' && (
          <button type="button" className="icon-btn" aria-label={t('common.back')} onClick={() => setView('main')}>
            ←
          </button>
        )}
        <h1 id="menu-title" style={{ fontSize: '1.4rem', margin: 0, flex: 1 }}>
          {view === 'rules' ? t('rules.title') : view === 'settings' ? t('settings.title') : t('game.menu')}
        </h1>
        <button type="button" className="icon-btn" aria-label={t('common.close')} onClick={onClose}>
          ✕
        </button>
      </div>
      {view === 'main' && (
        <div className="menu-list">
          <button type="button" className="btn block" onClick={() => setView('rules')}>
            {t('home.rules')}
          </button>
          <button type="button" className="btn block" onClick={() => setView('settings')}>
            {t('home.settings')}
          </button>
          {showUndo && (
            <button
              type="button"
              className="btn block"
              disabled={!canUndo}
              onClick={() => {
                onUndo();
                onClose();
              }}
            >
              ↶ {t('game.undo')}
            </button>
          )}
          {extra}
          {quit && (
            <button
              type="button"
              className="btn block danger"
              onClick={() => {
                if (confirm(quit.confirm)) quit.run();
              }}
            >
              {quit.label}
            </button>
          )}
        </div>
      )}
      {view === 'rules' && <RulesBody lang={lang} />}
      {view === 'settings' && (
        <div className="stack">
          <SettingsBody />
        </div>
      )}
    </dialog>
  );
}
