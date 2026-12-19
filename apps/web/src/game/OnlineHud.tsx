import { useEffect, useRef, useState } from 'react';
import { onlineHistoryId, useOnline } from '../store/online.ts';
import { useApp } from '../store/app.ts';
import { useT } from '../i18n/index.ts';
import { RoomTableEditor } from '../components/RoomTable.tsx';
import { GuestForm } from '../components/GuestForm.tsx';
import { LocationField } from '../components/LocationField.tsx';
import { CameraSeatIcon, CloseIcon, MenuLinesIcon, TableTopIcon } from '../components/BrassIcons.tsx';
import type { GameSource } from './source.ts';

function SkipIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className="brass-icon">
      <polygon points="5,5 15,12 5,19" fill="var(--brass)" fillOpacity="0.18" />
      <line x1="19" y1="5" x2="19" y2="19" />
    </svg>
  );
}

export function OnlineHud({ src, onMenu, loading = false }: { src: GameSource; onMenu: () => void; loading?: boolean }) {
  const t = useT();
  const go = useApp((s) => s.go);
  const showHistory = useApp((s) => s.showHistory);
  const { status, snapshot, error, leave } = useOnline();
  const [tableOpen, setTableOpen] = useState(false);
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
  const pending = src.isHost && snapshot ? snapshot.pendingSeats.filter((id) => snapshot.players.some((p) => p.id === id && !p.left)) : [];

  return (
    <>
      {trying && !kicked && !ended && !missing && (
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
        <button type="button" className="btn small pending-banner" onClick={() => setTableOpen(true)}>
          <CameraSeatIcon size={18} />
          {t('online.placeChair')}
        </button>
      )}
      {(kicked || ended || missing) && (
        <section className="pass-screen room-over" style={{ '--player': 'var(--enamel-amber)' } as React.CSSProperties} aria-labelledby="online-over">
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
                leave();
                showHistory(id, true);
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
      {snapshot && src.isHost && <TableDialog open={tableOpen} onClose={() => setTableOpen(false)} />}
    </>
  );
}

export function TableDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const t = useT();
  const snapshot = useOnline((s) => s.snapshot);
  const ref = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);

  return (
    <dialog ref={ref} aria-labelledby="table-title" onClose={onClose} style={{ maxHeight: '90dvh' }}>
      <div className="row" style={{ marginBottom: 12 }}>
        <h1 id="table-title" style={{ fontSize: '1.4rem', margin: 0, flex: 1 }}>
          {t('online.table')}
        </h1>
        <button type="button" className="icon-btn" aria-label={t('common.close')} onClick={onClose}>
          <CloseIcon size={18} />
        </button>
      </div>
      {open && snapshot && <RoomTableEditor snapshot={snapshot} editable />}
      <button type="button" className="btn primary block" style={{ marginTop: 12 }} onClick={onClose}>
        {t('common.save')}
      </button>
    </dialog>
  );
}

export function OnlineMenuItems({ src, onDone }: { src: GameSource; onDone: () => void }) {
  const t = useT();
  const go = useApp((s) => s.go);
  const { snapshot, clientId, send, leave } = useOnline();
  const [tableOpen, setTableOpen] = useState(false);
  const [locDraft, setLocDraft] = useState(snapshot?.location ?? '');
  useEffect(() => {
    setLocDraft(snapshot?.location ?? '');
  }, [snapshot?.location]);
  if (!snapshot) return null;

  const current = src.state?.round?.turn.playerId ?? null;
  const others = snapshot.players.filter((p) => !p.left && p.id !== clientId && (src.isHost || (p.guest && p.ownerId === clientId)));

  const quit = () => {
    if (src.isHost) {
      if (!confirm(t('online.endConfirm'))) return;
      send({ t: 'end' });
      onDone();
      return;
    }
    if (!confirm(t('online.leaveConfirm'))) return;
    send({ t: 'quit' });
    setTimeout(() => {
      leave();
      go('home');
    }, 150);
  };

  return (
    <>
      {src.isHost && current && (
        <button
          type="button"
          className="btn block"
          onClick={() => {
            send({ t: 'skip' });
            onDone();
          }}
        >
          <SkipIcon />
          {t('online.skip', { name: src.players[current]?.name ?? '' })}
        </button>
      )}
      {src.isHost && (
        <button type="button" className="btn block" onClick={() => setTableOpen(true)}>
          <TableTopIcon size={18} />
          {t('online.table')}
        </button>
      )}
      {src.isHost && (
        <LocationField
          id="menu-location"
          value={locDraft}
          onChange={setLocDraft}
          onCommit={(next) => send({ t: 'setLocation', location: next })}
        />
      )}
      <GuestForm />
      {others.length > 0 && (
        <div className="well stack" style={{ padding: 10 }}>
          {others.map((p) => {
            const pState = src.presence?.[p.id];
            return (
              <div key={p.id} className="row" style={{ justifyContent: 'space-between' }}>
                <span>
                  <span className="dot" aria-hidden="true" style={{ background: p.color, display: 'inline-block', marginRight: 8 }} />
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
                  onClick={() => {
                    if (confirm(t('online.kickConfirm', { name: p.name }))) send({ t: 'removePlayer', playerId: p.id });
                  }}
                >
                  <CloseIcon size={16} />
                </button>
              </div>
            );
          })}
        </div>
      )}
      <p className="muted small" style={{ margin: 0, textAlign: 'center' }}>
        {t('online.code', { code: snapshot.code })}
      </p>
      <button type="button" className="btn block danger" onClick={quit}>
        {src.isHost ? t('online.end') : t('online.leave')}
      </button>
      {src.isHost && <TableDialog open={tableOpen} onClose={() => setTableOpen(false)} />}
    </>
  );
}
