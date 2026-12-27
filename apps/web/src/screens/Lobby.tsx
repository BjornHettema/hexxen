import { useEffect, useMemo, useRef, useState } from 'react';
import { encode } from 'uqr';
import { setBackGuard, useApp } from '../store/app.ts';
import { useData } from '../store/data.ts';
import { onlineHistoryId, roomLink, useOnline } from '../store/online.ts';
import { useT } from '../i18n/index.ts';
import { TopBar } from '../components/ui.tsx';
import { ConfirmSheet } from '../components/ConfirmSheet.tsx';
import { RoomTableEditor } from '../components/RoomTable.tsx';
import { ColorPicker, GuestForm } from '../components/GuestForm.tsx';
import { LocationField } from '../components/LocationField.tsx';
import { BellIcon, CloseIcon, LinkIcon, LocationPin } from '../components/BrassIcons.tsx';
import { BadgeStrip } from '../components/BadgeIcons.tsx';
import { isIosNonStandalone, pushSupported, subscribePush } from '../lib/push.ts';
import { playerPresence } from '../game/presence.ts';
import { errorText } from './OnlineHome.tsx';

function QrCode({ text, label }: { text: string; label: string }) {
  const qr = useMemo(() => encode(text, { ecc: 'M', border: 2 }), [text]);
  const path = useMemo(() => {
    let d = '';
    qr.data.forEach((row, y) =>
      row.forEach((on, x) => {
        if (on) d += `M${x} ${y}h1v1h-1z`;
      }),
    );
    return d;
  }, [qr]);
  return (
    <svg className="qr" viewBox={`0 0 ${qr.size} ${qr.size}`} role="img" aria-label={label} shapeRendering="crispEdges">
      <rect width={qr.size} height={qr.size} fill="var(--ink-cream)" />
      <path d={path} fill="var(--bg-room)" />
    </svg>
  );
}

export function Lobby() {
  const t = useT();
  const go = useApp((s) => s.go);
  const showHistory = useApp((s) => s.showHistory);
  const { snapshot, joined, status, error, clientId, send, leave, retryColor } = useOnline();
  const { settings, updateSettings } = useData();
  const [copied, setCopied] = useState(false);
  const copiedTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(
    () => () => {
      if (copiedTimerRef.current) clearTimeout(copiedTimerRef.current);
    },
    [],
  );
  const [locDraft, setLocDraft] = useState(snapshot?.location ?? '');
  const [pushNote, setPushNote] = useState<string | null>(null);
  const [confirmLeave, setConfirmLeave] = useState(false);
  const [kickTarget, setKickTarget] = useState<{ id: string; name: string } | null>(null);

  const terminal =
    error?.code === 'NOT_FOUND' ||
    error?.code === 'KICKED' ||
    error?.code === 'ROOM_ENDED' ||
    (status === 'closed' && snapshot?.phase === 'ended');

  const guardActive = !terminal && joined && snapshot?.phase === 'lobby';

  useEffect(() => {
    setLocDraft(snapshot?.location ?? '');
  }, [snapshot?.location]);

  useEffect(() => {
    if (!guardActive) {
      setBackGuard(null);
      return;
    }
    setBackGuard(() => {
      setConfirmLeave(true);
      return true;
    });
    return () => setBackGuard(null);
  }, [guardActive]);

  useEffect(() => {
    if (!guardActive) {
      setConfirmLeave(false);
      setKickTarget(null);
    }
  }, [guardActive]);

  const performLeave = () => {
    setBackGuard(null);
    leave(joined);
    go('online');
  };

  const exit = () => {
    if (joined) {
      setConfirmLeave(true);
      return;
    }
    leave();
    go('online');
  };

  if (terminal) {
    const endedSnap = snapshot?.phase === 'ended' && snapshot.actions.length > 0 ? snapshot : null;
    const backHome = () => {
      leave();
      go('home');
    };
    return (
      <main className="screen">
        <TopBar title={t('online.lobby')} onBack={backHome} />
        <div className="well stack">
          <p className={error ? 'error-text' : ''} role={error ? 'alert' : 'status'} style={{ margin: 0 }}>
            {error ? errorText(t, error.code, error.message) : t('online.ended')}
          </p>
          {endedSnap && (
            <button
              type="button"
              className="btn big block"
              onClick={() => {
                const id = onlineHistoryId(endedSnap);
                leave();
                showHistory(id, true);
              }}
            >
              {t('online.viewResults')}
            </button>
          )}
          <button type="button" className="btn primary big block" onClick={backHome}>
            {t('online.home')}
          </button>
        </div>
      </main>
    );
  }

  if (!joined || !snapshot) {
    const colorTaken = error?.code === 'COLOR_TAKEN';
    return (
      <main className="screen">
        <TopBar title={t('online.lobby')} onBack={exit} />
        {colorTaken ? (
          <div className="well stack">
            <p style={{ margin: 0 }}>{t('online.colorTaken')}</p>
            <ColorPicker taken={error.takenColors ?? []} label={t('profiles.color')} onPick={(c) => retryColor(c)} />
          </div>
        ) : error ? (
          <p className="error-text" role="alert">
            {errorText(t, error.code, error.message)}
          </p>
        ) : (
          <p className="muted" role="status">
            {status === 'reconnecting' ? t('online.reconnecting') : t('online.connecting')}
          </p>
        )}
      </main>
    );
  }

  const isHost = snapshot.hostId === clientId;
  const active = snapshot.players.filter((p) => !p.left);
  const presence = playerPresence(snapshot, status, clientId);
  const link = roomLink(snapshot.code);

  const message = t('online.shareMessage', { url: link, code: snapshot.code });

  const share = async () => {
    try {
      if (navigator.share) {
        await navigator.share({ title: 'Hexxen', text: message });
        return;
      }
    } catch {
      return;
    }
    try {
      await navigator.clipboard.writeText(message);
      setCopied(true);
      if (copiedTimerRef.current) clearTimeout(copiedTimerRef.current);
      copiedTimerRef.current = setTimeout(() => {
        copiedTimerRef.current = null;
        setCopied(false);
      }, 2000);
    } catch {
      setCopied(false);
    }
  };

  return (
    <main className="screen">
      <TopBar title={t('online.lobby')} onBack={exit} />
      {status !== 'open' && (
        <p className="muted small" role="status" style={{ margin: 0 }}>
          {t('online.reconnecting')}
        </p>
      )}

      <section className="well lobby-code">
        <figure className="qr-figure">
          <QrCode text={link} label={t('online.scan')} />
          <figcaption aria-hidden="true">{t('online.scan')}</figcaption>
        </figure>
        <div className="stack" style={{ alignItems: 'center' }}>
          <span className="kicker">{t('online.codeLabel')}</span>
          <strong className="room-code" aria-label={snapshot.code.split('').join(' ')}>
            {snapshot.code}
          </strong>
          <button type="button" className="btn small" onClick={share}>
            <LinkIcon size={16} />
            {copied ? t('online.copied') : t('online.share')}
          </button>
        </div>
      </section>

      <section className="oak-section">
        <strong>{t('online.players', { n: active.length })}</strong>
        <ul className="lobby-players">
          {active.map((p) => {
            const pState = presence[p.id];
            const badges = [
              p.id === snapshot.hostId ? t('online.hostBadge') : null,
              p.guest ? t('online.guestOf', { name: snapshot.players.find((o) => o.id === p.ownerId)?.name ?? '' }) : null,
              p.id === clientId ? t('online.youBadge') : null,
            ].filter(Boolean);
            return (
              <li key={p.id} className={pState ?? ''}>
                <span className="dot" aria-hidden="true" style={{ background: p.color }} />
                <span className="grow row" style={{ gap: 6, minWidth: 0 }}>
                  <span>{p.name}</span>
                  <BadgeStrip badges={p.badges} size={18} />
                </span>
                {(badges.length > 0 || pState) && (
                  <span className="muted small">
                    {badges.join(' · ')}
                    {pState && (
                      <span className={`presence-tag ${pState}`}>
                        {badges.length > 0 ? ' · ' : ''}
                        {t(pState === 'reconnecting' ? 'online.reconnectingBadge' : 'online.offline')}
                      </span>
                    )}
                  </span>
                )}
                {(isHost || (p.guest && p.ownerId === clientId)) && p.id !== clientId && (
                  <button
                    type="button"
                    className="icon-btn small"
                    aria-label={t('online.kick', { name: p.name })}
                    onClick={() => setKickTarget({ id: p.id, name: p.name })}
                  >
                    <CloseIcon size={16} />
                  </button>
                )}
              </li>
            );
          })}
        </ul>
        <GuestForm />
        {error && (
          <p className="error-text small" role="alert">
            {errorText(t, error.code, error.message)}
          </p>
        )}
      </section>

      <section className="oak-section">
        <strong>{t('online.table')}</strong>
        <RoomTableEditor snapshot={snapshot} editable={isHost} />
      </section>

      {(isHost || snapshot.location) && (
        <section className="oak-section">
          {isHost ? (
            <LocationField
              id="lobby-location"
              value={locDraft}
              onChange={setLocDraft}
              onCommit={(next) => send({ t: 'setLocation', location: next })}
            />
          ) : (
            <div className="row" style={{ gap: 8 }}>
              <LocationPin size={16} />
              <span className="muted small">{t('setup.location')}:</span>
              <strong>{snapshot.location}</strong>
            </div>
          )}
        </section>
      )}

      {pushSupported() && !settings.pushAlerts && !isIosNonStandalone() && (
        <section className="oak-section">
          <button
            type="button"
            className="btn small block"
            onClick={() => {
              void subscribePush().then((res) => {
                if (res.ok) {
                  updateSettings({ pushAlerts: true });
                  send({ t: 'pushSubscribe', subscription: res.subscription, lang: settings.lang });
                  setPushNote(t('push.enabledOk'));
                } else {
                  setPushNote(res.reason === 'denied' ? t('push.denied') : t('push.unsupported'));
                }
              });
            }}
          >
            <BellIcon size={16} />
            {t('push.enable')}
          </button>
          {pushNote && (
            <p className="muted small" role="status" style={{ margin: 0 }}>
              {pushNote}
            </p>
          )}
        </section>
      )}

      <div className="grow" />
      <div className="bottom-actions" style={{ flexDirection: 'column' }}>
        {isHost ? (
          <>
            {active.length < 2 && <p className="muted small" style={{ margin: 0, textAlign: 'center' }}>{t('online.needTwo')}</p>}
            <button type="button" className="btn primary big block" disabled={active.length < 2} onClick={() => send({ t: 'start' })}>
              {t('online.start')}
            </button>
          </>
        ) : (
          <p className="muted" style={{ margin: 0, textAlign: 'center', width: '100%' }}>
            {t('online.waitHost')}
          </p>
        )}
      </div>

      <ConfirmSheet
        open={confirmLeave}
        title={t('online.leaveTitle')}
        body={t('online.leaveConfirm')}
        confirmLabel={t('online.leave')}
        cancelLabel={t('common.cancel')}
        onConfirm={() => {
          setConfirmLeave(false);
          performLeave();
        }}
        onCancel={() => setConfirmLeave(false)}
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
    </main>
  );
}
