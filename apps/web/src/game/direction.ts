import type { TableConfig } from '../lib/types.ts';
import { rimPoint } from '../lib/table.ts';

export function arrowAngle(table: TableConfig, fromT: number, toT: number): number {
  const a = rimPoint(table, fromT);
  const b = rimPoint(table, toT);
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const fwd = dx * -a.nx + dy * -a.ny;
  const rgt = dx * a.ny + dy * -a.nx;
  return (Math.atan2(rgt, fwd) * 180) / Math.PI;
}
