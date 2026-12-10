import { useEffect, useState } from 'react';
import type { DrinkReason } from '@hexxen/engine';
import type { TableConfig } from '../lib/types.ts';
import { joinNames, reasonKey, useT } from '../i18n/index.ts';
import { useData } from '../store/data.ts';
import { arrowAngle } from './direction.ts';
import type { PlayerLook } from './players.ts';
import { WitchArt } from './WitchArt.tsx';
import { cluck, drinkTune, drip, party, witchy } from '../lib/sound.ts';

export type Toast =
  | { id: number; kind: 'drink'; reason: DrinkReason; ids: string[]; causedBy: string | null }
  | { id: number; kind: 'text'; text: string };

export interface Big {
  id: number;
  kind: 'witch' | 'witchDouble' | 'lowest' | 'everyone' | 'thirtyOne' | 'coward' | 'clumsy' | 'water';
  ids: string[];
  score?: number;
  count?: number;
  causedBy?: string;
  key?: string;
  quiet?: boolean;
  waitFor?: string[];
}

interface Ctx {
  table: TableConfig;
  viewerId: string;
  players: Record<string, PlayerLook>;
}

function Who({ ctx, target }: { ctx: Ctx; target: string }) {
  const t = useT();
  if (target === ctx.viewerId) return <span className="arrow">{t('game.you')}</span>;
  return <span className="arrow who" aria-hidden="true" style={{ background: ctx.players[target]?.color ?? 'var(--gold)' }} />;
}

export function EdgeGlows({ ids, ctx }: { ids: string[]; ctx: Ctx }) {
  return (
    <div className="edge-glows" aria-hidden="true">
      {ids.map((id) => {
        const color = ctx.players[id]?.color ?? '#e0b04b';
        if (id === ctx.viewerId) {
          return <div key={id} className="edge-glow self" style={{ '--glow': color } as React.CSSProperties} />;
        }
        const deg = arrowAngle(ctx.table, ctx.table.seats[ctx.viewerId] ?? 0, ctx.table.seats[id] ?? 0);
        return <div key={id} className="edge-glow" style={{ '--glow': color, '--dir': `${deg}deg` } as React.CSSProperties} />;
      })}
    </div>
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
            {toast.ids.length === 1 ? <Who ctx={ctx} target={toast.ids[0]!} /> : <span className="arrow">🍺</span>}
            <span>
              <strong>{label}</strong> · {who}
            </span>
          </div>
        );
      })}
    </div>
  );
}

export const WAIT_SECONDS = 10;

export function BigMoment({ big, ctx, onDone }: { big: Big; ctx: Ctx; onDone: () => void }) {
  const t = useT();
  const lang = useData((s) => s.settings.lang);
  const sound = useData((s) => s.settings.sound);
  const [ready, setReady] = useState(false);
  const [left, setLeft] = useState(WAIT_SECONDS);
  const waiting = !!big.waitFor?.length;

  useEffect(() => {
    if (!waiting) return;
    setLeft(WAIT_SECONDS);
    const started = Date.now();
    const timer = setInterval(() => {
      const rest = WAIT_SECONDS - Math.floor((Date.now() - started) / 1000);
      setLeft(Math.max(0, rest));
      if (rest <= 0) {
        clearInterval(timer);
        onDone();
      }
    }, 250);
    return () => clearInterval(timer);
  }, [big.id, waiting]);

  useEffect(() => {
    if (!sound || big.quiet) return;
    if (big.kind === 'witch' || big.kind === 'witchDouble') witchy();
    else if (big.kind === 'lowest' || big.kind === 'everyone') drinkTune();
    else if (big.kind === 'thirtyOne') party();
    else if (big.kind === 'coward') cluck();
    else if (big.kind === 'water') drip();
  }, [big.id]);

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
  if (big.kind === 'witch') {
    title = isViewer ? t('big.witchYou') : t('big.witchTitle', { name: names[0] ?? '' });
    sub = t('big.witchSub');
  } else if (big.kind === 'thirtyOne') {
    const thrower = big.causedBy ? (ctx.players[big.causedBy]?.name ?? '') : '';
    const own = big.causedBy === ctx.viewerId;
    title = own ? t('big.thirtyOneTitle') : t('big.thirtyOneSip');
    sub = own ? t('big.thirtyOneYou') : t('big.thirtyOneSub', { name: thrower });
  } else if (big.kind === 'witchDouble') {
    const thrower = big.causedBy ? (ctx.players[big.causedBy]?.name ?? '') : '';
    title = isViewer ? t('big.witchDoubleYou') : t('big.witchDoubleTitle', { name: names[0] ?? '' });
    sub = big.causedBy === single ? t('big.witchDoubleOwn') : t('big.witchDoubleSub', { name: thrower });
  } else if (big.kind === 'clumsy') {
    title = isViewer ? t('big.clumsyYou') : t('big.clumsyTitle', { name: names[0] ?? '' });
    sub = t('big.clumsySub');
  } else if (big.kind === 'water') {
    title = t('big.waterTitle');
    sub = t('big.waterSub', { n: big.count ?? 0 });
  } else if (big.kind === 'coward') {
    title = isViewer ? t('big.cowardYou') : t('big.cowardTitle', { name: names[0] ?? '' });
    sub = t('big.cowardSub');
  } else if (big.kind === 'everyone') {
    title = t('big.everyoneTitle');
    sub = t('big.everyoneSub', { score: big.score ?? '' });
  } else {
    title = isViewer
      ? `${t('game.you')}!`
      : t(names.length > 1 ? 'big.lowestTitlePlural' : 'big.lowestTitle', { names: joinNames(lang, names) });
    sub = t('big.lowestSub', { score: big.score ?? '' });
  }

  return (
    <div className={`big-moment ${big.kind}`} role="alertdialog" aria-labelledby={`big-${big.id}`}>
      <div className="big-content">
        {big.kind === 'witch' || big.kind === 'witchDouble' ? (
          <div className="burst">
            <WitchArt size={210} />
          </div>
        ) : big.kind === 'everyone' ? (
          <div className="burst" aria-hidden="true">
            🍻
          </div>
        ) : big.kind === 'clumsy' ? (
          <div className="burst" aria-hidden="true">
            🙈
          </div>
        ) : big.kind === 'water' ? (
          <div className="burst" aria-hidden="true">
            💧
          </div>
        ) : big.kind === 'coward' ? (
          <div className="burst" aria-hidden="true">
            🐔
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
        <div className="big-actions">
          {waiting && (
            <p className="big-wait" role="status">
              <span>{t('big.waitingFor', { name: joinNames(lang, (big.waitFor ?? []).map((id) => ctx.players[id]?.name ?? id)) })}</span>
              <span className="big-count" aria-hidden="true">
                {left}
              </span>
            </p>
          )}
          {ready && !waiting && (
            <button type="button" className="btn primary big" onClick={onDone} autoFocus>
              {big.kind === 'water' ? t('big.waterOk') : big.kind === 'lowest' || big.kind === 'coward' || big.kind === 'clumsy' ? t('big.continue') : t('big.cheers')}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
