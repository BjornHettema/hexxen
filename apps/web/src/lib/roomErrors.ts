import type { Key, useT } from '../i18n/index.ts';

export function errorText(t: ReturnType<typeof useT>, code: string, message: string): string {
  if (code === 'COLOR_TAKEN') return t('online.colorTaken');
  const known = ['NETWORK', 'NOT_FOUND', 'ROOM_FULL', 'ROOM_ENDED', 'KICKED', 'NAME_REQUIRED', 'VERSION_MISMATCH', 'SEAT_TAKEN', 'NOT_HOST'];
  return known.includes(code) ? t(`online.error.${code}` as Key) : t('online.error.generic', { message });
}
