import { computeMemberInitials, isValidMusicAppId } from '../data/roster';
import {
  MAX_VAULTED_DROPS,
  type DropReply,
  type FamilyMember,
  type NotifyMode,
  type OriginalTakeTag,
  type RadioDrop,
  type StationRequest,
  type VaultVote,
} from '../types/radio';

export interface DbMemberRow {
  id: string;
  name?: string | null;
  display_name?: string | null;
  avatar_color?: string | null;
  sort_order?: number | null;
  music_app?: string | null;
  notify_mode?: string | null;
  personal_pin?: string | null;
  heard_drop_ids?: string[] | null;
  excluded_drop_ids?: string[] | null;
}

export interface DbStationSettingsRow {
  id: number;
  request_prompt?: string | null;
  updated_at?: string | null;
}

export interface DbReplyRow {
  id: string;
  drop_id: string;
  member_id: string;
  kind?: string | null;
  emoji_label?: string | null;
  reaction?: string | null;
  reaction_type?: string | null;
  text?: string | null;
  audio_path?: string | null;
  audio_url?: string | null;
  duration_sec?: number | null;
  created_at?: string | null;
}

export interface DbVaultVoteRow {
  id: string;
  drop_id: string;
  member_id: string;
  vote_type: string;
  created_at?: string | null;
}

export interface DbDropRow {
  id: string;
  member_id: string;
  mode?: string | null;
  track_title?: string | null;
  artist_name?: string | null;
  artwork_url?: string | null;
  intro_text?: string | null;
  title?: string | null;
  artist?: string | null;
  genre?: string | null;
  note?: string | null;
  dj_intro_note?: string | null;
  intro_note?: string | null;
  intro_audio_path?: string | null;
  intro_audio_url?: string | null;
  intro_mime_type?: string | null;
  intro_duration_sec?: number | null;
  preview_url?: string | null;
  preview_duration_sec?: number | null;
  cover_art_url?: string | null;
  is_original?: boolean | null;
  original_tag?: string | null;
  tagged_members?: string[] | null;
  source_url?: string | null;
  amazon_url?: string | null;
  apple_url?: string | null;
  spotify_url?: string | null;
  youtube_video_id?: string | null;
  is_vaulted?: boolean | null;
  expires_at?: string | null;
  created_at?: string | null;
  replies?: DbReplyRow[] | null;
  vault_votes?: DbVaultVoteRow[] | null;
}

const VALID_GENRES = new Set<RadioDrop['genre']>(['Emo', 'Indie', 'Country', 'Rock', 'Original']);
const VALID_ORIGINAL_TAGS = new Set<OriginalTakeTag>([
  'Vocals / Guitar',
  'Vocals',
  'Guitar',
  'Poem',
]);

export function mapDbMemberToFamilyMember(row: DbMemberRow): FamilyMember {
  const name = (row.name ?? row.display_name ?? row.id).trim() || row.id;
  const isHost = row.id === 'dad';
  const notifyMode: NotifyMode =
    row.notify_mode === 'tagged' || row.notify_mode === 'none' ? row.notify_mode : 'all';

  return {
    id: row.id,
    name,
    sortOrder: typeof row.sort_order === 'number' ? row.sort_order : 999,
    roleLabel: isHost ? 'Station Host' : 'Family DJ',
    initials: computeMemberInitials(name),
    musicApp: isValidMusicAppId(row.music_app) ? row.music_app : null,
    notifyMode,
    personalPin: row.personal_pin?.trim() || null,
    heardDropIds: Array.isArray(row.heard_drop_ids)
      ? row.heard_drop_ids.filter((id): id is string => typeof id === 'string')
      : [],
    excludedDropIds: Array.isArray(row.excluded_drop_ids) ? row.excluded_drop_ids.filter((id): id is string => typeof id === 'string') : undefined,
    isHost,
  };
}

export function mapDbStationSettings(row: DbStationSettingsRow | null | undefined): StationRequest | null {
  if (!row || !row.request_prompt || !row.request_prompt.trim()) {
    return null;
  }
  return {
    text: row.request_prompt.trim(),
    updatedAt: row.updated_at ?? new Date().toISOString(),
  };
}

export function mapDbReplyToDropReply(row: DbReplyRow): DropReply {
  const rawReaction = (row.emoji_label ?? row.reaction ?? row.reaction_type ?? row.text ?? '').trim();
  const reaction = !row.audio_url && rawReaction.length > 0 ? rawReaction : null;

  return {
    id: row.id,
    dropId: row.drop_id,
    memberId: row.member_id,
    createdAt: row.created_at ?? new Date().toISOString(),
    reaction,
    audioPath: row.audio_path ?? null,
    audioUrl: row.audio_url ?? null,
    durationSec: typeof row.duration_sec === 'number' ? row.duration_sec : null,
  };
}

export function mapDbVaultVote(row: DbVaultVoteRow): VaultVote {
  return {
    id: row.id,
    dropId: row.drop_id,
    memberId: row.member_id,
    voteType: row.vote_type === 'unvault' ? 'unvault' : 'vault',
    createdAt: row.created_at ?? new Date().toISOString(),
  };
}

export function computeDaysLeft(
  expiresAt: string | null | undefined,
  inVault: boolean,
  nowMs: number = Date.now()
): number | undefined {
  if (inVault || !expiresAt) return undefined;
  const expMs = new Date(expiresAt).getTime();
  if (!Number.isFinite(expMs)) return undefined;
  const diffDays = Math.ceil((expMs - nowMs) / (24 * 60 * 60 * 1000));
  return Math.max(0, diffDays);
}

export function mapDbDropToRadioDrop(row: DbDropRow, nowMs: number = Date.now()): RadioDrop {
  const inVault = Boolean(row.is_vaulted);
  const originalTag =
    row.original_tag && VALID_ORIGINAL_TAGS.has(row.original_tag as OriginalTakeTag)
      ? (row.original_tag as OriginalTakeTag)
      : undefined;
  const isOriginal = Boolean(row.mode === 'original' || row.is_original || originalTag);

  const genre: RadioDrop['genre'] =
    row.genre && VALID_GENRES.has(row.genre as RadioDrop['genre'])
      ? (row.genre as RadioDrop['genre'])
      : isOriginal
        ? 'Original'
        : 'Indie';

  const replies = Array.isArray(row.replies)
    ? row.replies
        .map(mapDbReplyToDropReply)
        .sort((a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime())
    : [];

  const vaultVotes = Array.isArray(row.vault_votes)
    ? row.vault_votes.map(mapDbVaultVote)
    : [];

  return {
    id: row.id,
    title: (row.track_title ?? row.title ?? 'Untitled Track').trim(),
    artist: (row.artist_name ?? row.artist ?? 'Unknown Artist').trim(),
    genre,
    djMemberId: row.member_id,
    djIntroNote: (row.intro_text ?? row.note ?? row.dj_intro_note ?? row.intro_note ?? '').trim(),
    createdAt: row.created_at ?? new Date(nowMs).toISOString(),
    expiresAt: row.expires_at ?? null,
    daysLeft: computeDaysLeft(row.expires_at, inVault, nowMs),
    inVault,
    taggedMemberIds: Array.isArray(row.tagged_members)
      ? row.tagged_members.filter((id): id is string => typeof id === 'string')
      : [],
    coverArtUrl: row.artwork_url ?? row.cover_art_url ?? undefined,
    isOriginal,
    originalTag,
    introDurationSec: typeof row.intro_duration_sec === 'number' ? row.intro_duration_sec : 15,
    previewDurationSec: typeof row.preview_duration_sec === 'number' ? row.preview_duration_sec : row.preview_url ? 30 : 0,
    introAudioPath: row.intro_audio_path ?? undefined,
    voiceIntroUrl: row.intro_audio_url ?? undefined,
    voiceIntroMimeType: row.intro_mime_type ?? undefined,
    previewUrl: isOriginal ? undefined : row.preview_url ?? undefined,
    sourceUrl: row.source_url ?? undefined,
    amazonUrl: row.amazon_url ?? undefined,
    appleUrl: row.apple_url ?? undefined,
    spotifyUrl: row.spotify_url ?? undefined,
    youtubeVideoId: row.youtube_video_id ?? undefined,
    replies,
    vaultVotes,
  };
}

export function getAudioFileExtension(
  mimeType: string | null | undefined
): 'm4a' | 'mp3' | 'wav' | 'ogg' | 'webm' {
  const lower = (mimeType ?? '').toLowerCase();
  if (lower.includes('mp4') || lower.includes('m4a') || lower.includes('aac')) {
    return 'm4a';
  }
  if (lower.includes('mpeg') || lower.includes('mp3')) {
    return 'mp3';
  }
  if (lower.includes('wav') || lower.includes('wave')) {
    return 'wav';
  }
  if (lower.includes('ogg') || lower.includes('oga')) {
    return 'ogg';
  }
  return 'webm';
}

export function buildAudioStoragePath(
  folder: 'drops' | 'replies',
  memberId: string,
  mimeType: string | null | undefined,
  timestampMs: number = Date.now()
): string {
  const ext = getAudioFileExtension(mimeType);
  return `${folder}/${timestampMs}_${memberId}.${ext}`;
}

export function collectDropStoragePaths(drop: RadioDrop): string[] {
  const paths: string[] = [];
  if (drop.introAudioPath) paths.push(drop.introAudioPath);
  for (const reply of drop.replies) {
    if (reply.audioPath) paths.push(reply.audioPath);
  }
  return paths;
}

export function canLockInVault(drops: readonly RadioDrop[]): {
  allowed: boolean;
  vaultedCount: number;
  maxVaulted: number;
} {
  const vaultedCount = drops.filter((d) => d.inVault).length;
  return {
    allowed: vaultedCount < MAX_VAULTED_DROPS,
    vaultedCount,
    maxVaulted: MAX_VAULTED_DROPS,
  };
}

export function mergeHeardDropIds(
  remoteIds: readonly string[] | null | undefined,
  localIds: readonly string[] | null | undefined
): string[] {
  const merged = new Set<string>();
  for (const id of remoteIds ?? []) if (id) merged.add(id);
  for (const id of localIds ?? []) if (id) merged.add(id);
  return Array.from(merged);
}