import { useEffect } from 'react';
import type { DrinkReason } from '@hexxen/engine';
import type { TableConfig } from '../lib/types.ts';
import { joinNames, reasonKey, useT } from '../i18n/index.ts';
import { useData } from '../store/data.ts';
import { arrowAngle } from './direction.ts';
import type { PlayerLook } from './players.ts';

export type Toast =
  | { id: number; kind: 'drink'; reason: DrinkReason; ids: string[]; causedBy: string | null }
  | { id: number; kind: 'text'; text: string };

export interface Big {
  id: number;
  kind: 'witch' | 'lowest';
  ids: string[];
  score?: number;
}

interface Ctx {
  table: TableConfig;
  viewerId: string;
  players: Record<string, PlayerLook>;
}

function Arrow({ ctx, target }: { ctx: Ctx; target: string }) {
  const t = useT();
  if (target === ctx.viewerId) return <span className="arrow">{t('game.you')}</span>;
  const from = ctx.table.seats[ctx.viewerId] ?? 0;
  const to = ctx.table.seats[target] ?? 0;
  const deg = arrowAngle(ctx.table, from, to);
  return (
    <span className="arrow" aria-hidden="true">
      <span style={{ display: 'inline-block', transform: `rotate(${deg}deg)` }}>↑</span>
    </span>
  );
}

export function Toasts({ toasts, ctx }: { toasts: Toast[]; ctx: Ctx }) {
  const t = useT();
  const lang = useData((s) => s.settings.lang);
  return (
    <div className="toasts" role="status" aria-live="polite">
      {toasts.map((toast) => {
        if (toast.kind === 'text') {
          return (
            <div key={toast.id} className="toast">
              <span className="arrow">!</span>
              <span>{toast.text}</span>
            </div>
          );
        }
        const names = toast.ids.map((id) => ctx.players[id]?.name ?? id);
        const label = t(reasonKey[toast.reason], { name: toast.causedBy ? (ctx.players[toast.causedBy]?.name ?? '') : '' });
        const who = t(names.length > 1 ? 'drink.drinkPlural' : 'drink.drinks', { names: joinNames(lang, names) });
        return (
          <div key={toast.id} className={`toast ${toast.reason === 'witchDouble' ? 'witch' : ''}`}>
            {toast.ids.length === 1 ? <Arrow ctx={ctx} target={toast.ids[0]!} /> : <span className="arrow">🍺</span>}
            <span>
              <strong>{label}</strong> · {who}
            </span>
          </div>
        );
      })}
    </div>
  );
}

export function BigMoment({ big, ctx, onDone }: { big: Big; ctx: Ctx; onDone: () => void }) {
  const t = useT();
  const lang = useData((s) => s.settings.lang);

  useEffect(() => {
    const timer = setTimeout(onDone, 3200);
    return () => clearTimeout(timer);
  }, [big.id, onDone]);

  const names = big.ids.map((id) => ctx.players[id]?.name ?? id);
  const single = big.ids.length === 1 ? big.ids[0]! : null;
  const isViewer = single === ctx.viewerId;
  let title: string;
  let sub: string;
  if (big.kind === 'witch') {
    title = isViewer ? t('big.witchYou') : t('big.witchTitle', { name: names[0] ?? '' });
    sub = t('big.witchSub');
  } else {
    title = isViewer
      ? `${t('game.you')}!`
      : t(names.length > 1 ? 'big.lowestTitlePlural' : 'big.lowestTitle', { names: joinNames(lang, names) });
    sub = t('big.lowestSub', { score: big.score ?? '' });
  }

  let pointer: number | null = null;
  if (single && !isViewer) {
    pointer = arrowAngle(ctx.table, ctx.table.seats[ctx.viewerId] ?? 0, ctx.table.seats[single] ?? 0);
  }

  return (
    <div className={`big-moment ${big.kind}`} role="alert" onClick={onDone}>
      <div>
        <div className="burst" aria-hidden="true">
          {big.kind === 'witch' ? '🧙' : '🍺'}
        </div>
        <h2>{title}</h2>
        <p>{sub}</p>
        {pointer !== null && (
          <div aria-hidden="true">
            <span className="pointer" style={{ rotate: `${pointer}deg` }}>
              ⬆
            </span>
          </div>
        )}
      </div>
    </div>
  );
}
