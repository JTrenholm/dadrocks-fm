import {
  ExternalLink,
  Pause,
  Play,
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
  drops: readonly RadioDrop[];
  heardSet: ReadonlySet<string>;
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
  onPlayDrop: (drop: RadioDrop) => void;
  onOpenExternalSong: () => void;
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
      className={`h-9 w-9 shrink-0 text-[#DCD3C4] ${spinning ? 'animate-reel-spin' : 'opacity-75'}`}
    >
      <circle cx="20" cy="20" r="18" fill="#171411" stroke="rgba(239,232,220,0.18)" strokeWidth="1.5" />
      <circle cx="20" cy="20" r="11" fill="none" stroke="rgba(229,154,56,0.28)" strokeWidth="3.5" strokeDasharray="3 2" />
      <circle cx="20" cy="20" r="5.5" fill="#0D0C0A" stroke="currentColor" strokeWidth="1.4" />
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
  onPlayDrop,
  onOpenExternalSong,
}: HeroPlayerCardProps) {
  const activeDj = activeDrop ? getMemberById(members, activeDrop.djMemberId) : undefined;
  const activeDjName = activeDj?.name ?? 'Family';
  const universalSongUrl = activeDrop ? buildUniversalSongLink(activeDrop, musicApp.id) : null;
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
      {/* Slim Illuminated 19.76 FM Tuner Strip */}
      <div className="tuner-strip rounded-xl px-4 py-3">
        <div className="flex items-center justify-between font-mono text-[10.5px] tracking-wider uppercase">
          <span className="flex items-center gap-2 text-[#B8AFA1]">
            <span
              className={`h-2 w-2 rounded-full ${
                isPlaying
                  ? 'bg-red-500 shadow-[0_0_8px_rgba(239,68,68,0.85)]'
                  : 'bg-amber-400/75'
              }`}
            />
            {isPlaying ? 'ON AIR · STEREO' : '19.76 FM · STANDBY'}
          </span>
          <span className="text-amber-300/90 tabular-nums">
            {activeDrop
              ? `TRK ${String(queuePosition + 1).padStart(2, '0')}/${String(Math.max(1, queueLength)).padStart(2, '0')}`
              : unheardTotal > 0
                ? `${unheardTotal} FRESH`
                : 'READY'}
          </span>
        </div>

        <div className="mt-2.5 flex items-center justify-between font-mono text-[11px] tabular-nums text-[#8F8679]">
          <span>88</span>
          <span>92</span>
          <span>96</span>
          <span className="font-semibold text-amber-300">19.76</span>
          <span>104</span>
          <span>108</span>
        </div>

        <div className="dial-ticks relative mt-1 h-3 w-full border-y border-[#EFE8DC]/10">
          <div
            aria-hidden="true"
            className="absolute -top-0.5 bottom-0 w-[2px] -translate-x-1/2 bg-red-500 shadow-[0_0_8px_rgba(239,68,68,0.9)] transition-[left] duration-500 ease-out"
            style={{ left: `${needleLeftPct}%` }}
          />
        </div>
      </div>

      {/* Main Deck Body: Cassette Readout + Clean Controls */}
      <div className="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-12 lg:items-stretch">
        {/* Left/Top: Recessed Cassette Bay */}
        <div className="cassette-window flex flex-col justify-between rounded-xl p-4 sm:p-5 lg:col-span-7">
          <div className="flex items-center justify-between gap-3">
            <MinimalReel spinning={isSpinning} />

            <div className="min-w-0 flex-1 text-center">
              <div className="flex items-center justify-center gap-2">
                <div aria-hidden="true" className="flex h-3 items-end gap-[2.5px]">
                  {[0, 140, 260, 90].map((delayMs, idx) => (
                    <span
                      key={idx}
                      className={`w-[2.5px] rounded-full bg-amber-400 ${
                        isSpinning ? 'h-3 animate-vu-bar' : 'h-1 opacity-40'
                      }`}
                      style={{ animationDelay: `${delayMs}ms` }}
                    />
                  ))}
                </div>
                <span className="truncate font-mono text-[11px] font-semibold uppercase tracking-wider text-amber-300">
                  {activeDrop
                    ? playbackPhase === 'intro'
                      ? `DJ ${activeDjName}`
                      : playbackPhase === 'transition'
                        ? 'Cueing preview…'
                        : '30s Preview'
                    : currentMemberId === 'dad'
                      ? 'Made for Dad · Side A'
                      : 'Family Tape · Side A'}
                </span>
              </div>

              <h1 className="mt-1.5 truncate font-display text-xl font-semibold text-[#EFE8DC] sm:text-2xl">
                {activeDrop ? activeDrop.title : 'Ready to Spin'}
              </h1>
              <p className="truncate text-xs text-[#A99F91]">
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
            <p className="mt-3 line-clamp-2 border-l-2 border-amber-400/50 pl-3 text-xs italic leading-relaxed text-[#D4CBBE]">
              &ldquo;{activeDrop.djIntroNote}&rdquo;
            </p>
          )}

          {/* Tape Progress */}
          <div className="mt-4">
            <div className="h-1 w-full overflow-hidden rounded-full bg-[#2A2520]">
              <div
                className="h-full rounded-full bg-amber-400 transition-[width] duration-200"
                style={{ width: `${activeDrop ? progressPct : 0}%` }}
              />
            </div>
            <div className="mt-1.5 flex items-center justify-between font-mono text-[10.5px] tabular-nums text-[#8C8376]">
              <span>{formatSeconds(elapsedSec)}</span>
              <span>{activeDrop ? formatSeconds(totalDurationSec) : '0:00'}</span>
            </div>
          </div>
        </div>

        {/* Right/Bottom: Clean Tactile Transport Stack */}
        <div className="flex flex-col justify-between gap-2.5 lg:col-span-5">
          {/* Primary Warm Bone-Cream TUNE IN Switch */}
          <button
            type="button"
            onClick={onTuneIn}
            className="hw-btn flex min-h-[60px] w-full items-center justify-between gap-3 rounded-xl bg-[#EFE8DC] px-4 py-3 text-left text-[#161310] shadow-sm hover:bg-[#F7F2E8]"
          >
            <div className="min-w-0">
              <span className="block font-mono text-base font-bold tracking-wider uppercase">
                {isPlaying ? 'Pause Station' : 'Tune In'}
              </span>
              <span className="mt-0.5 block text-xs font-medium text-[#52493E] tabular-nums">
                {unheardTotal > 0
                  ? `${unheardTotal} unheard drop${unheardTotal === 1 ? '' : 's'} waiting`
                  : 'Weighted family shuffle'}
              </span>
            </div>
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-[#191613] text-amber-400">
              {isPlaying ? (
                <Pause className="h-4 w-4 fill-current" />
              ) : (
                <Play className="h-4 w-4 fill-current" />
              )}
            </span>
          </button>

          {/* Compact Transport Controls */}
          <div className="grid grid-cols-3 gap-2">
            <button
              type="button"
              onClick={onTogglePlayPause}
              aria-label={isPlaying ? 'Pause' : 'Play'}
              className="hw-btn flex min-h-[44px] items-center justify-center gap-1.5 rounded-lg border border-[#EFE8DC]/12 bg-[#26221D] px-2 text-xs font-semibold text-[#EFE8DC] hover:border-amber-400/40"
            >
              {isPlaying ? <Pause className="h-3.5 w-3.5 text-amber-400" /> : <Play className="h-3.5 w-3.5 fill-current text-amber-400" />}
              <span>{isPlaying ? 'Pause' : 'Play'}</span>
            </button>
            <button
              type="button"
              onClick={onNextTrack}
              aria-label="Next track"
              className="hw-btn flex min-h-[44px] items-center justify-center gap-1.5 rounded-lg border border-[#EFE8DC]/12 bg-[#26221D] px-2 text-xs font-semibold text-[#EFE8DC] hover:border-amber-400/40"
            >
              <SkipForward className="h-3.5 w-3.5" />
              <span>Next</span>
            </button>
            <button
              type="button"
              onClick={onStop}
              aria-label="Stop"
              className="hw-btn flex min-h-[44px] items-center justify-center gap-1.5 rounded-lg border border-[#EFE8DC]/12 bg-[#26221D] px-2 text-xs font-semibold text-[#B8AFA1] hover:border-[#EFE8DC]/25 hover:text-[#EFE8DC]"
            >
              <Square className="h-3 w-3 fill-current" />
              <span>Stop</span>
            </button>
          </div>

          {/* Playback Mode Switch */}
          <div
            role="group"
            aria-label="Radio playback mode"
            className="grid grid-cols-2 gap-1 rounded-lg border border-[#EFE8DC]/10 bg-[#12100E] p-1"
          >
            <button
              type="button"
              aria-pressed={playbackMode === 'full_radio'}
              onClick={() => onChangePlaybackMode('full_radio')}
              className={`min-h-[36px] rounded-md px-2 text-xs font-semibold transition-colors ${
                playbackMode === 'full_radio'
                  ? 'bg-[#2C2721] text-amber-300'
                  : 'text-[#968D80] hover:text-[#EFE8DC]'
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
                  ? 'bg-[#2C2721] text-amber-300'
                  : 'text-[#968D80] hover:text-[#EFE8DC]'
              }`}
            >
              Intros Only
            </button>
          </div>

          {universalSongUrl && (
            <a
              href={universalSongUrl}
              target="_blank"
              rel="noopener noreferrer"
              onClick={onOpenExternalSong}
              className="hw-btn flex min-h-[42px] w-full items-center justify-center gap-2 rounded-lg border border-amber-400/35 bg-amber-500/12 px-3 py-2 text-xs font-semibold text-amber-200 hover:bg-amber-500/20"
            >
              <span className="truncate">Open Full Song in {musicApp.shortName}</span>
              <ExternalLink className="h-3.5 w-3.5 shrink-0" />
            </a>
          )}
        </div>
      </div>

      {/* Clean, Legible Family Presets Strip (01–09) */}
      <div className="mt-4 border-t border-[#EFE8DC]/10 pt-3.5">
        <div className="mb-2 flex items-center justify-between font-mono text-[10px] tracking-wider uppercase text-[#9A9184]">
          <span>Family Presets</span>
          <span className="flex items-center gap-1.5 text-amber-300/90">
            <span className="h-1.5 w-1.5 rounded-full bg-amber-400" />
            Unheard
          </span>
        </div>

        <div className="grid grid-cols-3 gap-1.5 sm:grid-cols-5 md:grid-cols-9">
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
                    ? 'border-amber-400 bg-amber-500/20 text-amber-100'
                    : hasUnheard
                      ? 'border-amber-400/45 bg-[#26211B] text-[#EFE8DC] hover:border-amber-400'
                      : latest
                        ? 'border-[#EFE8DC]/14 bg-[#1E1A16] text-[#DCD3C4] hover:border-[#EFE8DC]/30'
                        : 'border-[#EFE8DC]/8 bg-[#171411] text-[#8E8579] cursor-default'
                }`}
              >
                <div className="flex w-full items-center justify-between">
                  <span className="font-mono text-[9px] opacity-60">0{idx + 1}</span>
                  <span
                    aria-hidden="true"
                    className={`h-1.5 w-1.5 rounded-full ${
                      isNowPlayingDj
                        ? 'bg-red-500'
                        : hasUnheard
                          ? 'bg-amber-400'
                          : latest
                            ? 'bg-[#EFE8DC]/35'
                            : 'bg-[#EFE8DC]/12'
                    }`}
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