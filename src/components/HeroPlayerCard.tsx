import { Ban, ExternalLink, Pause, Play, Repeat, SkipForward, Square } from 'lucide-react';
import { getMemberById } from '../data/roster';
import type {
  FamilyMember,
  MemberId,
  MusicAppOption,
  PlaybackMode,
  PlaybackPhase,
  RadioDrop,
} from '../types/radio';
import { buildUniversalSongLink, getExternalSongLabel } from '../utils/links';
import { YouTubeDeckPlayer } from './YouTubeDeckPlayer';

interface HeroPlayerCardProps {
  members: readonly FamilyMember[];
  currentMemberId: MemberId;
  musicApp: MusicAppOption;
  drops: readonly RadioDrop[];
  heardSet: ReadonlySet<string>;
  unheardTotal: number;
  unheardPickedForYou: number;
  playbackMode: PlaybackMode;
  loopEnabled: boolean;
  onChangePlaybackMode: (mode: PlaybackMode) => void;
  onToggleLoop: () => void;
  activeDrop: RadioDrop | null;
  isPlaying: boolean;
  playbackPhase: PlaybackPhase;
  elapsedSec: number;
  totalDurationSec: number;
  queuePosition: number;
  queueLength: number;
  onTuneIn: () => void;
  onTogglePlayPause: () => void;
  onNextTrack: () => void;
  onStop: () => void;
  onPlayDrop: (drop: RadioDrop) => void;
  isActiveDropExcluded?: boolean;
  onToggleExcludeDrop?: (dropId: string) => void;
  onOpenExternalSong: () => void;
  onYouTubeTimeUpdate?: (elapsedSec: number, durationSec: number) => void;
  onYouTubeStateChange?: (playing: boolean) => void;
  onYouTubeEnded?: () => void;
  onYouTubeError?: () => void;
}

function formatSeconds(sec: number): string {
  const clamped = Math.max(0, Math.floor(sec));
  const mins = Math.floor(clamped / 60);
  const rem = clamped % 60;
  return `${mins}:${rem.toString().padStart(2, '0')}`;
}

function MinimalReel({ spinning }: { spinning: boolean }) {
  return (
    <svg
      viewBox="0 0 40 40"
      aria-hidden="true"
      className={`h-9 w-9 shrink-0 text-[var(--text-secondary)] ${spinning ? 'animate-reel-spin' : 'opacity-70'}`}
    >
      <circle cx="20" cy="20" r="18" fill="var(--surface-inset)" stroke="var(--border-strong)" strokeWidth="1.5" />
      <circle cx="20" cy="20" r="11" fill="none" stroke="var(--accent-border)" strokeWidth="3.5" strokeDasharray="3 2" />
      <circle cx="20" cy="20" r="5.5" fill="var(--surface)" stroke="currentColor" strokeWidth="1.4" />
      {[0, 120, 240].map((deg) => (
        <line
          key={deg}
          x1="20"
          y1="14.5"
          x2="20"
          y2="17.5"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          transform={`rotate(${deg} 20 20)`}
        />
      ))}
    </svg>
  );
}

export function HeroPlayerCard({
  members,
  currentMemberId,
  musicApp,
  drops,
  heardSet,
  unheardTotal,
  unheardPickedForYou,
  playbackMode,
  loopEnabled,
  onChangePlaybackMode,
  onToggleLoop,
  activeDrop,
  isPlaying,
  playbackPhase,
  elapsedSec,
  totalDurationSec,
  queuePosition,
  queueLength,
  onTuneIn,
  onTogglePlayPause,
  onNextTrack,
  onStop,
  onPlayDrop,
  isActiveDropExcluded = false,
  onToggleExcludeDrop,
  onOpenExternalSong,
  onYouTubeTimeUpdate,
  onYouTubeStateChange,
  onYouTubeEnded,
  onYouTubeError,
}: HeroPlayerCardProps) {
  const activeDj = activeDrop ? getMemberById(members, activeDrop.djMemberId) : undefined;
  const activeDjName = activeDj?.name ?? 'Family';
  const universalSongUrl = activeDrop ? buildUniversalSongLink(activeDrop, musicApp.id) : null;
  const showExternalSongLink = Boolean(
    activeDrop && universalSongUrl && (!activeDrop.isOriginal || Boolean(activeDrop.sourceUrl))
  );
  const rawHeroExternalLabel = activeDrop
    ? getExternalSongLabel(activeDrop, musicApp.shortName)
    : '';
  const heroExternalLabel = rawHeroExternalLabel.startsWith('Open in ')
    ? `Open Full Song in ${musicApp.shortName}`
    : rawHeroExternalLabel;
  const progressPct =
    totalDurationSec > 0 ? Math.min(100, Math.round((elapsedSec / totalDurationSec) * 100)) : 0;

  const latestDropByMember = new Map<string, RadioDrop>();
  const hasUnheardByMember = new Set<string>();
  for (const d of drops) {
    if (!latestDropByMember.has(d.djMemberId)) {
      latestDropByMember.set(d.djMemberId, d);
    }
    if (!heardSet.has(d.id)) {
      hasUnheardByMember.add(d.djMemberId);
    }
  }

  const activeDjIdx = activeDrop
    ? members.findIndex((m) => m.id === activeDrop.djMemberId)
    : -1;
  const needleLeftPct =
    activeDjIdx >= 0 && members.length > 1
      ? 10 + Math.round((activeDjIdx / (members.length - 1)) * 80)
      : 50;

  const isSpinning = isPlaying && playbackPhase !== 'transition';

  return (
    <section aria-label="Stereo receiver" className="stereo-deck overflow-hidden rounded-2xl p-4 sm:p-6">
      {/* Slim 19.76 FM Tuner Strip */}
      <div className="tuner-strip rounded-xl px-4 py-3">
        <div className="flex items-center justify-between font-mono text-[10.5px] tracking-wider uppercase">
          <span className="flex items-center gap-2 text-[var(--text-secondary)]">
            <span
              className="h-2 w-2 rounded-full"
              style={{ backgroundColor: isPlaying ? 'var(--rec-dot)' : 'var(--accent)' }}
            />
            {isPlaying
              ? loopEnabled
                ? 'ON AIR · DRIVE LOOP'
                : 'ON AIR · STEREO'
              : loopEnabled
                ? '19.76 FM · LOOP ARMED'
                : '19.76 FM · STANDBY'}
          </span>
          <span className="font-semibold text-[var(--accent-text)] tabular-nums">
            {activeDrop
              ? `TRK ${String(queuePosition + 1).padStart(2, '0')}/${String(Math.max(1, queueLength)).padStart(2, '0')}`
              : unheardTotal > 0
                ? `${unheardTotal} FRESH`
                : 'READY'}
          </span>
        </div>

        <div className="mt-2.5 flex items-center justify-between font-mono text-[11px] tabular-nums text-[var(--text-muted)]">
          <span>88</span>
          <span>92</span>
          <span>96</span>
          <span className="font-semibold text-[var(--accent-text)]">19.76</span>
          <span>104</span>
          <span>108</span>
        </div>

        <div className="dial-ticks relative mt-1 h-3 w-full border-y border-[var(--border-subtle)]">
          <div
            aria-hidden="true"
            className="absolute -top-0.5 bottom-0 w-[2px] -translate-x-1/2 transition-[left] duration-500 ease-out"
            style={{ left: `${needleLeftPct}%`, backgroundColor: 'var(--needle)' }}
          />
        </div>
      </div>

      {/* Main Deck Body */}
      <div className="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-12 lg:items-stretch">
        {/* Cassette Bay */}
        <div className="cassette-window flex flex-col justify-between rounded-xl p-4 sm:p-5 lg:col-span-7">
          <div className="flex items-center justify-between gap-3">
            <MinimalReel spinning={isSpinning} />

            <div className="min-w-0 flex-1 text-center">
              <div className="flex items-center justify-center gap-2">
                <div aria-hidden="true" className="flex h-3 items-end gap-[2.5px]">
                  {[0, 140, 260, 90].map((delayMs, idx) => (
                    <span
                      key={idx}
                      className={`w-[2.5px] rounded-full ${isSpinning ? 'h-3 animate-vu-bar' : 'h-1 opacity-40'}`}
                      style={{ backgroundColor: 'var(--accent)', animationDelay: `${delayMs}ms` }}
                    />
                  ))}
                </div>
                <span className="truncate font-mono text-[11px] font-semibold uppercase tracking-wider text-[var(--accent-text)]">
                  {activeDrop
                    ? playbackPhase === 'intro'
                      ? `DJ ${activeDjName}`
                      : playbackPhase === 'transition' ? 'Cueing track...' : playbackPhase === 'youtube' ? 'YouTube Audio' : '30s Preview'
                    : currentMemberId === 'dad'
                      ? 'Made for Dad · Side A'
                      : 'Family Tape · Side A'}
                </span>
              </div>

              <h1 className="mt-1.5 truncate font-display text-xl font-semibold text-[var(--text-primary)] sm:text-2xl">
                {activeDrop ? activeDrop.title : 'Ready to Spin'}
              </h1>
              <p className="truncate text-xs text-[var(--text-secondary)]">
                {activeDrop
                  ? `${activeDrop.artist} · Dropped by ${activeDjName}`
                  : unheardPickedForYou > 0
                    ? `${unheardPickedForYou} track${unheardPickedForYou === 1 ? '' : 's'} tagged just for you`
                    : 'Press Tune In or tap a family preset below'}
              </p>
            </div>

            <MinimalReel spinning={isSpinning} />
          </div>

          {activeDrop?.djIntroNote && (
            <p className="mt-3 line-clamp-2 border-l-2 border-[var(--accent-border)] pl-3 text-xs italic leading-relaxed text-[var(--text-secondary)]">
              &ldquo;{activeDrop.djIntroNote}&rdquo;
            </p>
          )}

          {activeDrop?.youtubeVideoId && playbackPhase === 'youtube' && (
            <YouTubeDeckPlayer
              videoId={activeDrop.youtubeVideoId}
              isPlaying={isPlaying}
              onTimeUpdate={(cur, dur) => onYouTubeTimeUpdate?.(cur, dur)}
              onStateChange={(playing) => onYouTubeStateChange?.(playing)}
              onEnded={() => onYouTubeEnded?.()}
              onError={() => onYouTubeError?.()}
            />
          )}

          <div className="mt-4">
            <div className="h-1 w-full overflow-hidden rounded-full bg-[var(--surface-elevated)]">
              <div
                className="h-full rounded-full transition-[width] duration-200"
                style={{ width: `${activeDrop ? progressPct : 0}%`, backgroundColor: 'var(--accent)' }}
              />
            </div>
            <div className="mt-1.5 flex items-center justify-between font-mono text-[10.5px] tabular-nums text-[var(--text-muted)]">
              <span>{formatSeconds(elapsedSec)}</span>
              <span>{activeDrop ? formatSeconds(totalDurationSec) : '0:00'}</span>
            </div>
          </div>
        </div>

        {/* Transport Controls */}
        <div className="flex flex-col justify-between gap-2.5 lg:col-span-5">
          <button
            type="button"
            onClick={onTuneIn}
            className="hw-btn btn-accent flex min-h-[60px] w-full items-center justify-between gap-3 rounded-xl px-4 py-3 text-left shadow-sm"
          >
            <div className="min-w-0">
              <span className="block font-mono text-base font-bold tracking-wider uppercase">
                {isPlaying ? 'Pause Station' : 'Tune In'}
              </span>
              <span className="mt-0.5 block text-xs font-medium opacity-80 tabular-nums">
                {unheardTotal > 0
                  ? `${unheardTotal} unheard drop${unheardTotal === 1 ? '' : 's'} waiting`
                  : loopEnabled
                    ? 'Continuous drive shuffle'
                    : 'Weighted family shuffle'}
              </span>
            </div>
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-black/20">
              {isPlaying ? (
                <Pause className="h-4 w-4 fill-current" />
              ) : (
                <Play className="h-4 w-4 fill-current" />
              )}
            </span>
          </button>

          <div className="grid grid-cols-4 gap-1.5">
            <button
              type="button"
              onClick={onTogglePlayPause}
              aria-label={isPlaying ? 'Pause' : 'Play'}
              className="hw-btn flex min-h-[44px] items-center justify-center gap-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-elevated)] px-1.5 text-xs font-semibold text-[var(--text-primary)] hover:border-[var(--accent-border)]"
            >
              {isPlaying ? (
                <Pause className="h-3.5 w-3.5 text-[var(--accent-text)]" />
              ) : (
                <Play className="h-3.5 w-3.5 fill-current text-[var(--accent-text)]" />
              )}
              <span>{isPlaying ? 'Pause' : 'Play'}</span>
            </button>
            <button
              type="button"
              onClick={onNextTrack}
              aria-label="Next track"
              className="hw-btn flex min-h-[44px] items-center justify-center gap-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-elevated)] px-1.5 text-xs font-semibold text-[var(--text-primary)] hover:border-[var(--accent-border)]"
            >
              <SkipForward className="h-3.5 w-3.5" />
              <span>Next</span>
            </button>
            <button
              type="button"
              onClick={onStop}
              aria-label="Stop"
              className="hw-btn flex min-h-[44px] items-center justify-center gap-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-elevated)] px-1.5 text-xs font-semibold text-[var(--text-secondary)] hover:border-[var(--border-strong)] hover:text-[var(--text-primary)]"
            >
              <Square className="h-3 w-3 fill-current" />
              <span>Stop</span>
            </button>
            <button
              type="button"
              aria-pressed={loopEnabled}
              onClick={onToggleLoop}
              title="Drive Loop: keep spinning continuously without stopping"
              className={`hw-btn flex min-h-[44px] items-center justify-center gap-1 rounded-lg border px-1.5 text-xs font-semibold ${
                loopEnabled
                  ? 'border-[var(--accent-border)] bg-[var(--accent-soft)] text-[var(--accent-text)]'
                  : 'border-[var(--border-subtle)] bg-[var(--surface-elevated)] text-[var(--text-secondary)] hover:border-[var(--accent-border)]'
              }`}
            >
              <Repeat className="h-3.5 w-3.5" />
              <span>Loop</span>
            </button>
          </div>

          <div
            role="group"
            aria-label="Radio playback mode"
            className="grid grid-cols-2 gap-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-inset)] p-1"
          >
            <button
              type="button"
              aria-pressed={playbackMode === 'full_radio'}
              onClick={() => onChangePlaybackMode('full_radio')}
              className={`min-h-[36px] rounded-md px-2 text-xs font-semibold transition-colors ${
                playbackMode === 'full_radio'
                  ? 'bg-[var(--surface-elevated)] text-[var(--accent-text)]'
                  : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
              }`}
            >
              Full Radio
            </button>
            <button
              type="button"
              aria-pressed={playbackMode === 'intros_only'}
              onClick={() => onChangePlaybackMode('intros_only')}
              className={`min-h-[36px] rounded-md px-2 text-xs font-semibold transition-colors ${
                playbackMode === 'intros_only'
                  ? 'bg-[var(--surface-elevated)] text-[var(--accent-text)]'
                  : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
              }`}
            >
              Intros Only
            </button>
          </div>

          {showExternalSongLink && universalSongUrl && (
            <a
              href={universalSongUrl}
              target="_blank"
              rel="noopener noreferrer"
              onClick={onOpenExternalSong}
              className="hw-btn flex min-h-[42px] w-full items-center justify-center gap-2 rounded-lg border border-[var(--accent-border)] bg-[var(--accent-soft)] px-3 py-2 text-xs font-semibold text-[var(--accent-text)] hover:brightness-110"
            >
              <span className="truncate">{heroExternalLabel}</span>
              <ExternalLink className="h-3.5 w-3.5 shrink-0" />
            </a>
          )}

          {activeDrop && onToggleExcludeDrop && (
            <button
              type="button"
              onClick={() => onToggleExcludeDrop(activeDrop.id)}
              title={
                isActiveDropExcluded
                  ? 'Put this song back into your personal radio queue'
                  : 'Remove this song from your personal radio queue and skip it'
              }
              className="hw-btn flex min-h-[38px] w-full items-center justify-center gap-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-inset)] px-3 py-1.5 text-xs font-medium text-[var(--text-secondary)] hover:border-[var(--accent-border)] hover:text-[var(--accent-text)]"
            >
              <Ban className="h-3.5 w-3.5 shrink-0" />
              <span>
                {isActiveDropExcluded ? 'Restore to My Queue' : 'Remove from My Queue'}
              </span>
            </button>
          )}
        </div>
      </div>

      {/* Legible Family Presets (01–09) */}
      <div className="mt-4 border-t border-[var(--border-subtle)] pt-3.5">
        <div className="mb-2 flex items-center justify-between font-mono text-[10px] tracking-wider uppercase text-[var(--text-muted)]">
          <span>Family Presets</span>
          <span className="flex items-center gap-1.5 text-[var(--accent-text)]">
            <span className="h-1.5 w-1.5 rounded-full" style={{ backgroundColor: 'var(--accent)' }} />
            Unheard
          </span>
        </div>

        <div className="grid grid-cols-3 gap-1.5 sm:grid-cols-5 lg:grid-cols-[repeat(auto-fill,minmax(92px,1fr))]">
          {members.map((m, idx) => {
            const latest = latestDropByMember.get(m.id);
            const hasUnheard = hasUnheardByMember.has(m.id);
            const isNowPlayingDj = Boolean(activeDrop && activeDrop.djMemberId === m.id && isPlaying);
            return (
              <button
                key={m.id}
                type="button"
                disabled={!latest}
                onClick={() => latest && onPlayDrop(latest)}
                title={
                  latest
                    ? `Play ${m.name}'s latest: ${latest.title}`
                    : `${m.name} hasn't dropped a track yet`
                }
                className={`hw-btn flex min-h-[38px] flex-col items-start justify-between rounded-lg border px-2.5 py-1.5 text-left ${
                  isNowPlayingDj
                    ? 'border-[var(--accent-border)] bg-[var(--accent-soft)] text-[var(--text-primary)]'
                    : hasUnheard
                      ? 'border-[var(--accent-border)] bg-[var(--surface-elevated)] text-[var(--text-primary)]'
                      : latest
                        ? 'border-[var(--border-strong)] bg-[var(--surface)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                        : 'border-[var(--border-subtle)] bg-[var(--surface-inset)] text-[var(--text-muted)] cursor-default'
                }`}
              >
                <div className="flex w-full items-center justify-between">
                  <span className="font-mono text-[9px] opacity-65">{String(idx + 1).padStart(2, '0')}</span>
                  <span
                    aria-hidden="true"
                    className="h-1.5 w-1.5 rounded-full"
                    style={{
                      backgroundColor: isNowPlayingDj
                        ? 'var(--rec-dot)'
                        : hasUnheard
                          ? 'var(--accent)'
                          : latest
                            ? 'var(--border-strong)'
                            : 'var(--border-subtle)',
                    }}
                  />
                </div>
                <span className="w-full truncate text-xs font-semibold">{m.name}</span>
              </button>
            );
          })}
        </div>
      </div>
    </section>
  );
}