import { useEffect, useMemo, useRef, useState } from 'react';
import type { Profile, TableConfig } from '../lib/types.ts';
import { useApp } from '../store/app.ts';
import { useData } from '../store/data.ts';
import { useGame } from '../store/game.ts';
import { useT } from '../i18n/index.ts';
import { DirectionSwitch, Segmented, TopBar } from '../components/ui.tsx';
import { Sheet } from '../components/Sheet.tsx';
import { TableEditor } from '../components/TableEditor.tsx';
import { LocationField } from '../components/LocationField.tsx';
import { DEFAULT_ROUND_DECAL_ID, ROUND_DECAL_CATALOG } from '../lib/artCatalog.ts';
import { CheckIcon, PlusIcon } from '../components/BrassIcons.tsx';
import { LIMITS, fillSeats } from '../lib/table.ts';
import { uid } from '../lib/random.ts';

function SaveTableDialog({
  open,
  initial,
  onSave,
  onClose,
}: {
  open: boolean;
  initial: string;
  onSave: (name: string) => void;
  onClose: () => void;
}) {
  const t = useT();
  const [name, setName] = useState(initial);
  const wasOpenRef = useRef(open);

  useEffect(() => {
    if (open && !wasOpenRef.current) {
      setName(initial);
    }
    wasOpenRef.current = open;
  }, [open, initial]);

  return (
    <Sheet open={open} onClose={onClose} title={t('setup.table.saveTitle')}>
      <form
        className="stack"
        onSubmit={(e) => {
          e.preventDefault();
          if (name.trim()) onSave(name.trim());
        }}
      >
        <label className="field">
          {t('setup.table.name')}
          <input
            type="text"
            autoFocus
            autoComplete="off"
            maxLength={32}
            placeholder={t('setup.table.namePlaceholder')}
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
        </label>
        <div className="row" style={{ justifyContent: 'flex-end' }}>
          <button type="button" className="btn ghost" onClick={onClose}>
            {t('common.cancel')}
          </button>
          <button type="submit" className="btn primary" disabled={!name.trim()}>
            {t('common.save')}
          </button>
        </div>
      </form>
    </Sheet>
  );
}

function SaveIcon() {
  return (
    <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round">
      <path d="M5 3h11l3 3v15H5z" />
      <path d="M8 3v6h8V3" />
      <rect x="8" y="13" width="8" height="6" />
    </svg>
  );
}

function newTable(ids: string[]): TableConfig {
  return {
    id: uid(),
    name: '',
    shape: 'round',
    diameter: Math.min(LIMITS.diameter.max, 70 + ids.length * 12),
    length: 160,
    width: 90,
    seats: fillSeats({}, ids),
    direction: 'cw',
    updatedAt: Date.now(),
  };
}

export function SetupTable() {
  const t = useT();
  const { go, draftPlayers, draftTable, setDraftTable } = useApp();
  const { profiles, tables, saveTable, setLastSetup } = useData();
  const startGame = useGame((s) => s.start);

  const players = useMemo(
    () => draftPlayers.map((id) => profiles.find((p) => p.id === id)).filter((p): p is Profile => !!p),
    [draftPlayers, profiles],
  );
  const ids = players.map((p) => p.id);

  const [table, setTable] = useState<TableConfig>(() => draftTable ?? newTable(ids));
  const [location, setLocation] = useState<string>(() => draftTable?.location ?? '');
  const [isSaved, setIsSaved] = useState(() => tables.some((x) => x.id === table.id));
  const [saving, setSaving] = useState(false);
  const [justSaved, setJustSaved] = useState(false);

  useEffect(() => {
    if (!justSaved) return;
    const timer = setTimeout(() => setJustSaved(false), 1800);
    return () => clearTimeout(timer);
  }, [justSaved]);

  useEffect(() => setDraftTable(table), [table, setDraftTable]);

  const update = (patch: Partial<TableConfig>) => setTable((cur) => ({ ...cur, ...patch }));

  const pickSaved = (saved: TableConfig) => {
    setTable({ ...saved, seats: fillSeats(saved.seats, ids) });
    if (saved.location) setLocation(saved.location);
    setIsSaved(true);
  };

  const pickNew = () => {
    setTable(newTable(ids));
    setIsSaved(false);
  };

  const withLocation = (tCfg: TableConfig): TableConfig => {
    const clean = location.replace(/\s+/g, ' ').trim().slice(0, 48);
    if (clean) return { ...tCfg, location: clean };
    const copy = { ...tCfg };
    delete copy.location;
    return copy;
  };

  const store = (named: TableConfig) => {
    const prev = tables.find((x) => x.id === named.id);
    saveTable(withLocation({ ...named, seats: { ...prev?.seats, ...named.seats }, updatedAt: Date.now() }));
  };

  const saveAs = (name: string) => {
    const named = withLocation({ ...table, name });
    setTable(named);
    store(named);
    setIsSaved(true);
    setSaving(false);
    setJustSaved(true);
  };

  const start = () => {
    const finalTable: TableConfig = withLocation({ ...table, updatedAt: Date.now() });
    if (isSaved && finalTable.name) store(finalTable);
    setLastSetup({ profileIds: ids, tableId: isSaved && finalTable.name ? finalTable.id : null });
    startGame(players, finalTable, location);
    go('game');
  };

  return (
    <main className="screen">
      <TopBar
        title={t('setup.table.title')}
        onBack={() => go('setupPlayers')}
        right={
          <button
            type="button"
            className={`icon-btn save-table-btn ${justSaved ? 'done' : ''}`}
            aria-label={justSaved ? t('setup.table.savedOk') : t('setup.table.saveTitle')}
            onClick={() => setSaving(true)}
          >
            {justSaved ? <CheckIcon size={18} /> : <SaveIcon />}
          </button>
        }
      />
      <SaveTableDialog open={saving} initial={table.name} onSave={saveAs} onClose={() => setSaving(false)} />
      <span className="sr-only" role="status">
        {justSaved ? t('setup.table.savedOk') : ''}
      </span>
      <p className="kicker" style={{ margin: 0 }}>
        {t('setup.step', { n: 2 })}
      </p>

      {tables.length > 0 && (
        <div className="stack">
          <strong>{t('setup.table.saved')}</strong>
          <div className="row">
            {tables.map((x) => (
              <button
                key={x.id}
                type="button"
                className="btn small"
                aria-pressed={table.id === x.id}
                style={table.id === x.id ? { borderColor: 'var(--enamel-amber)' } : undefined}
                onClick={() => pickSaved(x)}
              >
                {x.name}
              </button>
            ))}
            <button
              type="button"
              className="btn small"
              aria-pressed={!isSaved}
              style={!isSaved ? { borderColor: 'var(--enamel-amber)' } : undefined}
              onClick={pickNew}
            >
              <PlusIcon size={16} />
              {t('setup.table.new')}
            </button>
          </div>
        </div>
      )}

      <div className="row">
        <Segmented
          label={t('setup.table.title')}
          value={table.shape}
          onChange={(shape) => update({ shape })}
          options={[
            { value: 'round', label: t('setup.table.round') },
            { value: 'rect', label: t('setup.table.rect') },
          ]}
        />
      </div>

      <TableEditor table={table} players={players} onSeatsChange={(seats) => update({ seats })} onResize={update} />
      {table.shape === 'round' && (
        <div className="field">
          <span className="kicker">{t('decal.title')}</span>
          <div className="thumb-strip" role="group" aria-label={t('decal.title')}>
            {ROUND_DECAL_CATALOG.map((d) => {
              const selected = (table.decalId ?? DEFAULT_ROUND_DECAL_ID) === d.id;
              return (
                <button
                  key={d.id}
                  type="button"
                  className="thumb-option"
                  aria-pressed={selected}
                  onClick={() => update({ decalId: d.id })}
                >
                  {d.url ? <img src={d.url} alt="" /> : <span className="thumb-none" aria-hidden="true">-</span>}
                  <span>{t(d.labelKey)}</span>
                </button>
              );
            })}
          </div>
        </div>
      )}
      <p className="muted small" style={{ margin: 0, textAlign: 'center' }}>
        {t('setup.table.dragHint')}
      </p>

      <div className="row" style={{ justifyContent: 'center' }}>
        <DirectionSwitch
          value={table.direction}
          onChange={(direction) => update({ direction })}
          label={t('setup.table.direction')}
          cwLabel={t('setup.table.cw')}
          ccwLabel={t('setup.table.ccw')}
        />
      </div>

      <section className="oak-section">
        <LocationField value={location} onChange={(next) => setLocation(next)} id="setup-location" />
      </section>

      <div className="grow" />
      <div className="bottom-actions">
        <button type="button" className="btn primary big block" onClick={start}>
          {t('setup.table.start')}
        </button>
      </div>
    </main>
  );
}
