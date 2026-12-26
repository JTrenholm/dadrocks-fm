import type { SupabaseClient } from '@supabase/supabase-js';
import {
  MAX_VAULTED_DROPS,
  type DropReply,
  type FamilyMember,
  type MemberId,
  type MusicAppId,
  type NotifyMode,
  type OriginalTakeTag,
  type RadioDrop,
  type ReactionLabel,
  type StationRequest,
} from '../types/radio';
import {
  buildAudioStoragePath,
  collectDropStoragePaths,
  mapDbDropToRadioDrop,
  mapDbMemberToFamilyMember,
  mapDbReplyToDropReply,
  mapDbStationSettings,
  type DbDropRow,
  type DbMemberRow,
  type DbReplyRow,
  type DbStationSettingsRow,
} from '../utils/supabaseMappers';

const AUDIO_BUCKET = 'audio';
const DROP_TTL_DAYS = 30;

export interface ResolvedMusicTrack {
  trackTitle: string;
  artistName: string;
  artworkUrl?: string | null;
  previewUrl?: string | null;
  sourceUrl?: string | null;
  appleUrl?: string | null;
  spotifyUrl?: string | null;
  amazonUrl?: string | null;
  youtubeVideoId?: string | null;
}

export async function searchMusicViaEdge(
  client: SupabaseClient,
  query: string
): Promise<ResolvedMusicTrack[]> {
  try {
    const { data, error } = await client.functions.invoke('resolve-music', {
      body: { query },
    });
    if (error || !data || !Array.isArray(data.results)) return [];
    return data.results as ResolvedMusicTrack[];
  } catch {
    return [];
  }
}

export async function resolveMusicUrlViaEdge(
  client: SupabaseClient,
  url: string
): Promise<ResolvedMusicTrack | null> {
  try {
    const { data, error } = await client.functions.invoke('resolve-music', {
      body: { url },
    });
    if (error || !data || !Array.isArray(data.results) || data.results.length === 0) return null;
    return data.results[0] as ResolvedMusicTrack;
  } catch {
    return null;
  }
}

export async function findYouTubeVideoIdViaEdge(
  client: SupabaseClient,
  artist: string,
  title: string
): Promise<string | null> {
  try {
    const { data, error } = await client.functions.invoke('resolve-music', {
      body: { action: 'find-youtube', artist, title },
    });
    if (error || !data || typeof data.youtubeVideoId !== 'string') return null;
    return data.youtubeVideoId || null;
  } catch {
    return null;
  }
}

export async function savePushSubscription(
  client: SupabaseClient,
  sub: { memberId: MemberId; endpoint: string; p256dh: string; auth: string }
): Promise<void> {
  const { error } = await client.from('push_subscriptions').upsert(
    {
      member_id: sub.memberId,
      endpoint: sub.endpoint,
      p256dh: sub.p256dh,
      auth: sub.auth,
      user_agent: typeof navigator !== 'undefined' ? navigator.userAgent.slice(0, 180) : null,
      updated_at: new Date().toISOString(),
    },
    { onConflict: 'endpoint' }
  );
  if (error) throw error;
}

export async function deletePushSubscription(
  client: SupabaseClient,
  endpoint: string
): Promise<void> {
  const { error } = await client.from('push_subscriptions').delete().eq('endpoint', endpoint);
  if (error) throw error;
}

export async function triggerDropPushNotification(
  client: SupabaseClient,
  params: {
    memberId: MemberId;
    djName: string;
    trackTitle: string;
    artistName: string;
    taggedMemberIds: MemberId[];
    isOriginal: boolean;
    testSelf?: boolean;
    eventType?: 'new_drop' | 'track_fixed';
    customTitle?: string;
    customBody?: string;
  }
): Promise<{ sent: number }> {
  try {
    const { data, error } = await client.functions.invoke('send-push', {
      body: params,
    });
    if (error) return { sent: 0 };
    return { sent: typeof data?.sent === 'number' ? data.sent : 0 };
  } catch {
    return { sent: 0 };
  }
}

export async function fetchMembersForPin(client: SupabaseClient): Promise<FamilyMember[]> {
  const { data, error } = await client
    .from('members')
    .select('*')
    .order('sort_order', { ascending: true });

  if (error || !data) return [];
  return (data as DbMemberRow[]).map(mapDbMemberToFamilyMember);
}

export async function addFamilyMemberInSupabase(
  client: SupabaseClient,
  rawName: string,
  existingMembers: readonly FamilyMember[]
): Promise<FamilyMember> {
  const cleanName = rawName.trim().slice(0, 28);
  if (!cleanName) throw new Error('Enter a name first.');

  const baseSlug =
    cleanName
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '_')
      .replace(/^_+|_+$/g, '') || 'member';

  const existingIds = new Set(existingMembers.map((m) => m.id));
  let slug = baseSlug;
  let suffix = 2;
  while (existingIds.has(slug)) {
    slug = `${baseSlug}_${suffix++}`;
  }

  const maxSort = existingMembers.reduce((max, m) => Math.max(max, m.sortOrder || 0), 0);

  const { data, error } = await client
    .from('members')
    .insert({
      id: slug,
      name: cleanName,
      sort_order: maxSort + 1,
      notify_mode: 'all',
    })
    .select('*')
    .single();

  if (error) throw error;
  return mapDbMemberToFamilyMember(data as DbMemberRow);
}

export async function fetchStationRequest(client: SupabaseClient): Promise<StationRequest | null> {
  const { data, error } = await client
    .from('station_settings')
    .select('*')
    .eq('id', 1)
    .maybeSingle();

  if (error) throw error;
  return mapDbStationSettings(data as DbStationSettingsRow | null);
}

export async function updateStationRequestInSupabase(
  client: SupabaseClient,
  requestPrompt: string | null
): Promise<StationRequest | null> {
  const updatedAt = new Date().toISOString();
  const { data, error } = await client
    .from('station_settings')
    .update({
      request_prompt: requestPrompt,
      updated_at: updatedAt,
    })
    .eq('id', 1)
    .select('*')
    .single();

  if (error) throw error;
  return mapDbStationSettings(data as DbStationSettingsRow);
}

export async function updateMemberPreferences(
  client: SupabaseClient,
  memberId: MemberId,
  patch: {
    music_app?: MusicAppId;
    heard_drop_ids?: string[];
    excluded_drop_ids?: string[];
    notify_mode?: NotifyMode;
    personal_pin?: string | null;
  }
): Promise<void> {
  const { error } = await client.from('members').update(patch).eq('id', memberId);
  if (error) throw error;
}

async function fetchSingleDropWithRelations(
  client: SupabaseClient,
  dropId: string
): Promise<RadioDrop> {
  const res = await client
    .from('drops')
    .select('*, replies(*), vault_votes(*)')
    .eq('id', dropId)
    .single();

  if (!res.error && res.data) {
    return mapDbDropToRadioDrop(res.data as DbDropRow);
  }

  const fallback = await client
    .from('drops')
    .select('*, replies(*)')
    .eq('id', dropId)
    .single();
  if (fallback.error) throw fallback.error;
  return mapDbDropToRadioDrop(fallback.data as DbDropRow);
}

export async function fetchActiveAndVaultedDrops(client: SupabaseClient): Promise<RadioDrop[]> {
  const nowIso = new Date().toISOString();
  const res = await client
    .from('drops')
    .select('*, replies(*), vault_votes(*)')
    .or(`is_vaulted.eq.true,expires_at.gt.${nowIso}`)
    .order('created_at', { ascending: false });

  if (!res.error) {
    return ((res.data ?? []) as DbDropRow[]).map((row) => mapDbDropToRadioDrop(row));
  }

  // Graceful fallback if vault_votes table hasn't been created yet
  const fallback = await client
    .from('drops')
    .select('*, replies(*)')
    .or(`is_vaulted.eq.true,expires_at.gt.${nowIso}`)
    .order('created_at', { ascending: false });

  if (fallback.error) throw fallback.error;
  return ((fallback.data ?? []) as DbDropRow[]).map((row) => mapDbDropToRadioDrop(row));
}

export interface CreateDropPayload {
  memberId: MemberId;
  title: string;
  artist: string;
  genre: RadioDrop['genre'];
  note: string;
  isOriginal: boolean;
  originalTag?: OriginalTakeTag;
  taggedMemberIds: MemberId[];
  coverArtUrl?: string;
  previewUrl?: string;
  sourceUrl?: string;
  amazonUrl?: string;
  appleUrl?: string;
  spotifyUrl?: string;
  youtubeVideoId?: string;
  introBlob?: Blob | null;
  introMimeType?: string;
  introDurationSec?: number;
}

export async function uploadAudioBlob(
  client: SupabaseClient,
  folder: 'drops' | 'replies',
  memberId: MemberId,
  blob: Blob,
  mimeType: string
): Promise<{ path: string; publicUrl: string }> {
  const contentType = mimeType || blob.type || 'audio/webm';
  const path = buildAudioStoragePath(folder, memberId, contentType);

  const { error: uploadError } = await client.storage.from(AUDIO_BUCKET).upload(path, blob, {
    contentType,
    upsert: false,
  });

  if (uploadError) throw uploadError;

  const { data: urlData } = client.storage.from(AUDIO_BUCKET).getPublicUrl(path);
  return { path, publicUrl: urlData.publicUrl };
}

export async function createDropInSupabase(
  client: SupabaseClient,
  payload: CreateDropPayload
): Promise<RadioDrop> {
  let introAudioPath: string | null = null;
  let introAudioUrl: string | null = null;

  if (payload.introBlob && payload.introBlob.size > 0) {
    const uploaded = await uploadAudioBlob(
      client,
      'drops',
      payload.memberId,
      payload.introBlob,
      payload.introMimeType || payload.introBlob.type || 'audio/webm'
    );
    introAudioPath = uploaded.path;
    introAudioUrl = uploaded.publicUrl;
  }

  const expiresAt = new Date(Date.now() + DROP_TTL_DAYS * 24 * 60 * 60 * 1000).toISOString();

  const insertPayload = {
    member_id: payload.memberId,
    mode: payload.isOriginal ? 'original' : 'song',
    original_tag: payload.isOriginal ? payload.originalTag ?? null : null,
    track_title: payload.title,
    artist_name: payload.artist,
    artwork_url: payload.coverArtUrl ?? null,
    preview_url: payload.isOriginal ? null : payload.previewUrl ?? null,
    source_url: payload.sourceUrl ?? null,
    apple_url: payload.appleUrl ?? null,
    spotify_url: payload.spotifyUrl ?? null,
    amazon_url: payload.amazonUrl ?? null,
    youtube_video_id: payload.youtubeVideoId ?? null,
    intro_audio_path: introAudioPath,
    intro_audio_url: introAudioUrl,
    intro_text: payload.note || null,
    tagged_members: payload.taggedMemberIds,
    is_vaulted: false,
    expires_at: expiresAt,
  };

  const { data, error } = await client
    .from('drops')
    .insert(insertPayload)
    .select('*, replies(*)')
    .single();

  if (error) {
    if (introAudioPath) {
      await client.storage.from(AUDIO_BUCKET).remove([introAudioPath]).catch(() => {});
    }
    throw error;
  }

  return mapDbDropToRadioDrop(data as DbDropRow);
}

export interface UpdateDropTrackPayload {
  title: string;
  artist: string;
  coverArtUrl?: string | null;
  previewUrl?: string | null;
  sourceUrl?: string | null;
  appleUrl?: string | null;
  spotifyUrl?: string | null;
  amazonUrl?: string | null;
  youtubeVideoId?: string | null;
}

export async function updateDropTrackInSupabase(
  client: SupabaseClient,
  dropId: string,
  payload: UpdateDropTrackPayload
): Promise<RadioDrop> {
  const { data, error } = await client
    .from('drops')
    .update({
      track_title: payload.title.trim(),
      artist_name: payload.artist.trim(),
      artwork_url: payload.coverArtUrl?.trim() || null,
      preview_url: payload.previewUrl?.trim() || null,
      source_url: payload.sourceUrl?.trim() || null,
      apple_url: payload.appleUrl?.trim() || null,
      spotify_url: payload.spotifyUrl?.trim() || null,
      amazon_url: payload.amazonUrl?.trim() || null,
      youtube_video_id: payload.youtubeVideoId?.trim() || null,
    })
    .eq('id', dropId)
    .select('id');

  if (error) throw error;
  if (!data || data.length === 0) {
    throw new Error('No drop row updated - check Supabase RLS UPDATE policy on drops.');
  }
  return await fetchSingleDropWithRelations(client, dropId);
}

export async function setDropVaultStatus(
  client: SupabaseClient,
  dropId: string,
  isVaulted: boolean
): Promise<RadioDrop> {
  const patch: Record<string, unknown> = { is_vaulted: isVaulted };
  if (!isVaulted) {
    patch.expires_at = new Date(Date.now() + DROP_TTL_DAYS * 24 * 60 * 60 * 1000).toISOString();
  }

  const { error } = await client.from('drops').update(patch).eq('id', dropId);
  if (error) throw error;
  return fetchSingleDropWithRelations(client, dropId);
}

export async function toggleVaultVoteInSupabase(
  client: SupabaseClient,
  drop: RadioDrop,
  memberId: MemberId,
  majorityThreshold: number,
  currentVaultedCount: number
): Promise<{
  drop: RadioDrop;
  thresholdReached: boolean;
  newVaultState: boolean;
  vaultFull?: boolean;
}> {
  const voteType: 'vault' | 'unvault' = drop.inVault ? 'unvault' : 'vault';
  const existing = (drop.vaultVotes ?? []).find(
    (v) => v.memberId === memberId && v.voteType === voteType
  );

  if (existing) {
    const { error } = await client.from('vault_votes').delete().eq('id', existing.id);
    if (error) throw error;
    const refreshed = await fetchSingleDropWithRelations(client, drop.id);
    return { drop: refreshed, thresholdReached: false, newVaultState: refreshed.inVault };
  }

  if (voteType === 'vault' && currentVaultedCount >= MAX_VAULTED_DROPS) {
    return { drop, thresholdReached: false, newVaultState: false, vaultFull: true };
  }

  const { error: upsertErr } = await client.from('vault_votes').upsert(
    {
      drop_id: drop.id,
      member_id: memberId,
      vote_type: voteType,
    },
    { onConflict: 'drop_id,member_id,vote_type' }
  );
  if (upsertErr) throw upsertErr;

  const { count } = await client
    .from('vault_votes')
    .select('id', { count: 'exact', head: true })
    .eq('drop_id', drop.id)
    .eq('vote_type', voteType);

  if ((count ?? 0) >= majorityThreshold) {
    const targetVaultState = voteType === 'vault';
    await client.from('vault_votes').delete().eq('drop_id', drop.id);
    const updated = await setDropVaultStatus(client, drop.id, targetVaultState);
    return { drop: updated, thresholdReached: true, newVaultState: targetVaultState };
  }

  const refreshed = await fetchSingleDropWithRelations(client, drop.id);
  return { drop: refreshed, thresholdReached: false, newVaultState: refreshed.inVault };
}

export async function deleteDropInSupabase(
  client: SupabaseClient,
  drop: RadioDrop
): Promise<void> {
  const paths = collectDropStoragePaths(drop);
  if (paths.length > 0) {
    await client.storage.from(AUDIO_BUCKET).remove(paths).catch(() => {});
  }
  const { error: deleteError } = await client.from('drops').delete().eq('id', drop.id);
  if (deleteError) throw deleteError;
}

export async function toggleReactionReply(
  client: SupabaseClient,
  drop: RadioDrop,
  memberId: MemberId,
  reaction: ReactionLabel
): Promise<{ action: 'added'; reply: DropReply } | { action: 'removed'; replyId: string }> {
  const existing = drop.replies.find(
    (r) => r.memberId === memberId && r.reaction === reaction && !r.audioUrl
  );

  if (existing) {
    const { error } = await client.from('replies').delete().eq('id', existing.id);
    if (error) throw error;
    return { action: 'removed', replyId: existing.id };
  }

  const { data, error } = await client
    .from('replies')
    .insert({
      drop_id: drop.id,
      member_id: memberId,
      kind: 'reaction',
      emoji_label: reaction,
    })
    .select('*')
    .single();

  if (error) throw error;
  return { action: 'added', reply: mapDbReplyToDropReply(data as DbReplyRow) };
}

export async function createVoiceReplyInSupabase(
  client: SupabaseClient,
  params: {
    dropId: string;
    memberId: MemberId;
    blob: Blob;
    mimeType: string;
    durationSec: number;
  }
): Promise<DropReply> {
  const uploaded = await uploadAudioBlob(
    client,
    'replies',
    params.memberId,
    params.blob,
    params.mimeType
  );

  const { data, error } = await client
    .from('replies')
    .insert({
      drop_id: params.dropId,
      member_id: params.memberId,
      kind: 'voice',
      audio_path: uploaded.path,
      audio_url: uploaded.publicUrl,
    })
    .select('*')
    .single();

  if (error) {
    await client.storage.from(AUDIO_BUCKET).remove([uploaded.path]).catch(() => {});
    throw error;
  }

  return mapDbReplyToDropReply(data as DbReplyRow);
}