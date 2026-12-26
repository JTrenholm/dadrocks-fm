import { useState } from 'react';
import { ChevronDown, Disc3, ExternalLink, Lock, Mic, Pause, Play } from 'lucide-react';
import { getMemberById } from '../data/roster';
import type { FamilyMember, MusicAppOption, RadioDrop } from '../types/radio';
import { buildUniversalSongLink, getExternalSongLabel } from '../utils/links';
import { formatRelativeTime } from '../utils/queue';

interface CompactDropRowProps {
  drop: RadioDrop;
  indexNumber: number;
  members: readonly FamilyMember[];
  currentMemberId: string;
  musicApp: MusicAppOption;
  isPlayingThisDrop: boolean;
  isHeard: boolean;
  onPlayDrop: (drop: RadioDrop) => void;
  onExpandDrop: (dropId: string) => void;
  onOpenExternalSong: () => void;
}

export function CompactDropRow({
  drop,
  indexNumber,
  members,
  currentMemberId,
  musicApp,
  isPlayingThisDrop,
  isHeard,
  onPlayDrop,
  onExpandDrop,
  onOpenExternalSong,
}: CompactDropRowProps) {
  const [coverFailed, setCoverFailed] = useState(false);
  const dj = getMemberById(members, drop.djMemberId);
  const universalSongUrl = buildUniversalSongLink(drop, musicApp.id);
  const externalSongLabel = getExternalSongLabel(drop, musicApp.shortName);
  const isPickedForMe = drop.taggedMemberIds.includes(currentMemberId);

  return (
    <div
      className={`flex items-center gap-3 rounded-xl border px-3 py-2.5 transition-colors ${
        isPlayingThisDrop
          ? 'border-[var(--accent-border)] bg-[var(--accent-soft)]'
          : 'border-[var(--border-subtle)] bg-[var(--surface)] hover:border-[var(--border-strong)]'
      }`}
    >
      {/* Track index */}
      <span className="hidden w-6 shrink-0 text-right font-mono text-[11px] tabular-nums text-[var(--text-muted)] sm:inline">
        {String(indexNumber).padStart(2, '0')}
      </span>

      {/* Square Album Art / Original Take Thumbnail + Play Trigger */}
      <button
        type="button"
        onClick={() => onPlayDrop(drop)}
        aria-label={isPlayingThisDrop ? `Pause ${drop.title}` : `Play ${drop.title}`}
        className="group relative h-12 w-12 shrink-0 overflow-hidden rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-inset)]"
      >
        {drop.isOriginal ? (
          <div className="flex h-full w-full items-center justify-center text-[var(--accent-text)]">
            <Mic className="h-5 w-5" />
          </div>
        ) : drop.coverArtUrl && !coverFailed ? (
          <img
            src={drop.coverArtUrl}
            alt=""
            referrerPolicy="no-referrer"
            onError={() => setCoverFailed(true)}
            className="h-full w-full object-cover"
          />
        ) : (
          <div className="flex h-full w-full items-center justify-center text-[var(--accent-text)]">
            <Disc3 className="h-5 w-5" />
          </div>
        )}
        <span
          className={`absolute inset-0 flex items-center justify-center bg-black/55 text-white transition-opacity ${
            isPlayingThisDrop ? 'opacity-100' : 'opacity-0 group-hover:opacity-100'
          }`}
        >
          {isPlayingThisDrop ? (
            <Pause className="h-4 w-4 fill-current" />
          ) : (
            <Play className="h-4 w-4 fill-current" />
          )}
        </span>
      </button>

      {/* Title, Artist & Meta */}
      <button
        type="button"
        onClick={() => onExpandDrop(drop.id)}
        className="min-w-0 flex-1 text-left"
      >
        <div className="flex items-center gap-1.5">
          <p className="truncate text-sm font-semibold text-[var(--text-primary)]">
            {drop.title}
          </p>
          {drop.inVault && <Lock className="h-3 w-3 shrink-0 text-[var(--accent-text)]" />}
          {!isHeard && (
            <span
              aria-label="Unheard"
              className="h-1.5 w-1.5 shrink-0 rounded-full"
              style={{ backgroundColor: 'var(--accent)' }}
            />
          )}
        </div>
        <div className="mt-0.5 flex flex-wrap items-center gap-x-1.5 text-xs text-[var(--text-secondary)]">
          <span className="truncate">{drop.artist}</span>
          <span aria-hidden="true" className="opacity-45">·</span>
          <span className="shrink-0 text-[var(--text-muted)]">
            DJ {dj?.name ?? 'Family'} · {formatRelativeTime(drop.createdAt)}
          </span>
          {isPickedForMe && (
            <span className="rounded bg-[var(--accent-soft)] px-1.5 py-0.2 font-mono text-[10px] font-semibold text-[var(--accent-text)]">
              For you
            </span>
          )}
        </div>
      </button>

      {/* Right Actions: Play, Open in App, Expand */}
      <div className="flex shrink-0 items-center gap-1">
        <button
          type="button"
          onClick={() => onPlayDrop(drop)}
          aria-label={isPlayingThisDrop ? `Pause ${drop.title}` : `Play ${drop.title}`}
          className={`hw-btn flex h-9 w-9 items-center justify-center rounded-lg border ${
            isPlayingThisDrop
              ? 'btn-accent border-transparent'
              : 'border-[var(--border-subtle)] bg-[var(--surface-elevated)] text-[var(--accent-text)]'
          }`}
        >
          {isPlayingThisDrop ? (
            <Pause className="h-3.5 w-3.5 fill-current" />
          ) : (
            <Play className="h-3.5 w-3.5 fill-current" />
          )}
        </button>

        {(!drop.isOriginal || Boolean(drop.sourceUrl)) && (
          <a
            href={universalSongUrl}
            target="_blank"
            rel="noopener noreferrer"
            onClick={onOpenExternalSong}
            aria-label={`${externalSongLabel}: ${drop.title}`}
            title={externalSongLabel}
            className="hw-btn hidden h-9 w-9 items-center justify-center rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-inset)] text-[var(--text-secondary)] hover:border-[var(--accent-border)] hover:text-[var(--accent-text)] sm:flex"
          >
            <ExternalLink className="h-3.5 w-3.5" />
          </a>
        )}

        <button
          type="button"
          onClick={() => onExpandDrop(drop.id)}
          aria-label={`Open full card for ${drop.title}`}
          title="Reactions, voice replies & vault vote"
          className="hw-btn flex h-9 w-9 items-center justify-center rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-inset)] text-[var(--text-muted)] hover:border-[var(--accent-border)] hover:text-[var(--text-primary)]"
        >
          <ChevronDown className="h-4 w-4" />
        </button>
      </div>
    </div>
  );
}