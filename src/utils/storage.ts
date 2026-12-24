import type { MemberId, MusicAppId, PlaybackMode, StationRequest } from '../types/radio';
import { isValidMusicAppId } from '../data/roster';
import { DEFAULT_THEME_ID, isValidThemeId, type ThemeId } from '../data/themes';

const KEYS = {
  PIN: 'dadrocks_pin',
  MEMBER_ID: 'dadrocks_member_id',
  MEMBER_PINS: 'dadrocks_member_pins',
  MUSIC_APP: 'dadrocks_music_app',
  HEARD_BY_MEMBER: 'dadrocks_heard_by_member',
  PLAYBACK_MODE: 'dadrocks_playback_mode',
  LOOP_ENABLED: 'dadrocks_loop_enabled',
  STATION_REQUEST: 'dadrocks_station_request',
  DISMISSED_IOS_TIP: 'dadrocks_dismissed_ios_tip',
  DECK_SFX: 'dadrocks_deck_sfx',
  THEME_ID: 'dadrocks_theme_id',
} as const;

function safeGet(key: string): string | null {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

function safeSet(key: string, value: string): void {
  try {
    window.localStorage.setItem(key, value);
  } catch {
    // Ignore storage quota or private-mode errors
  }
}

function safeRemove(key: string): void {
  try {
    window.localStorage.removeItem(key);
  } catch {
    // Ignore
  }
}

export function loadSavedPin(): string | null {
  const pin = safeGet(KEYS.PIN)?.trim() ?? null;
  return pin && /^\d{4}$/.test(pin) ? pin : null;
}

export function savePin(pin: string): void { safeSet(KEYS.PIN, pin); }
export function clearPin(): void { safeRemove(KEYS.PIN); }

export function loadSavedMemberId(): MemberId | null {
  const raw = safeGet(KEYS.MEMBER_ID)?.trim() ?? null;
  return raw && raw.length > 0 ? raw : null;
}

export function saveMemberId(memberId: MemberId): void { safeSet(KEYS.MEMBER_ID, memberId); }
export function clearMemberId(): void { safeRemove(KEYS.MEMBER_ID); }

export function loadVerifiedMemberPins(): Record<string, string> {
  const raw = safeGet(KEYS.MEMBER_PINS);
  if (!raw) return {};
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      return parsed as Record<string, string>;
    }
  } catch {
    // Ignore
  }
  return {};
}

export function saveVerifiedMemberPin(memberId: MemberId, pin: string): void {
  const current = loadVerifiedMemberPins();
  current[memberId] = pin;
  safeSet(KEYS.MEMBER_PINS, JSON.stringify(current));
}

export function clearVerifiedMemberPin(memberId: MemberId): void {
  const current = loadVerifiedMemberPins();
  delete current[memberId];
  safeSet(KEYS.MEMBER_PINS, JSON.stringify(current));
}

export function loadSavedMusicApp(): MusicAppId | null {
  const raw = safeGet(KEYS.MUSIC_APP);
  return isValidMusicAppId(raw) ? raw : null;
}

export function saveMusicApp(app: MusicAppId): void { safeSet(KEYS.MUSIC_APP, app); }

export function loadPlaybackMode(): PlaybackMode {
  const raw = safeGet(KEYS.PLAYBACK_MODE);
  return raw === 'intros_only' ? 'intros_only' : 'full_radio';
}

export function savePlaybackMode(mode: PlaybackMode): void { safeSet(KEYS.PLAYBACK_MODE, mode); }

export function loadLoopEnabled(): boolean {
  return safeGet(KEYS.LOOP_ENABLED) === '1';
}

export function saveLoopEnabled(enabled: boolean): void {
  safeSet(KEYS.LOOP_ENABLED, enabled ? '1' : '0');
}

export function loadHeardMap(): Record<string, string[]> {
  const raw = safeGet(KEYS.HEARD_BY_MEMBER);
  if (!raw) return {};
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      return parsed as Record<string, string[]>;
    }
  } catch {
    // Ignore malformed JSON
  }
  return {};
}

export function saveHeardMap(map: Record<string, string[]>): void {
  safeSet(KEYS.HEARD_BY_MEMBER, JSON.stringify(map));
}

export function loadCachedStationRequest(): StationRequest | null {
  const raw = safeGet(KEYS.STATION_REQUEST);
  if (!raw || raw === 'null') return null;
  try {
    const parsed = JSON.parse(raw) as StationRequest | null;
    if (!parsed || !parsed.text?.trim()) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function saveStationRequest(request: StationRequest | null): void {
  safeSet(KEYS.STATION_REQUEST, request ? JSON.stringify(request) : 'null');
}

export function loadDismissedIosTip(): boolean { return safeGet(KEYS.DISMISSED_IOS_TIP) === '1'; }
export function saveDismissedIosTip(): void { safeSet(KEYS.DISMISSED_IOS_TIP, '1'); }

export function loadDeckSfxEnabled(): boolean {
  return safeGet(KEYS.DECK_SFX) !== '0';
}

export function saveDeckSfxEnabled(enabled: boolean): void {
  safeSet(KEYS.DECK_SFX, enabled ? '1' : '0');
}

export function loadSavedTheme(): ThemeId {
  const raw = safeGet(KEYS.THEME_ID);
  return isValidThemeId(raw) ? raw : DEFAULT_THEME_ID;
}

export function saveTheme(themeId: ThemeId): void {
  safeSet(KEYS.THEME_ID, themeId);
}