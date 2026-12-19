import { useMemo } from 'react';
import { useHistory } from '../store/history.ts';
import { useT } from '../i18n/index.ts';
import { LocationPin } from './BrassIcons.tsx';

export function useRecentLocations(limit = 5): string[] {
  const entries = useHistory((s) => s.entries);
  return useMemo(() => {
    const seen = new Set<string>();
    const out: string[] = [];
    for (const e of entries) {
      const loc = e.location?.trim();
      if (!loc) continue;
      const norm = loc.toLowerCase();
      if (seen.has(norm)) continue;
      seen.add(norm);
      out.push(loc);
      if (out.length >= limit) break;
    }
    return out;
  }, [entries, limit]);
}

export function LocationField({
  value,
  onChange,
  onCommit,
  id = 'game-location',
}: {
  value: string;
  onChange: (next: string) => void;
  onCommit?: (next: string) => void;
  id?: string;
}) {
  const t = useT();
  const recent = useRecentLocations(5);
  return (
    <div className="stack" style={{ gap: 8 }}>
      <label htmlFor={id} className="field">
        <span className="row" style={{ gap: 6 }}>
          <LocationPin size={16} />
          <span>{t('setup.location')}</span>
        </span>
        <input
          id={id}
          type="text"
          maxLength={48}
          autoComplete="off"
          placeholder={t('setup.locationPlaceholder')}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          onBlur={() => onCommit?.(value.trim())}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              onCommit?.(value.trim());
              (e.target as HTMLInputElement).blur();
            }
          }}
        />
      </label>
      {recent.length > 0 && (
        <div className="location-chips">
          {recent.map((loc) => (
            <button
              key={loc}
              type="button"
              className="btn small"
              aria-pressed={value.trim().toLowerCase() === loc.toLowerCase()}
              style={value.trim().toLowerCase() === loc.toLowerCase() ? { borderColor: 'var(--enamel-amber)' } : undefined}
              onClick={() => {
                onChange(loc);
                onCommit?.(loc);
              }}
            >
              {loc}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
