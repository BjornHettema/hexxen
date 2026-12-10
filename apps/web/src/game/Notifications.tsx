import { useEffect, useState } from 'react';
import type { DrinkReason } from '@hexxen/engine';
import type { TableConfig } from '../lib/types.ts';
import { joinNames, reasonKey, useT } from '../i18n/index.ts';
import { useData } from '../store/data.ts';
import { arrowAngle } from './direction.ts';
import type { PlayerLook } from './players.ts';
import { WitchArt } from './WitchArt.tsx';

export type Toast =
  | { id: number; kind: 'drink'; reason: DrinkReason; ids: string[]; causedBy: string | null }
  | { id: number; kind: 'text'; text: string };

export interface Big {
  id: number;
  kind: 'witch' | 'lowest' | 'everyone' | 'thirtyOne';
  ids: string[];
  score?: number;
  causedBy?: string;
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
  const [ready, setReady] = useState(false);

  useEffect(() => {
    setReady(false);
    const timer = setTimeout(() => setReady(true), 1600);
    return () => clearTimeout(timer);
  }, [big.id]);

  const names = big.ids.map((id) => ctx.players[id]?.name ?? id);
  const single = big.ids.length === 1 ? big.ids[0]! : null;
  const isViewer = single === ctx.viewerId;
  let title: string;
  let sub: string;
  let pointerTo: string | null = single && !isViewer ? single : null;
  if (big.kind === 'witch') {
    title = isViewer ? t('big.witchYou') : t('big.witchTitle', { name: names[0] ?? '' });
    sub = t('big.witchSub');
  } else if (big.kind === 'thirtyOne') {
    const thrower = big.causedBy ? (ctx.players[big.causedBy]?.name ?? '') : '';
    title = t('big.thirtyOneTitle');
    sub = big.causedBy === ctx.viewerId ? t('big.thirtyOneYou') : t('big.thirtyOneSub', { name: thrower });
    pointerTo = null;
  } else if (big.kind === 'everyone') {
    title = t('big.everyoneTitle');
    sub = t('big.everyoneSub', { score: big.score ?? '' });
    pointerTo = null;
  } else {
    title = isViewer
      ? `${t('game.you')}!`
      : t(names.length > 1 ? 'big.lowestTitlePlural' : 'big.lowestTitle', { names: joinNames(lang, names) });
    sub = t('big.lowestSub', { score: big.score ?? '' });
  }

  const pointer = pointerTo
    ? arrowAngle(ctx.table, ctx.table.seats[ctx.viewerId] ?? 0, ctx.table.seats[pointerTo] ?? 0)
    : null;

  return (
    <div className={`big-moment ${big.kind}`} role="alertdialog" aria-labelledby={`big-${big.id}`}>
      <div className="big-content">
        {big.kind === 'witch' ? (
          <div className="burst">
            <WitchArt size={210} />
          </div>
        ) : big.kind === 'everyone' ? (
          <div className="burst" aria-hidden="true">
            🍻
          </div>
        ) : big.kind === 'thirtyOne' ? (
          <div className="burst thirty-one" aria-hidden="true">
            31
          </div>
        ) : (
          <div className="burst" aria-hidden="true">
            🍺
          </div>
        )}
        <h2 id={`big-${big.id}`}>{title}</h2>
        <p>{sub}</p>
        {pointer !== null && (
          <div aria-hidden="true">
            <span className="pointer" style={{ rotate: `${pointer}deg` }}>
              ⬆
            </span>
          </div>
        )}
        <div className="big-actions">
          {ready && (
            <button type="button" className="btn primary big" onClick={onDone} autoFocus>
              {big.kind === 'lowest' ? t('big.continue') : t('big.cheers')}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
