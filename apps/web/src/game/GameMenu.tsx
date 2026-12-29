import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useT } from '../i18n/index.ts';
import { useData } from '../store/data.ts';
import { BuildVersionLine, SettingsBody } from '../screens/Settings.tsx';
import { RulesBody } from '../screens/Rules.tsx';
import { FeedbackDialog, type FeedbackContext } from '../components/FeedbackDialog.tsx';
import { Sheet } from '../components/Sheet.tsx';
import { ConfirmSheet } from '../components/ConfirmSheet.tsx';
import {
  ArrowBackIcon,
  ChevronRightIcon,
  CloseIcon,
  FeedbackIcon,
  LinkIcon,
  ReloadIcon,
  RulesBook,
  SettingsGear,
  UndoIcon,
  UsersGroup,
} from '../components/BrassIcons.tsx';
import { reloadApp } from '../lib/reload.ts';

export interface GameMenuOnlineProps {
  roomCode: string;
  roomGroupItems: ReactNode;
  managePlayers?:
    | {
        count: number;
        render: () => ReactNode;
      }
    | undefined;
  dangerAction: {
    label: string;
    onTrigger: () => void;
  };
  dialogs: ReactNode;
}

export interface GameMenuProps {
  open: boolean;
  onClose: () => void;
  onUndo: () => void;
  canUndo: boolean;
  showUndo?: boolean | undefined;
  online?: GameMenuOnlineProps | null | undefined;
  localInvite?:
    | {
        busy: boolean;
        error: string | null;
        onTrigger: () => void;
      }
    | undefined;
  quit?: { title?: string | undefined; label: string; confirm: string; run: () => void; direct?: boolean | undefined } | null | undefined;
  feedbackContext?: FeedbackContext | undefined;
}

type MenuView = 'main' | 'rules' | 'settings' | 'managePlayers';

export function GameMenu({
  open,
  onClose,
  onUndo,
  canUndo,
  showUndo = true,
  online,
  localInvite,
  quit,
  feedbackContext,
}: GameMenuProps) {
  const t = useT();
  const lang = useData((s) => s.settings.lang);
  const [view, setView] = useState<MenuView>('main');
  const [feedbackOpen, setFeedbackOpen] = useState(false);
  const [confirmQuit, setConfirmQuit] = useState(false);
  const [confirmReload, setConfirmReload] = useState(false);
  const bodyRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (open) {
      setView('main');
    } else {
      setConfirmQuit(false);
      setConfirmReload(false);
      setFeedbackOpen(false);
    }
  }, [open]);

  const activeView: MenuView = view === 'managePlayers' && !online?.managePlayers ? 'main' : view;

  useEffect(() => {
    const scrollEl = bodyRef.current?.closest('.sheet-scroll');
    if (scrollEl) scrollEl.scrollTop = 0;
  }, [activeView, open]);

  const headerTitle =
    activeView === 'rules'
      ? t('rules.title')
      : activeView === 'settings'
        ? t('settings.title')
        : activeView === 'managePlayers'
          ? t('menu.managePlayers')
          : t('game.menu');

  const header = (
    <div className="sheet-header">
      {activeView !== 'main' ? (
        <button type="button" className="icon-btn" aria-label={t('common.back')} onClick={() => setView('main')}>
          <ArrowBackIcon size={18} />
        </button>
      ) : (
        <span />
      )}
      <h1 id="menu-title">{headerTitle}</h1>
      <button type="button" className="icon-btn" aria-label={t('common.close')} onClick={onClose}>
        <CloseIcon size={18} />
      </button>
    </div>
  );

  const footer =
    activeView === 'main' ? (
      quit ? (
        <button
          type="button"
          className="btn danger block"
          onClick={() => {
            if (quit.direct) {
              onClose();
              quit.run();
            } else {
              setConfirmQuit(true);
            }
          }}
        >
          {quit.label}
        </button>
      ) : online ? (
        <button type="button" className="btn danger block" onClick={online.dangerAction.onTrigger}>
          {online.dangerAction.label}
        </button>
      ) : undefined
    ) : undefined;

  return (
    <>
      <Sheet open={open} onClose={onClose} maxHeight="88dvh" titleId="menu-title" header={header} footer={footer}>
        <div ref={bodyRef}>
          {activeView === 'main' && (
            <div className="stack">
              <div className="menu-quick">
                {showUndo && (
                  <button
                    type="button"
                    className="menu-quick-btn"
                    aria-label={t('game.undo')}
                    disabled={!canUndo}
                    onClick={() => {
                      onUndo();
                      onClose();
                    }}
                  >
                    <UndoIcon size={20} />
                    <span className="menu-quick-label">{t('game.undoShort')}</span>
                  </button>
                )}
                <button type="button" className="menu-quick-btn" onClick={() => setView('rules')}>
                  <RulesBook size={20} />
                  <span className="menu-quick-label">{t('home.rules')}</span>
                </button>
                <button type="button" className="menu-quick-btn" onClick={() => setView('settings')}>
                  <SettingsGear size={20} />
                  <span className="menu-quick-label">{t('home.settings')}</span>
                </button>
              </div>

              {!online && localInvite && (
                <div className="menu-group">
                  <div className="menu-group-title kicker">{t('menu.tableGroup')}</div>
                  <button type="button" className="menu-item" disabled={localInvite.busy} onClick={localInvite.onTrigger}>
                    <LinkIcon size={18} />
                    <span className="grow">{localInvite.busy ? t('online.connecting') : t('online.invitePhones')}</span>
                    <ChevronRightIcon size={16} />
                  </button>
                  {localInvite.error && (
                    <p className="error-text small menu-group-pad" role="alert" style={{ margin: 0 }}>
                      {localInvite.error}
                    </p>
                  )}
                </div>
              )}

              {online && (
                <div className="menu-group">
                  <div className="menu-group-title kicker">{t('menu.roomGroup', { code: online.roomCode })}</div>
                  {online.roomGroupItems}
                  {online.managePlayers && (
                    <button type="button" className="menu-item" onClick={() => setView('managePlayers')}>
                      <UsersGroup size={18} />
                      <span className="grow">{t('menu.managePlayers')}</span>
                      <span className="menu-badge">{online.managePlayers.count}</span>
                      <ChevronRightIcon size={16} />
                    </button>
                  )}
                </div>
              )}

              <div className="menu-group">
                <div className="menu-group-title kicker">{t('menu.appGroup')}</div>
                <button type="button" className="menu-item" onClick={() => setFeedbackOpen(true)}>
                  <FeedbackIcon size={18} />
                  <span className="grow">{t('feedback.button')}</span>
                  <ChevronRightIcon size={16} />
                </button>
                <button type="button" className="menu-item" onClick={() => setConfirmReload(true)}>
                  <ReloadIcon size={18} />
                  <span className="grow">{t('app.reload')}</span>
                  <ChevronRightIcon size={16} />
                </button>
              </div>
            </div>
          )}

          {activeView !== 'main' && (
            <div key={activeView} className="menu-subview">
              {activeView === 'rules' && <RulesBody lang={lang} />}
              {activeView === 'settings' && (
                <div className="stack">
                  <SettingsBody mode="inGame" />
                  <BuildVersionLine />
                </div>
              )}
              {activeView === 'managePlayers' && online?.managePlayers?.render()}
            </div>
          )}
        </div>
      </Sheet>

      <FeedbackDialog
        open={feedbackOpen}
        onClose={() => setFeedbackOpen(false)}
        context={feedbackContext ?? { screen: 'game' }}
      />
      <ConfirmSheet
        open={confirmReload}
        tone="primary"
        title={t('app.reloadTitle')}
        body={t('app.reloadConfirm')}
        confirmLabel={t('app.reload')}
        cancelLabel={t('common.cancel')}
        onConfirm={() => {
          setConfirmReload(false);
          reloadApp();
        }}
        onCancel={() => setConfirmReload(false)}
      />
      {online?.dialogs}
      {quit && (
        <ConfirmSheet
          open={confirmQuit}
          title={quit.title ?? quit.label}
          body={quit.confirm}
          confirmLabel={quit.label}
          cancelLabel={t('common.cancel')}
          onConfirm={() => {
            setConfirmQuit(false);
            onClose();
            quit.run();
          }}
          onCancel={() => setConfirmQuit(false)}
        />
      )}
    </>
  );
}
