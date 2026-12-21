import { useApp } from '../store/app.ts';
import { useData } from '../store/data.ts';
import { useT } from '../i18n/index.ts';
import { TopBar } from '../components/ui.tsx';
import { RULES } from '../content/rules.ts';

export function Rules() {
  const t = useT();
  const back = useApp((s) => s.back);
  const open = useApp((s) => s.open);
  const lang = useData((s) => s.settings.lang);
  return (
    <main className="screen">
      <TopBar title={t('rules.title')} onBack={back} />
      <button type="button" className="btn primary block" onClick={() => open('tutorial')}>
        {t('rules.tryTutorial')}
      </button>
      <RulesBody lang={lang} />
    </main>
  );
}

export function RulesBody({ lang }: { lang: 'nl' | 'en' }) {
  const doc = RULES[lang];
  return (
    <article className="rules stack">
      <p className="well" style={{ margin: 0 }}>
        <em>{doc.intro}</em>
      </p>
      {doc.sections.map((s) => (
        <section key={s.heading} className="oak-section">
          <h2>{s.heading}</h2>
          {s.paragraphs?.map((p) => (
            <p key={p} style={{ margin: 0 }}>
              {p}
            </p>
          ))}
          {s.items && (
            <ul>
              {s.items.map((it) => (
                <li key={it.text}>
                  {it.label && <span className="label">{it.label} – </span>}
                  {it.text}
                </li>
              ))}
            </ul>
          )}
        </section>
      ))}
      <p className="muted small">
        <em>{doc.credit}</em>
      </p>
    </article>
  );
}
