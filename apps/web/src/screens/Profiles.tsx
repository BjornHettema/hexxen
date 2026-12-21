import { useState } from 'react';
import type { Profile } from '../lib/types.ts';
import { useApp } from '../store/app.ts';
import { useData } from '../store/data.ts';
import { useT } from '../i18n/index.ts';
import { DieSvg, TopBar } from '../components/ui.tsx';
import { PlusIcon } from '../components/BrassIcons.tsx';
import { ConfirmSheet } from '../components/ConfirmSheet.tsx';
import { ProfileDialog } from '../components/ProfileDialog.tsx';
import { PlayerIdentitySection } from './Settings.tsx';

export function Profiles() {
  const t = useT();
  const back = useApp((s) => s.back);
  const { profiles, deleteProfile } = useData();
  const [dialog, setDialog] = useState<{ open: boolean; profile: Profile | null }>({ open: false, profile: null });
  const [deleteTarget, setDeleteTarget] = useState<Profile | null>(null);

  return (
    <main className="screen">
      <TopBar title={t('profiles.title')} onBack={back} />
      {profiles.length === 0 && <p className="muted">{t('profiles.empty')}</p>}
      <ul className="list">
        {profiles.map((p) => (
          <li key={p.id} className="player-row">
            <span className="dot" style={{ background: p.color }} aria-hidden="true" />
            <span className="grow">{p.name}</span>
            <DieSvg value={5} style={p.diceStyle} pips={p.pipStyle} size={32} />
            <button type="button" className="btn ghost small" onClick={() => setDialog({ open: true, profile: p })}>
              {t('common.edit')}
            </button>
            <button type="button" className="btn ghost small danger" onClick={() => setDeleteTarget(p)}>
              {t('common.delete')}
            </button>
          </li>
        ))}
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
