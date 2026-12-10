import { useEffect, useRef, useState } from 'react';
import { useOnline } from '../store/online.ts';
import { useApp } from '../store/app.ts';
import { useT } from '../i18n/index.ts';
import { RoomTableEditor } from '../components/RoomTable.tsx';
import type { GameSource } from './source.ts';

export function OnlineHud({ src, onMenu, loading = false }: { src: GameSource; onMenu: () => void; loading?: boolean }) {
  const t = useT();
  const go = useApp((s) => s.go);
  const { status, snapshot, error, leave } = useOnline();
  const [tableOpen, setTableOpen] = useState(false);

  const home = () => {
    leave();
    go('home');
  };

  const kicked = error?.code === 'KICKED';
  const ended = snapshot?.phase === 'ended';
  const pending = src.isHost && snapshot ? snapshot.pendingSeats.filter((id) => snapshot.players.some((p) => p.id === id && !p.left)) : [];

  return (
    <>
      {status !== 'open' && !kicked && !ended && (
        <div className="net-banner" role="status">
          {status === 'connecting' ? t('online.connecting') : t('online.reconnecting')}
        </div>
      )}
      {loading && !kicked && (
        <div className="hud-top">
          <span />
          <div className="hud-right">
            <button type="button" className="icon-btn" aria-label={t('game.menu')} onClick={onMenu}>
              ☰
            </button>
          </div>
        </div>
      )}
      {pending.length > 0 && !ended && (
        <button type="button" className="btn small pending-banner" onClick={() => setTableOpen(true)}>
          🪑 {t('online.placeChair')}
        </button>
      )}
      {(kicked || ended) && (
        <section className="pass-screen" aria-labelledby="online-over">
          <h1 id="online-over" className="name" style={{ fontSize: '2rem' }}>
            {kicked ? t('online.kicked') : t('online.ended')}
          </h1>
          {ended && <p className="muted">{t('online.endedBody')}</p>}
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
          ✕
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
  if (!snapshot) return null;

  const current = src.state?.round?.turn.playerId ?? null;
  const others = snapshot.players.filter((p) => !p.left && p.id !== clientId);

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
          ⏭ {t('online.skip', { name: src.players[current]?.name ?? '' })}
        </button>
      )}
      {src.isHost && (
        <button type="button" className="btn block" onClick={() => setTableOpen(true)}>
          🪑 {t('online.table')}
        </button>
      )}
      {src.isHost && others.length > 0 && (
        <div className="card stack" style={{ padding: 10 }}>
          {others.map((p) => (
            <div key={p.id} className="row" style={{ justifyContent: 'space-between' }}>
              <span>
                <span className="dot" aria-hidden="true" style={{ background: p.color, display: 'inline-block', marginRight: 8 }} />
                {p.name}
                {!p.guest && !snapshot.connected.includes(p.ownerId) ? ` · ${t('online.offline')}` : ''}
              </span>
              <button
                type="button"
                className="btn small danger"
                aria-label={t('online.kick', { name: p.name })}
                onClick={() => {
                  if (confirm(t('online.kickConfirm', { name: p.name }))) send({ t: 'removePlayer', playerId: p.id });
                }}
              >
                ✕
              </button>
            </div>
          ))}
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
