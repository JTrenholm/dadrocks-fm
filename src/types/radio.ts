export type MusicAppId =
  | 'amazon'
  | 'apple'
  | 'spotify'
  | 'youtube_music'
  | 'youtube'
  | 'tidal';

export type MemberId = string;

export type NotifyMode = 'all' | 'tagged' | 'none';

export type FeedTab = 'on_air' | 'picked_for_me' | 'vault';

export type PlaybackMode = 'full_radio' | 'intros_only';

export type PlaybackPhase = 'intro' | 'transition' | 'preview' | 'youtube';

export type PlaybackContext = 'queue' | 'single';

export type DropComposeMode = 'share_song' | 'own_take';

export type OriginalTakeTag = 'Vocals / Guitar' | 'Vocals' | 'Guitar' | 'Poem';

export type ReactionLabel = string;

export const REACTION_OPTIONS: readonly string[] = [
  'That Vocal',
  'Added to Playlist',
  'Made my Day',
] as const;

export const MAX_VAULTED_DROPS = 250;
export const DAILY_DROP_LIMIT = 10;
export const VOICE_REPLY_MAX_SECONDS = 15;
export const MAX_CUSTOM_REACTION_LENGTH = 24;

export function getVaultMajorityThreshold(memberCount: number): number {
  return Math.max(1, Math.floor(memberCount / 2) + 1);
}

export interface FamilyMember {
  id: MemberId;
  name: string;
  sortOrder: number;
  roleLabel: string;
  initials: string;
  musicApp?: MusicAppId | null;
  notifyMode?: NotifyMode;
  personalPin?: string | null;
  heardDropIds?: string[];
  excludedDropIds?: string[];
  isHost?: boolean;
}

export interface MusicAppOption {
  id: MusicAppId;
  name: string;
  shortName: string;
  tagline: string;
}

export interface DropReply {
  id: string;
  dropId: string;
  memberId: MemberId;
  createdAt: string;
  reaction?: ReactionLabel | null;
  audioPath?: string | null;
  audioUrl?: string | null;
  durationSec?: number | null;
}

export interface VaultVote {
  id: string;
  dropId: string;
  memberId: MemberId;
  voteType: 'vault' | 'unvault';
  createdAt: string;
}

export interface RadioDrop {
  id: string;
  title: string;
  artist: string;
  genre: 'Emo' | 'Indie' | 'Country' | 'Rock' | 'Original';
  djMemberId: MemberId;
  djIntroNote: string;
  createdAt: string;
  expiresAt?: string | null;
  daysLeft?: number;
  inVault: boolean;
  taggedMemberIds: MemberId[];
  coverArtUrl?: string;
  isOriginal?: boolean;
  originalTag?: OriginalTakeTag;
  introDurationSec: number;
  previewDurationSec: number;
  introAudioPath?: string;
  voiceIntroUrl?: string;
  voiceIntroMimeType?: string;
  previewUrl?: string;
  sourceUrl?: string;
  amazonUrl?: string;
  appleUrl?: string;
  spotifyUrl?: string;
  youtubeVideoId?: string;
  replies: DropReply[];
  vaultVotes?: VaultVote[];
}

export interface StationRequest {
  text: string;
  updatedAt: string;
}

export interface InlineEmbed {
  kind: 'apple' | 'youtube' | 'smule';
  src: string;
  title: string;
  height?: number;
}