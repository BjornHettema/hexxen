import { BADGE_IDS, type BadgeId } from '@hexxen/engine';
import type { BadgeMap, Profile } from '../lib/types.ts';
import { useData } from '../store/data.ts';
import { useT, type Key } from '../i18n/index.ts';
import { Sheet } from './Sheet.tsx';
import { BadgeMedallion } from './BadgeIcons.tsx';

export function badgeTitleKey(id: BadgeId): Key {
  return `badges.${id}.title` as Key;
}

export function badgeReqKey(id: BadgeId): Key {
  return `badges.${id}.req` as Key;
}

export function badgeFlavorKey(id: BadgeId): Key {
  return `badges.${id}.flavor` as Key;
}

export function BadgeTrophyCase({ badges }: { badges?: BadgeMap | undefined }) {
  const t = useT();
  const lang = useData((s) => s.settings.lang);
  const unlockedCount = BADGE_IDS.filter((id) => badges?.[id] !== undefined).length;
  const fmtDate = (ts: number) =>
    new Date(ts).toLocaleDateString(lang === 'nl' ? 'nl-NL' : 'en-GB', {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
    });

  return (
    <div className="stack">
      <div className="row" style={{ justifyContent: 'space-between' }}>
        <span className="kicker">{t('badges.title')}</span>
        <span className="muted small" style={{ fontVariantNumeric: 'tabular-nums' }}>
          {t('badges.count', { n: unlockedCount, total: BADGE_IDS.length })}
        </span>
      </div>
      <div className="trophy-grid">
        {BADGE_IDS.map((id) => {
          const ts = badges?.[id];
          const unlocked = ts !== undefined;
          return (
            <article key={id} className={`trophy-card ${unlocked ? 'unlocked' : 'locked'}`}>
              <BadgeMedallion id={id} unlocked={unlocked} size={52} />
              <div className="trophy-meta">
                <strong>{t(badgeTitleKey(id))}</strong>
                <span className="small muted">{t(badgeReqKey(id))}</span>
                {unlocked ? (
                  <>
                    <span className="small trophy-flavor">{t(badgeFlavorKey(id))}</span>
                    {ts > 0 && (
                      <span className="small muted" style={{ fontVariantNumeric: 'tabular-nums' }}>
                        {t('badges.unlockedOn', { date: fmtDate(ts) })}
                      </span>
                    )}
                  </>
                ) : (
                  <span className="small muted">{t('badges.locked')}</span>
                )}
              </div>
            </article>
          );
        })}
      </div>
    </div>
  );
}

export function ProfileTrophySheet({
  open,
  profile,
  onClose,
}: {
  open: boolean;
  profile: Profile | null;
  onClose: () => void;
}) {
  const t = useT();
  const title = profile ? profile.name : t('badges.title');
  return (
    <Sheet
      open={open}
      onClose={onClose}
      title={title}
      maxHeight="88dvh"
      footer={
        <button type="button" className="btn block" onClick={onClose}>
          {t('common.close')}
        </button>
      }
    >
      {profile && (
        <div className="stack">
          <div className="row" style={{ gap: 8 }}>
            <span className="dot" style={{ background: profile.color }} aria-hidden="true" />
            <span className="muted small">{t('badges.title')}</span>
          </div>
          <BadgeTrophyCase badges={profile.badges} />
        </div>
      )}
    </Sheet>
  );
}
