import { useEffect, useRef, useState } from 'react';
import {
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  Disc3,
  ExternalLink,
  Loader2,
  Lock,
  Mic,
  Pause,
  Play,
  Share2,
  Square,
  Trash2,
  Unlock,
} from 'lucide-react';
import { getMemberById } from '../data/roster';
import {
  MAX_VAULTED_DROPS,
  REACTION_OPTIONS,
  VOICE_REPLY_MAX_SECONDS,
  type DropReply,
  type FamilyMember,
  type MusicAppOption,
  type RadioDrop,
  type ReactionLabel,
} from '../types/radio';
import { buildUniversalSongLink, getInlineEmbed } from '../utils/links';
import { formatRelativeTime } from '../utils/queue';
import { detectSupportedRecorderMimeType, formatCountdown } from '../utils/recorder';

interface DropCardProps {
  drop: RadioDrop;
  members: readonly FamilyMember[];
  currentMember: FamilyMember;
  musicApp: MusicAppOption;
  vaultedCount: number;
  isPlayingThisDrop: boolean;
  activeReplyId: string | null;
  isHeard: boolean;
  onPlayDrop: (drop: RadioDrop) => void;
  onOpenExternalSong: () => void;
  onToggleVault: (drop: RadioDrop) => Promise<void>;
  onDeleteDrop: (drop: RadioDrop) => Promise<void>;
  onToggleReaction: (drop: RadioDrop, reaction: ReactionLabel) => Promise<void>;
  onSubmitVoiceReply: (
    drop: RadioDrop,
    blob: Blob,
    mimeType: string,
    durationSec: number
  ) => Promise<void>;
  onPlayVoiceReply: (reply: DropReply) => void;
  onShareDrop: (drop: RadioDrop) => Promise<'native' | 'clipboard' | 'cancelled'>;
}

function formatPickedForNames(
  members: readonly FamilyMember[],
  memberIds: RadioDrop['taggedMemberIds']
): string {
  const names = memberIds
    .map((id) => getMemberById(members, id)?.name)
    .filter((name): name is string => Boolean(name));

  if (names.length === 0) return '';
  if (names.length === 1) return names[0];
  if (names.length === 2) return `${names[0]} & ${names[1]}`;
  return `${names.slice(0, -1).join(', ')} & ${names[names.length - 1]}`;
}

export function DropCard({
  drop,
  members,
  currentMember,
  musicApp,
  vaultedCount,
  isPlayingThisDrop,
  activeReplyId,
  isHeard,
  onPlayDrop,
  onOpenExternalSong,
  onToggleVault,
  onDeleteDrop,
  onToggleReaction,
  onSubmitVoiceReply,
  onPlayVoiceReply,
  onShareDrop,
}: DropCardProps) {
  const [isEmbedOpen, setIsEmbedOpen] = useState(false);
  const [coverFailed, setCoverFailed] = useState(false);
  const [vaultBusy, setVaultBusy] = useState(false);
  const [vaultNotice, setVaultNotice] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleteBusy, setDeleteBusy] = useState(false);
  const [shareFeedback, setShareFeedback] = useState<string | null>(null);
  const [pendingReaction, setPendingReaction] = useState<ReactionLabel | null>(null);

  // Compact 15s voice reply recorder state
  const [isRecordingReply, setIsRecordingReply] = useState(false);
  const [replyRemainingSec, setReplyRemainingSec] = useState(VOICE_REPLY_MAX_SECONDS);
  const [replyUploading, setReplyUploading] = useState(false);
  const [replyError, setReplyError] = useState<string | null>(null);

  const replyRecorderRef = useRef<MediaRecorder | null>(null);
  const replyStreamRef = useRef<MediaStream | null>(null);
  const replyChunksRef = useRef<Blob[]>([]);
  const replyTimerRef = useRef<number | null>(null);
  const replyStartedAtRef = useRef<number>(0);

  const cleanupReplyRecorder = () => {
    if (replyTimerRef.current !== null) {
      window.clearInterval(replyTimerRef.current);
      replyTimerRef.current = null;
    }
    if (replyStreamRef.current) {
      replyStreamRef.current.getTracks().forEach((track) => track.stop());
      replyStreamRef.current = null;
    }
  };

  useEffect(() => {
    return () => {
      cleanupReplyRecorder();
    };
  }, []);

  const dj = getMemberById(members, drop.djMemberId);
  const universalSongUrl = buildUniversalSongLink(drop, musicApp.id);
  const inlineEmbed = getInlineEmbed(drop, musicApp.id);
  const pickedForNames = formatPickedForNames(members, drop.taggedMemberIds);
  const isLastCall = !drop.inVault && typeof drop.daysLeft === 'number' && drop.daysLeft <= 3;
  const isOwnDrop = drop.djMemberId === currentMember.id;
  const isDad = currentMember.id === 'dad';

  const voiceReplies = drop.replies.filter((reply) => Boolean(reply.audioUrl));

  const handleVaultClick = async () => {
    setVaultNotice(null);
    if (!drop.inVault && vaultedCount >= MAX_VAULTED_DROPS) {
      setVaultNotice(
        `The Vault is full (${MAX_VAULTED_DROPS}/${MAX_VAULTED_DROPS} tracks). Ask Dad to un-vault one first.`
      );
      return;
    }

    setVaultBusy(true);
    try {
      await onToggleVault(drop);
    } catch {
      setVaultNotice('Could not update Vault status right now. Try again.');
    } finally {
      setVaultBusy(false);
    }
  };

  const handleDeleteConfirm = async () => {
    setDeleteBusy(true);
    try {
      await onDeleteDrop(drop);
    } catch {
      setDeleteBusy(false);
      setConfirmDelete(false);
      setVaultNotice('Could not delete drop right now. Try again.');
    }
  };

  const handleShareClick = async () => {
    const method = await onShareDrop(drop);
    if (method === 'clipboard') {
      setShareFeedback('Link copied!');
      window.setTimeout(() => setShareFeedback(null), 2200);
    } else if (method === 'native') {
      setShareFeedback('Shared!');
      window.setTimeout(() => setShareFeedback(null), 2200);
    }
  };

  const handleReactionClick = async (reaction: ReactionLabel) => {
    if (pendingReaction) return;
    setPendingReaction(reaction);
    try {
      await onToggleReaction(drop, reaction);
    } finally {
      setPendingReaction(null);
    }
  };

  const stopVoiceReplyRecording = () => {
    cleanupReplyRecorder();
    const rec = replyRecorderRef.current;
    if (rec && rec.state !== 'inactive') {
      try {
        rec.stop();
      } catch {
        setIsRecordingReply(false);
      }
    } else {
      setIsRecordingReply(false);
    }
  };

  const startVoiceReplyRecording = async () => {
    setReplyError(null);

    if (
      typeof navigator === 'undefined' ||
      !navigator.mediaDevices ||
      typeof navigator.mediaDevices.getUserMedia !== 'function' ||
      typeof MediaRecorder === 'undefined'
    ) {
      setReplyError('Voice replies need microphone recording support in your browser.');
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      replyStreamRef.current = stream;

      const mimeType = detectSupportedRecorderMimeType();
      const recorder = mimeType
        ? new MediaRecorder(stream, { mimeType })
        : new MediaRecorder(stream);

      replyRecorderRef.current = recorder;
      replyChunksRef.current = [];
      replyStartedAtRef.current = Date.now();

      recorder.ondataavailable = (event: BlobEvent) => {
        if (event.data && event.data.size > 0) {
          replyChunksRef.current.push(event.data);
        }
      };

      recorder.onstop = async () => {
        cleanupReplyRecorder();
        setIsRecordingReply(false);
        const finalMime = mimeType || recorder.mimeType || 'audio/webm';
        const blob = new Blob(replyChunksRef.current, { type: finalMime });
        if (blob.size === 0) return;

        const durationSec = Math.min(
          VOICE_REPLY_MAX_SECONDS,
          Math.max(1, Math.round((Date.now() - replyStartedAtRef.current) / 1000))
        );

        setReplyUploading(true);
        try {
          await onSubmitVoiceReply(drop, blob, finalMime, durationSec);
        } catch {
          setReplyError('Could not upload voice reply. Please try again.');
        } finally {
          setReplyUploading(false);
        }
      };

      recorder.start(250);
      setIsRecordingReply(true);
      setReplyRemainingSec(VOICE_REPLY_MAX_SECONDS);

      replyTimerRef.current = window.setInterval(() => {
        const elapsed = Math.floor((Date.now() - replyStartedAtRef.current) / 1000);
        const left = Math.max(0, VOICE_REPLY_MAX_SECONDS - elapsed);
        setReplyRemainingSec(left);
        if (left <= 0) {
          stopVoiceReplyRecording();
        }
      }, 250);
    } catch {
      cleanupReplyRecorder();
      setIsRecordingReply(false);
      setReplyError('Microphone access was blocked or unavailable.');
    }
  };

  return (
    <article
      className={`cassette-card flex flex-col justify-between rounded-2xl p-4 sm:p-5 transition-colors ${
        isPlayingThisDrop ? 'border-amber-400/55 bg-[#1E1D1B]' : ''
      }`}
    >
      <div>
        {/* Top Row: Album Sleeve / Original Take Emblem + Track Info */}
        <div className="flex items-start gap-4">
          {/* Album Art or Original Take Vinyl/Mic Emblem */}
          {drop.isOriginal ? (
            <div
              aria-label={`Original take emblem: ${drop.originalTag ?? 'Vocals / Guitar'}`}
              className="analog-groove-surface relative flex h-24 w-24 shrink-0 flex-col items-center justify-center overflow-hidden rounded-xl border border-amber-500/35 bg-gradient-to-br from-[#272017] via-[#191614] to-[#121113] p-2 text-center shadow-inner"
            >
              <div className="flex h-10 w-10 items-center justify-center rounded-full border border-amber-400/45 bg-amber-500/15 text-amber-300">
                <Mic className="h-5 w-5" />
              </div>
              <span className="mt-2 whitespace-nowrap rounded-md bg-amber-500/20 px-1.5 py-0.5 font-mono text-[9.5px] font-semibold tracking-tight text-amber-200">
                {drop.originalTag ?? 'Vocals / Guitar'}
              </span>
            </div>
          ) : drop.coverArtUrl && !coverFailed ? (
            <div className="relative h-24 w-24 shrink-0 overflow-hidden rounded-xl border border-[#F5F3EE]/12 bg-[#16161A]">
              <img
                src={drop.coverArtUrl}
                alt={`${drop.title} by ${drop.artist} album artwork`}
                referrerPolicy="no-referrer"
                onError={() => setCoverFailed(true)}
                className="h-full w-full scale-[1.06] object-cover"
              />
            </div>
          ) : (
            <div className="analog-groove-surface flex h-24 w-24 shrink-0 items-center justify-center rounded-xl border border-[#F5F3EE]/12 bg-[#1B1B20] text-amber-400/75">
              <Disc3 className="h-9 w-9" />
            </div>
          )}

          {/* Track Meta Column */}
          <div className="min-w-0 flex-1">
            {(drop.inVault || isLastCall) && (
              <div className="mb-1.5 flex flex-wrap items-center gap-1.5">
                {drop.inVault ? (
                  <span className="inline-flex items-center gap-1 rounded-full border border-amber-300/40 bg-amber-400/15 px-2.5 py-0.5 text-[11px] font-semibold text-amber-200">
                    <Lock className="h-3 w-3" />
                    In The Vault
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 rounded-full border border-amber-500/45 bg-amber-500/15 px-2.5 py-0.5 text-[11px] font-semibold tabular-nums text-amber-300">
                    <Clock className="h-3 w-3" />
                    Last Call ({drop.daysLeft} {drop.daysLeft === 1 ? 'day' : 'days'} left)
                  </span>
                )}
              </div>
            )}

            <h2 className="text-lg font-semibold leading-snug text-[#F5F3EE]">
              {drop.title}
            </h2>
            <p className="mt-0.5 text-sm font-medium text-[#C2BCB0]">{drop.artist}</p>

            {/* Unboxed Metadata: DJ + Relative Time + Genre + Heard */}
            <div className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-[#948E84]">
              <span>DJ {dj?.name ?? 'Family'}</span>
              <span aria-hidden="true">·</span>
              <span>{formatRelativeTime(drop.createdAt)}</span>
              <span aria-hidden="true">·</span>
              <span>{drop.genre}</span>
              {isHeard && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="inline-flex items-center gap-1 text-[#A8A297]">
                    <CheckCircle2 className="h-3 w-3 text-amber-400/80" />
                    Heard
                  </span>
                </>
              )}
            </div>
          </div>
        </div>

        {/* DJ Intro Quote */}
        {drop.djIntroNote && (
          <p className="mt-3.5 rounded-xl bg-[#131316] px-3.5 py-2.5 text-sm leading-relaxed text-[#CFC8BC]">
            &ldquo;{drop.djIntroNote}&rdquo;
          </p>
        )}

        {/* Amber Picked For Pills */}
        {pickedForNames && (
          <div className="mt-3 flex flex-wrap items-center gap-1.5">
            <span className="inline-flex items-center rounded-full border border-amber-500/35 bg-amber-500/12 px-2.5 py-1 text-xs font-medium text-amber-300">
              Picked for {pickedForNames}
            </span>
          </div>
        )}
      </div>

      {/* Controls Footer */}
      <div className="mt-4 space-y-3 border-t border-[#F5F3EE]/8 pt-4">
        <div className="flex items-stretch gap-2.5">
          {/* Play / Pause Button */}
          <button
            type="button"
            onClick={() => onPlayDrop(drop)}
            aria-label={
              isPlayingThisDrop
                ? `Pause ${drop.title}`
                : `Play ${drop.title} by ${drop.artist}`
            }
            className={`flex min-h-[48px] min-w-[52px] shrink-0 items-center justify-center rounded-xl border transition-all duration-150 active:scale-[0.97] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-400 ${
              isPlayingThisDrop
                ? 'border-amber-400 bg-amber-500 text-[#111113]'
                : 'border-[#F5F3EE]/12 bg-[#23232A] text-amber-400 hover:border-amber-500/45 hover:bg-[#2B2B33]'
            }`}
          >
            {isPlayingThisDrop ? (
              <Pause className="h-5 w-5 fill-current" />
            ) : (
              <Play className="h-5 w-5 fill-current" />
            )}
          </button>

          {/* ONE Primary Universal Music App Link */}
          <a
            href={universalSongUrl}
            target="_blank"
            rel="noopener noreferrer"
            onClick={onOpenExternalSong}
            className="flex min-h-[48px] flex-1 items-center justify-center gap-2 rounded-xl bg-amber-500/15 px-4 py-2.5 text-center text-sm font-semibold text-amber-200 border border-amber-500/35 transition-colors hover:bg-amber-500/25 hover:text-amber-100 active:scale-[0.99] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-400"
          >
            <span className="truncate">Open Full Song in {musicApp.shortName}</span>
            <ExternalLink className="h-4 w-4 shrink-0" />
          </a>
        </div>

        {/* Vault, Share, and Self-Delete Utility Row */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5">
            {/* Anyone can Lock in Vault; ONLY Dad sees Un-vault */}
            {!drop.inVault ? (
              <button
                type="button"
                disabled={vaultBusy}
                onClick={() => void handleVaultClick()}
                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-[#F5F3EE]/10 bg-[#1B1B20] px-3 py-1.5 text-xs font-medium text-[#C8C2B7] transition-colors hover:border-amber-500/40 hover:text-amber-200 disabled:opacity-50"
              >
                {vaultBusy ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Lock className="h-3.5 w-3.5 text-amber-400/80" />
                )}
                Lock in Vault
              </button>
            ) : isDad ? (
              <button
                type="button"
                disabled={vaultBusy}
                onClick={() => void handleVaultClick()}
                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-amber-500/30 bg-amber-500/10 px-3 py-1.5 text-xs font-medium text-amber-200 transition-colors hover:bg-amber-500/20 disabled:opacity-50"
              >
                {vaultBusy ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Unlock className="h-3.5 w-3.5" />
                )}
                Un-vault
              </button>
            ) : null}

            {/* Share to Family Chat */}
            <button
              type="button"
              onClick={() => void handleShareClick()}
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-[#F5F3EE]/10 bg-[#1B1B20] px-3 py-1.5 text-xs font-medium text-[#C8C2B7] transition-colors hover:border-amber-500/40 hover:text-amber-200"
            >
              {shareFeedback ? (
                <>
                  <Check className="h-3.5 w-3.5 text-amber-400" />
                  <span className="text-amber-200">{shareFeedback}</span>
                </>
              ) : (
                <>
                  <Share2 className="h-3.5 w-3.5 text-[#A39E93]" />
                  <span>Share</span>
                </>
              )}
            </button>
          </div>

          {/* Self-Delete (strictly shown only when drop.member_id === currentMember.id) */}
          {isOwnDrop && (
            confirmDelete ? (
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  disabled={deleteBusy}
                  onClick={() => void handleDeleteConfirm()}
                  className="inline-flex min-h-[38px] items-center gap-1 rounded-xl bg-red-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-red-500 disabled:opacity-50"
                >
                  {deleteBusy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : null}
                  Confirm Delete
                </button>
                <button
                  type="button"
                  disabled={deleteBusy}
                  onClick={() => setConfirmDelete(false)}
                  className="min-h-[38px] rounded-xl px-2.5 py-1.5 text-xs font-medium text-[#A39E93] hover:text-[#F5F3EE]"
                >
                  Cancel
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setConfirmDelete(true)}
                aria-label={`Delete ${drop.title}`}
                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl px-2.5 py-1.5 text-xs font-medium text-[#948E84] transition-colors hover:bg-red-500/10 hover:text-red-300"
              >
                <Trash2 className="h-3.5 w-3.5" />
                Delete
              </button>
            )
          )}
        </div>

        {vaultNotice && (
          <p
            role="status"
            className="rounded-xl border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs text-amber-200"
          >
            {vaultNotice}
          </p>
        )}

        {/* 3 One-Tap Reaction Pills + Compact 15s Voice Reply Mic */}
        <div className="space-y-2.5 border-t border-[#F5F3EE]/6 pt-3">
          <div className="flex flex-wrap items-center gap-1.5">
            {REACTION_OPTIONS.map((reaction) => {
              const matching = drop.replies.filter(
                (r) => r.reaction === reaction && !r.audioUrl
              );
              const reactedByMe = matching.some((r) => r.memberId === currentMember.id);
              return (
                <button
                  key={reaction}
                  type="button"
                  aria-pressed={reactedByMe}
                  disabled={pendingReaction === reaction}
                  onClick={() => void handleReactionClick(reaction)}
                  className={`inline-flex min-h-[38px] items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-medium transition-colors ${
                    reactedByMe
                      ? 'border-amber-400/70 bg-amber-500/20 text-amber-200'
                      : 'border-[#F5F3EE]/10 bg-[#16161A] text-[#B8B2A6] hover:border-amber-500/35 hover:text-[#F5F3EE]'
                  }`}
                >
                  <span>{reaction}</span>
                  {matching.length > 0 && (
                    <span className="font-mono text-[11px] tabular-nums text-amber-300">
                      {matching.length}
                    </span>
                  )}
                </button>
              );
            })}

            {/* Compact 15s Voice Reply Mic Button */}
            {isRecordingReply ? (
              <button
                type="button"
                onClick={stopVoiceReplyRecording}
                aria-label="Stop 15-second voice reply recording"
                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-full bg-red-600 px-3 py-1.5 font-mono text-xs font-semibold tabular-nums text-white shadow-[0_0_16px_rgba(239,68,68,0.5)]"
              >
                <Square className="h-3 w-3 fill-current" />
                <span>Stop {formatCountdown(replyRemainingSec)}</span>
              </button>
            ) : (
              <button
                type="button"
                disabled={replyUploading}
                onClick={() => void startVoiceReplyRecording()}
                aria-label={`Record 15-second voice reply for ${drop.title}`}
                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-full border border-red-500/35 bg-red-500/12 px-3 py-1.5 text-xs font-semibold text-red-200 transition-colors hover:bg-red-500/22 disabled:opacity-50"
              >
                {replyUploading ? (
                  <>
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    <span>Saving…</span>
                  </>
                ) : (
                  <>
                    <Mic className="h-3.5 w-3.5" />
                    <span>15s Reply</span>
                  </>
                )}
              </button>
            )}
          </div>

          {replyError && (
            <p role="alert" className="text-xs text-amber-300">
              {replyError}
            </p>
          )}

          {/* Recorded Voice Replies List */}
          {voiceReplies.length > 0 && (
            <div className="flex flex-wrap gap-1.5">
              {voiceReplies.map((reply) => {
                const replyAuthor = getMemberById(members, reply.memberId)?.name ?? 'Family';
                const isPlayingReply = activeReplyId === reply.id;
                return (
                  <button
                    key={reply.id}
                    type="button"
                    onClick={() => onPlayVoiceReply(reply)}
                    aria-label={
                      isPlayingReply
                        ? `Pause voice reply from ${replyAuthor}`
                        : `Play voice reply from ${replyAuthor}`
                    }
                    className={`inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-medium transition-colors ${
                      isPlayingReply
                        ? 'border-amber-400 bg-amber-500 text-[#111113]'
                        : 'border-[#F5F3EE]/10 bg-[#141418] text-[#D5CFC4] hover:border-amber-500/40'
                    }`}
                  >
                    {isPlayingReply ? (
                      <Pause className="h-3.5 w-3.5 fill-current" />
                    ) : (
                      <Play className="h-3.5 w-3.5 fill-current text-amber-400" />
                    )}
                    <span>{replyAuthor}</span>
                    {reply.durationSec ? (
                      <span className="font-mono text-[10px] tabular-nums opacity-75">
                        {reply.durationSec}s
                      </span>
                    ) : null}
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Quiet Collapsible "Play full song here" Toggle */}
        {inlineEmbed && (
          <div>
            <button
              type="button"
              aria-expanded={isEmbedOpen}
              onClick={() => setIsEmbedOpen((open) => !open)}
              className="flex min-h-[40px] w-full items-center justify-between rounded-xl px-2.5 py-2 text-xs font-medium text-[#9E988E] transition-colors hover:bg-white/[0.04] hover:text-[#E5DFD3]"
            >
              <span>Play full song here</span>
              {isEmbedOpen ? (
                <ChevronUp className="h-4 w-4" />
              ) : (
                <ChevronDown className="h-4 w-4" />
              )}
            </button>

            {isEmbedOpen && (
              <div className="mt-2 overflow-hidden rounded-xl border border-[#F5F3EE]/10 bg-[#141418]">
                {inlineEmbed.kind === 'apple' ? (
                  <iframe
                    src={inlineEmbed.src}
                    title={inlineEmbed.title}
                    height="175"
                    allow="autoplay *; encrypted-media *;"
                    sandbox="allow-forms allow-popups allow-same-origin allow-scripts allow-storage-access-by-user-activation allow-top-navigation-by-user-activation"
                    className="w-full border-0 bg-transparent"
                  />
                ) : (
                  <div className="aspect-video w-full">
                    <iframe
                      src={inlineEmbed.src}
                      title={inlineEmbed.title}
                      allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                      allowFullScreen
                      className="h-full w-full border-0"
                    />
                  </div>
                )}
              </div>
            )}
          </div>
        )}
      </div>
    </article>
  );
}
