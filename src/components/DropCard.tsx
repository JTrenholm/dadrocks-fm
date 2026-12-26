import { useEffect, useRef, useState } from 'react';
import { Wrench, Ban,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  Disc3,
  Download,
  ExternalLink,
  Headphones,
  Loader2,
  Lock,
  Mic,
  Pause,
  Play,
  Plus,
  Share2,
  Square,
  Trash2,
  Unlock,
  X,
} from 'lucide-react';
import { getMemberById } from '../data/roster';
import {
  MAX_CUSTOM_REACTION_LENGTH,
  MAX_VAULTED_DROPS,
  REACTION_OPTIONS,
  VOICE_REPLY_MAX_SECONDS,
  type DropReply,
  type FamilyMember,
  type MusicAppOption,
  type RadioDrop,
  type ReactionLabel,
} from '../types/radio';
import { downloadAudioFile } from '../utils/downloadAudio';
import { buildUniversalSongLink, getExternalSongLabel, getInlineEmbed } from '../utils/links';
import { formatRelativeTime } from '../utils/queue';
import { detectSupportedRecorderMimeType, formatCountdown } from '../utils/recorder';

interface DropCardProps {
  drop: RadioDrop;
  members: readonly FamilyMember[];
  currentMember: FamilyMember;
  musicApp: MusicAppOption;
  vaultedCount: number;
  majorityThreshold: number;
  isPlayingThisDrop: boolean;
  activeReplyId: string | null;
  isHeard: boolean;
  onPlayDrop: (drop: RadioDrop) => void;
  isDev?: boolean;
  isExcludedFromQueue?: boolean;
  onToggleExcludeFromQueue?: (dropId: string) => void;
  onEditDrop?: (drop: RadioDrop) => void;
  onOpenExternalSong: () => void;
  onVoteVault: (
    drop: RadioDrop
  ) => Promise<{ thresholdReached?: boolean; newVaultState?: boolean; vaultFull?: boolean } | void>;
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
  onCollapseRow?: () => void;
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
  majorityThreshold,
  isPlayingThisDrop,
  activeReplyId,
  isHeard,
  onPlayDrop,
  isDev = false,
  isExcludedFromQueue = false,
  onToggleExcludeFromQueue,
  onEditDrop,
  onOpenExternalSong,
  onVoteVault,
  onDeleteDrop,
  onToggleReaction,
  onSubmitVoiceReply,
  onPlayVoiceReply,
  onShareDrop,
  onCollapseRow,
}: DropCardProps) {
  const [isEmbedOpen, setIsEmbedOpen] = useState(false);
  const [coverFailed, setCoverFailed] = useState(false);
  const [vaultBusy, setVaultBusy] = useState(false);
  const [vaultNotice, setVaultNotice] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleteBusy, setDeleteBusy] = useState(false);
  const [shareFeedback, setShareFeedback] = useState<string | null>(null);
  const [pendingReaction, setPendingReaction] = useState<ReactionLabel | null>(null);
  const [isAddingCustom, setIsAddingCustom] = useState(false);
  const [customDraft, setCustomDraft] = useState('');

  const [isRecordingReply, setIsRecordingReply] = useState(false);
  const [replyRemainingSec, setReplyRemainingSec] = useState(VOICE_REPLY_MAX_SECONDS);
  const [replyUploading, setReplyUploading] = useState(false);
  const [replyError, setReplyError] = useState<string | null>(null);
  const [savingIntroAudio, setSavingIntroAudio] = useState(false);
  const [savingReplyId, setSavingReplyId] = useState<string | null>(null);
  const [showHeardBy, setShowHeardBy] = useState(false);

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
  const externalSongLabel = getExternalSongLabel(drop, musicApp.shortName);
  const universalSongUrl = buildUniversalSongLink(drop, musicApp.id);
  const inlineEmbed = getInlineEmbed(drop, musicApp.id);
  const pickedForNames = formatPickedForNames(members, drop.taggedMemberIds);
  const isLastCall = !drop.inVault && typeof drop.daysLeft === 'number' && drop.daysLeft <= 3;
  const isOwnDrop = drop.djMemberId === currentMember.id;
  const voiceReplies = drop.replies.filter((reply) => Boolean(reply.audioUrl));
  const heardByMembers = members.filter(
    (m) => m.id !== drop.djMemberId && (m.heardDropIds ?? []).includes(drop.id)
  );

  const targetVoteType: 'vault' | 'unvault' = drop.inVault ? 'unvault' : 'vault';
  const relevantVotes = (drop.vaultVotes ?? []).filter((v) => v.voteType === targetVoteType);
  const hasVoted = relevantVotes.some((v) => v.memberId === currentMember.id);

  const customReactions = Array.from(
    new Set(
      drop.replies
        .filter((r) => Boolean(r.reaction) && !r.audioUrl && !REACTION_OPTIONS.includes(r.reaction!))
        .map((r) => r.reaction as string)
    )
  );
  const allReactions = [...REACTION_OPTIONS, ...customReactions];

  const handleVaultVoteClick = async () => {
    setVaultNotice(null);
    if (!drop.inVault && !hasVoted && vaultedCount >= MAX_VAULTED_DROPS) {
      setVaultNotice(
        `The Vault is full (${MAX_VAULTED_DROPS}/${MAX_VAULTED_DROPS}). Vote to un-vault another track first.`
      );
      return;
    }
    setVaultBusy(true);
    try {
      const res = await onVoteVault(drop);
      if (res?.vaultFull) {
        setVaultNotice(`The Vault is full (${MAX_VAULTED_DROPS}/${MAX_VAULTED_DROPS}).`);
      } else if (res?.thresholdReached) {
        setVaultNotice(
          res.newVaultState
            ? `Majority reached (${majorityThreshold}/${members.length}) — locked in The Vault!`
            : `Majority reached (${majorityThreshold}/${members.length}) — returned to On Air.`
        );
      }
    } catch {
      setVaultNotice('Could not record your vote right now.');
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

  const handleDownloadIntroAudio = async () => {
    if (!drop.voiceIntroUrl || savingIntroAudio) return;
    setVaultNotice(null);
    setSavingIntroAudio(true);
    try {
      await downloadAudioFile({
        url: drop.voiceIntroUrl,
        djName: dj?.name ?? 'Family',
        title: drop.title,
        mimeType: drop.voiceIntroMimeType,
      });
    } catch {
      setVaultNotice('Could not download audio right now.');
    } finally {
      setSavingIntroAudio(false);
    }
  };

  const handleDownloadReplyAudio = async (reply: DropReply, replyAuthor: string) => {
    if (!reply.audioUrl || savingReplyId) return;
    setReplyError(null);
    setSavingReplyId(reply.id);
    try {
      await downloadAudioFile({
        url: reply.audioUrl,
        djName: replyAuthor,
        title: drop.title,
        suffix: 'reply',
      });
    } catch {
      setReplyError('Could not download voice reply right now.');
    } finally {
      setSavingReplyId(null);
    }
  };

  const handleReactionClick = async (reaction: ReactionLabel) => {
    const clean = reaction.trim();
    if (!clean || pendingReaction) return;
    setPendingReaction(clean);
    try {
      await onToggleReaction(drop, clean);
    } finally {
      setPendingReaction(null);
    }
  };

  const handleCustomSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = customDraft.trim().slice(0, MAX_CUSTOM_REACTION_LENGTH);
    if (!clean) return;
    setCustomDraft('');
    setIsAddingCustom(false);
    await handleReactionClick(clean);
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
        isPlayingThisDrop ? 'border-[var(--accent-border)] ring-1 ring-[var(--accent-border)]' : ''
      }`}
    >
      <div className="flex items-center justify-between gap-2 border-b border-[var(--border-subtle)] bg-[var(--surface-inset)] px-4 py-2 font-mono text-[10.5px]">
        <div className="flex min-w-0 items-center gap-2 text-[var(--text-secondary)]">
          <span className="font-semibold text-[var(--text-primary)]">DJ {dj?.name ?? 'Family'}</span>
          <span aria-hidden="true" className="opacity-45">·</span>
          <span className="shrink-0">{formatRelativeTime(drop.createdAt)}</span>
        </div>

        <div className="flex shrink-0 items-center gap-2">
          {drop.inVault ? (
            <span className="inline-flex items-center gap-1 rounded bg-[var(--accent-soft)] px-1.5 py-0.5 text-[10px] font-semibold text-[var(--accent-text)]">
              <Lock className="h-2.5 w-2.5" />
              Vault
            </span>
          ) : isLastCall ? (
            <span className="inline-flex items-center gap-1 rounded bg-[var(--accent-soft)] px-1.5 py-0.5 text-[10px] font-semibold text-[var(--accent-text)]">
              <Clock className="h-2.5 w-2.5" />
              {drop.daysLeft}d left
            </span>
          ) : isHeard ? (
            <span className="inline-flex items-center gap-1 text-[10px] text-[var(--text-muted)]">
              <CheckCircle2 className="h-3 w-3 text-[var(--accent-text)]" />
              Heard
            </span>
          ) : (
            <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-[var(--accent-text)]">
              <span className="h-1.5 w-1.5 rounded-full" style={{ backgroundColor: 'var(--accent)' }} />
              New
            </span>
          )}

          {onCollapseRow && (
            <button
              type="button"
              onClick={onCollapseRow}
              aria-label="Collapse to compact row"
              className="flex h-6 w-6 items-center justify-center rounded text-[var(--text-muted)] hover:bg-[var(--surface-elevated)] hover:text-[var(--text-primary)]"
            >
              <ChevronUp className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
      </div>

      <div className="p-4 sm:p-5">
        <div className="flex items-start gap-4">
          {drop.isOriginal ? (
            drop.coverArtUrl && !coverFailed ? (
              <div
                aria-label={`Original take: ${drop.originalTag ?? 'Porch Take'}`}
                className="relative h-22 w-22 shrink-0 overflow-hidden rounded-xl border border-[var(--accent-border)] bg-[var(--surface-inset)]"
              >
                <img
                  src={drop.coverArtUrl}
                  alt={`${drop.title} by ${drop.artist}`}
                  referrerPolicy="no-referrer"
                  onError={() => setCoverFailed(true)}
                  className="h-full w-full object-cover"
                />
                <span className="absolute inset-x-0 bottom-0 bg-black/70 px-1 py-0.5 text-center font-mono text-[9px] font-semibold text-white">
                  {drop.originalTag ?? 'Live Take'}
                </span>
              </div>
            ) : (
              <div
                aria-label={`Original take: ${drop.originalTag ?? 'Porch Take'}`}
                className="analog-groove-surface flex h-22 w-22 shrink-0 flex-col items-center justify-center rounded-xl border border-[var(--accent-border)] bg-[var(--surface-inset)] p-2 text-center"
              >
                <Mic className="h-6 w-6 text-[var(--accent-text)]" />
                <span className="mt-1.5 font-mono text-[9.5px] font-semibold text-[var(--accent-text)]">
                  {drop.originalTag ?? 'Live Take'}
                </span>
              </div>
            )
          ) : drop.coverArtUrl && !coverFailed ? (
            <div className="h-22 w-22 shrink-0 overflow-hidden rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-inset)]">
              <img
                src={drop.coverArtUrl}
                alt={`${drop.title} by ${drop.artist}`}
                referrerPolicy="no-referrer"
                onError={() => setCoverFailed(true)}
                className="h-full w-full object-cover"
              />
            </div>
          ) : (
            <div className="analog-groove-surface flex h-22 w-22 shrink-0 items-center justify-center rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-inset)] text-[var(--accent-text)]">
              <Disc3 className="h-8 w-8" />
            </div>
          )}

          <div className="min-w-0 flex-1">
            <h2 className="font-display text-lg font-semibold leading-snug text-[var(--text-primary)]">
              {drop.title}
            </h2>
            <p className="mt-0.5 text-sm text-[var(--text-secondary)]">{drop.artist}</p>

            {pickedForNames && (
              <p className="mt-2 inline-block rounded-md border border-[var(--accent-border)] bg-[var(--accent-soft)] px-2 py-0.5 text-[11px] font-medium text-[var(--accent-text)]">
                Picked for {pickedForNames}
              </p>
            )}
          </div>
        </div>

        {drop.djIntroNote && (
          <p className="mt-3.5 border-l-2 border-[var(--accent-border)] pl-3 text-sm italic leading-relaxed text-[var(--text-secondary)]">
            &ldquo;{drop.djIntroNote}&rdquo;
          </p>
        )}

        <div className="mt-4 space-y-3 border-t border-[var(--border-subtle)] pt-3.5">
          <div className="flex items-stretch gap-2">
            <button
              type="button"
              onClick={() => {
                if (!drop.voiceIntroUrl && !drop.previewUrl && !drop.youtubeVideoId && inlineEmbed) {
                  setIsEmbedOpen((open) => {
                    if (!open) onOpenExternalSong();
                    return !open;
                  });
                  return;
                }
                onPlayDrop(drop);
              }}
              aria-label={
                isPlayingThisDrop
                  ? `Pause ${drop.title}`
                  : `Play ${drop.title} by ${drop.artist}`
              }
              className={`hw-btn flex min-h-[46px] items-center justify-center gap-2 rounded-xl border ${
                drop.isOriginal && !drop.sourceUrl ? 'flex-1 px-4 text-sm font-semibold' : 'min-w-[52px] shrink-0'
              } ${
                isPlayingThisDrop
                  ? 'btn-accent border-transparent'
                  : 'border-[var(--border-subtle)] bg-[var(--surface-elevated)] text-[var(--accent-text)] hover:border-[var(--accent-border)]'
              }`}
            >
              {isPlayingThisDrop ? (
                <Pause className="h-4 w-4 fill-current" />
              ) : (
                <Play className="h-4 w-4 fill-current" />
              )}
              {drop.isOriginal && !drop.sourceUrl && (
                <span>{isPlayingThisDrop ? 'Pause Take' : 'Play Original Take'}</span>
              )}
            </button>

            {(!drop.isOriginal || Boolean(drop.sourceUrl)) && (
              <a
                href={universalSongUrl}
                target="_blank"
                rel="noopener noreferrer"
                onClick={onOpenExternalSong}
                className="hw-btn flex min-h-[46px] flex-1 items-center justify-center gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-inset)] px-4 py-2 text-sm font-semibold text-[var(--text-primary)] hover:border-[var(--accent-border)] hover:text-[var(--accent-text)]"
              >
                <span className="truncate">{externalSongLabel}</span>
                <ExternalLink className="h-3.5 w-3.5 shrink-0 text-[var(--accent-text)]" />
              </a>
            )}
          </div>

          {/* Dynamic Majority Vault / Un-vault Voting + Share + Delete */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                disabled={vaultBusy}
                aria-pressed={hasVoted}
                onClick={() => void handleVaultVoteClick()}
                title={`Majority rules: ${majorityThreshold} of ${members.length} family votes`}
                className={`inline-flex min-h-[34px] items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-medium transition-colors disabled:opacity-50 ${
                  hasVoted
                    ? 'border-[var(--accent-border)] bg-[var(--accent-soft)] text-[var(--accent-text)]'
                    : 'border-[var(--border-subtle)] bg-[var(--surface-inset)] text-[var(--text-secondary)] hover:border-[var(--accent-border)] hover:text-[var(--accent-text)]'
                }`}
              >
                {vaultBusy ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : drop.inVault ? (
                  <Unlock className="h-3.5 w-3.5 text-[var(--accent-text)]" />
                ) : (
                  <Lock className="h-3.5 w-3.5 text-[var(--accent-text)]" />
                )}
                <span>
                  {drop.inVault
                    ? hasVoted
                      ? 'Voted Un-vault'
                      : 'Vote Un-vault'
                    : hasVoted
                      ? 'Voted Vault'
                      : 'Vote to Vault'}
                </span>
                <span className="font-mono text-[10.5px] tabular-nums opacity-85">
                  {relevantVotes.length}/{majorityThreshold}
                </span>
              </button>

              <button
                type="button"
                onClick={() => void handleShareClick()}
                className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-inset)] px-2.5 py-1 text-xs font-medium text-[var(--text-secondary)] hover:border-[var(--accent-border)] hover:text-[var(--text-primary)]"
              >
                {shareFeedback ? (
                  <>
                    <Check className="h-3.5 w-3.5 text-[var(--accent-text)]" />
                    <span className="text-[var(--accent-text)]">{shareFeedback}</span>
                  </>
                ) : (
                  <>
                    <Share2 className="h-3.5 w-3.5 text-[var(--text-muted)]" />
                    <span>Share</span>
                  </>
                )}
              </button>

              {drop.voiceIntroUrl && (
                <button
                  type="button"
                  disabled={savingIntroAudio}
                  onClick={() => void handleDownloadIntroAudio()}
                  aria-label={`Save audio for ${drop.title}`}
                  className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-inset)] px-2.5 py-1 text-xs font-medium text-[var(--text-secondary)] hover:border-[var(--accent-border)] hover:text-[var(--text-primary)] disabled:opacity-50"
                >
                  {savingIntroAudio ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin text-[var(--accent-text)]" />
                  ) : (
                    <Download className="h-3.5 w-3.5 text-[var(--text-muted)]" />
                  )}
                  <span>Save Audio</span>
                </button>
              )}
              {onToggleExcludeFromQueue && (
                <button
                  type="button"
                  aria-pressed={isExcludedFromQueue}
                  onClick={() => onToggleExcludeFromQueue(drop.id)}
                  title={
                    isExcludedFromQueue
                      ? 'Restore this song to your personal Tune In & Drive Loop queue'
                      : 'Remove this song from your personal Tune In & Drive Loop queue'
                  }
                  className={`inline-flex min-h-[34px] items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-medium transition-colors ${
                    isExcludedFromQueue
                      ? 'border-amber-500/40 bg-amber-500/15 text-amber-200 hover:bg-amber-500/25'
                      : 'border-[var(--border-subtle)] bg-[var(--surface-inset)] text-[var(--text-secondary)] hover:border-[var(--accent-border)] hover:text-[var(--accent-text)]'
                  }`}
                >
                  <Ban className="h-3.5 w-3.5 shrink-0" />
                  <span>{isExcludedFromQueue ? 'In Queue: Off' : 'Skip in Queue'}</span>
                </button>
              )}

              {isDev && onEditDrop && (
                <button
                  type="button"
                  onClick={() => onEditDrop(drop)}
                  title="DEV: Fix song match, preview audio, or YouTube autoplay link"
                  className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg border border-amber-500/40 bg-amber-500/15 px-2.5 py-1 text-xs font-semibold text-amber-200 transition-colors hover:bg-amber-500/25"
                >
                  <Wrench className="h-3.5 w-3.5 shrink-0" />
                  <span>Fix Track</span>
                </button>
              )}
            </div>

            {(isOwnDrop || isDev) && (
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
                    className="min-h-[34px] px-2 text-xs font-medium text-[var(--text-secondary)]"
                  >
                    Cancel
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setConfirmDelete(true)}
                  aria-label={`Delete ${drop.title}`}
                  className="inline-flex min-h-[34px] items-center gap-1 rounded-lg px-2 py-1 text-xs font-medium text-[var(--text-muted)] hover:bg-red-500/10 hover:text-red-400"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  Delete
                </button>
              )
            )}
          </div>

          {vaultNotice && (
            <p role="status" className="rounded-lg border border-[var(--accent-border)] bg-[var(--accent-soft)] px-3 py-2 text-xs text-[var(--accent-text)]">
              {vaultNotice}
            </p>
          )}

          {/* Reactions: That Vocal, Added to Playlist, Made my Day, Custom + */}
          <div className="space-y-2 border-t border-[var(--border-subtle)] pt-3">
            <div className="flex flex-wrap items-center gap-1.5">
              {allReactions.map((reaction) => {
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
                        ? 'border-[var(--accent-border)] bg-[var(--accent-soft)] text-[var(--accent-text)]'
                        : 'border-[var(--border-subtle)] bg-[var(--surface-inset)] text-[var(--text-secondary)] hover:border-[var(--accent-border)] hover:text-[var(--text-primary)]'
                    }`}
                  >
                    <span>{reaction}</span>
                    {matching.length > 0 && (
                      <span className="font-mono text-[10.5px] tabular-nums text-[var(--accent-text)]">
                        {matching.length}
                      </span>
                    )}
                  </button>
                );
              })}

              {!isAddingCustom && (
                <button
                  type="button"
                  onClick={() => setIsAddingCustom(true)}
                  aria-label="Add custom reaction"
                  className="inline-flex min-h-[34px] items-center gap-1 rounded-lg border border-dashed border-[var(--border-strong)] bg-transparent px-2.5 py-1 text-xs font-medium text-[var(--text-muted)] hover:border-[var(--accent-border)] hover:text-[var(--accent-text)]"
                >
                  <span>Custom</span>
                  <Plus className="h-3.5 w-3.5" />
                </button>
              )}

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
                  className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg border border-red-500/35 bg-red-500/10 px-2.5 py-1 text-xs font-semibold text-red-400 hover:bg-red-500/18 disabled:opacity-50"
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

            {isAddingCustom && (
              <form onSubmit={(e) => void handleCustomSubmit(e)} className="flex items-center gap-1.5">
                <input
                  type="text"
                  value={customDraft}
                  onChange={(e) => setCustomDraft(e.target.value)}
                  maxLength={MAX_CUSTOM_REACTION_LENGTH}
                  placeholder="2–3 word stamp (e.g. Windows down)"
                  autoFocus
                  className="min-h-[36px] flex-1 rounded-lg border border-[var(--accent-border)] bg-[var(--surface-inset)] px-3 py-1 text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none"
                />
                <button
                  type="submit"
                  disabled={!customDraft.trim() || Boolean(pendingReaction)}
                  className="hw-btn btn-accent min-h-[36px] rounded-lg px-3 py-1 text-xs font-bold disabled:opacity-45"
                >
                  Add
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setIsAddingCustom(false);
                    setCustomDraft('');
                  }}
                  aria-label="Cancel custom reaction"
                  className="flex h-9 w-9 items-center justify-center rounded-lg text-[var(--text-muted)] hover:bg-[var(--surface-elevated)]"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </form>
            )}

            {replyError && <p role="alert" className="text-xs text-[var(--accent-text)]">{replyError}</p>}

            {voiceReplies.length > 0 && (
              <div className="flex flex-wrap gap-1.5">
                {voiceReplies.map((reply) => {
                  const replyAuthor = getMemberById(members, reply.memberId)?.name ?? 'Family';
                  const isPlayingReply = activeReplyId === reply.id;
                  const isSavingThisReply = savingReplyId === reply.id;
                  return (
                    <div
                      key={reply.id}
                      className={`inline-flex min-h-[34px] items-stretch overflow-hidden rounded-lg border ${
                        isPlayingReply
                          ? 'btn-accent border-transparent'
                          : 'border-[var(--border-subtle)] bg-[var(--surface-inset)] text-[var(--text-primary)] hover:border-[var(--accent-border)]'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => onPlayVoiceReply(reply)}
                        className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium"
                      >
                        {isPlayingReply ? (
                          <Pause className="h-3 w-3 fill-current" />
                        ) : (
                          <Play className="h-3 w-3 fill-current text-[var(--accent-text)]" />
                        )}
                        <span>{replyAuthor}</span>
                        {reply.durationSec ? (
                          <span className="font-mono text-[10px] opacity-75">{reply.durationSec}s</span>
                        ) : null}
                      </button>
                      <button
                        type="button"
                        disabled={Boolean(savingReplyId)}
                        onClick={() => void handleDownloadReplyAudio(reply, replyAuthor)}
                        aria-label={`Save voice reply from ${replyAuthor}`}
                        title={`Save ${replyAuthor}'s voice reply`}
                        className={`flex items-center justify-center border-l px-2 transition-colors disabled:opacity-50 ${
                          isPlayingReply
                            ? 'border-black/15 hover:bg-black/10'
                            : 'border-[var(--border-subtle)] text-[var(--text-muted)] hover:bg-[var(--surface-elevated)] hover:text-[var(--accent-text)]'
                        }`}
                      >
                        {isSavingThisReply ? (
                          <Loader2 className="h-3 w-3 animate-spin" />
                        ) : (
                          <Download className="h-3 w-3" />
                        )}
                      </button>
                    </div>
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
                onClick={() => setIsEmbedOpen((open) => { if (!open) onOpenExternalSong(); return !open; })}
                className="flex min-h-[36px] w-full items-center justify-between rounded-lg px-2 py-1 text-xs font-medium text-[var(--text-secondary)] hover:bg-[var(--surface-elevated)] hover:text-[var(--text-primary)]"
              >
                <span>Play full song here</span>
                {isEmbedOpen ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
              </button>

              {isEmbedOpen && (
                <div className="mt-2 overflow-hidden rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-inset)]">
                  {inlineEmbed.kind === 'apple' ? (
                    <iframe
                      src={inlineEmbed.src}
                      title={inlineEmbed.title}
                      height="175"
                      allow="autoplay *; encrypted-media *;"
                      sandbox="allow-forms allow-popups allow-same-origin allow-scripts allow-storage-access-by-user-activation allow-top-navigation-by-user-activation"
                      className="w-full border-0 bg-transparent"
                    />
                  ) : inlineEmbed.kind === 'smule' ? (
                    <iframe
                      src={inlineEmbed.src}
                      title={inlineEmbed.title}
                      height={inlineEmbed.height ?? 360}
                      allow="autoplay; encrypted-media; fullscreen"
                      referrerPolicy="strict-origin-when-cross-origin"
                      allowFullScreen
                      className="w-full border-0 bg-transparent"
                    />
                  ) : (
                    <div className="aspect-video w-full">
                      <iframe
                        src={inlineEmbed.src}
                        title={inlineEmbed.title}
                        allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
                        referrerPolicy="strict-origin-when-cross-origin"
                        allowFullScreen
                        className="h-full w-full border-0"
                      />
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {heardByMembers.length > 0 && (
            <div className="border-t border-[var(--border-subtle)] pt-2.5">
              <button
                type="button"
                aria-expanded={showHeardBy}
                onClick={() => setShowHeardBy((open) => !open)}
                className="inline-flex min-h-[28px] items-center gap-1.5 rounded-full border border-[var(--border-subtle)] bg-[var(--surface-inset)] px-2.5 py-0.5 text-[11px] font-medium text-[var(--text-muted)] transition-colors hover:border-[var(--accent-border)] hover:text-[var(--text-primary)]"
              >
                <Headphones className="h-3 w-3 text-[var(--accent-text)]" />
                <span>Heard by {heardByMembers.length}</span>
              </button>

              {showHeardBy && (
                <p className="mt-1.5 text-xs text-[var(--text-secondary)]">
                  Heard by {heardByMembers.map((m) => m.name).join(', ')}
                </p>
              )}
            </div>
          )}
        </div>
      </div>
    </article>
  );
}