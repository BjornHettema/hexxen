import { useEffect } from 'react';
import { useApp } from '../store/app.ts';
import { useData } from '../store/data.ts';
import { useT } from '../i18n/index.ts';
import { TopBar } from '../components/ui.tsx';

function SinglePhoneIcon() {
  return (
    <svg width="34" height="34" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className="brass-icon">
      <rect x="6.5" y="2.5" width="11" height="19" rx="2.5" fill="var(--brass)" fillOpacity="0.16" />
      <line x1="10.5" y1="18" x2="13.5" y2="18" />
    </svg>
  );
}

function MultiPhoneIcon() {
  return (
    <svg width="38" height="34" viewBox="0 0 28 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className="brass-icon">
      <rect x="3" y="3.5" width="10" height="17" rx="2.2" fill="var(--brass)" fillOpacity="0.14" />
      <line x1="6.8" y1="17.5" x2="9.2" y2="17.5" />
      <rect x="15" y="3.5" width="10" height="17" rx="2.2" fill="var(--enamel-amber)" fillOpacity="0.18" />
      <line x1="18.8" y1="17.5" x2="21.2" y2="17.5" />
    </svg>
  );
}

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
      <div className="stack play-options">
        <button type="button" className="btn block play-option" onClick={single}>
          <span className="play-icon" aria-hidden="true">
            <SinglePhoneIcon />
          </span>
          <span className="play-text">
            <strong>{t('play.single')}</strong>
            <span className="muted small">{t('play.singleSub')}</span>
          </span>
        </button>
        <button type="button" className="btn block play-option" onClick={() => go('online')}>
          <span className="play-icon" aria-hidden="true">
            <MultiPhoneIcon />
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
