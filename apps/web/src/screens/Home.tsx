import { useState } from 'react';
import { CODE_PATTERN } from '@hexxen/room';
import { useApp } from '../store/app.ts';
import { useGame } from '../store/game.ts';
import { useOnline } from '../store/online.ts';
import { useT } from '../i18n/index.ts';
import { LangFlags } from '../components/LangFlags.tsx';

export function Home() {
  const t = useT();
  const { go, open, showHistory, setPendingCode } = useApp();
  const hasGame = useGame((s) => s.record !== null);
  const roomCode = useOnline((s) => (s.code && s.status !== 'closed' ? s.code : null));
  const roomPhase = useOnline((s) => (s.joined ? (s.snapshot?.phase ?? null) : null));
  const [code, setCode] = useState('');
  const cleanCode = code.toUpperCase().replace(/[^A-Z]/g, '').slice(0, 4);
  const codeOk = CODE_PATTERN.test(cleanCode);
  const joinCode = () => {
    if (!codeOk) return;
    setPendingCode(cleanCode, true);
    go('online');
  };

  return (
    <main className="screen">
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
          <div className="card stack home-join">
            <label htmlFor="home-code">
              <strong>{t('home.joinTitle')}</strong>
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
          </div>
        )}
        <div className="home-minor">
          <button type="button" className="btn block" onClick={() => showHistory(null)}>
            {t('home.history')}
          </button>
          <button type="button" className="btn block" onClick={() => open('profiles')}>
            {t('home.players')}
          </button>
          <button type="button" className="btn block" onClick={() => open('rules')}>
            {t('home.rules')}
          </button>
          <button type="button" className="btn block" onClick={() => open('settings')}>
            {t('home.settings')}
          </button>
        </div>
      </div>
    </main>
  );
}
