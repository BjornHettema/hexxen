import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App.tsx';
import { ErrorBoundary } from './components/ErrorBoundary.tsx';
import { autoRefreshForBuildMismatch } from './lib/reload.ts';
import { useApp } from './store/app.ts';
import { useOnline } from './store/online.ts';
import './styles.css';

window.addEventListener('vite:preloadError', (event) => {
  event.preventDefault();
  const app = useApp.getState();
  autoRefreshForBuildMismatch(app.inviteCode ?? useOnline.getState().code, app.inviteKey);
});

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ErrorBoundary>
      <App />
    </ErrorBoundary>
  </StrictMode>,
);

window.__hexxenBootOk = true;
