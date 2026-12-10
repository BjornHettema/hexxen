import { useEffect, useMemo, useState } from 'react';
import type { Profile, TableConfig } from '../lib/types.ts';
import { useApp } from '../store/app.ts';
import { useData } from '../store/data.ts';
import { useGame } from '../store/game.ts';
import { useT } from '../i18n/index.ts';
import { Segmented, Switch, TopBar } from '../components/ui.tsx';
import { TableEditor } from '../components/TableEditor.tsx';
import { LIMITS, fillSeats } from '../lib/table.ts';
import { uid } from '../lib/random.ts';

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
  const [isSaved, setIsSaved] = useState(() => tables.some((x) => x.id === table.id));
  const [saveIt, setSaveIt] = useState(true);
  const [name, setName] = useState(table.name);

  useEffect(() => setDraftTable(table), [table, setDraftTable]);

  const update = (patch: Partial<TableConfig>) => setTable((cur) => ({ ...cur, ...patch }));

  const pickSaved = (saved: TableConfig) => {
    setTable({ ...saved, seats: fillSeats(saved.seats, ids) });
    setName(saved.name);
    setIsSaved(true);
  };

  const pickNew = () => {
    setTable(newTable(ids));
    setName('');
    setIsSaved(false);
  };

  const start = () => {
    const finalName = name.trim();
    const finalTable: TableConfig = { ...table, name: finalName || table.name, updatedAt: Date.now() };
    if (saveIt && finalName) {
      const prev = tables.find((x) => x.id === finalTable.id);
      saveTable({ ...finalTable, seats: { ...prev?.seats, ...finalTable.seats } });
    }
    setLastSetup({ profileIds: ids, tableId: saveIt && finalName ? finalTable.id : null });
    startGame(players, finalTable);
    go('game');
  };

  return (
    <main className="screen">
      <TopBar title={t('setup.table.title')} onBack={() => go('setupPlayers')} />
      <p className="muted small" style={{ margin: 0 }}>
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
                style={table.id === x.id ? { borderColor: 'var(--gold)' } : undefined}
                onClick={() => pickSaved(x)}
              >
                {x.name}
              </button>
            ))}
            <button type="button" className="btn small" aria-pressed={!isSaved} onClick={pickNew}>
              + {t('setup.table.new')}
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

      {table.shape === 'round' ? (
        <SizeSlider label={t('setup.table.diameter')} value={table.diameter} limits={LIMITS.diameter} onChange={(diameter) => update({ diameter })} />
      ) : (
        <>
          <SizeSlider label={t('setup.table.length')} value={table.length} limits={LIMITS.length} onChange={(length) => update({ length })} />
          <SizeSlider label={t('setup.table.width')} value={table.width} limits={LIMITS.width} onChange={(width) => update({ width })} />
        </>
      )}

      <TableEditor table={table} players={players} onSeatsChange={(seats) => update({ seats })} />
      <p className="muted small" style={{ margin: 0, textAlign: 'center' }}>
        {t('setup.table.dragHint')}
      </p>

      <div className="field">
        <span>{t('setup.table.direction')}</span>
        <Segmented
          label={t('setup.table.direction')}
          value={table.direction}
          onChange={(direction) => update({ direction })}
          options={[
            { value: 'cw', label: t('setup.table.cw') },
            { value: 'ccw', label: t('setup.table.ccw') },
          ]}
        />
      </div>

      <div className="card stack">
        <Switch label={t('setup.table.saveAs')} checked={saveIt} onChange={setSaveIt} />
        {saveIt && (
          <input
            type="text"
            aria-label={t('setup.table.saveAs')}
            placeholder={t('setup.table.namePlaceholder')}
            value={name}
            maxLength={32}
            onChange={(e) => setName(e.target.value)}
          />
        )}
      </div>

      <div className="bottom-actions">
        <button type="button" className="btn primary big block" onClick={start}>
          {t('setup.table.start')}
        </button>
      </div>
    </main>
  );
}

function SizeSlider({
  label,
  value,
  limits,
  onChange,
}: {
  label: string;
  value: number;
  limits: { min: number; max: number; step: number };
  onChange: (v: number) => void;
}) {
  return (
    <label className="field">
      <span className="row" style={{ justifyContent: 'space-between' }}>
        <span>{label}</span>
        <span className="muted">{value} cm</span>
      </span>
      <input
        type="range"
        min={limits.min}
        max={limits.max}
        step={limits.step}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
      />
    </label>
  );
}
