import {
  Disc3,
  ExternalLink,
  Pause,
  Play,
  Radio,
  SkipForward,
  Square,
} from 'lucide-react';
import { getMemberById } from '../data/roster';
import type {
  FamilyMember,
  MemberId,
  MusicAppOption,
  PlaybackMode,
  PlaybackPhase,
  RadioDrop,
} from '../types/radio';
import { buildUniversalSongLink } from '../utils/links';

interface HeroPlayerCardProps {
  members: readonly FamilyMember[];
  currentMemberId: MemberId;
  musicApp: MusicAppOption;
  unheardTotal: number;
  unheardPickedForYou: number;
  playbackMode: PlaybackMode;
  onChangePlaybackMode: (mode: PlaybackMode) => void;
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
  onOpenExternalSong: () => void;
}

function formatSeconds(sec: number): string {
  const clamped = Math.max(0, Math.floor(sec));
  const mins = Math.floor(clamped / 60);
  const rem = clamped % 60;
  return `${mins}:${rem.toString().padStart(2, '0')}`;
}

export function HeroPlayerCard({
  members,
  currentMemberId,
  musicApp,
  unheardTotal,
  unheardPickedForYou,
  playbackMode,
  onChangePlaybackMode,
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
  onOpenExternalSong,
}: HeroPlayerCardProps) {
  const activeDj = activeDrop ? getMemberById(members, activeDrop.djMemberId) : undefined;
  const activeDjName = activeDj?.name ?? 'Family';
  const isPickedForCurrentUser = activeDrop
    ? activeDrop.taggedMemberIds.includes(currentMemberId)
    : false;
  const universalSongUrl = activeDrop ? buildUniversalSongLink(activeDrop, musicApp.id) : null;
  const progressPct =
    totalDurationSec > 0 ? Math.min(100, Math.round((elapsedSec / totalDurationSec) * 100)) : 0;

  return (
    <section
      aria-label="Station radio player"
      className="cassette-card overflow-hidden rounded-3xl p-5 sm:p-7"
    >
      {/* Analog FM Tuner Scale */}
      <div className="mb-5 flex items-center justify-between border-b border-[#F5F3EE]/8 pb-3">
        <div className="flex items-center gap-2 font-mono text-[11px] tabular-nums text-[#8A847A]">
          <span>88.5</span>
          <span className="text-[#45423E]">|</span>
          <span>94.1</span>
          <span className="text-[#45423E]">|</span>
          <span className="font-semibold text-amber-400">101.5 FM</span>
          <span className="text-[#45423E]">|</span>
          <span>106.7</span>
        </div>
        <span className="font-mono text-[11px] text-[#9E988E]">
          {isPlaying ? 'BROADCASTING' : 'STANDBY'}
        </span>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 lg:items-center">
        {/* Left: Primary Tune In Action + Mode Toggle */}
        <div className="flex flex-col gap-4 lg:col-span-6">
          <div>
            <h1 className="font-display text-2xl font-semibold tracking-tight text-[#F5F3EE] sm:text-3xl [text-wrap:balance]">
              Late-Night Family Broadcast
            </h1>
            <p className="mt-1.5 text-sm text-[#A39E93]">
              Tag-weighted queue spins drops picked for you first, then fresh family tracks.
            </p>
          </div>

          {/* Big Amber TUNE IN Button */}
          <button
            type="button"
            onClick={onTuneIn}
            className="group flex min-h-[68px] w-full flex-wrap items-center justify-between gap-3 rounded-2xl bg-amber-500 px-4 py-3.5 text-left text-[#111113] shadow-[0_14px_34px_-12px_rgba(245,158,11,0.55)] transition-all duration-150 hover:bg-amber-400 active:scale-[0.985] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-300 sm:flex-nowrap sm:gap-4 sm:px-5 sm:py-4"
          >
            <div className="flex min-w-0 items-center gap-3">
              <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[#111113]/15 text-[#111113]">
                {isPlaying ? (
                  <Pause className="h-5 w-5 fill-current" />
                ) : (
                  <Radio className="h-5 w-5" />
                )}
              </span>
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <span className="whitespace-nowrap font-mono text-lg font-bold tracking-wide">
                    {isPlaying ? 'NOW TUNED IN' : 'TUNE IN'}
                  </span>
                </div>
                <p className="text-xs font-semibold text-[#111113]/80 tabular-nums">
                  {unheardTotal > 0
                    ? `${unheardTotal} unheard ${unheardTotal === 1 ? 'drop' : 'drops'} waiting`
                    : 'All caught up · Weighted family shuffle'}
                </p>
              </div>
            </div>

            {unheardPickedForYou > 0 && (
              <span className="shrink-0 whitespace-nowrap rounded-full bg-[#111113] px-3 py-1 font-mono text-[11px] font-semibold tabular-nums text-amber-300 sm:py-1.5 sm:text-xs">
                {unheardPickedForYou} picked for you
              </span>
            )}
          </button>

          {/* Compact Playback Mode Toggle right below TUNE IN */}
          <div
            role="group"
            aria-label="Radio playback mode"
            className="grid grid-cols-2 gap-1.5 rounded-xl border border-[#F5F3EE]/8 bg-[#121215] p-1"
          >
            <button
              type="button"
              aria-pressed={playbackMode === 'full_radio'}
              onClick={() => onChangePlaybackMode('full_radio')}
              className={`flex min-h-[44px] items-center justify-center rounded-lg px-2.5 py-2 text-center text-xs font-semibold leading-snug transition-colors ${
                playbackMode === 'full_radio'
                  ? 'bg-[#26262E] text-amber-300 shadow-sm'
                  : 'text-[#9E988E] hover:text-[#F5F3EE]'
              }`}
            >
              Full Radio (Intros + Previews)
            </button>
            <button
              type="button"
              aria-pressed={playbackMode === 'intros_only'}
              onClick={() => onChangePlaybackMode('intros_only')}
              className={`flex min-h-[44px] items-center justify-center rounded-lg px-2.5 py-2 text-center text-xs font-semibold leading-snug transition-colors ${
                playbackMode === 'intros_only'
                  ? 'bg-[#26262E] text-amber-300 shadow-sm'
                  : 'text-[#9E988E] hover:text-[#F5F3EE]'
              }`}
            >
              DJ Intros Only
            </button>
          </div>
        </div>

        {/* Right: Cassette / Vinyl Deck Readout Window */}
        <div className="cassette-window flex flex-col justify-between rounded-2xl p-4 sm:p-5 lg:col-span-6">
          {activeDrop ? (
            <>
              {/* Top Phase Strip: Pulsing Amber VU + DJ Intro by [Name] OR 30s Preview */}
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2.5">
                  {/* Pulsing Amber VU / Waveform Indicator */}
                  <div
                    aria-hidden="true"
                    className="flex h-4 items-end gap-[3px]"
                  >
                    {[0, 140, 280, 90, 210].map((delayMs, idx) => (
                      <span
                        key={idx}
                        className={`w-[3px] rounded-full bg-amber-400 ${
                          isPlaying && playbackPhase !== 'transition'
                            ? 'h-4 animate-vu-bar'
                            : 'h-1.5 opacity-55'
                        }`}
                        style={{ animationDelay: `${delayMs}ms` }}
                      />
                    ))}
                  </div>

                  <span className="font-mono text-xs font-semibold text-amber-300">
                    {playbackPhase === 'intro'
                      ? `DJ Intro by ${activeDjName}`
                      : playbackPhase === 'transition'
                        ? 'Cueing 30s Preview…'
                        : '30s Preview'}
                  </span>
                </div>

                <div className="flex items-center gap-2">
                  {isPickedForCurrentUser && (
                    <span className="rounded-full border border-amber-400/40 bg-amber-500/20 px-2.5 py-0.5 text-[11px] font-semibold text-amber-200">
                      Picked for you
                    </span>
                  )}
                  {queueLength > 0 && (
                    <span className="font-mono text-[11px] tabular-nums text-[#8A847A]">
                      {queuePosition + 1}/{queueLength}
                    </span>
                  )}
                </div>
              </div>

              {/* Active Track Row */}
              <div className="flex items-start gap-3.5">
                <div
                  className={`analog-groove-surface flex h-12 w-12 shrink-0 items-center justify-center rounded-full border border-amber-500/35 bg-[#1B1B20] text-amber-400 ${
                    isPlaying ? 'animate-vinyl-spin' : ''
                  }`}
                >
                  <Disc3 className="h-6 w-6" />
                </div>

                <div className="min-w-0 flex-1">
                  <p className="truncate text-base font-semibold text-[#F5F3EE]">
                    {activeDrop.title}
                  </p>
                  <p className="truncate text-xs text-[#A39E93]">
                    {activeDrop.artist} · DJ {activeDjName}
                  </p>
                </div>
              </div>

              <p className="mt-3 line-clamp-2 text-xs italic leading-relaxed text-[#C9C2B6]">
                &ldquo;{activeDrop.djIntroNote}&rdquo;
              </p>

              {/* Progress Bar */}
              <div className="mt-3.5">
                <div className="h-1.5 w-full overflow-hidden rounded-full bg-[#27272F]">
                  <div
                    className="h-full rounded-full bg-amber-400 transition-[width] duration-200"
                    style={{ width: `${progressPct}%` }}
                  />
                </div>
                <div className="mt-1.5 flex items-center justify-between font-mono text-[11px] tabular-nums text-[#8A847A]">
                  <span>{formatSeconds(elapsedSec)}</span>
                  <span>{formatSeconds(totalDurationSec)}</span>
                </div>
              </div>

              {/* Prominent Open Full Song CTA (especially during 30s Preview or stopped single-card) */}
              {universalSongUrl && (
                <a
                  href={universalSongUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={onOpenExternalSong}
                  className={`mt-3 flex min-h-[46px] w-full items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-xs font-semibold transition-colors ${
                    playbackPhase === 'preview' || !isPlaying
                      ? 'bg-amber-500 text-[#111113] hover:bg-amber-400'
                      : 'border border-amber-500/35 bg-amber-500/15 text-amber-200 hover:bg-amber-500/25'
                  }`}
                >
                  <span className="truncate">Open Full Song in {musicApp.shortName}</span>
                  <ExternalLink className="h-4 w-4 shrink-0" />
                </a>
              )}

              {/* Big Play/Pause & Next Track Controls */}
              <div className="mt-3 flex items-center gap-2">
                <button
                  type="button"
                  onClick={onTogglePlayPause}
                  aria-label={isPlaying ? 'Pause radio playback' : 'Play radio playback'}
                  className="flex min-h-[48px] flex-1 items-center justify-center gap-2 rounded-xl border border-amber-500/30 bg-amber-500/15 px-4 py-2.5 text-sm font-semibold text-amber-200 transition-colors hover:bg-amber-500/25"
                >
                  {isPlaying ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4 fill-current" />}
                  {isPlaying ? 'Pause' : 'Play'}
                </button>
                <button
                  type="button"
                  onClick={onNextTrack}
                  aria-label="Next track"
                  className="flex min-h-[48px] flex-1 items-center justify-center gap-2 rounded-xl border border-[#F5F3EE]/12 bg-[#1D1D22] px-4 py-2.5 text-sm font-semibold text-[#E5DFD3] transition-colors hover:border-amber-500/35 hover:text-amber-300"
                >
                  <SkipForward className="h-4 w-4" />
                  Next Track
                </button>
                <button
                  type="button"
                  onClick={onStop}
                  aria-label="Stop radio playback"
                  className="flex min-h-[48px] min-w-[48px] shrink-0 items-center justify-center rounded-xl border border-[#F5F3EE]/10 bg-[#1D1D22] text-[#9E988E] transition-colors hover:border-[#F5F3EE]/25 hover:text-[#F5F3EE]"
                >
                  <Square className="h-3.5 w-3.5" />
                </button>
              </div>
            </>
          ) : (
            <div className="flex flex-col items-center justify-center py-6 text-center">
              <div className="analog-groove-surface flex h-14 w-14 items-center justify-center rounded-full border border-[#F5F3EE]/12 bg-[#1A1A1F] text-amber-400/80">
                <Disc3 className="h-7 w-7" />
              </div>
              <p className="mt-3 text-sm font-medium text-[#E5DFD3]">
                Cassette Deck Ready
              </p>
              <p className="mt-1 max-w-[28ch] text-xs leading-relaxed text-[#8E887E]">
                Hit TUNE IN or tap Play on any drop below for sequential DJ intros &amp; 30s previews.
              </p>
              <div className="mt-4 flex w-full items-center gap-2">
                <button
                  type="button"
                  onClick={onTuneIn}
                  aria-label="Play radio queue"
                  className="flex min-h-[46px] flex-1 items-center justify-center gap-1.5 rounded-xl border border-amber-500/30 bg-amber-500/15 px-3 py-2 text-xs font-semibold text-amber-200 transition-colors hover:bg-amber-500/25"
                >
                  <Play className="h-4 w-4 fill-current" />
                  Play
                </button>
                <button
                  type="button"
                  onClick={onNextTrack}
                  aria-label="Next track"
                  className="flex min-h-[46px] flex-1 items-center justify-center gap-1.5 rounded-xl border border-[#F5F3EE]/12 bg-[#1D1D22] px-3 py-2 text-xs font-semibold text-[#D5CFC4] transition-colors hover:border-amber-500/35 hover:text-amber-300"
                >
                  <SkipForward className="h-4 w-4" />
                  Next Track
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
