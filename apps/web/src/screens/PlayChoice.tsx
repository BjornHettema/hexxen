import { useEffect } from 'react';
import { useApp } from '../store/app.ts';
import { useData } from '../store/data.ts';
import { useT } from '../i18n/index.ts';
import { TopBar } from '../components/ui.tsx';

export function PlayChoice() {
  const t = useT();
  const { go, setDraftPlayers, setDraftTable } = useApp();
  const lastSetup = useData((s) => s.lastSetup);
  const quality = useData((s) => s.settings.quality);

  useEffect(() => {
    if (quality !== 'off') void import('../three/Scene.tsx');
  }, [quality]);

  const single = () => {
    setDraftPlayers(lastSetup?.profileIds ?? []);
    setDraftTable(null);
    go('setupPlayers');
  };

  return (
    <main className="screen">
      <TopBar title={t('play.title')} onBack={() => go('home')} />
      <div className="stack">
        <button type="button" className="btn block play-option" onClick={single}>
          <span className="play-icon" aria-hidden="true">
            📱
          </span>
          <span className="play-text">
            <strong>{t('play.single')}</strong>
            <span className="muted small">{t('play.singleSub')}</span>
          </span>
        </button>
        <button type="button" className="btn block play-option" onClick={() => go('online')}>
          <span className="play-icon" aria-hidden="true">
            📱📱
          </span>
          <span className="play-text">
            <strong>{t('play.multi')}</strong>
            <span className="muted small">{t('play.multiSub')}</span>
          </span>
        </button>
      </div>
    </main>
  );
}
