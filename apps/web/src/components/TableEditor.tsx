import { useRef, useState } from 'react';
import type { Profile, TableConfig } from '../lib/types.ts';
import { CHAIR_GAP, CHAIR_SIZE, chairCenter, extent, nearestT, rimPoint, seatOrder } from '../lib/table.ts';
import { useT } from '../i18n/index.ts';

export function TableEditor({
  table,
  players,
  onSeatsChange,
}: {
  table: TableConfig;
  players: Profile[];
  onSeatsChange: (seats: Record<string, number>) => void;
}) {
  const t = useT();
  const svgRef = useRef<SVGSVGElement>(null);
  const drag = useRef<{ id: string; startX: number; startY: number; moved: boolean } | null>(null);
  const [dragging, setDragging] = useState<string | null>(null);
  const [announce, setAnnounce] = useState('');

  const { w, h } = extent(table);
  const margin = CHAIR_GAP + CHAIR_SIZE + 20;
  const size = Math.max(w, h) + margin * 2;
  const order = seatOrder(table, players.map((p) => p.id));

  const toTable = (clientX: number, clientY: number) => {
    const svg = svgRef.current;
    const ctm = svg?.getScreenCTM();
    if (!svg || !ctm) return null;
    const p = new DOMPoint(clientX, clientY).matrixTransform(ctm.inverse());
    return { x: p.x, y: p.y };
  };

  const move = (id: string, tVal: number) => onSeatsChange({ ...table.seats, [id]: tVal });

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
    move(id, (((table.seats[id] ?? 0) + delta) % 1 + 1) % 1);
  };

  const inset = Math.min(w, h) * 0.16;
  const arc = Array.from({ length: 14 }, (_, i) => {
    const tv = table.direction === 'cw' ? 0.04 + i * 0.012 : 0.2 - i * 0.012;
    const p = rimPoint(table, tv);
    return `${(p.x - p.nx * inset).toFixed(1)},${(p.y - p.ny * inset).toFixed(1)}`;
  });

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
          <radialGradient id="wood" cx="50%" cy="40%" r="70%">
            <stop offset="0%" stopColor="#8a5a33" />
            <stop offset="100%" stopColor="#5a3820" />
          </radialGradient>
          <marker id="arrowhead" viewBox="0 0 10 10" refX="5" refY="5" markerWidth="3.5" markerHeight="3.5" orient="auto">
            <path d="M0,0 L10,5 L0,10 z" fill="#f0c46a" />
          </marker>
        </defs>
        {table.shape === 'round' ? (
          <circle r={table.diameter / 2} fill="url(#wood)" stroke="#2c1a0c" strokeWidth="4" />
        ) : (
          <rect x={-w / 2} y={-h / 2} width={w} height={h} rx="8" fill="url(#wood)" stroke="#2c1a0c" strokeWidth="4" />
        )}
        <polyline points={arc.join(' ')} fill="none" stroke="#f0c46a" strokeWidth="4" strokeLinecap="round" markerEnd="url(#arrowhead)" opacity="0.85" />
        <text x="0" y="0" textAnchor="middle" dominantBaseline="central" fill="#f3e7d0" opacity="0.35" fontSize={Math.min(w, h) * 0.08}>
          {table.shape === 'round' ? `Ø ${table.diameter} cm` : `${table.length} × ${table.width} cm`}
        </text>
        {players.map((p) => {
          const c = chairCenter(table, table.seats[p.id] ?? 0);
          const turn = order.indexOf(p.id) + 1;
          return (
            <g
              key={p.id}
              className={`chair ${dragging === p.id ? 'dragging' : ''}`}
              transform={`translate(${c.x} ${c.y})`}
              role="button"
              tabIndex={0}
              aria-label={t('setup.table.chairLabel', { name: p.name })}
              onPointerDown={(e) => onPointerDown(e, p.id)}
              onPointerMove={onPointerMove}
              onPointerUp={endDrag}
              onLostPointerCapture={endDrag}
              onKeyDown={(e) => onKeyDown(e, p.id)}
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
      </svg>
      <div className="visually-hidden" aria-live="polite">
        {announce}
      </div>
    </>
  );
}
