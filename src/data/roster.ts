import type { FamilyMember, MemberId, MusicAppId, MusicAppOption } from '../types/radio';

export const MUSIC_APPS: readonly MusicAppOption[] = [
  { id: 'amazon', name: 'Amazon Music', shortName: 'Amazon Music', tagline: 'Prime & Unlimited' },
  { id: 'apple', name: 'Apple Music', shortName: 'Apple Music', tagline: 'Inline previews supported' },
  { id: 'spotify', name: 'Spotify', shortName: 'Spotify', tagline: 'Open track or search' },
  { id: 'youtube_music', name: 'YouTube Music', shortName: 'YouTube Music', tagline: 'Direct song lookup' },
  { id: 'youtube', name: 'YouTube', shortName: 'YouTube', tagline: 'Watch official video' },
  { id: 'tidal', name: 'Tidal', shortName: 'Tidal', tagline: 'HiFi stream lookup' },
] as const;

export function getMemberById(
  members: readonly FamilyMember[],
  id: MemberId | null | undefined
): FamilyMember | undefined {
  if (!id) return undefined;
  return members.find((member) => member.id === id);
}

export function getMusicAppById(id: MusicAppId | null | undefined): MusicAppOption | undefined {
  if (!id) return undefined;
  return MUSIC_APPS.find((app) => app.id === id);
}

export function isValidMusicAppId(value: string | null | undefined): value is MusicAppId {
  return MUSIC_APPS.some((app) => app.id === value);
}

/**
 * Pre-highlight Amazon Music if Dad is picked, Apple Music for all other family members.
 */
export function getDefaultMusicAppForMember(memberId: MemberId): MusicAppId {
  return memberId === 'dad' ? 'amazon' : 'apple';
}

export function computeMemberInitials(name: string): string {
  const cleaned = name.trim();
  if (!cleaned) return 'FM';
  const parts = cleaned.split(/\s+/);
  if (parts.length >= 2) {
    return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
  }
  if (cleaned.toLowerCase() === 'dad') return 'DD';
  return cleaned.slice(0, 2).toUpperCase();
}
