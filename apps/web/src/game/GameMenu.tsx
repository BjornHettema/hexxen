import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useT } from '../i18n/index.ts';
import { useData } from '../store/data.ts';
import { SettingsBody } from '../screens/Settings.tsx';
import { RulesBody } from '../screens/Rules.tsx';
import { FeedbackDialog, type FeedbackContext } from '../components/FeedbackDialog.tsx';
import { ArrowBackIcon, CloseIcon, FeedbackIcon, ReloadIcon, RulesBook, SettingsGear } from '../components/BrassIcons.tsx';
import { reloadApp } from '../lib/reload.ts';

function UndoIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className="brass-icon">
      <path d="M9 14L4 9l5-5" />
      <path d="M20 20v-7a4 4 0 0 0-4-4H4" />
    </svg>
  );
}

export function GameMenu({
  open,
  onClose,
  onUndo,
  canUndo,
  showUndo = true,
  extra,
  quit,
  feedbackContext,
}: {
  open: boolean;
  onClose: () => void;
  onUndo: () => void;
  canUndo: boolean;
  showUndo?: boolean;
  extra?: ReactNode;
  quit: { label: string; confirm: string; run: () => void } | null;
  feedbackContext?: FeedbackContext;
}) {
  const t = useT();
  const lang = useData((s) => s.settings.lang);
  const ref = useRef<HTMLDialogElement>(null);
  const [view, setView] = useState<'main' | 'rules' | 'settings'>('main');
  const [feedbackOpen, setFeedbackOpen] = useState(false);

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
            <ArrowBackIcon size={18} />
          </button>
        )}
        <h1 id="menu-title" style={{ fontSize: '1.4rem', margin: 0, flex: 1 }}>
          {view === 'rules' ? t('rules.title') : view === 'settings' ? t('settings.title') : t('game.menu')}
        </h1>
        <button type="button" className="icon-btn" aria-label={t('common.close')} onClick={onClose}>
          <CloseIcon size={18} />
        </button>
      </div>
      {view === 'main' && (
        <div className="menu-list">
          <button type="button" className="btn block" onClick={() => setView('rules')}>
            <RulesBook size={18} />
            {t('home.rules')}
          </button>
          <button type="button" className="btn block" onClick={() => setView('settings')}>
            <SettingsGear size={18} />
            {t('home.settings')}
          </button>
          <button type="button" className="btn block" onClick={() => setFeedbackOpen(true)}>
            <FeedbackIcon size={18} />
            {t('feedback.button')}
          </button>
          <button type="button" className="btn block" onClick={reloadApp}>
            <ReloadIcon size={18} />
            {t('app.reload')}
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
              <UndoIcon />
              {t('game.undo')}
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
      <FeedbackDialog
        open={feedbackOpen}
        onClose={() => setFeedbackOpen(false)}
        context={feedbackContext ?? { screen: 'game' }}
      />
    </dialog>
  );
}
