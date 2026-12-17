import { useId } from 'react';
import { useData } from '../store/data.ts';

function FlagNl() {
  return (
    <svg viewBox="0 0 9 6" aria-hidden="true">
      <rect width="9" height="2" className="flag-nl-red" />
      <rect y="2" width="9" height="2" className="flag-nl-white" />
      <rect y="4" width="9" height="2" className="flag-nl-blue" />
    </svg>
  );
}

function FlagUk() {
  const id = useId().replace(/:/g, '');
  return (
    <svg viewBox="0 0 60 30" aria-hidden="true">
      <clipPath id={`${id}s`}>
        <path d="M0,0 v30 h60 v-30 z" />
      </clipPath>
      <clipPath id={`${id}t`}>
        <path d="M30,15 h30 v15 z v15 h-30 z h-30 v-15 z v-15 h30 z" />
      </clipPath>
      <g clipPath={`url(#${id}s)`}>
        <path d="M0,0 v30 h60 v-30 z" className="flag-uk-blue" />
        <path d="M0,0 L60,30 M60,0 L0,30" className="flag-uk-white-stroke" strokeWidth="6" />
        <path d="M0,0 L60,30 M60,0 L0,30" clipPath={`url(#${id}t)`} className="flag-uk-red-stroke" strokeWidth="4" />
        <path d="M30,0 v30 M0,15 h60" className="flag-uk-white-stroke" strokeWidth="10" />
        <path d="M30,0 v30 M0,15 h60" className="flag-uk-red-stroke" strokeWidth="6" />
      </g>
    </svg>
  );
}

export function LangFlags() {
  const lang = useData((s) => s.settings.lang);
  const updateSettings = useData((s) => s.updateSettings);
  return (
    <div className="lang-flags" role="group" aria-label="Taal / Language">
      <button
        type="button"
        className="flag-btn"
        aria-pressed={lang === 'nl'}
        aria-label="Nederlands"
        lang="nl"
        onClick={() => updateSettings({ lang: 'nl' })}
      >
        <FlagNl />
      </button>
      <button
        type="button"
        className="flag-btn"
        aria-pressed={lang === 'en'}
        aria-label="English"
        lang="en"
        onClick={() => updateSettings({ lang: 'en' })}
      >
        <FlagUk />
      </button>
    </div>
  );
}
