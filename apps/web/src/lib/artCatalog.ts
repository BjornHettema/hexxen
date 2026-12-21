import type { Key } from '../i18n/index.ts';

export type CoasterShape = 'circle' | 'roundedSquare';

export interface CoasterItem {
  id: string;
  url: string;
  labelKey: Key;
}

export interface RoundDecalItem {
  id: string;
  url: string | null;
  labelKey: Key;
}

export const DEFAULT_COASTER_ID = 'classic-brass';
export const DEFAULT_ROUND_DECAL_ID = 'hexxen-crest';
export const MAX_COASTER_PHOTO_LEN = 38_000;

export const COASTER_CATALOG: readonly CoasterItem[] = [
  { id: 'classic-brass', url: '/art/coasters/classic-brass.webp', labelKey: 'coaster.classicBrass' },
  { id: 'witch-brew', url: '/art/coasters/witch-brew.webp', labelKey: 'coaster.witchBrew' },
  { id: 'golden-21', url: '/art/coasters/golden-21.webp', labelKey: 'coaster.golden21' },
  { id: 'tavern-hops', url: '/art/coasters/tavern-hops.webp', labelKey: 'coaster.tavernHops' },
];

export const ROUND_DECAL_CATALOG: readonly RoundDecalItem[] = [
  { id: 'none', url: null, labelKey: 'decal.none' },
  { id: 'hexxen-crest', url: '/art/table-decals/hexxen-crest.webp', labelKey: 'decal.hexxenCrest' },
  { id: 'pilsner-crown', url: '/art/table-decals/pilsner-crown.webp', labelKey: 'decal.pilsnerCrown' },
  { id: 'sunburst-21', url: '/art/table-decals/sunburst-21.webp', labelKey: 'decal.sunburst21' },
  { id: 'chalk-ring', url: '/art/table-decals/chalk-ring.webp', labelKey: 'decal.chalkRing' },
];

export function coasterUrl(id?: string): string {
  const hit = id ? COASTER_CATALOG.find((c) => c.id === id) : undefined;
  return (hit ?? COASTER_CATALOG[0]!).url;
}

export function roundDecalUrl(id?: string): string | null {
  if (id === 'none') return null;
  const hit = id ? ROUND_DECAL_CATALOG.find((d) => d.id === id) : undefined;
  return hit ? hit.url : ROUND_DECAL_CATALOG[1]!.url;
}

export function isValidCoasterPhoto(v: unknown): v is string {
  return (
    typeof v === 'string' &&
    v.length <= MAX_COASTER_PHOTO_LEN &&
    /^data:image\/(webp|jpeg|png);base64,[A-Za-z0-9+/=]+$/.test(v)
  );
}
