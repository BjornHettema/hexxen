import { useState } from 'react';
import { BADGE_IDS } from '@hexxen/engine';
import type { Profile } from '../lib/types.ts';
import { useApp } from '../store/app.ts';
import { useData } from '../store/data.ts';
import { orderedBadgeIds } from '../store/badges.ts';
import { useT } from '../i18n/index.ts';
import { DieSvg, TopBar } from '../components/ui.tsx';
import { EditIcon, PlusIcon, TrashIcon } from '../components/BrassIcons.tsx';
import { BadgeStrip } from '../components/BadgeIcons.tsx';
import { ProfileTrophySheet } from '../components/BadgeTrophyCase.tsx';
import { ConfirmSheet } from '../components/ConfirmSheet.tsx';
import { ProfileDialog } from '../components/ProfileDialog.tsx';
import { PlayerIdentitySection } from './Settings.tsx';

export function Profiles() {
  const t = useT();
  const back = useApp((s) => s.back);
  const { profiles, deleteProfile } = useData();
  const [dialog, setDialog] = useState<{ open: boolean; profile: Profile | null }>({ open: false, profile: null });
  const [trophyProfileId, setTrophyProfileId] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Profile | null>(null);
  const trophyProfile = trophyProfileId ? (profiles.find((p) => p.id === trophyProfileId) ?? null) : null;

  return (
    <main className="screen">
      <TopBar title={t('profiles.title')} onBack={back} />
      {profiles.length === 0 && <p className="muted">{t('profiles.empty')}</p>}
      <ul className="list">
        {profiles.map((p) => {
          const earned = orderedBadgeIds(p.badges);
          return (
            <li key={p.id} className="player-row">
              <button
                type="button"
                className="profile-trophy-trigger grow"
                aria-label={t('badges.openProfile', { name: p.name })}
                onClick={() => setTrophyProfileId(p.id)}
              >
                <span className="dot" style={{ background: p.color }} aria-hidden="true" />
                <span className="profile-trophy-meta">
                  <span className="profile-trophy-name">{p.name}</span>
                  <span className="profile-badge-summary">
                    <BadgeStrip badges={earned} size={18} />
                    <span className="profile-badge-count">
                      {earned.length}/{BADGE_IDS.length}
                    </span>
                  </span>
                </span>
              </button>
              <DieSvg value={5} style={p.diceStyle} pips={p.pipStyle} size={28} />
              <button
                type="button"
                className="icon-btn"
                aria-label={t('common.edit')}
                onClick={() => setDialog({ open: true, profile: p })}
              >
                <EditIcon size={18} />
              </button>
              <button
                type="button"
                className="icon-btn danger"
                aria-label={t('common.delete')}
                onClick={() => setDeleteTarget(p)}
              >
                <TrashIcon size={18} />
              </button>
            </li>
          );
        })}
      </ul>
      <PlayerIdentitySection />
      <div className="grow" />
      <div className="bottom-actions">
        <button type="button" className="btn primary big block" onClick={() => setDialog({ open: true, profile: null })}>
          <PlusIcon size={18} />
          {t('profiles.new')}
        </button>
      </div>
      <ProfileDialog
        open={dialog.open}
        profile={dialog.profile}
        onClose={() => setDialog((cur) => ({ ...cur, open: false }))}
      />
      <ProfileTrophySheet
        open={trophyProfile !== null}
        profile={trophyProfile}
        onClose={() => setTrophyProfileId(null)}
      />
      <ConfirmSheet
        open={deleteTarget !== null}
        title={t('profiles.deleteTitle')}
        body={t('profiles.deleteConfirm', { name: deleteTarget?.name ?? '' })}
        confirmLabel={t('common.delete')}
        cancelLabel={t('common.cancel')}
        onConfirm={() => {
          if (deleteTarget) deleteProfile(deleteTarget.id);
          setDeleteTarget(null);
        }}
        onCancel={() => setDeleteTarget(null)}
      />
    </main>
  );
}
