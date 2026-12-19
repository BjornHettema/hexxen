import { useEffect, useRef, useState } from 'react';
import { useT } from '../i18n/index.ts';
import { useData } from '../store/data.ts';
import { Segmented } from './ui.tsx';
import { CloseIcon } from './BrassIcons.tsx';

export type FeedbackCategory = 'bug' | 'idea' | 'text';

export interface FeedbackContext {
  screen: string;
  mode?: 'local' | 'online';
  round?: number;
  roomCode?: string;
  phase?: string;
  players?: number;
}

export function FeedbackDialog({
  open,
  onClose,
  context,
}: {
  open: boolean;
  onClose: () => void;
  context: FeedbackContext;
}) {
  const t = useT();
  const settings = useData((s) => s.settings);
  const firstProfileName = useData((s) => s.profiles[0]?.name ?? '');
  const ref = useRef<HTMLDialogElement>(null);
  const [category, setCategory] = useState<FeedbackCategory>('idea');
  const [message, setMessage] = useState('');
  const [author, setAuthor] = useState(firstProfileName);
  const [state, setState] = useState<'idle' | 'sending' | 'sent' | 'error'>('idle');

  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) {
      setState('idle');
      setMessage('');
      if (!author && firstProfileName) setAuthor(firstProfileName);
      d.showModal();
    }
    if (!open && d.open) d.close();
  }, [open]);

  const summaryParts = [
    context.mode ?? context.screen,
    context.round !== undefined ? `R${context.round}` : null,
    context.roomCode ? `#${context.roomCode}` : null,
    settings.lang.toUpperCase(),
    settings.quality,
  ].filter(Boolean);
  const summary = summaryParts.join(' · ');

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = message.trim();
    if (clean.length < 3 || state === 'sending') return;
    setState('sending');
    try {
      const res = await fetch('/api/feedback', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          category,
          message: clean,
          author: author.trim(),
          context: {
            screen: context.screen,
            ...(context.mode ? { mode: context.mode } : {}),
            ...(context.round !== undefined ? { round: context.round } : {}),
            ...(context.roomCode ? { roomCode: context.roomCode } : {}),
            ...(context.phase ? { phase: context.phase } : {}),
            ...(context.players !== undefined ? { players: context.players } : {}),
            lang: settings.lang,
            quality: settings.quality,
            viewport: `${window.innerWidth}x${window.innerHeight}`,
            userAgent: navigator.userAgent.slice(0, 140),
          },
        }),
      });
      if (!res.ok) throw new Error(String(res.status));
      setState('sent');
      setMessage('');
    } catch {
      setState('error');
    }
  };

  return (
    <dialog ref={ref} aria-labelledby="feedback-title" onClose={onClose} style={{ maxHeight: '88dvh' }}>
      <div className="row" style={{ marginBottom: 12 }}>
        <h1 id="feedback-title" style={{ fontSize: '1.4rem', margin: 0, flex: 1 }}>
          {t('feedback.title')}
        </h1>
        <button type="button" className="icon-btn" aria-label={t('common.close')} onClick={onClose}>
          <CloseIcon size={18} />
        </button>
      </div>
      {state === 'sent' ? (
        <div className="stack">
          <p className="ok-text" role="status">
            {t('feedback.sent')}
          </p>
          <button type="button" className="btn primary block" onClick={onClose}>
            {t('common.close')}
          </button>
        </div>
      ) : (
        <form className="stack" onSubmit={(e) => void submit(e)}>
          <div className="field">
            <span className="kicker">{t('feedback.category')}</span>
            <Segmented
              label={t('feedback.category')}
              value={category}
              onChange={setCategory}
              options={[
                { value: 'bug', label: t('feedback.cat.bug') },
                { value: 'idea', label: t('feedback.cat.idea') },
                { value: 'text', label: t('feedback.cat.text') },
              ]}
            />
          </div>
          <label className="field">
            {t('feedback.message')}
            <textarea
              className="feedback-textarea"
              maxLength={1000}
              placeholder={t('feedback.placeholder')}
              value={message}
              onChange={(e) => setMessage(e.target.value)}
            />
          </label>
          <label className="field">
            {t('feedback.name')}
            <input
              type="text"
              maxLength={32}
              autoComplete="off"
              value={author}
              onChange={(e) => setAuthor(e.target.value)}
            />
          </label>
          <p className="muted small" style={{ margin: 0 }}>
            {t('feedback.contextNote', { summary })}
          </p>
          {state === 'error' && (
            <p className="error-text small" role="alert">
              {t('feedback.error')}
            </p>
          )}
          <div className="row" style={{ justifyContent: 'flex-end' }}>
            <button type="button" className="btn ghost" onClick={onClose}>
              {t('common.cancel')}
            </button>
            <button type="submit" className="btn primary" disabled={message.trim().length < 3 || state === 'sending'}>
              {state === 'sending' ? t('feedback.sending') : t('feedback.send')}
            </button>
          </div>
        </form>
      )}
    </dialog>
  );
}
