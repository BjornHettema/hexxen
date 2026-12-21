import { useEffect, useMemo, useRef, useState } from 'react';
import type { RoomSnapshot, TableSpec } from '@hexxen/room';
import type { Profile } from '../lib/types.ts';
import { useOnline } from '../store/online.ts';
import { useData } from '../store/data.ts';
import { useT } from '../i18n/index.ts';
import { tableFromSpec } from '../game/source.ts';
import { DirectionSwitch, Segmented } from './ui.tsx';
import { TableEditor } from './TableEditor.tsx';
import { DEFAULT_ROUND_DECAL_ID, ROUND_DECAL_CATALOG } from '../lib/artCatalog.ts';

export function RoomTableEditor({ snapshot, editable }: { snapshot: RoomSnapshot; editable: boolean }) {
  const t = useT();
  const send = useOnline((s) => s.send);
  const savedTables = useData((s) => s.tables);
  const [draft, setDraft] = useState<TableSpec>(snapshot.table);
  const lastSent = useRef(JSON.stringify(snapshot.table));
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    const incoming = JSON.stringify(snapshot.table);
    if (incoming === lastSent.current || timer.current) return;
    lastSent.current = incoming;
    setDraft(snapshot.table);
  }, [snapshot.table]);

  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
    },
    [],
  );

  const players: Profile[] = useMemo(
    () =>
      snapshot.players
        .filter((p) => !p.left)
        .map((p) => ({ id: p.id, name: p.name, color: p.color, diceStyle: p.diceStyle, pipStyle: p.pipStyle, createdAt: 0 })),
    [snapshot.players],
  );

  const push = (patch: Partial<TableSpec>) => {
    if (!editable) return;
    setDraft((cur) => {
      const next = { ...cur, ...patch };
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(() => {
        timer.current = null;
        lastSent.current = JSON.stringify(next);
        send({ t: 'setTable', table: next });
      }, 120);
      return next;
    });
  };

  const table = tableFromSpec(draft, snapshot.code);

  return (
    <div className="stack">
      {editable && savedTables.length > 0 && (
        <div className="row">
          {savedTables.map((x) => (
            <button
              key={x.id}
              type="button"
              className="btn small"
              onClick={() =>
                push({
                  shape: x.shape,
                  diameter: x.diameter,
                  length: x.length,
                  width: x.width,
                  direction: x.direction,
                  ...(x.decalId ? { decalId: x.decalId } : {}),
                })
              }
            >
              {x.name}
            </button>
          ))}
        </div>
      )}
      {editable && (
        <div className="row">
          <Segmented
            label={t('setup.table.title')}
            value={draft.shape}
            onChange={(shape) => push({ shape })}
            options={[
              { value: 'round', label: t('setup.table.round') },
              { value: 'rect', label: t('setup.table.rect') },
            ]}
          />
        </div>
      )}
      <TableEditor table={table} players={players} onSeatsChange={(seats) => push({ seats })} onResize={push} readOnly={!editable} />
      {editable && draft.shape === 'round' && (
        <div className="field">
          <span className="kicker">{t('decal.title')}</span>
          <div className="thumb-strip" role="group" aria-label={t('decal.title')}>
            {ROUND_DECAL_CATALOG.map((d) => {
              const selected = (draft.decalId ?? DEFAULT_ROUND_DECAL_ID) === d.id;
              return (
                <button
                  key={d.id}
                  type="button"
                  className="thumb-option"
                  aria-pressed={selected}
                  onClick={() => push({ decalId: d.id })}
                >
                  {d.url ? <img src={d.url} alt="" /> : <span className="thumb-none" aria-hidden="true">-</span>}
                  <span>{t(d.labelKey)}</span>
                </button>
              );
            })}
          </div>
        </div>
      )}
      {editable && (
        <>
          <p className="muted small" style={{ margin: 0, textAlign: 'center' }}>
            {t('online.tableHint')}
          </p>
          <div className="row" style={{ justifyContent: 'center' }}>
            <DirectionSwitch
              value={draft.direction}
              onChange={(direction) => push({ direction })}
              label={t('setup.table.direction')}
              cwLabel={t('setup.table.cw')}
              ccwLabel={t('setup.table.ccw')}
            />
          </div>
        </>
      )}
    </div>
  );
}
