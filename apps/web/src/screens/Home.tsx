import { useApp } from '../store/app.ts';
import { useData } from '../store/data.ts';
import { useGame } from '../store/game.ts';
import { useT } from '../i18n/index.ts';

export function Home() {
  const t = useT();
  const { go, open, setDraftPlayers, setDraftTable } = useApp();
  const hasGame = useGame((s) => s.record !== null);
  const lastSetup = useData((s) => s.lastSetup);

  const newGame = () => {
    setDraftPlayers(lastSetup?.profileIds ?? []);
    setDraftTable(null);
    go('setupPlayers');
  };

  return (
    <main className="screen">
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
        <button type="button" className={`btn big block ${hasGame ? '' : 'primary'}`} onClick={newGame}>
          {t('home.newGame')}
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
