import { Component, type ErrorInfo, type ReactNode } from 'react';
import { hardReloadCaches } from '../lib/reload.ts';
import { translate } from '../i18n/index.ts';
import { useData } from '../store/data.ts';

interface Props {
  children: ReactNode;
}

interface State {
  error: Error | null;
}

export class ErrorBoundary extends Component<Props, State> {
  override state: State = { error: null };

  static getDerivedStateFromError(error: Error): State {
    return { error };
  }

  override componentDidCatch(_error: Error, _info: ErrorInfo): void {
    return;
  }

  override render(): ReactNode {
    if (!this.state.error) return this.props.children;
    const lang = useData.getState().settings.lang;
    return (
      <main className="screen" role="alert">
        <div className="stack" style={{ marginBlock: 'auto', textAlign: 'center', gap: 16 }}>
          <h1>{translate(lang, 'error.title')}</h1>
          <p>{translate(lang, 'error.body')}</p>
          {this.state.error.message ? <p className="muted small">{this.state.error.message}</p> : null}
          <button type="button" className="btn primary big block" onClick={() => void hardReloadCaches()}>
            {translate(lang, 'error.reload')}
          </button>
        </div>
      </main>
    );
  }
}
