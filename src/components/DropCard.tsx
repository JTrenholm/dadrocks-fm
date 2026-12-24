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
    return () => cleanupReplyRecorder();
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
        `The Vault is full (${MAX_VAULTED_DROPS}/${MAX_VAULTED_DROPS}). Ask Dad to un-vault one first.`
      );
      return;
    }
    setVaultBusy(true);
    try {
      await onToggleVault(drop);
    } catch {
      setVaultNotice('Could not update Vault right now.');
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
      setVaultNotice('Could not delete drop right now.');
    }
  };

  const handleShareClick = async () => {
    const method = await onShareDrop(drop);
    if (method === 'clipboard') {
      setShareFeedback('Copied!');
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
        if (event.data && event.data.size > 0) replyChunksRef.current.push(event.data);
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
        if (left <= 0) stopVoiceReplyRecording();
      }, 250);
    } catch {
      cleanupReplyRecorder();
      setIsRecordingReply(false);
      setReplyError('Microphone access was blocked or unavailable.');
    }
  };

  return (
    <article
      className={`cassette-card flex flex-col justify-between overflow-hidden rounded-2xl transition-colors ${
        isPlayingThisDrop ? 'border-amber-400/60 ring-1 ring-amber-400/25' : ''
      }`}
    >
      {/* Subtle Sleeve Spine Header */}
      <div className="flex items-center justify-between gap-2 border-b border-[#EFE8DC]/8 bg-[#171411] px-4 py-2 font-mono text-[10.5px]">
        <div className="flex min-w-0 items-center gap-2 text-[#A99F91]">
          <span className="font-semibold text-[#EFE8DC]">DJ {dj?.name ?? 'Family'}</span>
          <span aria-hidden="true" className="opacity-45">·</span>
          <span className="shrink-0">{formatRelativeTime(drop.createdAt)}</span>
        </div>

        <div className="flex shrink-0 items-center gap-1.5">
          {drop.inVault ? (
            <span className="inline-flex items-center gap-1 rounded bg-amber-400/15 px-1.5 py-0.5 text-[10px] font-semibold text-amber-200">
              <Lock className="h-2.5 w-2.5" />
              Vault
            </span>
          ) : isLastCall ? (
            <span className="inline-flex items-center gap-1 rounded bg-amber-500/20 px-1.5 py-0.5 text-[10px] font-semibold text-amber-300">
              <Clock className="h-2.5 w-2.5" />
              {drop.daysLeft}d left
            </span>
          ) : isHeard ? (
            <span className="inline-flex items-center gap-1 text-[10px] text-[#8E8579]">
              <CheckCircle2 className="h-3 w-3 text-amber-400/70" />
              Heard
            </span>
          ) : (
            <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-amber-300">
              <span className="h-1.5 w-1.5 rounded-full bg-amber-400" />
              New
            </span>
          )}
        </div>
      </div>

      <div className="p-4 sm:p-5">
        <div className="flex items-start gap-4">
          {drop.isOriginal ? (
            <div
              aria-label={`Original take: ${drop.originalTag ?? 'Porch Take'}`}
              className="analog-groove-surface flex h-22 w-22 shrink-0 flex-col items-center justify-center rounded-xl border border-amber-400/30 bg-[#15120F] p-2 text-center"
            >
              <Mic className="h-6 w-6 text-amber-400" />
              <span className="mt-1.5 font-mono text-[9.5px] font-semibold text-amber-200">
                {drop.originalTag ?? 'Live Take'}
              </span>
            </div>
          ) : drop.coverArtUrl && !coverFailed ? (
            <div className="h-22 w-22 shrink-0 overflow-hidden rounded-xl border border-[#EFE8DC]/12 bg-[#141210]">
              <img
                src={drop.coverArtUrl}
                alt={`${drop.title} by ${drop.artist}`}
                referrerPolicy="no-referrer"
                onError={() => setCoverFailed(true)}
                className="h-full w-full object-cover"
              />
            </div>
          ) : (
            <div className="analog-groove-surface flex h-22 w-22 shrink-0 items-center justify-center rounded-xl border border-[#EFE8DC]/12 bg-[#171411] text-amber-400/75">
              <Disc3 className="h-8 w-8" />
            </div>
          )}

          <div className="min-w-0 flex-1">
            <h2 className="font-display text-lg font-semibold leading-snug text-[#EFE8DC]">
              {drop.title}
            </h2>
            <p className="mt-0.5 text-sm text-[#B8AFA1]">{drop.artist}</p>

            {pickedForNames && (
              <p className="mt-2 inline-block rounded-md border border-amber-400/30 bg-amber-500/10 px-2 py-0.5 text-[11px] font-medium text-amber-300">
                Picked for {pickedForNames}
              </p>
            )}
          </div>
        </div>

        {/* Clean Liner Note */}
        {drop.djIntroNote && (
          <p className="mt-3.5 border-l-2 border-amber-400/50 pl-3 text-sm italic leading-relaxed text-[#D8D0C3]">
            &ldquo;{drop.djIntroNote}&rdquo;
          </p>
        )}

        {/* Controls Footer */}
        <div className="mt-4 space-y-3 border-t border-[#EFE8DC]/8 pt-3.5">
          <div className="flex items-stretch gap-2">
            <button
              type="button"
              onClick={() => onPlayDrop(drop)}
              aria-label={
                isPlayingThisDrop
                  ? `Pause ${drop.title}`
                  : `Play ${drop.title} by ${drop.artist}`
              }
              className={`hw-btn flex min-h-[46px] min-w-[52px] shrink-0 items-center justify-center rounded-xl border ${
                isPlayingThisDrop
                  ? 'border-[#EFE8DC] bg-[#EFE8DC] text-[#141210]'
                  : 'border-[#EFE8DC]/14 bg-[#26221D] text-amber-400 hover:border-amber-400/45'
              }`}
            >
              {isPlayingThisDrop ? (
                <Pause className="h-4 w-4 fill-current" />
              ) : (
                <Play className="h-4 w-4 fill-current" />
              )}
            </button>

            <a
              href={universalSongUrl}
              target="_blank"
              rel="noopener noreferrer"
              onClick={onOpenExternalSong}
              className="hw-btn flex min-h-[46px] flex-1 items-center justify-center gap-2 rounded-xl border border-[#EFE8DC]/14 bg-[#171411] px-4 py-2 text-sm font-semibold text-[#EFE8DC] hover:border-amber-400/45 hover:text-amber-200"
            >
              <span className="truncate">Open in {musicApp.shortName}</span>
              <ExternalLink className="h-3.5 w-3.5 shrink-0 text-amber-400/80" />
            </a>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1.5">
              {!drop.inVault ? (
                <button
                  type="button"
                  disabled={vaultBusy}
                  onClick={() => void handleVaultClick()}
                  className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg border border-[#EFE8DC]/10 bg-[#171411] px-2.5 py-1 text-xs font-medium text-[#C2B9AB] hover:border-amber-400/35 hover:text-amber-200 disabled:opacity-50"
                >
                  {vaultBusy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Lock className="h-3.5 w-3.5 text-amber-400/80" />}
                  Lock in Vault
                </button>
              ) : isDad ? (
                <button
                  type="button"
                  disabled={vaultBusy}
                  onClick={() => void handleVaultClick()}
                  className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg border border-amber-400/30 bg-amber-500/10 px-2.5 py-1 text-xs font-medium text-amber-200 disabled:opacity-50"
                >
                  {vaultBusy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Unlock className="h-3.5 w-3.5" />}
                  Un-vault
                </button>
              ) : null}

              <button
                type="button"
                onClick={() => void handleShareClick()}
                className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg border border-[#EFE8DC]/10 bg-[#171411] px-2.5 py-1 text-xs font-medium text-[#C2B9AB] hover:border-amber-400/35 hover:text-amber-200"
              >
                {shareFeedback ? (
                  <>
                    <Check className="h-3.5 w-3.5 text-amber-400" />
                    <span className="text-amber-200">{shareFeedback}</span>
                  </>
                ) : (
                  <>
                    <Share2 className="h-3.5 w-3.5 text-[#968D80]" />
                    <span>Share</span>
                  </>
                )}
              </button>
            </div>

            {isOwnDrop && (
              confirmDelete ? (
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    disabled={deleteBusy}
                    onClick={() => void handleDeleteConfirm()}
                    className="inline-flex min-h-[34px] items-center gap-1 rounded-lg bg-red-600 px-3 py-1 text-xs font-semibold text-white"
                  >
                    {deleteBusy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : null}
                    Confirm
                  </button>
                  <button
                    type="button"
                    disabled={deleteBusy}
                    onClick={() => setConfirmDelete(false)}
                    className="min-h-[34px] px-2 text-xs font-medium text-[#A99F91]"
                  >
                    Cancel
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setConfirmDelete(true)}
                  aria-label={`Delete ${drop.title}`}
                  className="inline-flex min-h-[34px] items-center gap-1 rounded-lg px-2 py-1 text-xs font-medium text-[#8E8579] hover:bg-red-500/10 hover:text-red-300"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  Delete
                </button>
              )
            )}
          </div>

          {vaultNotice && (
            <p role="status" className="rounded-lg border border-amber-400/30 bg-amber-500/10 px-3 py-2 text-xs text-amber-200">
              {vaultNotice}
            </p>
          )}

          {/* Reactions + 15s Voice Reply */}
          <div className="space-y-2 border-t border-[#EFE8DC]/8 pt-3">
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
                    className={`inline-flex min-h-[34px] items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-medium transition-colors ${
                      reactedByMe
                        ? 'border-amber-400/60 bg-amber-500/18 text-amber-200'
                        : 'border-[#EFE8DC]/10 bg-[#171411] text-[#B8AFA1] hover:border-amber-400/35 hover:text-[#EFE8DC]'
                    }`}
                  >
                    <span>{reaction}</span>
                    {matching.length > 0 && (
                      <span className="font-mono text-[10.5px] tabular-nums text-amber-300">
                        {matching.length}
                      </span>
                    )}
                  </button>
                );
              })}

              {isRecordingReply ? (
                <button
                  type="button"
                  onClick={stopVoiceReplyRecording}
                  className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg bg-red-600 px-2.5 py-1 font-mono text-xs font-semibold tabular-nums text-white"
                >
                  <Square className="h-3 w-3 fill-current" />
                  <span>Stop {formatCountdown(replyRemainingSec)}</span>
                </button>
              ) : (
                <button
                  type="button"
                  disabled={replyUploading}
                  onClick={() => void startVoiceReplyRecording()}
                  className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg border border-red-500/35 bg-red-500/12 px-2.5 py-1 text-xs font-semibold text-red-200 hover:bg-red-500/20 disabled:opacity-50"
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

            {replyError && <p role="alert" className="text-xs text-amber-300">{replyError}</p>}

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
                      className={`inline-flex min-h-[34px] items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-medium ${
                        isPlayingReply
                          ? 'border-[#EFE8DC] bg-[#EFE8DC] text-[#141210]'
                          : 'border-[#EFE8DC]/12 bg-[#161310] text-[#DCD3C4] hover:border-amber-400/40'
                      }`}
                    >
                      {isPlayingReply ? (
                        <Pause className="h-3 w-3 fill-current" />
                      ) : (
                        <Play className="h-3 w-3 fill-current text-amber-400" />
                      )}
                      <span>{replyAuthor}</span>
                      {reply.durationSec ? (
                        <span className="font-mono text-[10px] opacity-75">{reply.durationSec}s</span>
                      ) : null}
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {inlineEmbed && (
            <div>
              <button
                type="button"
                aria-expanded={isEmbedOpen}
                onClick={() => setIsEmbedOpen((open) => !open)}
                className="flex min-h-[36px] w-full items-center justify-between rounded-lg px-2 py-1 text-xs font-medium text-[#A99F91] hover:bg-white/[0.04] hover:text-[#EFE8DC]"
              >
                <span>Play full song here</span>
                {isEmbedOpen ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
              </button>

              {isEmbedOpen && (
                <div className="mt-2 overflow-hidden rounded-xl border border-[#EFE8DC]/10 bg-[#12100E]">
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
      </div>
    </article>
  );
}