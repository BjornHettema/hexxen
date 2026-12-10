import { useEffect, useState } from 'react';
import { useApp } from '../store/app.ts';
import { useData } from '../store/data.ts';
import { useHistory } from '../store/history.ts';
import { joinNames, useT, type Key } from '../i18n/index.ts';
import { TopBar } from '../components/ui.tsx';
import { ConfirmSheet } from '../components/ConfirmSheet.tsx';
import type { HistoryEntry, PlayerSummary } from '../lib/types.ts';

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

type SortKey = 'name' | 'sips' | 'lowest' | 'witch' | 'twentyOnes' | 'cowards';

const COLUMNS: { key: Exclude<SortKey, 'name'>; icon: string; label: Key }[] = [
  { key: 'sips', icon: '🍺', label: 'history.sips' },
  { key: 'lowest', icon: '📉', label: 'history.lowest' },
  { key: 'witch', icon: '🧙', label: 'history.witch' },
  { key: 'twentyOnes', icon: '👑', label: 'history.twentyOnes' },
  { key: 'cowards', icon: '🐔', label: 'history.cowards' },
];

function sortRows(rows: PlayerSummary[], key: SortKey, dir: 'asc' | 'desc'): PlayerSummary[] {
  const sign = dir === 'asc' ? 1 : -1;
  return [...rows].sort((a, b) => {
    const diff = key === 'name' ? a.name.localeCompare(b.name) : a[key] - b[key];
    return diff !== 0 ? diff * sign : a.name.localeCompare(b.name);
  });
}

function LocationField({ entry }: { entry: HistoryEntry }) {
  const t = useT();
  const update = useHistory((s) => s.update);
  const [editing, setEditing] = useState(false);
  const [value, setValue] = useState(entry.location ?? '');

  const save = () => {
    const clean = value.trim().slice(0, 60);
    update(entry.id, { location: clean });
    setValue(clean);
    setEditing(false);
  };

  if (!editing) {
    return (
      <button type="button" className="location-btn" onClick={() => setEditing(true)}>
        📍 {entry.location ? entry.location : <span className="muted">{t('history.addLocation')}</span>}
        <span className="muted small"> · {t('history.edit')}</span>
      </button>
    );
  }
  return (
    <div className="row">
      <input
        type="text"
        aria-label={t('history.location')}
        placeholder={t('history.locationPlaceholder')}
        value={value}
        maxLength={60}
        autoFocus
        onChange={(e) => setValue(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter') save();
          if (e.key === 'Escape') setEditing(false);
        }}
        style={{ flex: 1, minWidth: 0 }}
      />
      <button type="button" className="btn small primary" onClick={save}>
        {t('common.save')}
      </button>
    </div>
  );
}

function Detail({ entry, fresh, onDelete }: { entry: HistoryEntry; fresh: boolean; onDelete: () => void }) {
  const t = useT();
  const fmt = useDateFormat();
  const [confirming, setConfirming] = useState(false);
  const [sort, setSort] = useState<{ key: SortKey; dir: 'asc' | 'desc' }>({ key: 'sips', dir: 'desc' });
  const rows = sortRows(entry.players, sort.key, sort.dir);

  const pick = (key: SortKey) =>
    setSort((cur) =>
      cur.key === key ? { key, dir: cur.dir === 'desc' ? 'asc' : 'desc' } : { key, dir: key === 'name' ? 'asc' : 'desc' },
    );
  const ariaSort = (key: SortKey) => (sort.key === key ? (sort.dir === 'asc' ? 'ascending' : 'descending') : 'none');
  const arrow = (key: SortKey) => (sort.key === key ? (sort.dir === 'asc' ? '▲' : '▼') : '');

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
        <LocationField key={entry.id} entry={entry} />
        <strong>{t('history.rounds', { n: entry.rounds })}</strong>
        <div className="history-table-wrap">
          <table className="summary-table history-table">
            <caption className="sr-only">{t('history.sortHint')}</caption>
            <thead>
              <tr>
                <th scope="col" aria-sort={ariaSort('name')}>
                  <button type="button" className="sort-btn" onClick={() => pick('name')}>
                    {t('history.player')} <span aria-hidden="true">{arrow('name')}</span>
                  </button>
                </th>
                {COLUMNS.map((c) => (
                  <th key={c.key} scope="col" className="num" aria-sort={ariaSort(c.key)}>
                    <button type="button" className="sort-btn" onClick={() => pick(c.key)} title={t(c.label)}>
                      <span aria-hidden="true">{c.icon}</span>
                      <span className="sr-only">{t(c.label)}</span>
                      <span className="sort-arrow" aria-hidden="true">
                        {arrow(c.key)}
                      </span>
                    </button>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((p) => (
                <tr key={p.id}>
                  <td>
                    <span className="dot" aria-hidden="true" style={{ background: p.color, display: 'inline-block', marginRight: 8 }} />
                    {p.name}
                  </td>
                  {COLUMNS.map((c) => (
                    <td key={c.key} className="num">
                      {p[c.key]}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="muted small" style={{ margin: 0 }}>
          {COLUMNS.map((c) => `${c.icon} ${t(c.label)}`).join(' · ')}
        </p>
        <p className="muted small" style={{ margin: 0 }}>
          {t('history.sortHint')}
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
                {e.location && <span className="small">📍 {e.location}</span>}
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
