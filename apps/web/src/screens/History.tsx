import { useEffect, useState } from 'react';
import { useApp } from '../store/app.ts';
import { useData } from '../store/data.ts';
import { useHistory } from '../store/history.ts';
import { joinNames, useT } from '../i18n/index.ts';
import { TopBar } from '../components/ui.tsx';
import { ConfirmSheet } from '../components/ConfirmSheet.tsx';
import type { HistoryEntry } from '../lib/types.ts';

function useDateFormat() {
  const lang = useData((s) => s.settings.lang);
  return (ms: number) =>
    new Date(ms).toLocaleString(lang === 'nl' ? 'nl-NL' : 'en-GB', {
      weekday: 'short',
      day: 'numeric',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
}

function Detail({ entry, fresh, onDelete }: { entry: HistoryEntry; fresh: boolean; onDelete: () => void }) {
  const t = useT();
  const fmt = useDateFormat();
  const [confirming, setConfirming] = useState(false);
  return (
    <>
      {fresh && (
        <div className="card history-hint" role="note">
          <span aria-hidden="true">📸</span>
          <span>{t('history.screenshotHint')}</span>
        </div>
      )}
      <div className="card stack">
        <div className="muted small">
          {fmt(entry.endedAt)} · {entry.mode === 'online' ? t('play.multi') : t('play.single')}
        </div>
        <strong>{t('history.rounds', { n: entry.rounds })}</strong>
        <div className="history-table-wrap">
          <table className="summary-table history-table">
            <thead>
              <tr>
                <th scope="col">{t('history.player')}</th>
                <th scope="col" className="num" title={t('history.sips')}>
                  🍺<span className="sr-only">{t('history.sips')}</span>
                </th>
                <th scope="col" className="num" title={t('history.lowest')}>
                  ⬇<span className="sr-only">{t('history.lowest')}</span>
                </th>
                <th scope="col" className="num" title={t('history.witch')}>
                  🧙<span className="sr-only">{t('history.witch')}</span>
                </th>
                <th scope="col" className="num" title={t('history.twentyOnes')}>
                  21<span className="sr-only">{t('history.twentyOnes')}</span>
                </th>
                <th scope="col" className="num" title={t('history.cowards')}>
                  🐔<span className="sr-only">{t('history.cowards')}</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {entry.players.map((p) => (
                <tr key={p.id}>
                  <td>
                    <span className="dot" aria-hidden="true" style={{ background: p.color, display: 'inline-block', marginRight: 8 }} />
                    {p.name}
                  </td>
                  <td className="num">{p.sips}</td>
                  <td className="num">{p.lowest}</td>
                  <td className="num">{p.witch}</td>
                  <td className="num">{p.twentyOnes}</td>
                  <td className="num">{p.cowards}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="muted small" style={{ margin: 0 }}>
          🍺 {t('history.sips')} · ⬇ {t('history.lowest')} · 🧙 {t('history.witch')} · 21 {t('history.twentyOnes')} · 🐔{' '}
          {t('history.cowards')}
        </p>
      </div>
      <button type="button" className="btn danger block" onClick={() => setConfirming(true)}>
        {t('history.delete')}
      </button>
      {confirming && (
        <ConfirmSheet
          title={t('history.deleteTitle')}
          body={t('history.deleteBody')}
          confirmLabel={t('history.delete')}
          cancelLabel={t('common.cancel')}
          onConfirm={() => {
            setConfirming(false);
            onDelete();
          }}
          onCancel={() => setConfirming(false)}
        />
      )}
    </>
  );
}

export function History() {
  const t = useT();
  const lang = useData((s) => s.settings.lang);
  const fmt = useDateFormat();
  const { go, historyId, historyFresh, setHistoryId } = useApp();
  const { entries, loaded, load, remove } = useHistory();

  useEffect(() => {
    if (!loaded) void load();
  }, [loaded, load]);

  const selected = historyId ? entries.find((e) => e.id === historyId) : undefined;

  if (selected) {
    return (
      <main className="screen">
        <TopBar title={t('history.title')} onBack={() => setHistoryId(null)} />
        <Detail
          entry={selected}
          fresh={historyFresh}
          onDelete={() => {
            remove(selected.id);
            setHistoryId(null);
          }}
        />
      </main>
    );
  }

  return (
    <main className="screen">
      <TopBar title={t('history.title')} onBack={() => go('home')} />
      {loaded && entries.length === 0 && <p className="muted">{t('history.empty')}</p>}
      <ul className="history-list">
        {entries.map((e) => {
          const top = e.players[0];
          return (
            <li key={e.id}>
              <button type="button" className="btn block history-item" onClick={() => setHistoryId(e.id)}>
                <span className="history-date">{fmt(e.endedAt)}</span>
                <span className="history-dots" aria-hidden="true">
                  {e.players.map((p) => (
                    <span key={p.id} className="dot" style={{ background: p.color }} />
                  ))}
                </span>
                <span className="muted small">
                  {joinNames(
                    lang,
                    e.players.map((p) => p.name),
                  )}
                </span>
                <span className="muted small">
                  {t('history.rounds', { n: e.rounds })}
                  {top && top.sips > 0 ? ` · ${t('history.mostSips', { name: top.name, n: top.sips })}` : ''}
                </span>
              </button>
            </li>
          );
        })}
      </ul>
    </main>
  );
}
