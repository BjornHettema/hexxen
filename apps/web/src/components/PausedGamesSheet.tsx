import { useState } from 'react';
import { replay } from '@hexxen/engine';
import type { GameRecord } from '../lib/types.ts';
import { useData } from '../store/data.ts';
import { joinNames, useT } from '../i18n/index.ts';
import { Sheet } from './Sheet.tsx';
import { ConfirmSheet } from './ConfirmSheet.tsx';
import { LocationPin } from './BrassIcons.tsx';

function describeGame(rec: GameRecord) {
  try {
    const { state } = replay(rec.actions);
    const round = state.round?.number ?? Math.max(1, state.completedRounds);
    return { round, ids: state.seatOrder };
  } catch {
    return { round: 1, ids: rec.profileIds };
  }
}

export function PausedGamesListSheet({
  open,
  games,
  onResume,
  onEndAndSave,
  onDiscard,
  onClose,
}: {
  open: boolean;
  games: GameRecord[];
  onResume: (id: string) => void;
  onEndAndSave: (id: string) => void;
  onDiscard: (id: string) => void;
  onClose: () => void;
}) {
  const t = useT();
  const profiles = useData((s) => s.profiles);
  const lang = useData((s) => s.settings.lang);
  const [discardId, setDiscardId] = useState<string | null>(null);

  return (
    <>
      <Sheet open={open} onClose={onClose} title={t('paused.title')}>
        {games.length === 0 ? (
          <p className="muted">{t('paused.empty')}</p>
        ) : (
          <ul className="stack" style={{ listStyle: 'none', padding: 0, margin: 0 }}>
            {games.map((g) => {
              const info = describeGame(g);
              const names = info.ids.map((id) => profiles.find((p) => p.id === id)?.name ?? '?');
              const when = new Date(g.updatedAt ?? g.startedAt).toLocaleDateString(lang === 'nl' ? 'nl-NL' : 'en-GB', {
                day: 'numeric',
                month: 'short',
              });
              return (
                <li key={g.id} className="well stack">
                  <div className="row" style={{ justifyContent: 'space-between', alignItems: 'center' }}>
                    <div className="row" style={{ gap: 6 }}>
                      {info.ids.map((id) => {
                        const color = profiles.find((p) => p.id === id)?.color ?? 'var(--enamel-amber)';
                        return <span key={id} className="dot" aria-hidden="true" style={{ background: color }} />;
                      })}
                      <strong>{joinNames(lang, names)}</strong>
                    </div>
                    <span className="muted small">{t('game.round', { n: info.round })} · {when}</span>
                  </div>
                  {g.location && (
                    <span className="row small muted" style={{ gap: 4 }}>
                      <LocationPin size={14} />
                      {g.location}
                    </span>
                  )}
                  <div className="row" style={{ gap: 8 }}>
                    <button type="button" className="btn primary small grow" onClick={() => onResume(g.id)}>
                      {t('paused.resume')}
                    </button>
                    <button type="button" className="btn small" onClick={() => onEndAndSave(g.id)}>
                      {t('paused.endAndSave')}
                    </button>
                    <button type="button" className="btn danger small" onClick={() => setDiscardId(g.id)}>
                      {t('paused.discard')}
                    </button>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </Sheet>
      <ConfirmSheet
        open={discardId !== null}
        title={t('paused.discardTitle')}
        body={t('paused.discardConfirm')}
        confirmLabel={t('paused.discard')}
        cancelLabel={t('common.cancel')}
        onConfirm={() => {
          if (discardId) onDiscard(discardId);
          setDiscardId(null);
        }}
        onCancel={() => setDiscardId(null)}
      />
    </>
  );
}

export function LocalExitSheet({
  open,
  hasPlayed,
  onSaveAndQuit,
  onEndAndQuit,
  onClose,
}: {
  open: boolean;
  hasPlayed: boolean;
  onSaveAndQuit: () => void;
  onEndAndQuit: () => void;
  onClose: () => void;
}) {
  const t = useT();
  const [confirmKind, setConfirmKind] = useState<'save' | 'end' | null>(null);

  return (
    <>
      <Sheet open={open} onClose={onClose} title={t('exit.title')}>
        <div className="stack">
          <p className="muted" style={{ margin: 0 }}>
            {t('exit.body')}
          </p>
          <button type="button" className="btn primary big block" onClick={() => setConfirmKind('save')}>
            {t('exit.saveQuit')}
          </button>
          <button type="button" className="btn danger big block" onClick={() => setConfirmKind('end')}>
            {t('exit.endQuit')}
          </button>
        </div>
      </Sheet>
      <ConfirmSheet
        open={confirmKind === 'save'}
        tone="primary"
        title={t('exit.saveTitle')}
        body={t('exit.saveConfirm')}
        confirmLabel={t('exit.saveQuit')}
        cancelLabel={t('common.cancel')}
        onConfirm={() => {
          setConfirmKind(null);
          onSaveAndQuit();
        }}
        onCancel={() => setConfirmKind(null)}
      />
      <ConfirmSheet
        open={confirmKind === 'end'}
        tone="danger"
        title={t('exit.endTitle')}
        body={hasPlayed ? t('exit.endConfirm') : t('exit.endEmptyConfirm')}
        confirmLabel={t('exit.endQuit')}
        cancelLabel={t('common.cancel')}
        onConfirm={() => {
          setConfirmKind(null);
          onEndAndQuit();
        }}
        onCancel={() => setConfirmKind(null)}
      />
    </>
  );
}
