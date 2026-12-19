import { useState } from 'react';
import { CODE_PATTERN } from '@hexxen/room';
import { useApp } from '../store/app.ts';
import { useGame } from '../store/game.ts';
import { useOnline } from '../store/online.ts';
import { useT } from '../i18n/index.ts';
import { LangFlags } from '../components/LangFlags.tsx';
import { FeedbackDialog } from '../components/FeedbackDialog.tsx';
import { FeedbackIcon, RulesBook, SettingsGear, TrophyRecord, UsersGroup } from '../components/BrassIcons.tsx';

export function Home() {
  const t = useT();
  const { go, open, showHistory, setPendingCode } = useApp();
  const hasGame = useGame((s) => s.record !== null);
  const roomCode = useOnline((s) => (s.code && s.status !== 'closed' ? s.code : null));
  const roomPhase = useOnline((s) => (s.joined ? (s.snapshot?.phase ?? null) : null));
  const [code, setCode] = useState('');
  const [feedbackOpen, setFeedbackOpen] = useState(false);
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
        <button type="button" className={`btn big block ${hasGame || roomCode ? '' : 'primary'}`} onClick={() => go('play')}>
          {t('home.play')}
        </button>
        {roomCode && (
          <button
            type="button"
            className="btn primary big block"
            onClick={() => go(roomPhase === 'playing' || roomPhase === 'ended' ? 'onlineGame' : 'lobby')}
          >
            {t('online.rejoin', { code: roomCode })}
          </button>
        )}
        {hasGame && (
          <button type="button" className={`btn big block ${roomCode ? '' : 'primary'}`} onClick={() => go('game')}>
            {t('home.continue')}
          </button>
        )}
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
                {t('online.join')}
              </button>
            </div>
          </section>
        )}
        <hr className="brass-divider" />
        <div className="home-minor">
          <button type="button" className="btn block" onClick={() => showHistory(null)}>
            <TrophyRecord size={18} />
            {t('home.history')}
          </button>
          <button type="button" className="btn block" onClick={() => open('profiles')}>
            <UsersGroup size={18} />
            {t('home.players')}
          </button>
          <button type="button" className="btn block" onClick={() => open('rules')}>
            <RulesBook size={18} />
            {t('home.rules')}
          </button>
          <button type="button" className="btn block" onClick={() => open('settings')}>
            <SettingsGear size={18} />
            {t('home.settings')}
          </button>
        </div>
        <button type="button" className="btn ghost small block" onClick={() => setFeedbackOpen(true)}>
          <FeedbackIcon size={16} />
          {t('feedback.button')}
        </button>
      </div>
      <FeedbackDialog open={feedbackOpen} onClose={() => setFeedbackOpen(false)} context={{ screen: 'home' }} />
    </main>
  );
}
