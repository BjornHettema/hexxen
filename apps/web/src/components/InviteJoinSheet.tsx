import { useEffect, useRef, useState } from 'react';
import { get as idbGet, set as idbSet } from 'idb-keyval';
import { ROOM_PROTOCOL_VERSION, type RoomInfo } from '@hexxen/room';
import type { Profile } from '../lib/types.ts';
import { ensurePlayerIdentity } from '../lib/playerIdentity.ts';
import { autoRefreshForBuildMismatch } from '../lib/reload.ts';
import { useApp } from '../store/app.ts';
import { PLAYER_COLORS, useData } from '../store/data.ts';
import { profileSpec, recallRoomToken, useOnline } from '../store/online.ts';
import { colorKey, useT } from '../i18n/index.ts';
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
  const inviteKey = useApp((s) => s.inviteKey);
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
  const [claimSeatId, setClaimSeatId] = useState<string | null>(null);
  const [guestName, setGuestName] = useState('');
  const [guestColor, setGuestColor] = useState<string>(PLAYER_COLORS[0]!);
  const [colorOpen, setColorOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [profileDialogOpen, setProfileDialogOpen] = useState(false);
  const guestInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!inviteCode) return;
    let active = true;
    setLoading(true);
    setFetchError(false);
    setInfo(null);
    setClaimSeatId(null);
    setGuestName('');
    setColorOpen(false);
    void Promise.all([
      idbGet<string>('onlineProfileId').catch(() => undefined),
      fetch(`/api/rooms/${inviteCode}`, {
        cache: 'no-store',
        headers: inviteKey ? { 'X-Room-Invite': inviteKey } : {},
      }),
    ])
      .then(async ([savedId, res]) => {
        if (!res.ok && res.status !== 404) throw new Error(String(res.status));
        const data = (await res.json()) as RoomInfo;
        if (!active) return;
        if (data.protocol !== ROOM_PROTOCOL_VERSION || (data.buildId && data.buildId !== __APP_BUILD_ID__)) {
          if (autoRefreshForBuildMismatch(inviteCode, inviteKey)) return;
        }
        const allProfiles = useData.getState().profiles;
        const resolvedProfileId =
          savedId && allProfiles.some((p) => p.id === savedId) ? savedId : (allProfiles[0]?.id ?? null);
        setProfileId(resolvedProfileId);
        setInfo(data);
        if (data.takenColors?.length) setGuestColor(firstFreeColor(data.takenColors));
        const seats = data.claimableSeats ?? [];
        if (seats.length > 0) {
          const activeProf = resolvedProfileId ? allProfiles.find((p) => p.id === resolvedProfileId) ?? null : null;
          const matched = activeProf
            ? seats.find((s) => s.name.trim().toLowerCase() === activeProf.name.trim().toLowerCase())
            : null;
          if (matched) setClaimSeatId(matched.id);
        }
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
  }, [inviteCode, inviteKey]);

  useEffect(() => {
    if (!profileId && profiles[0]) setProfileId(profiles[0].id);
  }, [profiles, profileId]);

  const close = () => setInviteCode(null);
  const unavailable = !!fetchError || (info !== null && (!info.exists || info.phase === 'ended'));

  useEffect(() => {
    if (!inviteCode || loading || unavailable || profiles.length > 0) return;
    const id = requestAnimationFrame(() => guestInputRef.current?.focus());
    return () => cancelAnimationFrame(id);
  }, [inviteCode, loading, unavailable, profiles.length]);

  const selectedProfile = profiles.find((p) => p.id === profileId) ?? null;
  const claimableSeats = info?.claimableSeats ?? [];
  const chosenSeat = claimSeatId ? claimableSeats.find((s) => s.id === claimSeatId) ?? null : null;
  const colorIdx = Math.max(0, PLAYER_COLORS.indexOf(guestColor));
  const canJoin =
    !loading &&
    !unavailable &&
    !busy &&
    (profiles.length > 0 ? !!selectedProfile : guestName.trim().length > 0);

  const pickSeat = (seatId: string | null) => {
    setClaimSeatId(seatId);
    if (seatId && profiles.length === 0) {
      const seat = claimableSeats.find((s) => s.id === seatId);
      if (seat && !guestName.trim()) setGuestName(seat.name.slice(0, 16));
      if (seat) setGuestColor(seat.color);
    } else if (!seatId && info?.takenColors?.length) {
      setGuestColor(firstFreeColor(info.takenColors));
    }
  };

  const onJoin = async () => {
    if (!inviteCode || !canJoin) return;
    setBusy(true);
    let targetProfile: Profile | null = selectedProfile;
    if (!targetProfile) {
      const created: Profile = {
        id: crypto.randomUUID(),
        name: guestName.trim().slice(0, 16),
        color: chosenSeat ? chosenSeat.color : guestColor,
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
    const spec = profileSpec(targetProfile, identity?.playerId ?? targetProfile.id);
    onlineJoin(inviteCode, spec, await recallRoomToken(inviteCode), claimSeatId ?? undefined, inviteKey ?? undefined);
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

          {!unavailable && claimableSeats.length > 0 && (
            <div className="oak-section">
              <span className="kicker">{t('online.pickSeat')}</span>
              <div className="stack" role="radiogroup" aria-label={t('online.pickSeat')} style={{ gap: 6 }}>
                {claimableSeats.map((seat) => {
                  const active = claimSeatId === seat.id;
                  return (
                    <button
                      key={seat.id}
                      type="button"
                      role="radio"
                      aria-checked={active}
                      className="btn small block"
                      style={{
                        justifyContent: 'flex-start',
                        ...(active ? { borderColor: seat.color, boxShadow: `0 0 0 2px ${seat.color}` } : {}),
                      }}
                      onClick={() => pickSeat(seat.id)}
                    >
                      <span className="dot" aria-hidden="true" style={{ background: seat.color }} />
                      <span>{t('online.claimSeat', { name: seat.name })}</span>
                    </button>
                  );
                })}
                <button
                  type="button"
                  role="radio"
                  aria-checked={claimSeatId === null}
                  className="btn small block"
                  style={{
                    justifyContent: 'flex-start',
                    ...(claimSeatId === null ? { borderColor: 'var(--enamel-amber)' } : {}),
                  }}
                  onClick={() => pickSeat(null)}
                >
                  <PlusIcon size={16} />
                  <span>{t('online.joinAsNew')}</span>
                </button>
              </div>
            </div>
          )}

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
                    ref={guestInputRef}
                    type="text"
                    autoFocus
                    className="input"
                    value={guestName}
                    maxLength={16}
                    onChange={(e) => setGuestName(e.target.value)}
                  />
                </label>
                {!claimSeatId && (
                  <div className="stack" style={{ gap: 8 }}>
                    <button
                      type="button"
                      className="btn small color-pill"
                      aria-expanded={colorOpen}
                      onClick={() => setColorOpen((o) => !o)}
                    >
                      <span className="dot" aria-hidden="true" style={{ background: guestColor }} />
                      <span>
                        {t('profiles.color')}: {t(colorKey(colorIdx))}
                      </span>
                    </button>
                    {colorOpen && (
                      <ColorPicker
                        taken={info?.takenColors ?? []}
                        label={t('profiles.color')}
                        selected={guestColor}
                        onPick={(c) => {
                          setGuestColor(c);
                          setColorOpen(false);
                        }}
                      />
                    )}
                  </div>
                )}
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
                {chosenSeat ? t('online.claimSeat', { name: chosenSeat.name }) : t('online.inviteJoin')}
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
