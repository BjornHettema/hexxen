import { useEffect, useRef, useState } from 'react';
import { useT } from '../i18n/index.ts';
import { CheckIcon, CloseIcon, CopyIcon, TrashIcon } from './BrassIcons.tsx';

interface FeedbackRecord {
  id: string;
  category: 'bug' | 'idea' | 'text';
  message: string;
  author: string;
  createdAt: number;
  context: Record<string, string | number | boolean>;
}

function formatMarkdown(items: FeedbackRecord[]): string {
  return items
    .map((item) => {
      const date = new Date(item.createdAt).toISOString().slice(0, 16).replace('T', ' ');
      const who = item.author || 'Anonymous';
      const ctx = Object.entries(item.context)
        .filter(([k]) => k !== 'userAgent')
        .map(([k, v]) => `${k}=${String(v)}`)
        .join(', ');
      return `- **[${item.category.toUpperCase()}]** (${date}, ${who}): ${item.message}${ctx ? ` _(${ctx})_` : ''}`;
    })
    .join('\n');
}

export function FeedbackAdminDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const t = useT();
  const ref = useRef<HTMLDialogElement>(null);
  const [adminKey, setAdminKey] = useState('');
  const [needsKey, setNeedsKey] = useState(false);
  const [items, setItems] = useState<FeedbackRecord[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(false);
  const [copied, setCopied] = useState(false);

  const load = async (keyOverride?: string) => {
    setLoading(true);
    setError(false);
    const key = keyOverride ?? adminKey;
    try {
      const res = await fetch('/api/feedback', {
        headers: key ? { 'X-Admin-Key': key } : {},
      });
      if (res.status === 401) {
        setNeedsKey(true);
        setLoading(false);
        return;
      }
      if (!res.ok) throw new Error(String(res.status));
      const data = (await res.json()) as { items?: FeedbackRecord[] };
      setItems(data.items ?? []);
      setNeedsKey(false);
    } catch {
      setError(true);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) {
      d.showModal();
      void load('');
    }
    if (!open && d.open) d.close();
  }, [open]);

  const remove = async (id: string) => {
    try {
      const res = await fetch(`/api/feedback/${id}`, {
        method: 'DELETE',
        headers: adminKey ? { 'X-Admin-Key': adminKey } : {},
      });
      if (res.ok) setItems((cur) => cur.filter((x) => x.id !== id));
    } catch {
      return;
    }
  };

  const copyMarkdown = async () => {
    if (items.length === 0) return;
    try {
      await navigator.clipboard.writeText(formatMarkdown(items));
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      return;
    }
  };

  return (
    <dialog ref={ref} aria-labelledby="feedback-inbox-title" onClose={onClose} style={{ maxHeight: '88dvh' }}>
      <div className="row" style={{ marginBottom: 12 }}>
        <h1 id="feedback-inbox-title" style={{ fontSize: '1.4rem', margin: 0, flex: 1 }}>
          {t('feedback.inboxTitle')}
        </h1>
        <button type="button" className="icon-btn" aria-label={t('common.close')} onClick={onClose}>
          <CloseIcon size={18} />
        </button>
      </div>
      {needsKey ? (
        <form
          className="stack"
          onSubmit={(e) => {
            e.preventDefault();
            void load(adminKey);
          }}
        >
          <label className="field">
            {t('feedback.adminKey')}
            <input type="text" autoComplete="off" value={adminKey} onChange={(e) => setAdminKey(e.target.value)} />
          </label>
          <button type="submit" className="btn primary block" disabled={!adminKey.trim()}>
            {t('feedback.load')}
          </button>
        </form>
      ) : (
        <div className="stack">
          {items.length > 0 && (
            <button type="button" className={copied ? 'btn small ok' : 'btn small'} onClick={() => void copyMarkdown()}>
              {copied ? <CheckIcon size={16} /> : <CopyIcon size={16} />}
              {copied ? t('feedback.copied') : t('feedback.copyMd')}
            </button>
          )}
          {error && (
            <p className="error-text small" role="alert">
              {t('feedback.error')}
            </p>
          )}
          {!loading && items.length === 0 && !error && <p className="muted small">{t('feedback.inboxEmpty')}</p>}
          <div className="feedback-list">
            {items.map((item) => (
              <article key={item.id} className="feedback-item">
                <div className="feedback-item-head">
                  <span className="feedback-badge">{item.category}</span>
                  <span className="muted small" style={{ flex: 1 }}>
                    {item.author ? `${item.author} · ` : ''}
                    {new Date(item.createdAt).toLocaleDateString()}
                  </span>
                  <button
                    type="button"
                    className="icon-btn small"
                    aria-label={t('feedback.delete')}
                    onClick={() => void remove(item.id)}
                  >
                    <TrashIcon size={15} />
                  </button>
                </div>
                <p style={{ margin: 0, whiteSpace: 'pre-wrap' }}>{item.message}</p>
              </article>
            ))}
          </div>
        </div>
      )}
    </dialog>
  );
}
