import { useMemo, useState } from 'react';
import { encode } from 'uqr';
import { useApp } from '../store/app.ts';
import { PLAYER_COLORS } from '../store/data.ts';
import { roomLink, useOnline } from '../store/online.ts';
import { colorKey, useT } from '../i18n/index.ts';
import { TopBar } from '../components/ui.tsx';
import { RoomTableEditor } from '../components/RoomTable.tsx';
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
      <rect width={qr.size} height={qr.size} fill="#fff" />
      <path d={path} fill="#16110c" />
    </svg>
  );
}

function ColorPicker({
  taken,
  onPick,
  label,
  selected = null,
}: {
  taken: string[];
  onPick: (c: string) => void;
  label: string;
  selected?: string | null;
}) {
  const t = useT();
  return (
    <div className="swatches" role="radiogroup" aria-label={label}>
      {PLAYER_COLORS.map((c, i) => {
        const used = taken.includes(c);
        return (
          <button
            key={c}
            type="button"
            className="swatch"
            style={{ background: c }}
            disabled={used}
            aria-pressed={selected === c}
            aria-label={used ? t('profiles.colorTaken', { color: t(colorKey(i)) }) : t(colorKey(i))}
            onClick={() => onPick(c)}
          />
        );
      })}
    </div>
  );
}

export function Lobby() {
  const t = useT();
  const go = useApp((s) => s.go);
  const { snapshot, joined, status, error, clientId, profile, send, leave, retryColor, clearError } = useOnline();
  const [guestOpen, setGuestOpen] = useState(false);
  const [guestName, setGuestName] = useState('');
  const [guestColor, setGuestColor] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  const exit = () => {
    if (joined && !confirm(t('online.leaveConfirm'))) return;
    if (joined) send({ t: 'quit' });
    setTimeout(() => {
      leave();
      go('online');
    }, joined ? 150 : 0);
  };

  if (!joined || !snapshot) {
    const colorTaken = error?.code === 'COLOR_TAKEN';
    return (
      <main className="screen">
        <TopBar title={t('online.lobby')} onBack={exit} />
        {colorTaken ? (
          <div className="card stack">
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
  const link = roomLink(snapshot.code);
  const taken = active.map((p) => p.color);

  const share = async () => {
    try {
      if (navigator.share) {
        await navigator.share({ title: 'Hexxen', text: `Hexxen · ${snapshot.code}`, url: link });
        return;
      }
    } catch {
      return;
    }
    try {
      await navigator.clipboard.writeText(link);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  };

  const addGuest = () => {
    const name = guestName.trim();
    const color = guestColor && !taken.includes(guestColor) ? guestColor : PLAYER_COLORS.find((c) => !taken.includes(c));
    if (!name || !color) return;
    clearError();
    send({ t: 'addGuest', profile: { name, color, diceStyle: profile?.diceStyle ?? 'standard', pipStyle: profile?.pipStyle ?? 'pips' } });
    setGuestName('');
    setGuestColor(null);
    setGuestOpen(false);
  };

  return (
    <main className="screen">
      <TopBar title={t('online.lobby')} onBack={exit} />
      {status !== 'open' && (
        <p className="muted small" role="status" style={{ margin: 0 }}>
          {t('online.reconnecting')}
        </p>
      )}

      <div className="card lobby-code">
        <QrCode text={link} label={t('online.scan')} />
        <div className="stack" style={{ alignItems: 'center' }}>
          <span className="muted small">{t('online.codeLabel')}</span>
          <strong className="room-code" aria-label={snapshot.code.split('').join(' ')}>
            {snapshot.code}
          </strong>
          <button type="button" className="btn small" onClick={share}>
            🔗 {copied ? t('online.copied') : t('online.share')}
          </button>
        </div>
      </div>

      <div className="card stack">
        <strong>{t('online.players', { n: active.length })}</strong>
        <ul className="lobby-players">
          {active.map((p) => {
            const online = p.guest || snapshot.connected.includes(p.ownerId);
            const badges = [
              p.id === snapshot.hostId ? t('online.hostBadge') : null,
              p.guest ? t('online.guestBadge') : null,
              p.id === clientId ? t('online.youBadge') : null,
              online ? null : t('online.offline'),
            ].filter(Boolean);
            return (
              <li key={p.id} className={online ? '' : 'offline'}>
                <span className="dot" aria-hidden="true" style={{ background: p.color }} />
                <span className="grow">{p.name}</span>
                {badges.length > 0 && <span className="muted small">{badges.join(' · ')}</span>}
                {isHost && p.id !== clientId && (
                  <button
                    type="button"
                    className="icon-btn small"
                    aria-label={t('online.kick', { name: p.name })}
                    onClick={() => {
                      if (confirm(t('online.kickConfirm', { name: p.name }))) send({ t: 'removePlayer', playerId: p.id });
                    }}
                  >
                    ✕
                  </button>
                )}
              </li>
            );
          })}
        </ul>
        {isHost && !guestOpen && (
          <button type="button" className="btn small" onClick={() => setGuestOpen(true)}>
            + {t('online.addGuest')}
          </button>
        )}
        {isHost && guestOpen && (
          <div className="stack">
            <input
              type="text"
              aria-label={t('online.guestName')}
              placeholder={t('online.guestName')}
              value={guestName}
              maxLength={16}
              onChange={(e) => setGuestName(e.target.value)}
            />
            <ColorPicker taken={taken} label={t('profiles.color')} selected={guestColor} onPick={setGuestColor} />
            <div className="row">
              <button type="button" className="btn small" onClick={() => setGuestOpen(false)}>
                {t('common.cancel')}
              </button>
              <button type="button" className="btn small primary" disabled={!guestName.trim()} onClick={addGuest}>
                {t('online.add')}
              </button>
            </div>
          </div>
        )}
        {error && (
          <p className="error-text small" role="alert">
            {errorText(t, error.code, error.message)}
          </p>
        )}
      </div>

      <div className="card stack">
        <strong>{t('online.table')}</strong>
        <RoomTableEditor snapshot={snapshot} editable={isHost} />
      </div>

      <div className="bottom-actions">
        {isHost ? (
          <>
            {active.length < 2 && <p className="muted small" style={{ margin: 0, textAlign: 'center' }}>{t('online.needTwo')}</p>}
            <button type="button" className="btn primary big block" disabled={active.length < 2} onClick={() => send({ t: 'start' })}>
              {t('online.start')}
            </button>
          </>
        ) : (
          <p className="muted" style={{ textAlign: 'center' }}>
            {t('online.waitHost')}
          </p>
        )}
      </div>
    </main>
  );
}
