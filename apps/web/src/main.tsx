import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App.tsx';
import { autoRefreshForBuildMismatch } from './lib/reload.ts';
import { useApp } from './store/app.ts';
import { useOnline } from './store/online.ts';
import './styles.css';

window.addEventListener('vite:preloadError', (event) => {
  event.preventDefault();
  const app = useApp.getState();
  autoRefreshForBuildMismatch(app.inviteCode ?? app.pendingCode ?? useOnline.getState().code);
});

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
