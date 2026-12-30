import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { BadgeId, DieFace, DrinkReason } from '@hexxen/engine';
import type { TableConfig } from '../lib/types.ts';
import { catchUpReasonKey, joinNames, reasonKey, useT } from '../i18n/index.ts';
import { useData } from '../store/data.ts';
import { getSheetDepth } from '../store/app.ts';
import { arrowAngle } from './direction.ts';
import type { PlayerLook } from './players.ts';
import { AlertMark, SipsTankard } from '../components/BrassIcons.tsx';
import { BadgeMedallion } from '../components/BadgeIcons.tsx';
import { badgeTitleKey } from '../components/BadgeTrophyCase.tsx';
import { DiceChips } from './HudParts.tsx';
import { allTwentyOneFanfare, cluck, drinkTune, drip, party, witchy } from '../lib/sound.ts';

export type Toast =
  | { id: number; kind: 'drink'; reason: DrinkReason; ids: string[]; causedBy: string | null }
  | { id: number; kind: 'text'; text: string }
  | { id: number; kind: 'badge'; badgeId: BadgeId; playerId: string };

export interface DrinkBreakdownItem {
  reason: DrinkReason;
  count: number;
  scores?: number[];
}

export interface Big {
  id: number;
  kind: 'witch' | 'witchDouble' | 'lowest' | 'everyone' | 'allTwentyOne' | 'thirtyOne' | 'coward' | 'clumsy' | 'water' | 'catchUpDrinks';
  ids: string[];
  score?: number;
  dice?: [DieFace, DieFace];
  delayMs?: number;
  breakdown?: DrinkBreakdownItem[];
  count?: number;
  causedBy?: string;
  key?: string;
  quiet?: boolean;
  waitFor?: string[];
  queued?: boolean;
}

const PLAQUE_SRC: Record<Big['kind'], string> = {
  witch: '/art/plaque-01-witch.webp',
  witchDouble: '/art/plaque-01-witch.webp',
  coward: '/art/plaque-02-coward.webp',
  thirtyOne: '/art/plaque-03-thirtyone.webp',
  clumsy: '/art/plaque-04-clumsy.webp',
  lowest: '/art/plaque-05-lowest.webp',
  everyone: '/art/plaque-05-lowest.webp',
  allTwentyOne: '/art/plaque-07-twentyone.webp',
  water: '/art/plaque-06-water.webp',
  catchUpDrinks: '/art/plaque-05-lowest.webp',
};

const SPARK_COUNT = 14;
const DEFAULT_DIE_LOOK = { diceStyle: 'standard' as const, pipStyle: 'pips' as const };

interface Ctx {
  table: TableConfig;
  viewerId: string;
  players: Record<string, PlayerLook>;
}

function Who({ ctx, target }: { ctx: Ctx; target: string }) {
  return <span className="arrow who" aria-hidden="true" style={{ background: ctx.players[target]?.color ?? 'var(--enamel-amber)' }} />;
}

export function EdgeGlows({ ids, ctx }: { ids: string[]; ctx: Ctx }) {
  return (
    <div className="edge-glows" aria-hidden="true">
      {ids.map((id) => {
        const color = ctx.players[id]?.color ?? 'var(--enamel-amber-hi)';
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
        if (toast.kind === 'badge') {
          const name = ctx.players[toast.playerId]?.name ?? toast.playerId;
          const badge = t(badgeTitleKey(toast.badgeId));
          return (
            <div key={toast.id} className="toast badge">
              <BadgeMedallion id={toast.badgeId} unlocked size={28} shimmer />
              <span>
                <strong>{t('badges.unlockedToast', { name, badge })}</strong>
              </span>
            </div>
          );
        }
        if (toast.kind === 'text') {
          return (
            <div key={toast.id} className="toast">
              <span className="toast-icon" aria-hidden="true">
                <AlertMark size={18} />
              </span>
              <span>{toast.text}</span>
            </div>
          );
        }
        const names = toast.ids.map((id) => ctx.players[id]?.name ?? id);
        const label = t(reasonKey[toast.reason], { name: toast.causedBy ? (ctx.players[toast.causedBy]?.name ?? '') : '' });
        const who = t(names.length > 1 ? 'drink.drinkPlural' : 'drink.drinks', { names: joinNames(lang, names) });
        return (
          <div key={toast.id} className={`toast ${toast.reason === 'witchDouble' ? 'witch' : ''}`}>
            {toast.ids.length === 1 ? (
              <Who ctx={ctx} target={toast.ids[0]!} />
            ) : (
              <span className="toast-icon" aria-hidden="true">
                <SipsTankard size={18} />
              </span>
            )}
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
  const dialogRef = useRef<HTMLDialogElement>(null);
  const onDoneRef = useRef(onDone);
  onDoneRef.current = onDone;

  useLayoutEffect(() => {
    const el = dialogRef.current;
    if (!el) return;
    if (!el.open && typeof el.showModal === 'function') el.showModal();
    return () => {
      if (el.open && typeof el.close === 'function') el.close();
    };
  }, [big.id]);

  useEffect(() => {
    if (!waiting) return;
    setLeft(WAIT_SECONDS);
    const started = Date.now();
    const timer = setInterval(() => {
      const rest = WAIT_SECONDS - Math.floor((Date.now() - started) / 1000);
      setLeft(Math.max(0, rest));
      if (rest <= 0) {
        clearInterval(timer);
        onDoneRef.current();
      }
    }, 250);
    return () => clearInterval(timer);
  }, [big.id, waiting]);

  useEffect(() => {
    if (!sound || big.quiet) return;
    if (big.kind === 'witch' || big.kind === 'witchDouble') witchy();
    else if (big.kind === 'allTwentyOne') allTwentyOneFanfare();
    else if (big.kind === 'catchUpDrinks') {
      const hasWitch = !!big.breakdown?.some((b) => b.reason === 'witchDouble' || b.reason === 'witchToast');
      if (hasWitch) witchy();
      else drinkTune();
    } else if (big.kind === 'lowest' || big.kind === 'everyone') drinkTune();
    else if (big.kind === 'thirtyOne') party();
    else if (big.kind === 'coward') cluck();
    else if (big.kind === 'water') drip();
  }, [big.id, big.kind, big.quiet, big.breakdown, sound]);

  useEffect(() => {
    setReady(false);
    const delay = big.queued ? 500 : big.kind === 'catchUpDrinks' ? 600 : 1600;
    const timer = setTimeout(() => setReady(true), delay);
    return () => clearTimeout(timer);
  }, [big.id, big.kind, big.queued]);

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
    title = t('big.witchDoubleTitle', { name: names[0] ?? '' });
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
  } else if (big.kind === 'allTwentyOne') {
    title = t('big.allTwentyOneTitle');
    sub = t('big.allTwentyOneSub');
  } else if (big.kind === 'catchUpDrinks') {
    const count = big.count ?? 1;
    title = t('big.catchUpTitle');
    sub = t(count === 1 ? 'big.catchUpSubOne' : 'big.catchUpSub', {
      names: joinNames(lang, names),
      n: count,
    });
  } else if (big.kind === 'everyone') {
    title = t('big.everyoneTitle');
    sub = t('big.everyoneSub', { score: big.score ?? '' });
  } else {
    title = t(names.length > 1 ? 'big.lowestTitlePlural' : 'big.lowestTitle', { names: joinNames(lang, names) });
    sub = t('big.lowestSub', { score: big.score ?? '' });
  }

  const plaqueSrc =
    big.kind === 'catchUpDrinks' && big.breakdown?.some((b) => b.reason === 'witchDouble' || b.reason === 'witchToast')
      ? '/art/plaque-01-witch.webp'
      : PLAQUE_SRC[big.kind];
  const dieLook = ctx.players[big.causedBy ?? big.ids[0] ?? ''] ?? DEFAULT_DIE_LOOK;

  return (
    <dialog
      ref={dialogRef}
      className={`big-moment ${big.kind}`}
      role="alertdialog"
      aria-labelledby={`big-${big.id}`}
      onCancel={(e) => {
        e.preventDefault();
        if (ready && !waiting) onDoneRef.current();
      }}
    >
      {big.kind === 'allTwentyOne' && (
        <div className="celebration-fx" aria-hidden="true">
          <div className="sunburst-rays" />
          <div className="spark-field">
            {Array.from({ length: SPARK_COUNT }, (_, idx) => (
              <span
                key={idx}
                className="gold-spark"
                style={{ '--i': idx } as React.CSSProperties}
              />
            ))}
          </div>
        </div>
      )}
      <div className="big-content">
        <div className="plaque-wrap" aria-hidden="true">
          <div className="plaque-aura" />
          <img className="plaque-img" src={plaqueSrc} alt="" width={210} height={210} decoding="async" />
        </div>
        {big.kind === 'allTwentyOne' && <div className="burst thirty-one">21</div>}
        <h2 id={`big-${big.id}`}>{title}</h2>
        <p>{sub}</p>
        {big.kind === 'witchDouble' && big.dice && (
          <div className="big-dice-reveal">
            <DiceChips values={big.dice} look={dieLook} selected={[false, false]} small />
            {big.score !== undefined && <strong className="big-double-score">{big.score}</strong>}
          </div>
        )}
        {big.kind === 'catchUpDrinks' && (
          <div className="big-catchup-details">
            {big.dice && <DiceChips values={big.dice} look={dieLook} selected={[false, false]} small />}
            {big.breakdown && big.breakdown.length > 0 && (
              <ul className="catchup-list">
                {big.breakdown.map((item) => (
                  <li key={item.reason}>
                    <strong>{item.count}×</strong> {t(catchUpReasonKey[item.reason])}
                    {item.scores && item.scores.length > 0 ? ` (${item.scores.join(', ')})` : ''}
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}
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
            <button type="button" className="btn primary big" onClick={() => onDoneRef.current()} autoFocus={getSheetDepth() === 0}>
              {big.kind === 'water'
                ? t('big.waterOk')
                : big.kind === 'lowest' || big.kind === 'coward' || big.kind === 'clumsy' || big.kind === 'catchUpDrinks'
                  ? t('big.continue')
                  : t('big.cheers')}
            </button>
          )}
        </div>
      </div>
    </dialog>
  );
}
