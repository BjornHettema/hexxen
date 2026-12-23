import { useEffect, useState } from 'react';
import { get as idbGet, set as idbSet } from 'idb-keyval';
import { ROOM_PROTOCOL_VERSION, type RoomInfo } from '@hexxen/room';
import type { Profile } from '../lib/types.ts';
import { ensurePlayerIdentity } from '../lib/playerIdentity.ts';
import { autoRefreshForBuildMismatch } from '../lib/reload.ts';
import { useApp } from '../store/app.ts';
import { PLAYER_COLORS, useData } from '../store/data.ts';
import { profileSpec, useOnline } from '../store/online.ts';
import { useT } from '../i18n/index.ts';
import { Sheet } from './Sheet.tsx';
import { ProfileDialog } from './ProfileDialog.tsx';
import { ColorPicker } from './GuestForm.tsx';
import { GamesDice, LocationPin, PlusIcon } from './BrassIcons.tsx';

function firstFreeColor(taken: readonly string[]): string {
  const used = new Set(taken);
  return PLAYER_COLORS.find((c) => !used.has(c)) ?? PLAYER_COLORS[0]!;
}

export function InviteJoinSheet() {
  const t = useT();
  const inviteCode = useApp((s) => s.inviteCode);
  const setInviteCode = useApp((s) => s.setInviteCode);
  const go = useApp((s) => s.go);
  const profiles = useData((s) => s.profiles);
  const saveProfile = useData((s) => s.saveProfile);
  const onlineJoin = useOnline((s) => s.join);
  const onlineLeave = useOnline((s) => s.leave);

  const [info, setInfo] = useState<RoomInfo | null>(null);
  const [loading, setLoading] = useState(false);
  const [fetchError, setFetchError] = useState(false);
  const [profileId, setProfileId] = useState<string | null>(null);
  const [guestName, setGuestName] = useState('');
  const [guestColor, setGuestColor] = useState<string>(PLAYER_COLORS[0]!);
  const [busy, setBusy] = useState(false);
  const [profileDialogOpen, setProfileDialogOpen] = useState(false);

  useEffect(() => {
    if (!inviteCode) return;
    let active = true;
    setLoading(true);
    setFetchError(false);
    setInfo(null);
    void idbGet<string>('onlineProfileId').then((id) => {
      if (!active) return;
      if (id && useData.getState().profiles.some((p) => p.id === id)) setProfileId(id);
      else setProfileId((cur) => cur ?? useData.getState().profiles[0]?.id ?? null);
    });
    void fetch(`/api/rooms/${inviteCode}`, { cache: 'no-store' })
      .then(async (res) => {
        if (!res.ok && res.status !== 404) throw new Error(String(res.status));
        const data = (await res.json()) as RoomInfo;
        if (!active) return;
        if (data.protocol !== ROOM_PROTOCOL_VERSION || (data.buildId && data.buildId !== __APP_BUILD_ID__)) {
          if (autoRefreshForBuildMismatch(inviteCode)) return;
        }
        setInfo(data);
        if (data.takenColors?.length) setGuestColor(firstFreeColor(data.takenColors));
        setLoading(false);
      })
      .catch(() => {
        if (!active) return;
        setFetchError(true);
        setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [inviteCode]);

  useEffect(() => {
    if (!profileId && profiles[0]) setProfileId(profiles[0].id);
  }, [profiles, profileId]);

  const close = () => setInviteCode(null);
  const unavailable = !!fetchError || (info !== null && (!info.exists || info.phase === 'ended'));
  const selectedProfile = profiles.find((p) => p.id === profileId) ?? null;
  const canJoin = !loading && !unavailable && !busy && (profiles.length > 0 ? !!selectedProfile : guestName.trim().length > 0);

  const onJoin = async () => {
    if (!inviteCode || !canJoin) return;
    setBusy(true);
    let targetProfile: Profile | null = selectedProfile;
    if (!targetProfile) {
      const created: Profile = {
        id: crypto.randomUUID(),
        name: guestName.trim().slice(0, 24),
        color: guestColor,
        diceStyle: 'standard',
        pipStyle: 'pips',
        createdAt: Date.now(),
      };
      saveProfile(created);
      targetProfile = created;
    }
    void idbSet('onlineProfileId', targetProfile.id);
    const identity = await ensurePlayerIdentity(targetProfile.name).catch(() => null);
    if (useOnline.getState().joined) onlineLeave(true);
    onlineJoin(inviteCode, profileSpec(targetProfile, identity?.playerId ?? targetProfile.id));
    setBusy(false);
    setInviteCode(null);
    go('lobby');
  };

  return (
    <>
      <Sheet
        open={inviteCode !== null}
        onClose={close}
        className="confirm-sheet invite-sheet"
        header={null}
        titleId="invite-title"
        ariaDescribedBy="invite-body"
        maxHeight="90dvh"
      >
        <div className="stack" style={{ gap: 14 }}>
          <div className="stack" style={{ alignItems: 'center', gap: 6, textAlign: 'center' }}>
            <GamesDice size={34} />
            <span className="kicker">{t('online.inviteKicker')}</span>
            <h2 id="invite-title" className="confirm-title" style={{ margin: 0 }}>
              {t('online.inviteTitle')}
            </h2>
          </div>

          <div className="well stack" id="invite-body" style={{ alignItems: 'center', gap: 6, textAlign: 'center' }}>
            <strong className="room-code">{inviteCode ?? ''}</strong>
            {loading && <p className="muted small" style={{ margin: 0 }}>{t('online.connecting')}</p>}
            {!loading && fetchError && <p className="error-text" style={{ margin: 0 }}>{t('online.error.NETWORK')}</p>}
            {!loading && info && !info.exists && <p className="error-text" style={{ margin: 0 }}>{t('online.error.NOT_FOUND')}</p>}
            {!loading && info && info.exists && info.phase === 'ended' && (
              <p className="error-text" style={{ margin: 0 }}>{t('online.error.ROOM_ENDED')}</p>
            )}
            {!loading && info && info.exists && info.phase !== 'ended' && (
              <>
                <span className="small">
                  {info.hostName
                    ? t('online.inviteMeta', { host: info.hostName, n: info.players ?? 0 })
                    : t('online.players', { n: info.players ?? 0 })}
                </span>
                {info.location && (
                  <span className="row small muted" style={{ gap: 4, justifyContent: 'center' }}>
                    <LocationPin size={14} />
                    {info.location}
                  </span>
                )}
              </>
            )}
          </div>

          {!unavailable && (
            profiles.length > 0 ? (
              <div className="oak-section">
                <span className="kicker">{t('online.profile')}</span>
                <div className="row" role="radiogroup" aria-label={t('online.profile')}>
                  {profiles.map((p) => (
                    <button
                      key={p.id}
                      type="button"
                      role="radio"
                      aria-checked={p.id === profileId}
                      className="btn small chip-btn"
                      style={p.id === profileId ? { borderColor: p.color, boxShadow: `0 0 0 2px ${p.color}` } : undefined}
                      onClick={() => setProfileId(p.id)}
                    >
                      <span className="dot" aria-hidden="true" style={{ background: p.color, display: 'inline-block' }} />
                      {p.name}
                    </button>
                  ))}
                  <button type="button" className="btn small" onClick={() => setProfileDialogOpen(true)}>
                    <PlusIcon size={16} />
                    {t('profiles.new')}
                  </button>
                </div>
              </div>
            ) : (
              <div className="stack" style={{ gap: 10 }}>
                <label className="field">
                  <span className="kicker">{t('profiles.name')}</span>
                  <input
                    className="input"
                    value={guestName}
                    maxLength={24}
                    onChange={(e) => setGuestName(e.target.value)}
                  />
                </label>
                <ColorPicker
                  taken={info?.takenColors ?? []}
                  label={t('profiles.color')}
                  selected={guestColor}
                  onPick={setGuestColor}
                />
              </div>
            )
          )}

          {unavailable ? (
            <button type="button" className="btn primary big block" onClick={close}>
              {t('common.close')}
            </button>
          ) : (
            <div className="stack" style={{ gap: 8 }}>
              <button type="button" className="btn primary big block" disabled={!canJoin} onClick={() => void onJoin()}>
                {t('online.inviteJoin')}
              </button>
              <button type="button" className="btn big block" onClick={close}>
                {t('online.inviteDismiss')}
              </button>
            </div>
          )}
        </div>
      </Sheet>
      <ProfileDialog
        open={profileDialogOpen}
        profile={null}
        onClose={(saved) => {
          setProfileDialogOpen(false);
          if (saved) setProfileId(saved.id);
        }}
      />
    </>
  );
}
