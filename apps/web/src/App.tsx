import { lazy, Suspense, useEffect, useState, type ReactNode } from 'react';
import { CODE_PATTERN, INVITE_KEY_PATTERN } from '@hexxen/room';
import { getPendingScreen, initNavigation, useApp, type Screen } from './store/app.ts';
import { useData } from './store/data.ts';
import { useGame } from './store/game.ts';
import { useOnline } from './store/online.ts';
import { useT } from './i18n/index.ts';
import { Home } from './screens/Home.tsx';
import { Profiles } from './screens/Profiles.tsx';
import { SettingsScreen } from './screens/Settings.tsx';
import { Rules } from './screens/Rules.tsx';
import { PlayChoice } from './screens/PlayChoice.tsx';
import { checkBuildFreshness } from './lib/reload.ts';
import { resumeAudio, unlockAudio } from './lib/sound.ts';
import { useScreenWakeLock } from './lib/wakeLock.ts';
import { InviteJoinSheet } from './components/InviteJoinSheet.tsx';
import { WhatsNewSheet } from './components/WhatsNewSheet.tsx';
import { WHATS_NEW_VERSION } from './content/whatsNew.ts';
import { useHistory } from './store/history.ts';
import { reconcileBadgesFromHistory } from './store/badges.ts';
import { GameScreen } from './game/GameScreen.tsx';
import { useLocalSource, useOnlineSource } from './game/source.ts';

const Lobby = lazy(() => import('./screens/Lobby.tsx').then((m) => ({ default: m.Lobby })));
const History = lazy(() => import('./screens/History.tsx').then((m) => ({ default: m.History })));
const TutorialScreen = lazy(() => import('./tutorial/TutorialScreen.tsx').then((m) => ({ default: m.TutorialScreen })));

function LocalGame() {
  return <GameScreen src={useLocalSource()} />;
}

function OnlineGame() {
  return <GameScreen src={useOnlineSource()} />;
}

function ScreenFallback() {
  const t = useT();
  return (
    <div className="screen-fallback" aria-busy="true">
      <div className="brass-spinner" aria-hidden="true" />
      <span className="sr-only">{t('common.loading')}</span>
    </div>
  );
}

function readRoomParam(): { code: string | null; key: string | null } {
  const url = new URL(location.href);
  const code = url.searchParams.get('room')?.toUpperCase() ?? null;
  const key = url.searchParams.get('k')?.toUpperCase() ?? null;
  if (url.searchParams.has('room')) {
    url.searchParams.delete('room');
    url.searchParams.delete('k');
    history.replaceState(null, '', url.pathname + url.search + url.hash);
  }
  return {
    code: code && CODE_PATTERN.test(code) ? code : null,
    key: key && INVITE_KEY_PATTERN.test(key) ? key : null,
  };
}

export function App() {
  const screen = useApp((s) => s.screen);
  const inviteCode = useApp((s) => s.inviteCode);
  const loaded = useData((s) => s.loaded);
  const gameLoaded = useGame((s) => s.loaded);
  const lang = useData((s) => s.settings.lang);
  const wakeLock = useData((s) => s.settings.wakeLock);
  const hideWhatsNew = useData((s) => !!s.settings.hideWhatsNew);
  const seenWhatsNewVersion = useData((s) => s.settings.seenWhatsNewVersion);
  const roomCode = useOnline((s) => (s.code && !s.isDraft && s.status !== 'closed' ? s.code : null));
  const isDraft = useOnline((s) => s.isDraft);
  const roomPhase = useOnline((s) => (s.joined ? (s.snapshot?.phase ?? null) : null));
  const onlineIdle = useOnline((s) => s.status === 'idle' && !s.code && !s.snapshot && !s.error);
  const [onlineReady, setOnlineReady] = useState(false);

  useScreenWakeLock(wakeLock && (screen === 'game' || screen === 'onlineGame' || screen === 'lobby' || screen === 'play' || screen === 'tutorial'));

  useEffect(() => {
    const { code: linked, key: linkedKey } = readRoomParam();
    initNavigation();
    void Promise.all([useData.getState().load(), useHistory.getState().load()]).then(() => {
      void reconcileBadgesFromHistory();
    });
    void useGame.getState().load();
    void useOnline
      .getState()
      .init()
      .then(async (saved) => {
        if (await checkBuildFreshness(linked ?? saved?.code ?? null, linkedKey)) return;
        const app = useApp.getState();
        if (linked) {
          if (saved && saved.code === linked) {
            useOnline.getState().join(saved.code, saved.profile, saved.token);
            app.go('lobby', 'none');
            return;
          }
          app.setInviteCode(linked, linkedKey);
          return;
        }
        if (saved) {
          useOnline.getState().join(saved.code, saved.profile, saved.token);
          app.go('lobby', 'none');
        }
      })
      .finally(() => {
        setOnlineReady(true);
      });
  }, []);

  useEffect(() => {
    const onPointerDown = () => {
      if (useData.getState().settings.sound) unlockAudio();
    };
    document.addEventListener('pointerdown', onPointerDown, { passive: true, capture: true });
    return () => document.removeEventListener('pointerdown', onPointerDown, { capture: true });
  }, []);

  useEffect(() => {
    const onVis = () => {
      if (document.visibilityState !== 'visible') return;
      if (useData.getState().settings.sound) resumeAudio();
      const cur = useApp.getState().screen;
      if (cur === 'home' || cur === 'play') {
        const { inviteCode: pendingCode, inviteKey } = useApp.getState();
        void checkBuildFreshness(pendingCode, inviteKey);
      }
    };
    document.addEventListener('visibilitychange', onVis);
    return () => document.removeEventListener('visibilitychange', onVis);
  }, []);

  useEffect(() => {
    document.documentElement.lang = lang;
  }, [lang]);

  useEffect(() => {
    window.scrollTo(0, 0);
  }, [screen]);

  useEffect(() => {
    const { go } = useApp.getState();
    if ((screen === 'lobby' || (screen === 'play' && !isDraft)) && (roomPhase === 'playing' || roomPhase === 'ended')) {
      go('onlineGame');
    }
  }, [screen, isDraft, roomPhase]);

  useEffect(() => {
    const pending = getPendingScreen();
    if ((screen === 'lobby' || screen === 'onlineGame') && (pending === 'lobby' || pending === 'onlineGame') && onlineIdle) {
      useApp.getState().go('home', 'none');
    }
  }, [screen, onlineIdle]);

  if (!loaded || !gameLoaded) return <ScreenFallback />;

  const showWhatsNew =
    onlineReady &&
    screen === 'home' &&
    inviteCode === null &&
    !roomCode &&
    !hideWhatsNew &&
    seenWhatsNewVersion !== WHATS_NEW_VERSION;

  return (
    <>
      <Suspense fallback={<ScreenFallback />}>{renderScreen(screen)}</Suspense>
      <InviteJoinSheet />
      <WhatsNewSheet open={showWhatsNew} onClose={() => undefined} />
    </>
  );
}

function renderScreen(screen: Screen): ReactNode {
  switch (screen) {
    case 'profiles':
      return <Profiles />;
    case 'game':
      return <LocalGame />;
    case 'play':
      return <PlayChoice />;
    case 'history':
      return <History />;
    case 'lobby':
      return <Lobby />;
    case 'onlineGame':
      return <OnlineGame />;
    case 'settings':
      return <SettingsScreen />;
    case 'rules':
      return <Rules />;
    case 'tutorial':
      return <TutorialScreen />;
    default:
      return <Home />;
  }
}
