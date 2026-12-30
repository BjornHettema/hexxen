import { useEffect, useId, useRef, useState } from 'react';
import type { Profile, TableConfig } from '../lib/types.ts';
import { CHAIR_GAP, CHAIR_SIZE, LIMITS, chairCenter, extent, freeSpot, nearestT, seatOrder, separateSeats } from '../lib/table.ts';
import { roundDecalUrl } from '../lib/artCatalog.ts';
import { useT } from '../i18n/index.ts';

const MIN_VIEW = { round: 140, rect: 220 } as const;

export function TableEditor({
  table,
  players,
  onSeatsChange,
  onResize,
  readOnly = false,
}: {
  table: TableConfig;
  players: Profile[];
  onSeatsChange: (seats: Record<string, number>) => void;
  onResize: (patch: Pick<TableConfig, 'diameter'> | Pick<TableConfig, 'length' | 'width'>) => void;
  readOnly?: boolean;
}) {
  const t = useT();
  const svgRef = useRef<SVGSVGElement>(null);
  const drag = useRef<{ id: string; startX: number; startY: number; moved: boolean } | null>(null);
  const [dragging, setDragging] = useState<string | null>(null);
  const [announce, setAnnounce] = useState('');
  const [frozenSize, setFrozenSize] = useState<number | null>(null);
  const [renderedPx, setRenderedPx] = useState(0);

  const { w, h } = extent(table);
  const margin = CHAIR_GAP + CHAIR_SIZE + 24;
  const size = frozenSize ?? Math.max(MIN_VIEW[table.shape], w, h) + margin * 2;
  const hitR = renderedPx > 0 ? Math.max(34, Math.ceil((25 * size) / renderedPx)) : 44;
  const order = seatOrder(table, players.map((p) => p.id));

  const toTable = (clientX: number, clientY: number) => {
    const svg = svgRef.current;
    const ctm = svg?.getScreenCTM();
    if (!svg || !ctm) return null;
    const p = new DOMPoint(clientX, clientY).matrixTransform(ctm.inverse());
    return { x: p.x, y: p.y };
  };

  const move = (id: string, tVal: number, only?: 1 | -1) => {
    const spot = freeSpot(table, table.seats, id, tVal, only);
    if (spot !== null && spot !== table.seats[id]) onSeatsChange({ ...table.seats, [id]: spot });
  };

  const onPointerDown = (e: React.PointerEvent, id: string) => {
    if (e.button !== 0) return;
    (e.currentTarget as Element).setPointerCapture(e.pointerId);
    drag.current = { id, startX: e.clientX, startY: e.clientY, moved: false };
  };

  const onPointerMove = (e: React.PointerEvent) => {
    const d = drag.current;
    if (!d || !(e.currentTarget as Element).hasPointerCapture(e.pointerId)) return;
    if (!d.moved && Math.hypot(e.clientX - d.startX, e.clientY - d.startY) < 4) return;
    if (!d.moved) {
      d.moved = true;
      setDragging(d.id);
    }
    const p = toTable(e.clientX, e.clientY);
    if (p) move(d.id, nearestT(table, p.x, p.y));
  };

  const endDrag = () => {
    const d = drag.current;
    if (d?.moved) {
      const name = players.find((p) => p.id === d.id)?.name ?? '';
      setAnnounce(t('setup.table.moved', { name }));
    }
    drag.current = null;
    setDragging(null);
  };

  const onKeyDown = (e: React.KeyboardEvent, id: string) => {
    const step = e.shiftKey ? 0.05 : 0.01;
    let delta = 0;
    if (e.key === 'ArrowRight' || e.key === 'ArrowUp') delta = step;
    if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') delta = -step;
    if (!delta) return;
    e.preventDefault();
    move(id, (((table.seats[id] ?? 0) + delta) % 1 + 1) % 1, delta > 0 ? 1 : -1);
  };

  const snap = (v: number, lim: { min: number; max: number; step: number }) =>
    Math.round(Math.max(lim.min, Math.min(lim.max, v)) / lim.step) * lim.step;

  const resizeTo = (x: number, y: number) => {
    if (table.shape === 'round') {
      const along = (x - y) * Math.SQRT1_2;
      onResize({ diameter: snap(2 * along, LIMITS.diameter) });
    } else {
      onResize({ length: snap(2 * x, LIMITS.length), width: snap(-2 * y, LIMITS.width) });
    }
  };

  const onHandleDown = (e: React.PointerEvent) => {
    if (e.button !== 0) return;
    (e.currentTarget as Element).setPointerCapture(e.pointerId);
    const maxExtent = table.shape === 'round' ? LIMITS.diameter.max : LIMITS.length.max;
    setFrozenSize(Math.max(size, Math.min(maxExtent, Math.max(w, h) * 1.6) + margin * 2));
  };

  const onHandleMove = (e: React.PointerEvent) => {
    if (!(e.currentTarget as Element).hasPointerCapture(e.pointerId)) return;
    const p = toTable(e.clientX, e.clientY);
    if (p) resizeTo(p.x, p.y);
  };

  const endResize = () => {
    if (frozenSize === null) return;
    setFrozenSize(null);
    const spread = separateSeats(table, table.seats);
    if (Object.keys(spread).some((id) => spread[id] !== table.seats[id])) onSeatsChange(spread);
  };

  const onHandleKey = (e: React.KeyboardEvent) => {
    const step = e.shiftKey ? 20 : 5;
    if (table.shape === 'round') {
      const delta = e.key === 'ArrowUp' || e.key === 'ArrowRight' ? step : e.key === 'ArrowDown' || e.key === 'ArrowLeft' ? -step : 0;
      if (!delta) return;
      e.preventDefault();
      onResize({ diameter: snap(table.diameter + delta, LIMITS.diameter) });
      return;
    }
    const dl = e.key === 'ArrowRight' ? step : e.key === 'ArrowLeft' ? -step : 0;
    const dw = e.key === 'ArrowUp' ? step : e.key === 'ArrowDown' ? -step : 0;
    if (!dl && !dw) return;
    e.preventDefault();
    onResize({ length: snap(table.length + dl, LIMITS.length), width: snap(table.width + dw, LIMITS.width) });
  };

  useEffect(() => {
    const el = svgRef.current;
    if (!el) return;
    const hold = (e: TouchEvent) => {
      const target = e.target as Element | null;
      if (target?.closest?.('.chair:not(.readonly), .resize-handle')) e.preventDefault();
    };
    el.addEventListener('touchstart', hold, { passive: false });
    el.addEventListener('touchmove', hold, { passive: false });
    return () => {
      el.removeEventListener('touchstart', hold);
      el.removeEventListener('touchmove', hold);
    };
  }, []);

  useEffect(() => {
    const el = svgRef.current;
    if (!el) return;
    const measure = () => {
      const rect = el.getBoundingClientRect();
      const px = Math.min(rect.width, rect.height);
      if (px > 0) setRenderedPx(px);
    };
    measure();
    if (typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const handle =
    table.shape === 'round'
      ? { x: (table.diameter / 2) * Math.SQRT1_2, y: -(table.diameter / 2) * Math.SQRT1_2 }
      : { x: table.length / 2, y: -table.width / 2 };

  const clipId = useId();
  const woodId = useId();
  const decalUrl = table.shape === 'round' ? roundDecalUrl(table.decalId) : null;
  const decalSize = table.diameter * 0.94;

  return (
    <>
      <svg
        ref={svgRef}
        className="table-editor"
        viewBox={`${-size / 2} ${-size / 2} ${size} ${size}`}
        role="group"
        aria-label={t('setup.table.title')}
      >
        <defs>
          <radialGradient id={woodId} cx="50%" cy="40%" r="70%">
            <stop offset="0%" stopColor="#8a5a33" />
            <stop offset="100%" stopColor="#5a3820" />
          </radialGradient>
          <clipPath id={clipId}>
            <circle r={decalSize / 2} />
          </clipPath>
        </defs>
        {table.shape === 'round' ? (
          <>
            <circle r={table.diameter / 2} fill={`url(#${woodId})`} stroke="#2c1a0c" strokeWidth="4" />
            {decalUrl && (
              <image
                href={decalUrl}
                x={-decalSize / 2}
                y={-decalSize / 2}
                width={decalSize}
                height={decalSize}
                preserveAspectRatio="xMidYMid meet"
                clipPath={`url(#${clipId})`}
                pointerEvents="none"
                opacity={0.92}
              />
            )}
          </>
        ) : (
          <rect x={-w / 2} y={-h / 2} width={w} height={h} rx="8" fill={`url(#${woodId})`} stroke="#2c1a0c" strokeWidth="4" />
        )}
        {players.map((p) => {
          const c = chairCenter(table, table.seats[p.id] ?? 0);
          const turn = order.indexOf(p.id) + 1;
          return (
            <g
              key={p.id}
              className={`chair ${dragging === p.id ? 'dragging' : ''} ${readOnly ? 'readonly' : ''}`}
              transform={`translate(${c.x} ${c.y})`}
              {...(readOnly
                ? { 'aria-label': p.name }
                : {
                    role: 'button',
                    tabIndex: 0,
                    'aria-label': t('setup.table.chairLabel', { name: p.name }),
                    onPointerDown: (e: React.PointerEvent) => onPointerDown(e, p.id),
                    onPointerMove,
                    onPointerUp: endDrag,
                    onLostPointerCapture: endDrag,
                    onKeyDown: (e: React.KeyboardEvent) => onKeyDown(e, p.id),
                  })}
            >
              <rect
                x={-CHAIR_SIZE / 2}
                y={-CHAIR_SIZE / 2}
                width={CHAIR_SIZE}
                height={CHAIR_SIZE}
                rx="8"
                fill={p.color}
                stroke="#120d09"
                strokeWidth="3"
                transform={`rotate(${c.angle})`}
              />
              <text y="-2" textAnchor="middle" dominantBaseline="central" fontSize="20" fontWeight="800" fill="#120d09">
                {turn}
              </text>
              <text
                y={CHAIR_SIZE / 2 + 16}
                textAnchor="middle"
                fontSize="17"
                fontWeight="700"
                fill="#f3e7d0"
                stroke="#120d09"
                strokeWidth="4"
                paintOrder="stroke"
              >
                {p.name}
              </text>
            </g>
          );
        })}
        {!readOnly && (
        <g
          className="resize-handle"
          transform={`translate(${handle.x} ${handle.y})`}
          role="button"
          tabIndex={0}
          aria-label={t('setup.table.resize')}
          onPointerDown={onHandleDown}
          onPointerMove={onHandleMove}
          onPointerUp={endResize}
          onLostPointerCapture={endResize}
          onKeyDown={onHandleKey}
        >
          <circle r={hitR} fill="transparent" />
          <circle className="pulse" r="18" fill="none" stroke="#f0c46a" strokeWidth="3" />
          <circle r="12" fill="#f0c46a" stroke="#120d09" strokeWidth="3" />
        </g>
        )}
      </svg>
      <div className="visually-hidden" aria-live="polite">
        {announce}
      </div>
    </>
  );
}
