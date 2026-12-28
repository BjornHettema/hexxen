import { useEffect, useRef, useState } from 'react';
import { get as idbGet, set as idbSet } from 'idb-keyval';
import { CODE_PATTERN, ROOM_PROTOCOL_VERSION, type RoomInfo } from '@hexxen/room';
import { useApp } from '../store/app.ts';
import { useData } from '../store/data.ts';
import { profileSpec, useOnline } from '../store/online.ts';
import { ensurePlayerIdentity } from '../lib/playerIdentity.ts';
import { autoRefreshForBuildMismatch } from '../lib/reload.ts';
import { useT, type Key } from '../i18n/index.ts';
import { TopBar } from '../components/ui.tsx';
import { ProfileDialog } from '../components/ProfileDialog.tsx';
import { EditIcon, PlusIcon } from '../components/BrassIcons.tsx';

export function errorText(t: ReturnType<typeof useT>, code: string, message: string): string {
  if (code === 'COLOR_TAKEN') return t('online.colorTaken');
  const known = ['NETWORK', 'NOT_FOUND', 'ROOM_FULL', 'ROOM_ENDED', 'KICKED', 'NAME_REQUIRED', 'VERSION_MISMATCH', 'SEAT_TAKEN'];
  return known.includes(code) ? t(`online.error.${code}` as Key) : t('online.error.generic', { message });
}

export function OnlineHome() {
  const t = useT();
  const { go, pendingCode, setPendingCode } = useApp();
  const profiles = useData((s) => s.profiles);
  const { createRoom, join, error, clearError } = useOnline();
  const [profileId, setProfileId] = useState<string | null>(null);
  const [code, setCode] = useState(pendingCode ?? '');
  const [busy, setBusy] = useState(false);
  const [dialog, setDialog] = useState<{ open: boolean; profile: (typeof profiles)[number] | null }>({ open: false, profile: null });
  const [localError, setLocalError] = useState<string | null>(null);
  const [autoJoin] = useState(() => useApp.getState().autoJoin);
  const [remembered, setRemembered] = useState(false);
  const autoTried = useRef(false);

  useEffect(() => {
    clearError();
    void idbGet<string>('onlineProfileId').then((id) => {
      if (id && profiles.some((p) => p.id === id)) {
        setProfileId(id);
        setRemembered(true);
      } else setProfileId((cur) => cur ?? profiles[0]?.id ?? null);
    });
  }, []);

  useEffect(() => {
    if (!profileId && profiles[0]) setProfileId(profiles[0].id);
  }, [profiles, profileId]);

  useEffect(() => {
    if (pendingCode) setPendingCode(null);
  }, [pendingCode, setPendingCode]);

  const profile = profiles.find((p) => p.id === profileId) ?? null;
  const cleanCode = code.toUpperCase().replace(/[^A-Z]/g, '').slice(0, 4);
  const codeOk = CODE_PATTERN.test(cleanCode);

  const enter = async (roomCode: string) => {
    if (!profile) return;
    void idbSet('onlineProfileId', profile.id);
    const identity = await ensurePlayerIdentity(profile.name).catch(() => null);
    join(roomCode, profileSpec(profile, identity?.playerId ?? profile.id));
    go('lobby');
  };

  const host = async () => {
    if (!profile || busy) return;
    setBusy(true);
    setLocalError(null);
    const roomCode = await createRoom();
    if (roomCode) {
      await enter(roomCode);
    }
    setBusy(false);
  };

  const joinRoom = async () => {
    if (!profile || !codeOk || busy) return;
    setBusy(true);
    setLocalError(null);
    try {
      const res = await fetch(`/api/rooms/${cleanCode}`, { cache: 'no-store' });
      if (!res.ok && res.status !== 404) throw new Error(String(res.status));
      const info = (await res.json()) as RoomInfo;
      if (
        info.protocol !== ROOM_PROTOCOL_VERSION ||
        (info.buildId && info.buildId !== __APP_BUILD_ID__)
      ) {
        if (autoRefreshForBuildMismatch(cleanCode)) return;
      }
      if (!info.exists) {
        setBusy(false);
        return setLocalError(t('online.error.NOT_FOUND'));
      }
      if (info.phase === 'ended') {
        setBusy(false);
        return setLocalError(t('online.error.ROOM_ENDED'));
      }
      await enter(cleanCode);
      setBusy(false);
    } catch {
      setBusy(false);
      setLocalError(t('online.error.NETWORK'));
    }
  };

  useEffect(() => {
    if (!autoJoin || autoTried.current || !remembered || !profile || !codeOk) return;
    autoTried.current = true;
    void joinRoom();
  }, [autoJoin, remembered, profile, codeOk]);

  const shownError = localError ?? (error ? errorText(t, error.code, error.message) : null);

  return (
    <main className="screen">
      <TopBar title={t('online.title')} onBack={() => go('play')} />
      <p className="muted" style={{ margin: 0 }}>
        {t('online.intro')}
      </p>

      <section className="oak-section">
        <span className="kicker">{t('online.profile')}</span>
        {profiles.length === 0 && <p className="muted small" style={{ margin: 0 }}>{t('online.noProfile')}</p>}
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
          <button type="button" className="btn small" onClick={() => setDialog({ open: true, profile: null })}>
            <PlusIcon size={16} />
            {profiles.length === 0 ? t('online.makeProfile') : t('profiles.new')}
          </button>
          {profile && (
            <button
              type="button"
              className="btn small"
              aria-label={t('profiles.editNamed', { name: profile.name })}
              onClick={() => setDialog({ open: true, profile })}
            >
              <EditIcon size={16} />
              {t('common.edit')}
            </button>
          )}
        </div>
      </section>

      <button type="button" className="btn primary big block" disabled={!profile || busy} onClick={host}>
        {t('online.host')}
      </button>

      <section className="oak-section">
        <label htmlFor="room-code" className="kicker">
          {t('online.codeLabel')}
        </label>
        <div className="well">
          <div className="row">
            <input
              id="room-code"
              className="code-input"
              inputMode="text"
              autoCapitalize="characters"
              autoComplete="off"
              spellCheck={false}
              placeholder={t('online.codePlaceholder')}
              value={cleanCode}
              maxLength={4}
              onChange={(e) => setCode(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') void joinRoom();
              }}
            />
            <button type="button" className="btn primary" disabled={!profile || !codeOk || busy} onClick={joinRoom}>
              {t('online.join')}
            </button>
          </div>
        </div>
      </section>

      {shownError && (
        <p className="error-text" role="alert">
          {shownError}
        </p>
      )}

      <ProfileDialog
        open={dialog.open}
        profile={dialog.profile}
        onClose={(saved) => {
          const creating = dialog.profile === null;
          setDialog({ open: false, profile: null });
          if (creating && saved) setProfileId(saved.id);
        }}
      />
    </main>
  );
}
