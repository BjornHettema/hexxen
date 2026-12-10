import { useApp } from '../store/app.ts';
import { useData } from '../store/data.ts';
import { useGame } from '../store/game.ts';
import { useOnline } from '../store/online.ts';
import { useT } from '../i18n/index.ts';
import { LangFlags } from '../components/LangFlags.tsx';

export function Home() {
  const t = useT();
  const { go, open, setDraftPlayers, setDraftTable } = useApp();
  const hasGame = useGame((s) => s.record !== null);
  const lastSetup = useData((s) => s.lastSetup);
  const roomCode = useOnline((s) => (s.code && s.status !== 'closed' ? s.code : null));

  const newGame = () => {
    setDraftPlayers(lastSetup?.profileIds ?? []);
    setDraftTable(null);
    go('setupPlayers');
  };

  return (
    <main className="screen">
      <LangFlags />
      <div className="hero">
        <h1>Hexxen</h1>
        <p className="muted">{t('app.tagline')}</p>
      </div>
      <div className="stack grow">
        {hasGame && (
          <button type="button" className="btn primary big block" onClick={() => go('game')}>
            {t('home.continue')}
          </button>
        )}
        {roomCode && (
          <button type="button" className="btn primary big block" onClick={() => go('lobby')}>
            {t('online.rejoin', { code: roomCode })}
          </button>
        )}
        <button type="button" className={`btn big block ${hasGame || roomCode ? '' : 'primary'}`} onClick={newGame}>
          {t('home.newGame')}
        </button>
        <button type="button" className="btn big block" onClick={() => go('online')}>
          📱 {t('home.online')}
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
    </main>
  );
}
