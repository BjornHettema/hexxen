import { useEffect } from 'react';
import { useApp } from './store/app.ts';
import { useData } from './store/data.ts';
import { useGame } from './store/game.ts';
import { Home } from './screens/Home.tsx';
import { Profiles } from './screens/Profiles.tsx';
import { SetupPlayers } from './screens/SetupPlayers.tsx';
import { SetupTable } from './screens/SetupTable.tsx';
import { SettingsScreen } from './screens/Settings.tsx';
import { Rules } from './screens/Rules.tsx';
import { GameScreen } from './game/GameScreen.tsx';

export function App() {
  const screen = useApp((s) => s.screen);
  const loaded = useData((s) => s.loaded);
  const lang = useData((s) => s.settings.lang);

  useEffect(() => {
    void useData.getState().load();
    void useGame.getState().load();
  }, []);

  useEffect(() => {
    document.documentElement.lang = lang;
  }, [lang]);

  useEffect(() => {
    window.scrollTo(0, 0);
  }, [screen]);

  if (!loaded) return null;

  switch (screen) {
    case 'profiles':
      return <Profiles />;
    case 'setupPlayers':
      return <SetupPlayers />;
    case 'setupTable':
      return <SetupTable />;
    case 'game':
      return <GameScreen />;
    case 'settings':
      return <SettingsScreen />;
    case 'rules':
      return <Rules />;
    default:
      return <Home />;
  }
}
