import { useApp } from '../store/app.ts';
import { useGame } from '../store/game.ts';
import { useOnline } from '../store/online.ts';
import { useT } from '../i18n/index.ts';
import { LangFlags } from '../components/LangFlags.tsx';

export function Home() {
  const t = useT();
  const { go, open, showHistory } = useApp();
  const hasGame = useGame((s) => s.record !== null);
  const roomCode = useOnline((s) => (s.code && s.status !== 'closed' ? s.code : null));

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
          <button type="button" className="btn primary big block" onClick={() => go('lobby')}>
            {t('online.rejoin', { code: roomCode })}
          </button>
        )}
        {hasGame && (
          <button type="button" className={`btn big block ${roomCode ? '' : 'primary'}`} onClick={() => go('game')}>
            {t('home.continue')}
          </button>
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
