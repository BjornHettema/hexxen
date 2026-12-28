import { useEffect, useMemo, useRef, useState, type ComponentType } from 'react';
import { useApp } from '../store/app.ts';
import { useData } from '../store/data.ts';
import { useHistory } from '../store/history.ts';
import {
  aggregatePlayers,
  computeLocationStats,
  computeRecords,
  filterEntries,
  type PlayerAggregate,
  type StatsFilter,
} from '../store/stats.ts';
import { formatEveningExport, formatOverallExport } from '../lib/exportText.ts';
import { shareOrDownloadRecapCard } from '../lib/recapCard.ts';
import { entryBadges } from '../store/badges.ts';
import { joinNames, useT, type Key } from '../i18n/index.ts';
import { TopBar } from '../components/ui.tsx';
import { BadgeMedallion } from '../components/BadgeIcons.tsx';
import { badgeTitleKey } from '../components/BadgeTrophyCase.tsx';
import { ConfirmSheet } from '../components/ConfirmSheet.tsx';
import { Sheet } from '../components/Sheet.tsx';
import {
  CheckIcon,
  CowardMark,
  Crown21,
  GamesDice,
  LinkIcon,
  LocationPin,
  LowestMark,
  ShareTableIcon,
  SipsTankard,
  TrashIcon,
  TrophyRecord,
  WitchSigil,
  type BrassIconProps,
} from '../components/BrassIcons.tsx';
import type { HistoryEntry, PlayerSummary } from '../lib/types.ts';

type HistoryTab = 'games' | 'players' | 'records';
type DetailSortKey = 'name' | 'sips' | 'lowest' | 'witch' | 'twentyOnes' | 'cowards';
type PlayerSortKey = 'name' | 'games' | 'sips' | 'avgSips' | 'lowest' | 'witch' | 'twentyOnes' | 'cowardRate';

interface DetailColumn {
  key: Exclude<DetailSortKey, 'name'>;
  Icon: ComponentType<BrassIconProps>;
  label: Key;
}

const DETAIL_COLUMNS: DetailColumn[] = [
  { key: 'sips', Icon: SipsTankard, label: 'history.sips' },
  { key: 'lowest', Icon: LowestMark, label: 'history.lowest' },
  { key: 'witch', Icon: WitchSigil, label: 'history.witch' },
  { key: 'twentyOnes', Icon: Crown21, label: 'history.twentyOnes' },
  { key: 'cowards', Icon: CowardMark, label: 'history.cowards' },
];

interface PlayerColumn {
  key: Exclude<PlayerSortKey, 'name'>;
  Icon?: ComponentType<BrassIconProps>;
  label: Key;
  format: (p: PlayerAggregate) => string;
}

const PLAYER_COLUMNS: PlayerColumn[] = [
  { key: 'games', Icon: GamesDice, label: 'history.col.games', format: (p) => String(p.games) },
  { key: 'sips', Icon: SipsTankard, label: 'history.sips', format: (p) => String(p.sips) },
  { key: 'avgSips', label: 'history.col.avgSips', format: (p) => p.avgSips.toFixed(1) },
  { key: 'lowest', Icon: LowestMark, label: 'history.lowest', format: (p) => String(p.lowest) },
  { key: 'witch', Icon: WitchSigil, label: 'history.witch', format: (p) => String(p.witch) },
  { key: 'twentyOnes', Icon: Crown21, label: 'history.twentyOnes', format: (p) => String(p.twentyOnes) },
  {
    key: 'cowardRate',
    Icon: CowardMark,
    label: 'history.col.cowardRate',
    format: (p) => (p.cowardRate === null ? '—' : `${Math.round(p.cowardRate * 100)}%`),
  },
];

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

function useShortDateFormat() {
  const lang = useData((s) => s.settings.lang);
  return (ms: number) =>
    new Date(ms).toLocaleDateString(lang === 'nl' ? 'nl-NL' : 'en-GB', {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
    });
}

function sortDetailRows(rows: PlayerSummary[], key: DetailSortKey, dir: 'asc' | 'desc'): PlayerSummary[] {
  const sign = dir === 'asc' ? 1 : -1;
  return [...rows].sort((a, b) => {
    const diff = key === 'name' ? a.name.localeCompare(b.name) : a[key] - b[key];
    return diff !== 0 ? diff * sign : a.name.localeCompare(b.name);
  });
}

function sortPlayerRows(rows: PlayerAggregate[], key: PlayerSortKey, dir: 'asc' | 'desc'): PlayerAggregate[] {
  const sign = dir === 'asc' ? 1 : -1;
  return [...rows].sort((a, b) => {
    if (key === 'name') return a.name.localeCompare(b.name) * sign;
    const av = key === 'cowardRate' ? (a.cowardRate ?? -1) : a[key];
    const bv = key === 'cowardRate' ? (b.cowardRate ?? -1) : b[key];
    const diff = av - bv;
    return diff !== 0 ? diff * sign : a.name.localeCompare(b.name);
  });
}

function formatDuration(ms: number | null | undefined, t: ReturnType<typeof useT>): string | null {
  if (!ms || ms <= 0) return null;
  const totalMin = Math.round(ms / 60000);
  if (totalMin < 1) return null;
  const h = Math.floor(totalMin / 60);
  const m = totalMin % 60;
  return h > 0 ? t('history.durationHm', { h, m }) : t('history.durationMin', { m });
}

function ShareExportButton({ label, getText }: { label: string; getText: () => string }) {
  const t = useT();
  const [copied, setCopied] = useState(false);
  const copiedTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(
    () => () => {
      if (copiedTimerRef.current) clearTimeout(copiedTimerRef.current);
    },
    [],
  );

  const share = async () => {
    const text = getText();
    if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
      try {
        await navigator.share({ text });
        return;
      } catch (err) {
        if (err instanceof DOMException && err.name === 'AbortError') return;
      }
    }
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      if (copiedTimerRef.current) clearTimeout(copiedTimerRef.current);
      copiedTimerRef.current = setTimeout(() => {
        copiedTimerRef.current = null;
        setCopied(false);
      }, 2500);
    } catch {
      return;
    }
  };

  return (
    <button
      type="button"
      className={copied ? 'btn ok block' : 'btn block'}
      onClick={() => void share()}
    >
      {copied ? <CheckIcon size={18} /> : <ShareTableIcon size={18} />}
      {copied ? t('history.copied') : label}
    </button>
  );
}

function ShareRecapCardButton({ entry }: { entry: HistoryEntry }) {
  const t = useT();
  const lang = useData((s) => s.settings.lang);
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState(false);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(
    () => () => {
      if (timerRef.current) clearTimeout(timerRef.current);
    },
    [],
  );

  const onClick = async () => {
    if (busy) return;
    setBusy(true);
    try {
      const outcome = await shareOrDownloadRecapCard(entry, lang);
      if (outcome === 'downloaded') {
        setSaved(true);
        if (timerRef.current) clearTimeout(timerRef.current);
        timerRef.current = setTimeout(() => {
          timerRef.current = null;
          setSaved(false);
        }, 2500);
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <button
      type="button"
      className={saved ? 'btn ok block' : 'btn primary block'}
      disabled={busy}
      onClick={() => void onClick()}
    >
      {saved ? <CheckIcon size={18} /> : <ShareTableIcon size={18} />}
      {busy ? t('history.cardBusy') : saved ? t('history.cardSaved') : t('history.shareCard')}
    </button>
  );
}

function FilterPills({ value, onChange }: { value: StatsFilter; onChange: (next: StatsFilter) => void }) {
  const t = useT();
  const options: { value: StatsFilter; label: Key }[] = [
    { value: 'all', label: 'history.filter.all' },
    { value: 'local', label: 'history.filter.local' },
    { value: 'online', label: 'history.filter.online' },
  ];
  return (
    <div className="filter-pills" role="group" aria-label={t('history.filter.all')}>
      {options.map((opt) => (
        <button
          key={opt.value}
          type="button"
          aria-pressed={value === opt.value}
          style={{ minBlockSize: 'var(--target)' }}
          onClick={() => onChange(opt.value)}
        >
          {t(opt.label)}
        </button>
      ))}
    </div>
  );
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
        <LocationPin size={16} />
        <span>{entry.location ? entry.location : <span className="muted">{t('history.addLocation')}</span>}</span>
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
  const lang = useData((s) => s.settings.lang);
  const fmt = useDateFormat();
  const [confirming, setConfirming] = useState(false);
  const [sort, setSort] = useState<{ key: DetailSortKey; dir: 'asc' | 'desc' }>({ key: 'sips', dir: 'desc' });
  const rows = sortDetailRows(entry.players, sort.key, sort.dir);
  const earnedMap = useMemo(() => entryBadges(entry), [entry]);
  const badgeRows = useMemo(
    () =>
      entry.players
        .map((p) => ({ player: p, badges: earnedMap[p.id] ?? [] }))
        .filter((x) => x.badges.length > 0),
    [entry.players, earnedMap],
  );

  const pick = (key: DetailSortKey) =>
    setSort((cur) =>
      cur.key === key ? { key, dir: cur.dir === 'desc' ? 'asc' : 'desc' } : { key, dir: key === 'name' ? 'asc' : 'desc' },
    );
  const ariaSort = (key: DetailSortKey) => (sort.key === key ? (sort.dir === 'asc' ? 'ascending' : 'descending') : 'none');
  const arrow = (key: DetailSortKey) => (sort.key === key ? (sort.dir === 'asc' ? '▲' : '▼') : '');

  return (
    <>
      {fresh && (
        <div className="well history-hint" role="note">
          <ShareTableIcon size={18} />
          <span>{t('history.screenshotHint')}</span>
        </div>
      )}
      <section className="oak-section">
        <div className="muted small">
          {fmt(entry.endedAt)} · {entry.mode === 'online' ? t('play.multi') : t('play.single')}
        </div>
        <LocationField key={entry.id} entry={entry} />
        <div className="row" style={{ gap: 10, alignItems: 'center' }}>
          <h2 style={{ margin: 0 }}>{t('history.rounds', { n: entry.rounds })}</h2>
          {entry.rounds >= 50 && (
            <span className="marathon-pill">
              {t(entry.rounds >= 100 ? 'history.marathon100' : 'history.marathon50')}
            </span>
          )}
        </div>
        <div className="well">
          <div className="history-table-wrap">
            <table className="summary-table history-table">
              <caption className="sr-only">{t('history.sortHint')}</caption>
              <thead>
                <tr>
                  <th scope="col" aria-sort={ariaSort('name')}>
                    <button type="button" className="sort-btn" onClick={() => pick('name')}>
                      {t('history.player')} <span className="sort-arrow" aria-hidden="true">{arrow('name')}</span>
                    </button>
                  </th>
                  {DETAIL_COLUMNS.map((c) => {
                    const Icon = c.Icon;
                    return (
                      <th key={c.key} scope="col" className="stat" aria-sort={ariaSort(c.key)}>
                        <button type="button" className="sort-btn" onClick={() => pick(c.key)} title={t(c.label)}>
                          <Icon size={16} />
                          <span className="sr-only">{t(c.label)}</span>
                          <span className="sort-arrow" aria-hidden="true">
                            {arrow(c.key)}
                          </span>
                        </button>
                      </th>
                    );
                  })}
                </tr>
              </thead>
              <tbody>
                {rows.map((p) => (
                  <tr key={p.id}>
                    <td>{p.name}</td>
                    {DETAIL_COLUMNS.map((c) => (
                      <td key={c.key} className="stat">
                        {p[c.key]}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
        <div className="row muted small" style={{ gap: '8px 14px' }}>
          {DETAIL_COLUMNS.map((c) => {
            const Icon = c.Icon;
            return (
              <span key={c.key} className="row" style={{ gap: 4 }}>
                <Icon size={14} />
                {t(c.label)}
              </span>
            );
          })}
        </div>
        <p className="muted small" style={{ margin: 0 }}>
          {t('history.sortHint')}
        </p>
      </section>
      {badgeRows.length > 0 && (
        <section className="oak-section">
          <span className="kicker">{t('badges.historyTitle')}</span>
          <div className="well stack" style={{ gap: 10 }}>
            {badgeRows.map(({ player, badges }) => (
              <div key={player.id} className="history-badge-row">
                <div className="row" style={{ gap: 8 }}>
                  <span className="dot" style={{ background: player.color }} aria-hidden="true" />
                  <strong>{player.name}</strong>
                </div>
                <div className="history-badge-list">
                  {badges.map((badgeId) => (
                    <span key={badgeId} className="history-badge-chip">
                      <BadgeMedallion id={badgeId} unlocked size={24} />
                      <span className="small">{t(badgeTitleKey(badgeId))}</span>
                    </span>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </section>
      )}
      <ShareRecapCardButton entry={entry} />
      <ShareExportButton label={t('history.export')} getText={() => formatEveningExport(entry, lang)} />
      <button type="button" className="btn danger block" onClick={() => setConfirming(true)}>
        <TrashIcon size={18} />
        {t('history.delete')}
      </button>
      <ConfirmSheet
        open={confirming}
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
    </>
  );
}

function LinkPlayerSheet({
  open,
  player,
  allPlayers,
  onClose,
}: {
  open: boolean;
  player: PlayerAggregate | null;
  allPlayers: PlayerAggregate[];
  onClose: () => void;
}) {
  const t = useT();
  const { playerAliases, setAliases, removeAlias } = useHistory();
  const playerSnapRef = useRef<PlayerAggregate | null>(player);
  if (open && player) {
    playerSnapRef.current = player;
  }
  const shownPlayer = playerSnapRef.current;

  const targets = shownPlayer ? allPlayers.filter((p) => p.key !== shownPlayer.key) : [];
  const incomingAliases = shownPlayer
    ? Object.entries(playerAliases).filter(([, target]) => target === shownPlayer.key)
    : [];

  const linkTo = (targetKey: string) => {
    if (!shownPlayer) return;
    const keys = shownPlayer.sourceKeys.length > 0 ? shownPlayer.sourceKeys : [shownPlayer.key];
    const pairs: [string, string][] = keys.map((sk) => [sk, targetKey]);
    if (!keys.includes(shownPlayer.key)) pairs.push([shownPlayer.key, targetKey]);
    setAliases(pairs);
    onClose();
  };

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title={t('history.link.title')}
      footer={
        <button type="button" className="btn block" onClick={onClose}>
          {t('common.close')}
        </button>
      }
    >
      <div className="stack">
        <p className="muted small" style={{ margin: 0 }}>
          {t('history.link.hint')}
        </p>
        {shownPlayer && targets.length > 0 && (
          <>
            <p className="small" style={{ margin: 0 }}>
              {t('history.link.select', { name: shownPlayer.name })}
            </p>
            <ul className="list">
              {targets.map((target) => (
                <li key={target.key}>
                  <button
                    type="button"
                    className="player-row selectable"
                    style={{ width: '100%', textAlign: 'left' }}
                    onClick={() => linkTo(target.key)}
                  >
                    <span className="dot" style={{ background: target.color }} aria-hidden="true" />
                    <span className="grow">{target.name}</span>
                    <span className="muted small" style={{ fontVariantNumeric: 'tabular-nums' }}>
                      {target.games} · {target.sips}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          </>
        )}
        {incomingAliases.length > 0 && (
          <div className="stack">
            <hr className="brass-divider" />
            {incomingAliases.map(([sourceKey]) => (
              <div key={sourceKey} className="row" style={{ justifyContent: 'space-between' }}>
                <span className="muted small">{sourceKey}</span>
                <button
                  type="button"
                  className="btn small danger"
                  onClick={() => {
                    removeAlias(sourceKey);
                    onClose();
                  }}
                >
                  {t('history.link.unlink')}
                </button>
              </div>
            ))}
          </div>
        )}
      </div>
    </Sheet>
  );
}

function PlayersTab({
  players,
  filter,
  onFilterChange,
}: {
  players: PlayerAggregate[];
  filter: StatsFilter;
  onFilterChange: (f: StatsFilter) => void;
}) {
  const t = useT();
  const [sort, setSort] = useState<{ key: PlayerSortKey; dir: 'asc' | 'desc' }>({ key: 'sips', dir: 'desc' });
  const [linking, setLinking] = useState<PlayerAggregate | null>(null);
  const rows = useMemo(() => sortPlayerRows(players, sort.key, sort.dir), [players, sort]);

  const pick = (key: PlayerSortKey) =>
    setSort((cur) =>
      cur.key === key ? { key, dir: cur.dir === 'desc' ? 'asc' : 'desc' } : { key, dir: key === 'name' ? 'asc' : 'desc' },
    );
  const ariaSort = (key: PlayerSortKey) => (sort.key === key ? (sort.dir === 'asc' ? 'ascending' : 'descending') : 'none');
  const arrow = (key: PlayerSortKey) => (sort.key === key ? (sort.dir === 'asc' ? '▲' : '▼') : '');

  return (
    <section className="oak-section">
      <FilterPills value={filter} onChange={onFilterChange} />
      {rows.length === 0 ? (
        <p className="muted">{t('history.empty')}</p>
      ) : (
        <>
          <div className="well">
            <div className="history-table-wrap">
              <table className="summary-table history-table">
                <caption className="sr-only">{t('history.sortHint')}</caption>
                <thead>
                  <tr>
                    <th scope="col" aria-sort={ariaSort('name')}>
                      <button type="button" className="sort-btn" onClick={() => pick('name')}>
                        {t('history.player')} <span className="sort-arrow" aria-hidden="true">{arrow('name')}</span>
                      </button>
                    </th>
                    {PLAYER_COLUMNS.map((c) => {
                      const Icon = c.Icon;
                      return (
                        <th key={c.key} scope="col" className="stat" aria-sort={ariaSort(c.key)}>
                          <button type="button" className="sort-btn" onClick={() => pick(c.key)} title={t(c.label)}>
                            {Icon ? <Icon size={16} /> : <span>{t(c.label)}</span>}
                            {Icon && <span className="sr-only">{t(c.label)}</span>}
                            <span className="sort-arrow" aria-hidden="true">
                              {arrow(c.key)}
                            </span>
                          </button>
                        </th>
                      );
                    })}
                    <th scope="col" className="stat">
                      <span className="sr-only">{t('history.link.action')}</span>
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((p) => (
                    <tr key={p.key}>
                      <td>
                        <span className="row" style={{ gap: 8, flexWrap: 'nowrap' }}>
                          <span className="dot" style={{ background: p.color }} aria-hidden="true" />
                          <span>{p.name}</span>
                        </span>
                      </td>
                      {PLAYER_COLUMNS.map((c) => (
                        <td key={c.key} className="stat">
                          {c.format(p)}
                        </td>
                      ))}
                      <td className="stat">
                        <button
                          type="button"
                          className="btn ghost small"
                          aria-label={`${t('history.link.action')} ${p.name}`}
                          title={t('history.link.action')}
                          onClick={() => setLinking(p)}
                        >
                          <LinkIcon size={16} />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
          <div className="row muted small" style={{ gap: '8px 14px' }}>
            {PLAYER_COLUMNS.filter((c) => c.Icon).map((c) => {
              const Icon = c.Icon!;
              return (
                <span key={c.key} className="row" style={{ gap: 4 }}>
                  <Icon size={14} />
                  {t(c.label)}
                </span>
              );
            })}
          </div>
          <p className="muted small" style={{ margin: 0 }}>
            {t('history.sortHint')}
          </p>
        </>
      )}
      <LinkPlayerSheet
        open={linking !== null}
        player={linking}
        allPlayers={players}
        onClose={() => setLinking(null)}
      />
    </section>
  );
}

function RecordsAndLocationsTab({
  entries,
  players,
  filter,
  onFilterChange,
  onSelectEntry,
}: {
  entries: HistoryEntry[];
  players: PlayerAggregate[];
  filter: StatsFilter;
  onFilterChange: (f: StatsFilter) => void;
  onSelectEntry: (id: string) => void;
}) {
  const t = useT();
  const lang = useData((s) => s.settings.lang);
  const playerAliases = useHistory((s) => s.playerAliases);
  const fmtDate = useShortDateFormat();

  const records = useMemo(() => computeRecords(entries, playerAliases), [entries, playerAliases]);
  const locations = useMemo(() => computeLocationStats(entries, lang), [entries, lang]);

  const sipsRec = records.mostSipsEvening[0];
  const longestRec = records.longestGame[0];
  const twentyOneRec = records.mostTwentyOnesGame[0];
  const allTime21 = records.mostTwentyOnesAllTime;

  const sipsMeta = sipsRec
    ? [
        joinNames(
          lang,
          records.mostSipsEvening.map((r) => r.playerName ?? '-'),
        ),
        fmtDate(sipsRec.date),
        sipsRec.location,
      ]
        .filter(Boolean)
        .join(' · ')
    : t('history.records.none');

  const longestDuration = formatDuration(longestRec?.durationMs, t);
  const longestMeta = longestRec
    ? [fmtDate(longestRec.date), longestRec.location, longestDuration].filter(Boolean).join(' · ')
    : t('history.records.none');

  const twentyOneMeta = twentyOneRec
    ? [
        joinNames(
          lang,
          records.mostTwentyOnesGame.map((r) => r.playerName ?? '-'),
        ),
        fmtDate(twentyOneRec.date),
        twentyOneRec.location,
      ]
        .filter(Boolean)
        .join(' · ')
    : t('history.records.none');

  return (
    <>
      <section className="oak-section">
        <FilterPills value={filter} onChange={onFilterChange} />
        <h2 style={{ margin: 0 }}>{t('history.records.title')}</h2>
        <div className="record-grid">
          <button
            type="button"
            className="record-plaque"
            disabled={!sipsRec}
            onClick={() => sipsRec && onSelectEntry(sipsRec.entryId)}
          >
            <SipsTankard size={24} />
            <div className="record-meta">
              <span className="kicker">{t('history.records.mostSips')}</span>
              <span className="record-value">{sipsRec ? sipsRec.value : '—'}</span>
              <span className="muted small">{sipsMeta}</span>
            </div>
          </button>

          <button
            type="button"
            className="record-plaque"
            disabled={!longestRec}
            onClick={() => longestRec && onSelectEntry(longestRec.entryId)}
          >
            <TrophyRecord size={24} />
            <div className="record-meta">
              <span className="kicker">{t('history.records.longestGame')}</span>
              <span className="record-value">
                {longestRec ? t('history.records.rounds', { n: longestRec.value }) : '—'}
              </span>
              <span className="muted small">{longestMeta}</span>
            </div>
          </button>

          <button
            type="button"
            className="record-plaque"
            disabled={!twentyOneRec}
            onClick={() => twentyOneRec && onSelectEntry(twentyOneRec.entryId)}
          >
            <Crown21 size={24} />
            <div className="record-meta">
              <span className="kicker">{t('history.records.most21s')}</span>
              <span className="record-value">{twentyOneRec ? twentyOneRec.value : '—'}</span>
              <span className="muted small">{twentyOneMeta}</span>
              {allTime21.length > 0 && (
                <span className="muted small">
                  {joinNames(
                    lang,
                    allTime21.map((l) => l.playerName),
                  )}{' '}
                  ({allTime21[0]!.value})
                </span>
              )}
            </div>
          </button>
        </div>
      </section>

      <section className="oak-section">
        <div className="row" style={{ gap: 8 }}>
          <LocationPin size={18} />
          <h2 style={{ margin: 0 }}>{t('history.locations.title')}</h2>
        </div>
        {locations.length === 0 ? (
          <p className="muted">{t('history.empty')}</p>
        ) : (
          <div className="well">
            <div className="history-table-wrap">
              <table className="summary-table history-table">
                <thead>
                  <tr>
                    <th scope="col">{t('history.location')}</th>
                    <th scope="col" className="stat">{t('history.col.games')}</th>
                    <th scope="col" className="stat">{t('history.sips')}</th>
                    <th scope="col" className="stat">{t('history.locations.avgSips')}</th>
                    <th scope="col" className="stat">{t('history.locations.peakSips')}</th>
                  </tr>
                </thead>
                <tbody>
                  {locations.map((loc) => (
                    <tr key={loc.key || '__empty__'}>
                      <td>{loc.label}</td>
                      <td className="stat">{loc.games}</td>
                      <td className="stat">{loc.totalSips}</td>
                      <td className="stat">{loc.avgSipsPerGame.toFixed(1)}</td>
                      <td className="stat">{loc.mostSipsInOneGame}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </section>

      {players.length > 0 && (
        <ShareExportButton
          label={t('history.exportAll')}
          getText={() => formatOverallExport(players, records, lang)}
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
  const { entries, playerAliases, loaded, load, remove } = useHistory();
  const [tab, setTab] = useState<HistoryTab>('games');
  const [filter, setFilter] = useState<StatsFilter>('all');

  useEffect(() => {
    if (!loaded) void load();
  }, [loaded, load]);

  const filteredEntries = useMemo(() => filterEntries(entries, filter), [entries, filter]);
  const players = useMemo(() => aggregatePlayers(filteredEntries, playerAliases), [filteredEntries, playerAliases]);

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

      <div className="segmented segmented-tabs" role="tablist" aria-label={t('history.title')}>
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'games'}
          onClick={() => setTab('games')}
        >
          {t('history.tab.games')}
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'players'}
          onClick={() => setTab('players')}
        >
          {t('history.tab.players')}
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'records'}
          onClick={() => setTab('records')}
        >
          {t('history.tab.records')}
        </button>
      </div>

      {tab === 'games' && (
        <>
          {loaded && entries.length === 0 && <p className="muted">{t('history.empty')}</p>}
          <ul className="history-list">
            {entries.map((e) => {
              const top = e.players[0];
              return (
                <li key={e.id}>
                  <button type="button" className="history-item" onClick={() => setHistoryId(e.id)}>
                    <span className="history-date">{fmt(e.endedAt)}</span>
                    {e.location && (
                      <span className="row small" style={{ gap: 5 }}>
                        <LocationPin size={14} />
                        {e.location}
                      </span>
                    )}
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
                    <span className="row muted small" style={{ gap: 6, fontVariantNumeric: 'tabular-nums', alignItems: 'center' }}>
                      <span>
                        {t('history.rounds', { n: e.rounds })}
                        {top && top.sips > 0 ? ` · ${t('history.mostSips', { name: top.name, n: top.sips })}` : ''}
                      </span>
                      {e.rounds >= 50 && <span className="marathon-pill">{e.rounds >= 100 ? '100+' : '50+'}</span>}
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        </>
      )}

      {tab === 'players' && (
        <PlayersTab players={players} filter={filter} onFilterChange={setFilter} />
      )}

      {tab === 'records' && (
        <RecordsAndLocationsTab
          entries={filteredEntries}
          players={players}
          filter={filter}
          onFilterChange={setFilter}
          onSelectEntry={(id) => setHistoryId(id)}
        />
      )}
    </main>
  );
}
