import { useApp } from '../store/app.ts';
import { useData } from '../store/data.ts';
import { useT } from '../i18n/index.ts';
import { useState } from 'react';
import { Segmented, Switch, TopBar } from '../components/ui.tsx';
import { browserName, canHaptic, haptic } from '../lib/haptics.ts';

export function SettingsScreen() {
  const t = useT();
  const back = useApp((s) => s.back);
  const { settings, updateSettings } = useData();

  return (
    <main className="screen">
      <TopBar title={t('settings.title')} onBack={back} />
      <SettingsBody />
      <div className="card stack">
        <Switch label={t('settings.dev')} checked={settings.devOptions} onChange={(devOptions) => updateSettings({ devOptions })} />
        {settings.devOptions && (
          <div className="field">
            <span>{t('settings.swipeMode')}</span>
            <Segmented
              label={t('settings.swipeMode')}
              value={settings.swipeMode}
              onChange={(swipeMode) => updateSettings({ swipeMode })}
              options={[
                { value: 'assisted', label: t('settings.swipe.assisted') },
                { value: 'physics', label: t('settings.swipe.physics') },
              ]}
            />
          </div>
        )}
      </div>
      <p className="muted small">Hexxen v0.2</p>
    </main>
  );
}

export function SettingsBody() {
  const t = useT();
  const { settings, updateSettings } = useData();
  const sb = settings.scoreboard;
  return (
    <>
      <div className="card stack">
        <div className="field">
          <span>{t('settings.quality')}</span>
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
      </div>
      <div className="card stack">
        <div className="field">
          <span>{t('settings.select')}</span>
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
      </div>
      <div className="card stack">
        <strong>{t('settings.scoreboard')}</strong>
        <Switch label={t('settings.sb.visible')} checked={sb.visible} onChange={(v) => updateSettings({ scoreboard: { ...sb, visible: v } })} />
        {sb.visible && (
          <>
            <Switch label={t('settings.sb.scores')} checked={sb.scores} onChange={(v) => updateSettings({ scoreboard: { ...sb, scores: v } })} />
            <Switch label={t('settings.sb.witch')} checked={sb.witch} onChange={(v) => updateSettings({ scoreboard: { ...sb, witch: v } })} />
            <Switch label={t('settings.sb.sips')} checked={sb.sips} onChange={(v) => updateSettings({ scoreboard: { ...sb, sips: v } })} />
            <Switch label={t('settings.sb.throws')} checked={sb.throws} onChange={(v) => updateSettings({ scoreboard: { ...sb, throws: v } })} />
          </>
        )}
      </div>
      <div className="card stack">
        <Switch label={t('settings.sipCounter')} checked={settings.sipCounter} onChange={(sipCounter) => updateSettings({ sipCounter })} />
        <div className="field">
          <span>{t('settings.water')}</span>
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
        <Switch label={t('settings.haptics')} checked={settings.haptics} onChange={(haptics) => updateSettings({ haptics })} />
        <p className="muted small" style={{ margin: 0 }}>
          {t('settings.hapticsHint')}
        </p>
        <HapticsTest />
      </div>
    </>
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
          const ok = canHaptic() && haptic([300, 120, 300], true);
          setResult(`${ok ? t('settings.hapticsSent') : t('settings.hapticsUnsupported')} (${browserName()})`);
        }}
      >
        📳 {t('settings.hapticsTest')}
      </button>
      {result && (
        <p className="muted small" role="status" style={{ margin: 0 }}>
          {result}
        </p>
      )}
    </div>
  );
}
