import { useEffect, useRef, useState } from 'react';
import { useApp } from '../store/app.ts';
import { useData } from '../store/data.ts';
import { useOnline } from '../store/online.ts';
import { useT } from '../i18n/index.ts';
import { Segmented, Switch, TopBar } from '../components/ui.tsx';
import { BellIcon, CheckIcon, CopyIcon, FeedbackIcon, LinkIcon, ReloadIcon, TrophyRecord } from '../components/BrassIcons.tsx';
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

export function PlayerIdentitySection() {
  const t = useT();
  const profiles = useData((s) => s.profiles);
  const [identity, setIdentity] = useState<PlayerIdentity | null>(null);
  const [copied, setCopied] = useState(false);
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
      if (!existing?.synced) {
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

  return (
    <section className="oak-section" aria-label={t('identity.title')}>
      <div className="row" style={{ gap: 8 }}>
        <LinkIcon size={18} />
        <span className="kicker">{t('identity.title')}</span>
      </div>

      <div className="well stack">
        {identity?.recoveryCode ? (
          <>
            <span className="muted small">{t('identity.code')}</span>
            <div className="row" style={{ justifyContent: 'space-between' }}>
              <strong
                style={{
                  fontVariantNumeric: 'tabular-nums',
                  letterSpacing: '0.08em',
                  fontSize: '1.2rem',
                }}
              >
                {identity.recoveryCode}
              </strong>
              <button
                type="button"
                className={copied ? 'btn small ok' : 'btn small'}
                onClick={() => void copyCode()}
              >
                {copied ? <CheckIcon size={16} /> : <CopyIcon size={16} />}
                {copied ? t('identity.copied') : t('identity.copy')}
              </button>
            </div>
          </>
        ) : (
          <p className="muted small" style={{ margin: 0 }}>
            {t('identity.offlineHint')}
          </p>
        )}
      </div>

      <div className="stack">
        <label htmlFor="identity-claim-input" className="small muted">
          {t('identity.claimTitle')}
        </label>
        <div className="row">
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
            style={{ flex: 1, minWidth: 0 }}
          />
          <button
            type="button"
            className="btn small primary"
            disabled={!claimCode.trim() || claiming}
            onClick={() => void submitClaim()}
          >
            {t('identity.claimButton')}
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
    </section>
  );
}

export function BuildVersionLine() {
  const version = typeof __APP_VERSION__ !== 'undefined' ? __APP_VERSION__ : 'v0.8';
  return (
    <p className="muted small build-version" style={{ margin: 0, fontVariantNumeric: 'tabular-nums' }}>
      Hexxen {version}
    </p>
  );
}

export function SettingsScreen() {
  const t = useT();
  const back = useApp((s) => s.back);
  const [feedbackOpen, setFeedbackOpen] = useState(false);
  const [inboxOpen, setInboxOpen] = useState(false);
  const [whatsNewOpen, setWhatsNewOpen] = useState(false);
  const [confirmReload, setConfirmReload] = useState(false);

  return (
    <main className="screen">
      <TopBar title={t('settings.title')} onBack={back} />
      <SettingsBody />
      <PlayerIdentitySection />
      <section className="oak-section">
        <button type="button" className="btn block" onClick={() => setConfirmReload(true)}>
          <ReloadIcon size={18} />
          <span>{t('app.reload')}</span>
        </button>
        <button type="button" className="btn block" onClick={() => setWhatsNewOpen(true)}>
          <TrophyRecord size={18} />
          <span>{t('whatsNew.button')}</span>
        </button>
        <button type="button" className="btn block" onClick={() => setFeedbackOpen(true)}>
          <FeedbackIcon size={18} />
          <span>{t('feedback.button')}</span>
        </button>
      </section>
      <div className="row" style={{ justifyContent: 'space-between' }}>
        <BuildVersionLine />
        <button type="button" className="btn ghost small" onClick={() => setInboxOpen(true)}>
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

export function SettingsBody() {
  const t = useT();
  const { settings, updateSettings } = useData();
  const sb = settings.scoreboard;
  return (
    <>
      <section className="oak-section">
        <div className="field">
          <span className="kicker">{t('settings.language')}</span>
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
        <div className="field">
          <span className="kicker">{t('settings.quality')}</span>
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
      </section>
      <section className="oak-section">
        <div className="field">
          <span className="kicker">{t('settings.select')}</span>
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
      </section>
      <section className="oak-section">
        <span className="kicker">{t('settings.scoreboard')}</span>
        <Switch label={t('settings.sb.visible')} checked={sb.visible} onChange={(v) => updateSettings({ scoreboard: { ...sb, visible: v } })} />
        {sb.visible && (
          <>
            <Switch label={t('settings.sb.scores')} checked={sb.scores} onChange={(v) => updateSettings({ scoreboard: { ...sb, scores: v } })} />
            <Switch label={t('settings.sb.witch')} checked={sb.witch} onChange={(v) => updateSettings({ scoreboard: { ...sb, witch: v } })} />
            <Switch label={t('settings.sb.sips')} checked={sb.sips} onChange={(v) => updateSettings({ scoreboard: { ...sb, sips: v } })} />
          </>
        )}
        <Switch label={t('settings.sb.throws')} checked={sb.throws} onChange={(v) => updateSettings({ scoreboard: { ...sb, throws: v } })} />
      </section>
      <section className="oak-section">
        <Switch label={t('settings.sipCounter')} checked={settings.sipCounter} onChange={(sipCounter) => updateSettings({ sipCounter })} />
        <div className="field">
          <span className="kicker">{t('settings.water')}</span>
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
        <Switch label={t('settings.sound')} checked={settings.sound} onChange={(sound) => updateSettings({ sound })} />
        <SoundPreviewBoard />
        <Switch
          label={t('settings.wakeLock')}
          checked={settings.wakeLock}
          onChange={(wakeLock) => updateSettings({ wakeLock })}
        />
        <p className="muted small" style={{ margin: 0 }}>
          {t('settings.wakeLockHint')}
        </p>
        <Switch
          label={t('settings.haptics')}
          checked={settings.haptics}
          onChange={(haptics) => {
            updateSettings({ haptics });
            if (haptics) haptic(70, true);
          }}
        />
        <p className="muted small" style={{ margin: 0 }}>
          {t('settings.hapticsHint')}
        </p>
        <HapticsTest />
      </section>
      <PushAlertsSection />
    </>
  );
}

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

function SoundPreviewBoard() {
  const t = useT();
  const [open, setOpen] = useState(false);

  return (
    <div className="stack">
      <button
        type="button"
        className="btn small"
        aria-expanded={open}
        onClick={() => setOpen((cur) => !cur)}
      >
        {open ? t('settings.soundPreviewHide') : t('settings.soundPreviewToggle')}
      </button>
      {open && (
        <div className="sound-preview-grid">
          {SOUND_PREVIEWS.map((item) => (
            <button
              key={item.key}
              type="button"
              className="btn small"
              onClick={() => {
                unlockAudio();
                item.play();
              }}
            >
              {t(item.key)}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

function PushAlertsSection() {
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

  return (
    <section className="oak-section" aria-label={t('push.title')}>
      <div className="row" style={{ gap: 8 }}>
        <BellIcon size={18} />
        <span className="kicker">{t('push.title')}</span>
      </div>
      <Switch label={t('push.enable')} checked={settings.pushAlerts} onChange={(v) => void toggle(v)} />
      <p className="muted small" style={{ margin: 0 }}>
        {iosNeedsInstall ? t('push.iosHint') : t('push.hint')}
      </p>
      {status && (
        <p className="muted small" role="status" style={{ margin: 0 }}>
          {status}
        </p>
      )}
    </section>
  );
}

function HapticsTest() {
  const t = useT();
  const [result, setResult] = useState<string | null>(null);
  return (
    <div className="stack">
      <button
        type="button"
        className="btn small"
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
        {t('settings.hapticsTest')}
      </button>
      {result && (
        <p className="muted small" role="status" style={{ margin: 0 }}>
          {result}
        </p>
      )}
    </div>
  );
}
