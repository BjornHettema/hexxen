import { useState } from 'react';
import { CODE_PATTERN } from '@hexxen/room';
import { useApp } from '../store/app.ts';
import { useGame } from '../store/game.ts';
import { useOnline } from '../store/online.ts';
import { useT } from '../i18n/index.ts';
import { LangFlags } from '../components/LangFlags.tsx';
import { FeedbackDialog } from '../components/FeedbackDialog.tsx';
import { PausedGamesListSheet } from '../components/PausedGamesSheet.tsx';
import { useData } from '../store/data.ts';
import { FeedbackIcon, GamesDice, RulesBook, SettingsGear, TrophyRecord, UsersGroup } from '../components/BrassIcons.tsx';

export function Home() {
  const t = useT();
  const { go, open, showHistory, setPendingCode } = useApp();
  const pausedGames = useGame((s) => s.pausedGames);
  const resumeGame = useGame((s) => s.resumeGame);
  const discardGame = useGame((s) => s.discardGame);
  const endAndSaveGame = useGame((s) => s.endAndSaveGame);
  const profiles = useData((s) => s.profiles);
  const hasGame = pausedGames.length > 0;
  const roomCode = useOnline((s) => (s.code && s.status !== 'closed' ? s.code : null));
  const roomPhase = useOnline((s) => (s.joined ? (s.snapshot?.phase ?? null) : null));
  const [code, setCode] = useState('');
  const [feedbackOpen, setFeedbackOpen] = useState(false);
  const [pausedOpen, setPausedOpen] = useState(false);
  const cleanCode = code.toUpperCase().replace(/[^A-Z]/g, '').slice(0, 4);
  const codeOk = CODE_PATTERN.test(cleanCode);
  const joinCode = () => {
    if (!codeOk) return;
    setPendingCode(cleanCode, true);
    go('online');
  };

  return (
    <main className="screen home-screen">
      <div className="home-backdrop" aria-hidden="true" />
      <LangFlags />
      <div className="hero">
        <h1>Hexxen</h1>
        <p className="muted">{t('app.tagline')}</p>
      </div>
      <div className="stack grow">
        {roomCode && (
          <button
            type="button"
            className="btn primary big block"
            onClick={() => go(roomPhase === 'playing' || roomPhase === 'ended' ? 'onlineGame' : 'lobby')}
          >
            <span>{t('online.rejoin', { code: roomCode })}</span>
          </button>
        )}
        {hasGame && (
          <button
            type="button"
            className={`btn big block ${roomCode ? '' : 'primary'}`}
            onClick={() => {
              if (pausedGames.length === 1) {
                if (resumeGame(pausedGames[0]!.id)) go('game');
              } else {
                setPausedOpen(true);
              }
            }}
          >
            <span>
              {pausedGames.length > 1 ? t('home.continueCount', { n: pausedGames.length }) : t('home.continue')}
            </span>
          </button>
        )}
        <button type="button" className={`btn big block ${hasGame || roomCode ? '' : 'primary'}`} onClick={() => go('play')}>
          <span>{t('home.play')}</span>
        </button>
        {!roomCode && (
          <section className="well stack home-join">
            <label htmlFor="home-code" className="kicker">
              {t('home.joinTitle')}
            </label>
            <div className="row">
              <input
                id="home-code"
                className="code-input"
                inputMode="text"
                autoCapitalize="characters"
                autoComplete="off"
                spellCheck={false}
                placeholder={t('online.codePlaceholder')}
                value={cleanCode}
                maxLength={4}
                onChange={(e) => setCode(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') joinCode();
                }}
              />
              <button type="button" className="btn primary" disabled={!codeOk} onClick={joinCode}>
                <span>{t('online.join')}</span>
              </button>
            </div>
          </section>
        )}
        <hr className="brass-divider" />
        <div className="home-minor">
          <button type="button" className="btn block" onClick={() => showHistory(null)}>
            <TrophyRecord size={18} />
            <span>{t('home.history')}</span>
          </button>
          <button type="button" className="btn block" onClick={() => open('profiles')}>
            <UsersGroup size={18} />
            <span>{t('home.players')}</span>
          </button>
          <button type="button" className="btn block" onClick={() => open('rules')}>
            <RulesBook size={18} />
            <span>{t('home.rules')}</span>
          </button>
          <button type="button" className="btn block" onClick={() => open('settings')}>
            <SettingsGear size={18} />
            <span>{t('home.settings')}</span>
          </button>
        </div>
        <div className="row" style={{ gap: 8 }}>
          <button type="button" className="btn ghost small grow" onClick={() => open('tutorial')}>
            <GamesDice size={16} />
            <span>{t('home.tutorial')}</span>
          </button>
          <button type="button" className="btn ghost small grow" onClick={() => setFeedbackOpen(true)}>
            <FeedbackIcon size={16} />
            <span>{t('feedback.button')}</span>
          </button>
        </div>
      </div>
      <PausedGamesListSheet
        open={pausedOpen}
        games={pausedGames}
        onResume={(id) => {
          setPausedOpen(false);
          if (resumeGame(id)) go('game');
        }}
        onEndAndSave={(id) => {
          setPausedOpen(false);
          const entryId = endAndSaveGame(id, profiles);
          if (entryId) showHistory(entryId, true);
        }}
        onDiscard={(id) => {
          discardGame(id);
          if (pausedGames.length <= 1) setPausedOpen(false);
        }}
        onClose={() => setPausedOpen(false)}
      />
      <FeedbackDialog open={feedbackOpen} onClose={() => setFeedbackOpen(false)} context={{ screen: 'home' }} />
    </main>
  );
}
