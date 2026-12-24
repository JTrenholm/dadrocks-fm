export type MusicAppId =
  | 'amazon'
  | 'apple'
  | 'spotify'
  | 'youtube_music'
  | 'youtube'
  | 'tidal';

export type MemberId = string;

export type FeedTab = 'on_air' | 'picked_for_me' | 'vault';

export type PlaybackMode = 'full_radio' | 'intros_only';

export type PlaybackPhase = 'intro' | 'transition' | 'preview';

export type PlaybackContext = 'queue' | 'single';

export type DropComposeMode = 'share_song' | 'own_take';

export type OriginalTakeTag = 'Vocals / Guitar' | 'Vocals' | 'Guitar' | 'Poem';

export type ReactionLabel = 'Added to playlist' | 'That vocal' | 'Hit me hard';

export const REACTION_OPTIONS: readonly ReactionLabel[] = [
  'Added to playlist',
  'That vocal',
  'Hit me hard',
] as const;

export const MAX_VAULTED_DROPS = 25;
export const VOICE_REPLY_MAX_SECONDS = 15;

export interface FamilyMember {
  id: MemberId;
  name: string;
  sortOrder: number;
  roleLabel: string;
  initials: string;
  musicApp?: MusicAppId | null;
  heardDropIds?: string[];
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

export interface RadioDrop {
  id: string;
  title: string;
  artist: string;
  genre: 'Emo' | 'Indie' | 'Country' | 'Rock' | 'Original';
  djMemberId: MemberId;
  djIntroNote: string;
  createdAt: string; // ISO timestamp
  expiresAt?: string | null;
  /** Days remaining before drop expires off-air; undefined when inVault is true */
  daysLeft?: number;
  /** Locked forever in The Vault */
  inVault: boolean;
  taggedMemberIds: MemberId[];
  coverArtUrl?: string;
  isOriginal?: boolean;
  originalTag?: OriginalTakeTag;
  introDurationSec: number;
  previewDurationSec: number;
  /** Storage path inside Supabase `audio` bucket (for deletion cleanup) */
  introAudioPath?: string;
  /** HTML5 audio source for the DJ voice intro */
  voiceIntroUrl?: string;
  /** Detected MediaRecorder mimeType when recorded by the user */
  voiceIntroMimeType?: string;
  /** HTML5 audio source for the 30s track preview (omitted for Original Takes) */
  previewUrl?: string;
  sourceUrl?: string;
  amazonUrl?: string;
  appleUrl?: string;
  spotifyUrl?: string;
  youtubeVideoId?: string;
  replies: DropReply[];
}

export interface StationRequest {
  text: string;
  updatedAt: string;
}

export interface InlineEmbed {
  kind: 'apple' | 'youtube';
  src: string;
  title: string;
}
