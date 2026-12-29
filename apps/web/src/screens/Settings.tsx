import { useEffect, useRef, useState } from 'react';
import { useApp } from '../store/app.ts';
import { useData } from '../store/data.ts';
import { useOnline } from '../store/online.ts';
import { useT } from '../i18n/index.ts';
import { Segmented, Switch, TopBar } from '../components/ui.tsx';
import {
  BellIcon,
  CheckIcon,
  ChevronRightIcon,
  CopyIcon,
  FeedbackIcon,
  LinkIcon,
  ReloadIcon,
  TrophyRecord,
} from '../components/BrassIcons.tsx';
import { FeedbackDialog } from '../components/FeedbackDialog.tsx';
import { FeedbackAdminDialog } from '../components/FeedbackAdminDialog.tsx';
import { ConfirmSheet } from '../components/ConfirmSheet.tsx';
import { WhatsNewSheet } from '../components/WhatsNewSheet.tsx';
import { browserName, haptic, testHapticPulse } from '../lib/haptics.ts';
import {
  cluck,
  coin,
  drinkTune,
  drip,
  fanfare,
  party,
  slideWhistle,
  unlockAudio,
  witchy,
} from '../lib/sound.ts';
import { isIosNonStandalone, pushSupported, subscribePush, unsubscribePush } from '../lib/push.ts';
import { reloadApp } from '../lib/reload.ts';
import {
  claimPlayerIdentity,
  ensurePlayerIdentity,
  getPlayerIdentity,
  type PlayerIdentity,
} from '../lib/playerIdentity.ts';
import { reconcileBadgesFromHistory } from '../store/badges.ts';

const SOUND_PREVIEWS = [
  { key: 'settings.soundPreview.witch', play: witchy },
  { key: 'settings.soundPreview.twentyOne', play: fanfare },
  { key: 'settings.soundPreview.thirtyOne', play: party },
  { key: 'settings.soundPreview.thirtyTwo', play: coin },
  { key: 'settings.soundPreview.lowest', play: drinkTune },
  { key: 'settings.soundPreview.coward', play: cluck },
  { key: 'settings.soundPreview.clumsy', play: slideWhistle },
  { key: 'settings.soundPreview.water', play: drip },
] as const;

export function PlayerIdentitySection({ embedded = false }: { embedded?: boolean }) {
  const t = useT();
  const profiles = useData((s) => s.profiles);
  const [identity, setIdentity] = useState<PlayerIdentity | null>(null);
  const [copied, setCopied] = useState(false);
  const [claimOpen, setClaimOpen] = useState(false);
  const copiedTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(
    () => () => {
      if (copiedTimerRef.current) clearTimeout(copiedTimerRef.current);
    },
    [],
  );
  const [claimCode, setClaimCode] = useState('');
  const [claiming, setClaiming] = useState(false);
  const [claimStatus, setClaimStatus] = useState<{ ok: boolean; message: string } | null>(null);

  useEffect(() => {
    let active = true;
    void (async () => {
      const existing = await getPlayerIdentity();
      if (active && existing) setIdentity(existing);
      const needsUpgrade = existing?.synced && existing.recoveryCode && /^HEX-[2-9A-HJ-NP-Z]{4}$/.test(existing.recoveryCode);
      if (!existing?.synced || needsUpgrade) {
        const ensured = await ensurePlayerIdentity(profiles[0]?.name ?? '').catch(() => null);
        if (active && ensured) setIdentity(ensured);
      }
    })();
    return () => {
      active = false;
    };
  }, [profiles]);

  const copyCode = async () => {
    const code = identity?.recoveryCode;
    if (!code) return;
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      if (copiedTimerRef.current) clearTimeout(copiedTimerRef.current);
      copiedTimerRef.current = setTimeout(() => {
        copiedTimerRef.current = null;
        setCopied(false);
      }, 2500);
    } catch {
      return;
    }
  };

  const submitClaim = async () => {
    const clean = claimCode.trim().toUpperCase();
    if (!clean || claiming) return;
    setClaiming(true);
    setClaimStatus(null);
    const res = await claimPlayerIdentity(clean);
    setClaiming(false);
    if (res.ok) {
      setIdentity(res.identity);
      setClaimCode('');
      setClaimStatus({ ok: true, message: t('identity.claimSuccess') });
      void reconcileBadgesFromHistory({ identity: res.identity });
    } else if (res.error === 'OFFLINE') {
      setClaimStatus({ ok: false, message: t('online.error.NETWORK') });
    } else {
      setClaimStatus({ ok: false, message: t('identity.claimError') });
    }
  };

  const content = (
    <>
      <div className="well stack" style={{ gap: 6 }}>
        {identity?.recoveryCode ? (
          <>
            <span className="muted small">{t('identity.code')}</span>
            <div className="row" style={{ justifyContent: 'space-between', flexWrap: 'wrap', gap: 8 }}>
              <strong
                className="identity-code"
                style={{
                  fontVariantNumeric: 'tabular-nums',
                  letterSpacing: '0.06em',
                  fontSize: '1.05rem',
                }}
              >
                {identity.recoveryCode}
              </strong>
              <button
                type="button"
                className={copied ? 'btn ok' : 'btn'}
                onClick={() => void copyCode()}
              >
                {copied ? <CheckIcon size={16} /> : <CopyIcon size={16} />}
                <span>{copied ? t('identity.copied') : t('identity.copy')}</span>
              </button>
            </div>
          </>
        ) : (
          <p className="muted small" style={{ margin: 0 }}>
            {t('identity.offlineHint')}
          </p>
        )}
      </div>

      <div className="menu-group">
        <button
          type="button"
          className="menu-item settings-disclosure"
          aria-expanded={claimOpen}
          onClick={() => setClaimOpen((cur) => !cur)}
        >
          <LinkIcon size={18} />
          <span className="grow">{t('identity.claimToggle')}</span>
          <span className={`settings-disclosure-chevron ${claimOpen ? 'open' : ''}`} aria-hidden="true">
            <ChevronRightIcon size={16} />
          </span>
        </button>
        {claimOpen && (
          <div className="menu-group-pad stack">
            <label htmlFor="identity-claim-input" className="small muted">
              {t('identity.claimTitle')}
            </label>
            <div className="row" style={{ flexWrap: 'wrap' }}>
              <input
                id="identity-claim-input"
                type="text"
                autoCapitalize="characters"
                autoComplete="off"
                spellCheck={false}
                maxLength={16}
                placeholder={t('identity.claimPlaceholder')}
                value={claimCode}
                onChange={(e) => setClaimCode(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') void submitClaim();
                }}
                style={{ flex: '1 1 160px', minWidth: 0 }}
              />
              <button
                type="button"
                className="btn primary"
                style={{ flexShrink: 0 }}
                disabled={!claimCode.trim() || claiming}
                onClick={() => void submitClaim()}
              >
                <span>{t('identity.claimButton')}</span>
              </button>
            </div>
            {claimStatus && (
              <p
                className={claimStatus.ok ? 'small' : 'error-text small'}
                role={claimStatus.ok ? 'status' : 'alert'}
                style={{ margin: 0 }}
              >
                {claimStatus.message}
              </p>
            )}
          </div>
        )}
      </div>
    </>
  );

  if (embedded) return content;

  return (
    <section className="oak-section" aria-label={t('identity.title')}>
      <div className="row" style={{ gap: 8 }}>
        <LinkIcon size={18} />
        <span className="kicker">{t('identity.title')}</span>
      </div>
      {content}
    </section>
  );
}

export function BuildVersionLine() {
  const version = typeof __APP_VERSION__ !== 'undefined' ? __APP_VERSION__ : 'v0.9';
  return (
    <p className="muted small build-version" style={{ margin: 0, fontVariantNumeric: 'tabular-nums' }}>
      Hexxen {version}
    </p>
  );
}

export function SettingsScreen() {
  const t = useT();
  const back = useApp((s) => s.back);
  const { settings, updateSettings } = useData();
  const [feedbackOpen, setFeedbackOpen] = useState(false);
  const [inboxOpen, setInboxOpen] = useState(false);
  const [whatsNewOpen, setWhatsNewOpen] = useState(false);
  const [confirmReload, setConfirmReload] = useState(false);

  return (
    <main className="screen">
      <TopBar title={t('settings.title')} onBack={back} />
      <SettingsBody mode="full" />
      <section className="oak-section" aria-label={t('settings.group.app')}>
        <span className="kicker">{t('settings.group.app')}</span>
        <div className="menu-group">
          <div className="menu-group-pad field">
            <span className="muted small">{t('settings.language')}</span>
            <Segmented
              label={t('settings.language')}
              value={settings.lang}
              onChange={(lang) => updateSettings({ lang })}
              options={[
                { value: 'nl', label: 'Nederlands' },
                { value: 'en', label: 'English' },
              ]}
            />
          </div>
          <button type="button" className="menu-item" onClick={() => setWhatsNewOpen(true)}>
            <TrophyRecord size={18} />
            <span className="grow">{t('whatsNew.button')}</span>
            <ChevronRightIcon size={16} />
          </button>
          <button type="button" className="menu-item" onClick={() => setFeedbackOpen(true)}>
            <FeedbackIcon size={18} />
            <span className="grow">{t('feedback.button')}</span>
            <ChevronRightIcon size={16} />
          </button>
          <button type="button" className="menu-item" onClick={() => setConfirmReload(true)}>
            <ReloadIcon size={18} />
            <span className="grow">{t('app.reload')}</span>
            <ChevronRightIcon size={16} />
          </button>
        </div>
      </section>
      <div className="settings-footer">
        <BuildVersionLine />
        <button type="button" className="btn ghost" onClick={() => setInboxOpen(true)}>
          <span>{t('feedback.inbox')}</span>
        </button>
      </div>
      <FeedbackDialog open={feedbackOpen} onClose={() => setFeedbackOpen(false)} context={{ screen: 'settings' }} />
      <FeedbackAdminDialog open={inboxOpen} onClose={() => setInboxOpen(false)} />
      <WhatsNewSheet open={whatsNewOpen} onClose={() => setWhatsNewOpen(false)} />
      <ConfirmSheet
        open={confirmReload}
        tone="primary"
        title={t('app.reloadTitle')}
        body={t('app.reloadConfirm')}
        confirmLabel={t('app.reload')}
        cancelLabel={t('common.cancel')}
        onConfirm={() => {
          setConfirmReload(false);
          reloadApp();
        }}
        onCancel={() => setConfirmReload(false)}
      />
    </main>
  );
}

export function SettingsBody({ mode = 'full' }: { mode?: 'full' | 'inGame' }) {
  const t = useT();
  const { settings, updateSettings } = useData();
  const sb = settings.scoreboard;

  return (
    <>
      <section className="oak-section" aria-label={t('settings.group.audioScreen')}>
        <span className="kicker">{t('settings.group.audioScreen')}</span>
        <div className="menu-group">
          <div className="menu-group-pad">
            <Switch label={t('settings.sound')} checked={settings.sound} onChange={(sound) => updateSettings({ sound })} />
          </div>
          <div className="menu-group-pad stack" style={{ gap: 2 }}>
            <Switch
              label={t('settings.haptics')}
              checked={settings.haptics}
              onChange={(haptics) => {
                updateSettings({ haptics });
                if (haptics) haptic(70, true);
              }}
            />
            <p className="muted small settings-hint">{t('settings.hapticsHintShort')}</p>
          </div>
          <div className="menu-group-pad stack" style={{ gap: 2 }}>
            <Switch
              label={t('settings.wakeLock')}
              checked={settings.wakeLock}
              onChange={(wakeLock) => updateSettings({ wakeLock })}
            />
            <p className="muted small settings-hint">{t('settings.wakeLockHintShort')}</p>
          </div>
          <div className="menu-group-pad field">
            <span className="muted small">{t('settings.quality')}</span>
            <Segmented
              label={t('settings.quality')}
              value={settings.quality}
              onChange={(quality) => updateSettings({ quality })}
              options={[
                { value: 'high', label: t('settings.quality.high') },
                { value: 'low', label: t('settings.quality.low') },
                { value: 'off', label: t('settings.quality.off') },
              ]}
            />
          </div>
          <DiagnosticsDisclosure />
        </div>
      </section>

      <section className="oak-section" aria-label={t('settings.group.gameplay')}>
        <span className="kicker">{t('settings.group.gameplay')}</span>
        <div className="menu-group">
          <div className="menu-group-pad field">
            <span className="muted small">{t('settings.select')}</span>
            <Segmented
              label={t('settings.select')}
              value={settings.selectMode}
              onChange={(selectMode) => updateSettings({ selectMode })}
              options={[
                { value: 'keep', label: t('settings.select.keep') },
                { value: 'reroll', label: t('settings.select.reroll') },
              ]}
            />
          </div>
          <div className="menu-group-pad field">
            <span className="muted small">{t('settings.water')}</span>
            <Segmented
              label={t('settings.water')}
              value={String(settings.waterEvery) as '0' | '3' | '5' | '10'}
              onChange={(v) => updateSettings({ waterEvery: Number(v) as 0 | 3 | 5 | 10 })}
              options={[
                { value: '0', label: t('settings.water.off') },
                { value: '3', label: '3' },
                { value: '5', label: '5' },
                { value: '10', label: '10' },
              ]}
            />
          </div>
          <div className="menu-group-pad">
            <Switch
              label={t('settings.sipCounter')}
              checked={settings.sipCounter}
              onChange={(sipCounter) => updateSettings({ sipCounter })}
            />
          </div>
          <div className="menu-group-pad">
            <Switch
              label={t('settings.sb.throws')}
              checked={sb.throws}
              onChange={(v) => updateSettings({ scoreboard: { ...sb, throws: v } })}
            />
          </div>
          <div className="menu-group-pad stack" style={{ gap: 4 }}>
            <Switch
              label={t('settings.sb.visible')}
              checked={sb.visible}
              onChange={(v) => updateSettings({ scoreboard: { ...sb, visible: v } })}
            />
            {sb.visible && (
              <div className="settings-sublist">
                <Switch
                  label={t('settings.sb.scores')}
                  checked={sb.scores}
                  onChange={(v) => updateSettings({ scoreboard: { ...sb, scores: v } })}
                />
                <Switch
                  label={t('settings.sb.witch')}
                  checked={sb.witch}
                  onChange={(v) => updateSettings({ scoreboard: { ...sb, witch: v } })}
                />
                <Switch
                  label={t('settings.sb.sips')}
                  checked={sb.sips}
                  onChange={(v) => updateSettings({ scoreboard: { ...sb, sips: v } })}
                />
              </div>
            )}
          </div>
        </div>
      </section>

      {mode === 'full' && (
        <section className="oak-section" aria-label={t('settings.group.account')}>
          <span className="kicker">{t('settings.group.account')}</span>
          <PushAlertsSection embedded />
          <PlayerIdentitySection embedded />
        </section>
      )}
    </>
  );
}

function DiagnosticsDisclosure() {
  const t = useT();
  const [open, setOpen] = useState(false);

  return (
    <>
      <button
        type="button"
        className="menu-item settings-disclosure"
        aria-expanded={open}
        onClick={() => setOpen((cur) => !cur)}
      >
        <span className="grow">{t('settings.diagnosticsToggle')}</span>
        <span className={`settings-disclosure-chevron ${open ? 'open' : ''}`} aria-hidden="true">
          <ChevronRightIcon size={16} />
        </span>
      </button>
      {open && (
        <div className="menu-group-pad stack">
          <div className="sound-preview-grid">
            {SOUND_PREVIEWS.map((item) => (
              <button
                key={item.key}
                type="button"
                className="btn"
                onClick={() => {
                  unlockAudio();
                  item.play();
                }}
              >
                <span>{t(item.key)}</span>
              </button>
            ))}
          </div>
          <HapticsTest />
        </div>
      )}
    </>
  );
}

function PushAlertsSection({ embedded = false }: { embedded?: boolean }) {
  const t = useT();
  const { settings, updateSettings } = useData();
  const sendOnline = useOnline((s) => s.send);
  const joinedOnline = useOnline((s) => s.joined);
  const [status, setStatus] = useState<string | null>(null);
  const supported = pushSupported();
  const iosNeedsInstall = isIosNonStandalone();

  const toggle = async (next: boolean) => {
    setStatus(null);
    if (!next) {
      updateSettings({ pushAlerts: false });
      await unsubscribePush();
      if (joinedOnline) sendOnline({ t: 'pushUnsubscribe' });
      return;
    }
    if (!supported) {
      setStatus(iosNeedsInstall ? t('push.iosHint') : t('push.unsupported'));
      return;
    }
    const res = await subscribePush();
    if (!res.ok) {
      setStatus(res.reason === 'denied' ? t('push.denied') : res.reason === 'unsupported' ? t('push.unsupported') : t('feedback.error'));
      return;
    }
    updateSettings({ pushAlerts: true });
    if (joinedOnline) sendOnline({ t: 'pushSubscribe', subscription: res.subscription, lang: settings.lang });
    setStatus(t('push.enabledOk'));
  };

  const inner = (
    <div className="menu-group">
      <div className="menu-group-pad stack" style={{ gap: 2 }}>
        <Switch label={t('push.enable')} checked={settings.pushAlerts} onChange={(v) => void toggle(v)} />
        <p className="muted small settings-hint">
          {iosNeedsInstall ? t('push.iosHint') : t('push.hintShort')}
        </p>
        {status && (
          <p className="muted small" role="status" style={{ margin: '4px 0 0' }}>
            {status}
          </p>
        )}
      </div>
    </div>
  );

  if (embedded) return inner;

  return (
    <section className="oak-section" aria-label={t('push.title')}>
      <div className="row" style={{ gap: 8 }}>
        <BellIcon size={18} />
        <span className="kicker">{t('push.title')}</span>
      </div>
      {inner}
    </section>
  );
}

function HapticsTest() {
  const t = useT();
  const [result, setResult] = useState<string | null>(null);
  return (
    <div className="stack" style={{ gap: 6 }}>
      <button
        type="button"
        className="btn block"
        onClick={() => {
          const outcome = testHapticPulse();
          const key =
            outcome === 'sent'
              ? 'settings.hapticsSent'
              : outcome === 'blocked'
                ? 'settings.hapticsBlocked'
                : 'settings.hapticsUnsupported';
          setResult(`${t(key)} (${browserName()})`);
        }}
      >
        <span>{t('settings.hapticsTest')}</span>
      </button>
      {result && (
        <p className="muted small" role="status" style={{ margin: 0 }}>
          {result}
        </p>
      )}
    </div>
  );
}
