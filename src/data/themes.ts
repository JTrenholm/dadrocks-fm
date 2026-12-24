export type ThemeId =
  | 'walnut'
  | 'midnight'
  | 'pine'
  | 'rosewood'
  | 'daylight'
  | 'mono';

export interface ThemePreset {
  id: ThemeId;
  name: string;
  vibe: string;
  metaThemeColor: string;
  swatches: readonly [string, string, string];
}

export const DEFAULT_THEME_ID: ThemeId = 'walnut';

export const THEME_PRESETS: readonly ThemePreset[] = [
  {
    id: 'walnut',
    name: 'Walnut',
    vibe: 'Wood backing & warm amber',
    metaThemeColor: '#16110C',
    swatches: ['#5E3A20', '#211B16', '#C8893A'],
  },
  {
    id: 'midnight',
    name: 'Midnight',
    vibe: 'Slate vinyl & steel blue',
    metaThemeColor: '#11151B',
    swatches: ['#151B24', '#263140', '#7398BF'],
  },
  {
    id: 'pine',
    name: 'Cedar & Pine',
    vibe: 'Earthy porch & sage',
    metaThemeColor: '#121713',
    swatches: ['#3A4B3C', '#1A211C', '#7EA082'],
  },
  {
    id: 'rosewood',
    name: 'Rosewood',
    vibe: 'Espresso & dusty rosewood',
    metaThemeColor: '#171112',
    swatches: ['#5C2E32', '#221819', '#C06E63'],
  },
  {
    id: 'daylight',
    name: 'Daylight',
    vibe: 'Warm oatmeal tabletop radio',
    metaThemeColor: '#E6DDD0',
    swatches: ['#E6DDD0', '#8F5B35', '#A2552F'],
  },
  {
    id: 'mono',
    name: 'Mono',
    vibe: 'Matte graphite & pewter',
    metaThemeColor: '#151516',
    swatches: ['#151516', '#2B2B2E', '#9B9BA0'],
  },
] as const;

export function isValidThemeId(raw: string | null | undefined): raw is ThemeId {
  return THEME_PRESETS.some((t) => t.id === raw);
}

export function getThemePresetById(id: ThemeId | null | undefined): ThemePreset {
  return THEME_PRESETS.find((t) => t.id === id) ?? THEME_PRESETS[0];
}