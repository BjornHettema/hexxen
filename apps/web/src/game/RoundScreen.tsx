import { nextRoundStarter, sipsByPlayer, type GameEvent, type GameState } from '@hexxen/engine';
import { useT } from '../i18n/index.ts';
import { CowardMark, SipsTankard } from '../components/BrassIcons.tsx';
import type { PlayerLook } from './players.ts';

type RoundEnded = Extract<GameEvent, { type: 'roundEnded' }>;

export function RoundScreen({
  state,
  lastRound,
  players,
  events,
  showSips,
  online = false,
  startRole = 'starter',
  presence,
  onStart,
  onEnd,
}: {
  state: GameState;
  lastRound: RoundEnded | null;
  players: Record<string, PlayerLook>;
  events: GameEvent[];
  showSips: boolean;
  online?: boolean;
  startRole?: 'starter' | 'host' | 'none';
  presence?: Record<string, 'offline' | 'reconnecting'> | undefined;
  onStart: () => void;
  onEnd?: (() => void) | undefined;
}) {
  const t = useT();
  const nextNo = state.completedRounds + 1;
  const starter = nextRoundStarter(state) ?? state.lastRoundFinalPlayer;
  const starterName = starter ? (players[starter]?.name ?? '') : '';
  const starterState = starter ? presence?.[starter] : undefined;
  const shownRound = lastRound ?? (state.round ? null : ([...events].reverse().find((e): e is RoundEnded => e.type === 'roundEnded') ?? null));
  const roundSips = shownRound ? sipsByPlayer(events.filter((e) => e.type === 'drink' && e.round === shownRound.round)) : {};
  const has21 = !!shownRound?.results.some((r) => r.score === 21);

  return (
    <section className="round-screen" aria-labelledby="round-title">
      {has21 && (
        <img
          className="plaque-badge-21"
          src="/art/plaque-07-twentyone.webp"
          alt=""
          width={132}
          height={132}
          aria-hidden="true"
          decoding="async"
        />
      )}
      <h1 id="round-title">{shownRound ? t('game.roundOver', { n: shownRound.round }) : t('game.round', { n: nextNo })}</h1>
      {shownRound && (
        <div className="well">
          <table className="summary-table">
            <tbody>
              {shownRound.results.map((r) => {
                const lowest = shownRound.lowest.includes(r.playerId);
                const pState = presence?.[r.playerId];
                return (
                  <tr key={r.playerId} className={lowest ? 'lowest' : ''}>
                    <td>
                      <span
                        className="dot"
                        aria-hidden="true"
                        style={{ background: players[r.playerId]?.color, display: 'inline-block', marginRight: 8 }}
                      />
                      {players[r.playerId]?.name}
                      {r.coward && (
                        <span style={{ marginLeft: 6, color: 'var(--enamel-rust)' }} aria-hidden="true">
                          <CowardMark size={15} />
                        </span>
                      )}
                      {lowest ? ` · ${t('game.lowest')}` : ''}
                      {pState && (
                        <span className={`presence-tag ${pState}`}>
                          {' · '}
                          {t(pState === 'reconnecting' ? 'online.reconnectingBadge' : 'online.offline')}
                        </span>
                      )}
                    </td>
                    {showSips && (
                      <td className="num muted" title={t('game.roundSips')}>
                        {roundSips[r.playerId] ? (
                          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                            +{roundSips[r.playerId]}
                            <SipsTankard size={14} />
                          </span>
                        ) : (
                          ''
                        )}
                      </td>
                    )}
                    <td className="num">{r.score === 21 ? <span className="mex">21</span> : r.score}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      <div className="next">
        <span className="muted">{t('game.startRoundWho', { n: nextNo })}</span>
        <strong style={{ color: starter ? players[starter]?.color : undefined }}>
          {t('game.whoStarts', { name: starterName })}
          {starterState && (
            <span className={`presence-tag ${starterState}`}>
              {' · '}
              {t(starterState === 'reconnecting' ? 'online.reconnectingBadge' : 'online.offline')}
            </span>
          )}
        </strong>
        {!online && <span className="muted small">{t('game.keepPhone')}</span>}
        {startRole !== 'starter' && <span className="muted small">{t('online.waitStart', { name: starterName })}</span>}
      </div>
      {startRole === 'starter' && (
        <button type="button" className="btn primary big block" onClick={onStart}>
          {t('game.startRoundWho', { n: nextNo })}
        </button>
      )}
      {startRole === 'host' && (
        <button type="button" className="btn block" onClick={onStart}>
          {t('online.startFor', { name: starterName })}
        </button>
      )}
      {onEnd && (
        <button type="button" className="btn block end-game-btn" onClick={onEnd}>
          {t('game.endGame')}
        </button>
      )}
    </section>
  );
}
