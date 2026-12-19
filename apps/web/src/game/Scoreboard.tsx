import { useState } from 'react';
import { rankValue, type GameState } from '@hexxen/engine';
import type { ScoreboardSettings } from '../lib/types.ts';
import { useT } from '../i18n/index.ts';
import { SipsTankard, WitchSigil } from '../components/BrassIcons.tsx';
import type { PlayerLook } from './players.ts';

export function Scoreboard({
  state,
  players,
  sips,
  sb,
  showSips,
  presence,
}: {
  state: GameState;
  players: Record<string, PlayerLook>;
  sips: Record<string, number>;
  sb: ScoreboardSettings;
  showSips: boolean;
  presence?: Record<string, 'offline' | 'reconnecting'> | undefined;
}) {
  const t = useT();
  const round = state.round;
  const order = round?.order ?? state.seatOrder.filter((id) => state.players[id]?.status === 'active');
  const results = new Map(round?.results.map((r) => [r.playerId, r.score]) ?? []);
  const current = round?.turn.playerId;
  const roundNo = round?.number ?? state.completedRounds;
  const [open, setOpen] = useState(false);
  const lowestRank = round?.results.length ? Math.min(...round.results.map((r) => rankValue(r.score))) : null;
  const lowest = lowestRank === null ? [] : round!.results.filter((r) => rankValue(r.score) === lowestRank);
  const gone = state.seatOrder.filter((id) => !order.includes(id) && state.players[id]?.status === 'absent');
  const foldable = order.length > 3;
  let shown = order;
  if (foldable && !open) {
    const at = current ? Math.max(0, order.indexOf(current)) : 0;
    const start = Math.max(0, Math.min(order.length - 3, at - 1));
    shown = order.slice(start, start + 3);
  }

  return (
    <section className="scoreboard" aria-label={t('settings.scoreboard')}>
      <div className="muted small" style={{ marginBottom: 2 }}>
        {t('game.round', { n: roundNo })}
      </div>
      <ol>
        {shown.map((id) => {
          const p = players[id];
          const done = results.has(id);
          const isWitch = state.witch?.playerId === id;
          const pState = presence?.[id];
          const rowClass = [id === current ? 'current' : done ? 'done' : '', pState ?? ''].filter(Boolean).join(' ');
          return (
            <li key={id} className={rowClass}>
              <span className="turn-mark" aria-hidden="true">
                {id === current ? (
                  <svg width="8" height="8" viewBox="0 0 8 8" aria-hidden="true">
                    <polygon points="1,1 7,4 1,7" fill="currentColor" />
                  </svg>
                ) : null}
              </span>
              <span className="dot" style={{ background: p?.color ?? 'var(--ink-tan)' }} aria-hidden="true" />
              <span>
                {p?.name ?? id}
                {sb.witch && isWitch && (
                  <span title={t('game.witch')} aria-label={t('game.witch')} style={{ marginLeft: 5, color: 'var(--enamel-plum)' }}>
                    <WitchSigil size={15} />
                  </span>
                )}
                {pState && (
                  <span className={`presence-tag ${pState}`}>
                    {' · '}
                    {t(pState === 'reconnecting' ? 'online.reconnectingBadge' : 'online.offline')}
                  </span>
                )}
              </span>
              <span className={`score ${sb.scores && done && results.get(id) === 21 ? 'mex' : ''}`}>
                {sb.scores ? (done ? results.get(id) : id === current ? '…' : '') : ''}
              </span>
              <span className="sips">
                {sb.sips && showSips ? (
                  <>
                    <SipsTankard size={13} />
                    <span>{sips[id] ?? 0}</span>
                  </>
                ) : null}
              </span>
            </li>
          );
        })}
        {(!foldable || open) &&
          gone.map((id) => (
            <li key={id} className="gone">
              <span className="turn-mark" aria-hidden="true" />
              <span className="dot" style={{ background: players[id]?.color ?? 'var(--ink-tan)' }} aria-hidden="true" />
              <span>
                {players[id]?.name ?? id} <span className="muted small">· {t('game.sbLeft')}</span>
              </span>
              <span className="score" />
              <span className="sips">
                {sb.sips && showSips ? (
                  <>
                    <SipsTankard size={13} />
                    <span>{sips[id] ?? 0}</span>
                  </>
                ) : null}
              </span>
            </li>
          ))}
      </ol>
      {foldable && (
        <button type="button" className="sb-fold" aria-expanded={open} onClick={() => setOpen((o) => !o)}>
          {open ? t('game.sbLess') : t('game.sbAll', { n: order.length })}
        </button>
      )}
      {sb.scores && lowest.length > 0 && (
        <div className={`sb-lowest small ${sb.sips && showSips ? 'with-sips' : ''}`}>
          <span className="sb-lowest-label">
            <span className="muted">{t('game.sbLowest')}</span>
            {lowest.map((r) => (
              <span key={r.playerId} className="sb-lowest-who">
                <span className="dot" aria-hidden="true" style={{ background: players[r.playerId]?.color ?? 'var(--ink-tan)' }} />
                {players[r.playerId]?.name ?? r.playerId}
              </span>
            ))}
          </span>
          <strong className="sb-lowest-score">{lowest[0]!.score}</strong>
          {sb.sips && showSips ? <span className="sb-lowest-pad" aria-hidden="true" /> : null}
        </div>
      )}
    </section>
  );
}
