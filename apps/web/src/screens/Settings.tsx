import { useApp } from '../store/app.ts';
import { useData } from '../store/data.ts';
import { useT } from '../i18n/index.ts';
import { Segmented, Switch, TopBar } from '../components/ui.tsx';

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
          <span>{t('settings.language')}</span>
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
        <Switch label={t('settings.sb.scores')} checked={sb.scores} onChange={(v) => updateSettings({ scoreboard: { ...sb, scores: v } })} />
        <Switch label={t('settings.sb.witch')} checked={sb.witch} onChange={(v) => updateSettings({ scoreboard: { ...sb, witch: v } })} />
        <Switch label={t('settings.sb.sips')} checked={sb.sips} onChange={(v) => updateSettings({ scoreboard: { ...sb, sips: v } })} />
        <Switch label={t('settings.sb.throws')} checked={sb.throws} onChange={(v) => updateSettings({ scoreboard: { ...sb, throws: v } })} />
      </div>
      <div className="card stack">
        <Switch label={t('settings.sipCounter')} checked={settings.sipCounter} onChange={(sipCounter) => updateSettings({ sipCounter })} />
        <Switch label={t('settings.sound')} checked={settings.sound} onChange={(sound) => updateSettings({ sound })} />
        <Switch label={t('settings.haptics')} checked={settings.haptics} onChange={(haptics) => updateSettings({ haptics })} />
      </div>
    </>
  );
}
