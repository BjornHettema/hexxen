import { useEffect, useState, type CSSProperties } from 'react';
import { onlineHistoryId, useOnline } from '../store/online.ts';
import { useApp } from '../store/app.ts';
import { useT } from '../i18n/index.ts';
import { RoomTableEditor } from '../components/RoomTable.tsx';
import { GuestForm } from '../components/GuestForm.tsx';
import { LocationField } from '../components/LocationField.tsx';
import { RoomInviteSheet } from '../components/RoomInviteSheet.tsx';
import { RoomNotices } from '../components/RoomNotices.tsx';
import { Sheet } from '../components/Sheet.tsx';
import { ConfirmSheet } from '../components/ConfirmSheet.tsx';
import {
  CameraSeatIcon,
  ChevronRightIcon,
  CloseIcon,
  LinkIcon,
  MenuLinesIcon,
  SkipIcon,
  TableTopIcon,
} from '../components/BrassIcons.tsx';
import type { GameSource } from './source.ts';
import type { GameMenuOnlineProps } from './GameMenu.tsx';

export function OnlineHud({
  src,
  onMenu,
  onOpenTable,
  loading = false,
}: {
  src: GameSource;
  onMenu: () => void;
  onOpenTable: () => void;
  loading?: boolean;
}) {
  const t = useT();
  const go = useApp((s) => s.go);
  const showHistory = useApp((s) => s.showHistory);
  const { status, snapshot, error, inviteOpen, setInviteOpen, leave } = useOnline();
  const [stuck, setStuck] = useState(false);
  const trying = status === 'connecting' || status === 'reconnecting';

  useEffect(() => {
    if (!trying) {
      setStuck(false);
      return;
    }
    const timer = setTimeout(() => setStuck(true), 10000);
    return () => clearTimeout(timer);
  }, [trying]);

  const home = () => {
    leave();
    go('home');
  };

  const kicked = error?.code === 'KICKED';
  const missing = error?.code === 'NOT_FOUND';
  const ended = snapshot?.phase === 'ended' || error?.code === 'ROOM_ENDED';
  const terminal = kicked || ended || missing;
  const pending = src.isHost && snapshot ? snapshot.pendingSeats.filter((id) => snapshot.players.some((p) => p.id === id && !p.left)) : [];

  return (
    <>
      <RoomNotices />
      {trying && !terminal && (
        <div className="net-banner" role="status">
          <span>{status === 'connecting' ? t('online.connecting') : t('online.reconnecting')}</span>
          {stuck && (
            <button type="button" className="btn small" onClick={home}>
              {t('online.home')}
            </button>
          )}
        </div>
      )}
      {loading && !kicked && !missing && (
        <div className="hud-top">
          <span />
          <div className="hud-right">
            <button type="button" className="icon-btn" aria-label={t('game.menu')} onClick={onMenu}>
              <MenuLinesIcon />
            </button>
          </div>
        </div>
      )}
      {pending.length > 0 && !ended && (
        <button type="button" className="btn small pending-banner" onClick={onOpenTable}>
          <CameraSeatIcon size={18} />
          {t('online.placeChair')}
        </button>
      )}
      {snapshot && !terminal && (
        <RoomInviteSheet open={inviteOpen} code={snapshot.code} inviteKey={snapshot.inviteKey} onClose={() => setInviteOpen(false)} />
      )}
      {terminal && (
        <section className="pass-screen room-over" style={{ '--player': 'var(--enamel-amber)' } as CSSProperties} aria-labelledby="online-over">
          <h1 id="online-over" className="name" style={{ fontSize: '2rem' }}>
            {kicked ? t('online.kicked') : missing ? t('online.error.NOT_FOUND') : t('online.ended')}
          </h1>
          {ended && !missing && !kicked && <p className="muted">{t('online.endedBody')}</p>}
          {ended && !missing && !kicked && snapshot && snapshot.actions.length > 0 && (
            <button
              type="button"
              className="btn big block"
              onClick={() => {
                const id = onlineHistoryId(snapshot);
                showHistory(id, true);
                leave();
              }}
            >
              {t('online.viewResults')}
            </button>
          )}
          <button type="button" className="btn primary big block" onClick={home}>
            {t('online.home')}
          </button>
        </section>
      )}
    </>
  );
}

export function TableDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const t = useT();
  const snapshot = useOnline((s) => s.snapshot);

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title={t('online.table')}
      titleId="table-title"
      maxHeight="90dvh"
      footer={
        <button type="button" className="btn primary block" onClick={onClose}>
          {t('common.save')}
        </button>
      }
    >
      {snapshot && <RoomTableEditor snapshot={snapshot} editable />}
    </Sheet>
  );
}

export function useOnlineMenu(src: GameSource, onDone: () => void, onOpenTable: () => void): GameMenuOnlineProps | null {
  const t = useT();
  const go = useApp((s) => s.go);
  const { snapshot, clientId, error, send, leave, setInviteOpen } = useOnline();
  const [pendingAction, setPendingAction] = useState<'end' | 'leave' | null>(null);
  const [kickTarget, setKickTarget] = useState<{ id: string; name: string } | null>(null);
  const [locDraft, setLocDraft] = useState(snapshot?.location ?? '');

  useEffect(() => {
    setLocDraft(snapshot?.location ?? '');
  }, [snapshot?.location]);

  const kicked = error?.code === 'KICKED';
  const missing = error?.code === 'NOT_FOUND';
  const ended = snapshot?.phase === 'ended' || error?.code === 'ROOM_ENDED';
  const terminal = kicked || ended || missing;

  useEffect(() => {
    if (!src.online || terminal) {
      setPendingAction(null);
      setKickTarget(null);
    }
  }, [src.online, terminal]);

  if (!src.online || !snapshot) return null;

  const current = src.state?.round?.turn.playerId ?? null;
  const others = snapshot.players.filter((p) => {
    if (p.left) return false;
    const isMe = !p.guest && (p.id === clientId || p.ownerId === clientId);
    if (isMe) return false;
    return src.isHost || (p.guest && p.ownerId === clientId);
  });

  const roomGroupItems = (
    <>
      {snapshot.phase !== 'ended' && (
        <button
          type="button"
          className="menu-item"
          onClick={() => {
            onDone();
            setInviteOpen(true);
          }}
        >
          <LinkIcon size={18} />
          <span className="grow">{t('online.inviteQr')}</span>
          <ChevronRightIcon size={16} />
        </button>
      )}
      {src.isHost && current && (
        <button
          type="button"
          className="menu-item"
          onClick={() => {
            send({ t: 'skip' });
            onDone();
          }}
        >
          <SkipIcon size={18} />
          <span className="grow">{t('online.skip', { name: src.players[current]?.name ?? '' })}</span>
        </button>
      )}
      {src.isHost && (
        <button type="button" className="menu-item" onClick={onOpenTable}>
          <TableTopIcon size={18} />
          <span className="grow">{t('online.table')}</span>
          <ChevronRightIcon size={16} />
        </button>
      )}
      {src.isHost && (
        <div className="menu-group-pad">
          <LocationField
            id="menu-location"
            value={locDraft}
            onChange={setLocDraft}
            onCommit={(next) => send({ t: 'setLocation', location: next })}
          />
        </div>
      )}
      {snapshot.phase !== 'ended' && (
        <div className="menu-group-pad">
          <GuestForm />
        </div>
      )}
    </>
  );

  const dialogs = (
    <>
      <ConfirmSheet
        open={pendingAction === 'end'}
        title={t('online.endTitle')}
        body={t('online.endConfirm')}
        confirmLabel={t('game.endGame')}
        cancelLabel={t('common.cancel')}
        onConfirm={() => {
          setPendingAction(null);
          send({ t: 'end' });
          onDone();
        }}
        onCancel={() => setPendingAction(null)}
      />
      <ConfirmSheet
        open={pendingAction === 'leave'}
        title={t('online.leaveTitle')}
        body={t('online.leaveConfirm')}
        confirmLabel={t('online.leave')}
        cancelLabel={t('common.cancel')}
        onConfirm={() => {
          setPendingAction(null);
          onDone();
          leave(true);
          go('home');
        }}
        onCancel={() => setPendingAction(null)}
      />
      <ConfirmSheet
        open={kickTarget !== null}
        title={t('online.kickTitle')}
        body={t('online.kickConfirm', { name: kickTarget?.name ?? '' })}
        confirmLabel={t('online.kickAction')}
        cancelLabel={t('common.cancel')}
        onConfirm={() => {
          if (kickTarget) send({ t: 'removePlayer', playerId: kickTarget.id });
          setKickTarget(null);
        }}
        onCancel={() => setKickTarget(null)}
      />
    </>
  );

  return {
    roomCode: snapshot.code,
    roomGroupItems,
    managePlayers:
      others.length > 0
        ? {
            count: others.length,
            render: () => (
              <div className="menu-group">
                {others.map((p) => {
                  const pState = src.presence?.[p.id];
                  return (
                    <div key={p.id} className="menu-item">
                      <span className="dot" aria-hidden="true" style={{ background: p.color }} />
                      <span className="grow">
                        {p.name}
                        {pState && (
                          <span className={`presence-tag ${pState}`}>
                            {' · '}
                            {t(pState === 'reconnecting' ? 'online.reconnectingBadge' : 'online.offline')}
                          </span>
                        )}
                      </span>
                      <button
                        type="button"
                        className="btn small danger"
                        aria-label={t('online.kick', { name: p.name })}
                        onClick={() => setKickTarget({ id: p.id, name: p.name })}
                      >
                        <CloseIcon size={16} />
                      </button>
                    </div>
                  );
                })}
              </div>
            ),
          }
        : undefined,
    dangerAction: {
      label: src.isHost ? t('online.end') : t('online.leave'),
      onTrigger: () => setPendingAction(src.isHost ? 'end' : 'leave'),
    },
    dialogs,
  };
}
