import {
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

function CassetteSpool({ spinning }: { spinning: boolean }) {
  return (
    <svg
      viewBox="0 0 48 48"
      aria-hidden="true"
      className={`h-11 w-11 shrink-0 text-amber-300/90 ${spinning ? 'animate-reel-spin' : ''}`}
    >
      <circle cx="24" cy="24" r="21" fill="#181411" stroke="rgba(245,158,11,0.35)" strokeWidth="2" />
      <circle cx="24" cy="24" r="14" fill="none" stroke="rgba(244,236,222,0.14)" strokeWidth="4" strokeDasharray="3 2" />
      <circle cx="24" cy="24" r="7.5" fill="#0B0A08" stroke="rgba(245,158,11,0.75)" strokeWidth="1.8" />
      <g stroke="currentColor" strokeWidth="2.4" strokeLinecap="round">
        <line x1="24" y1="16.5" x2="24" y2="20" />
        <line x1="24" y1="28" x2="24" y2="31.5" />
        <line x1="16.5" y1="24" x2="20" y2="24" />
        <line x1="28" y1="24" x2="31.5" y2="24" />
      </g>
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
  const isPickedForCurrentUser = activeDrop
    ? activeDrop.taggedMemberIds.includes(currentMemberId)
    : false;
  const universalSongUrl = activeDrop ? buildUniversalSongLink(activeDrop, musicApp.id) : null;
  const progressPct =
    totalDurationSec > 0 ? Math.min(100, Math.round((elapsedSec / totalDurationSec) * 100)) : 0;

  // Map each family member to their latest drop & whether it is unheard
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

  return (
    <section
      aria-label="Station radio player"
      className="receiver-chassis overflow-hidden rounded-3xl p-4 sm:p-6"
    >
      {/* Illuminated Vintage FM Frequency Glass */}
      <div className="tuner-glass relative mb-5 overflow-hidden rounded-2xl px-4 py-3">
        <div className="flex items-center justify-between gap-2 font-mono text-[10px] tracking-widest uppercase">
          <span className="flex items-center gap-1.5 text-amber-300/90">
            <span
              className={`h-2 w-2 rounded-full ${
                isPlaying ? 'bg-emerald-400 animate-stereo-glow' : 'bg-amber-500/50'
              }`}
            />
            {isPlaying ? 'FM STEREO LOCKED' : 'ANALOG TUNER'}
          </span>
          <span className="text-amber-200/80">MODEL DR-1976</span>
        </div>

        {/* Dial Scale with Glowing Needle on 19.76 FM */}
        <div className="relative mt-2.5 flex items-center justify-between border-t border-amber-400/15 pt-2 font-mono text-[11px] tabular-nums text-[#7C7366]">
          <span>88</span>
          <span className="hidden sm:inline">92</span>
          <span>96</span>
          <span className="relative rounded-md border border-amber-400/45 bg-amber-500/15 px-2.5 py-0.5 font-bold text-amber-300 shadow-[0_0_18px_rgba(245,158,11,0.35)]">
            19.76 FM
          </span>
          <span>102</span>
          <span className="hidden sm:inline">106</span>
          <span>108</span>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12 lg:items-center">
        {/* Left: Personal Greeting + Big Tactile TUNE IN Switch + Mode Toggle */}
        <div className="flex flex-col gap-4 lg:col-span-6">
          <div>
            <h1 className="font-display text-2xl font-semibold tracking-tight text-[#F6EFE1] sm:text-3xl [text-wrap:balance]">
              {currentMemberId === 'dad'
                ? 'Your Private Family Dial, Dad'
                : 'Family Mixtape Broadcast'}
            </h1>
            <p className="mt-1 text-sm text-[#B7AEA0]">
              {currentMemberId === 'dad'
                ? '9 family DJs. Songs that reminded us of you, spun back-to-back.'
                : 'Drop tracks with a quick voice intro — songs tagged for someone spin first.'}
            </p>
          </div>

          {/* Chunky Physical Amber TUNE IN Switch */}
          <button
            type="button"
            onClick={onTuneIn}
            className="tactile-btn group flex min-h-[68px] w-full flex-wrap items-center justify-between gap-3 rounded-2xl border border-amber-300/60 bg-gradient-to-b from-amber-400 to-amber-500 px-4 py-3.5 text-left text-[#14110E] hover:from-amber-300 hover:to-amber-400 sm:flex-nowrap sm:gap-4 sm:px-5"
          >
            <div className="flex min-w-0 items-center gap-3">
              <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[#14110E]/15 text-[#14110E]">
                {isPlaying ? (
                  <Pause className="h-5 w-5 fill-current" />
                ) : (
                  <Radio className="h-5 w-5" />
                )}
              </span>
              <div className="min-w-0">
                <span className="block whitespace-nowrap font-mono text-lg font-extrabold tracking-wide">
                  {isPlaying ? 'ON THE AIR' : 'TUNE IN'}
                </span>
                <p className="text-xs font-semibold text-[#14110E]/80 tabular-nums">
                  {unheardTotal > 0
                    ? `${unheardTotal} fresh ${unheardTotal === 1 ? 'drop' : 'drops'} waiting`
                    : 'All caught up · Weighted family shuffle'}
                </p>
              </div>
            </div>

            {unheardPickedForYou > 0 && (
              <span className="shrink-0 whitespace-nowrap rounded-full bg-[#14110E] px-3 py-1 font-mono text-[11px] font-semibold tabular-nums text-amber-300 sm:py-1.5 sm:text-xs">
                {unheardPickedForYou} picked for you
              </span>
            )}
          </button>

          {/* Compact Mode Selector */}
          <div
            role="group"
            aria-label="Radio playback mode"
            className="grid grid-cols-2 gap-1.5 rounded-xl border border-amber-200/10 bg-[#0F0D0B] p-1"
          >
            <button
              type="button"
              aria-pressed={playbackMode === 'full_radio'}
              onClick={() => onChangePlaybackMode('full_radio')}
              className={`flex min-h-[42px] items-center justify-center rounded-lg px-2.5 py-2 text-center text-xs font-semibold leading-snug transition-colors ${
                playbackMode === 'full_radio'
                  ? 'bg-[#28211B] text-amber-300 shadow-inner border border-amber-400/25'
                  : 'text-[#9F9687] hover:text-[#F6EFE1]'
              }`}
            >
              Full Radio (Intros + Previews)
            </button>
            <button
              type="button"
              aria-pressed={playbackMode === 'intros_only'}
              onClick={() => onChangePlaybackMode('intros_only')}
              className={`flex min-h-[42px] items-center justify-center rounded-lg px-2.5 py-2 text-center text-xs font-semibold leading-snug transition-colors ${
                playbackMode === 'intros_only'
                  ? 'bg-[#28211B] text-amber-300 shadow-inner border border-amber-400/25'
                  : 'text-[#9F9687] hover:text-[#F6EFE1]'
              }`}
            >
              DJ Intros Only
            </button>
          </div>
        </div>

        {/* Right: Smoked-Glass Cassette Deck Bay with Spinning Spools */}
        <div className="cassette-window flex flex-col justify-between rounded-2xl p-4 sm:p-5 lg:col-span-6">
          {/* Cassette Mechanism Header: Dual Reels + Tape Bridge */}
          <div className="mb-3.5 flex items-center justify-between gap-3 rounded-xl border border-amber-200/10 bg-[#090807] px-3.5 py-2.5">
            <CassetteSpool spinning={isPlaying && playbackPhase !== 'transition'} />

            <div className="min-w-0 flex-1 text-center">
              <div className="flex items-center justify-center gap-1.5">
                <div aria-hidden="true" className="flex h-3.5 items-end gap-[2.5px]">
                  {[0, 140, 260, 80, 200].map((delayMs, idx) => (
                    <span
                      key={idx}
                      className={`w-[2.5px] rounded-full ${
                        idx >= 3 ? 'bg-emerald-400' : 'bg-amber-400'
                      } ${
                        isPlaying && playbackPhase !== 'transition'
                          ? 'h-3.5 animate-vu-bar'
                          : 'h-1 opacity-45'
                      }`}
                      style={{ animationDelay: `${delayMs}ms` }}
                    />
                  ))}
                </div>
                <span className="truncate font-mono text-[11px] font-semibold text-amber-300">
                  {activeDrop
                    ? playbackPhase === 'intro'
                      ? `DJ ${activeDjName}`
                      : playbackPhase === 'transition'
                        ? 'CUEING TAPE…'
                        : '30S PREVIEW'
                    : 'SIDE A · READY'}
                </span>
              </div>
              <p className="mt-1 truncate font-mono text-[10px] tracking-wider text-[#8C8274]">
                {activeDrop
                  ? `TAPE ${queuePosition + 1}/${Math.max(1, queueLength)}${isPickedForCurrentUser ? ' · FOR YOU' : ''}`
                  : 'CHROME TYPE II · 90 MIN'}
              </p>
            </div>

            <CassetteSpool spinning={isPlaying && playbackPhase !== 'transition'} />
          </div>

          {activeDrop ? (
            <>
              <div className="min-w-0">
                <p className="truncate font-display text-lg font-semibold text-[#F6EFE1]">
                  {activeDrop.title}
                </p>
                <p className="truncate text-xs font-medium text-[#B7AEA0]">
                  {activeDrop.artist} · Dropped by {activeDjName}
                </p>
              </div>

              {activeDrop.djIntroNote && (
                <p className="mt-2.5 line-clamp-2 text-xs italic leading-relaxed text-[#D6CCBC]">
                  &ldquo;{activeDrop.djIntroNote}&rdquo;
                </p>
              )}

              {/* Tape Counter Progress */}
              <div className="mt-3">
                <div className="h-1.5 w-full overflow-hidden rounded-full bg-[#241F1A]">
                  <div
                    className="h-full rounded-full bg-gradient-to-r from-amber-500 to-amber-300 transition-[width] duration-200"
                    style={{ width: `${progressPct}%` }}
                  />
                </div>
                <div className="mt-1 flex items-center justify-between font-mono text-[11px] tabular-nums text-[#8F8576]">
                  <span>{formatSeconds(elapsedSec)}</span>
                  <span>{formatSeconds(totalDurationSec)}</span>
                </div>
              </div>

              {universalSongUrl && (
                <a
                  href={universalSongUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={onOpenExternalSong}
                  className={`tactile-btn mt-3 flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl px-4 py-2 text-xs font-semibold ${
                    playbackPhase === 'preview' || !isPlaying
                      ? 'bg-amber-500 text-[#14110E] hover:bg-amber-400'
                      : 'border border-amber-400/35 bg-amber-500/15 text-amber-200 hover:bg-amber-500/25'
                  }`}
                >
                  <span className="truncate">Open Full Song in {musicApp.shortName}</span>
                  <ExternalLink className="h-4 w-4 shrink-0" />
                </a>
              )}

              {/* Mechanical Transport Keys */}
              <div className="mt-3 flex items-center gap-2">
                <button
                  type="button"
                  onClick={onTogglePlayPause}
                  aria-label={isPlaying ? 'Pause radio playback' : 'Play radio playback'}
                  className="tactile-btn flex min-h-[46px] flex-1 items-center justify-center gap-2 rounded-xl border border-amber-400/35 bg-[#251E17] px-4 py-2 text-sm font-semibold text-amber-200 hover:bg-[#2F261D]"
                >
                  {isPlaying ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4 fill-current" />}
                  {isPlaying ? 'Pause' : 'Play'}
                </button>
                <button
                  type="button"
                  onClick={onNextTrack}
                  aria-label="Next track"
                  className="tactile-btn flex min-h-[46px] flex-1 items-center justify-center gap-2 rounded-xl border border-amber-200/12 bg-[#1D1915] px-4 py-2 text-sm font-semibold text-[#EAE0CF] hover:border-amber-400/35 hover:text-amber-200"
                >
                  <SkipForward className="h-4 w-4" />
                  Next
                </button>
                <button
                  type="button"
                  onClick={onStop}
                  aria-label="Stop radio playback"
                  className="tactile-btn flex min-h-[46px] min-w-[46px] shrink-0 items-center justify-center rounded-xl border border-amber-200/12 bg-[#1D1915] text-[#A99F8F] hover:text-[#F6EFE1]"
                >
                  <Square className="h-3.5 w-3.5" />
                </button>
              </div>
            </>
          ) : (
            <div className="py-2 text-center">
              <p className="text-sm font-semibold text-[#EFE7D8]">Deck Loaded &amp; Warmed Up</p>
              <p className="mx-auto mt-1 max-w-[30ch] text-xs leading-relaxed text-[#9C9283]">
                Hit TUNE IN or tap any family preset below to spin their latest voice intro &amp; track.
              </p>
              <div className="mt-3.5 flex items-center gap-2">
                <button
                  type="button"
                  onClick={onTuneIn}
                  aria-label="Play radio queue"
                  className="tactile-btn flex min-h-[44px] flex-1 items-center justify-center gap-1.5 rounded-xl border border-amber-400/35 bg-[#251E17] px-3 py-2 text-xs font-semibold text-amber-200 hover:bg-[#2F261D]"
                >
                  <Play className="h-4 w-4 fill-current" />
                  Play Tape
                </button>
                <button
                  type="button"
                  onClick={onNextTrack}
                  aria-label="Next track"
                  className="tactile-btn flex min-h-[44px] flex-1 items-center justify-center gap-1.5 rounded-xl border border-amber-200/12 bg-[#1D1915] px-3 py-2 text-xs font-semibold text-[#DCD2C1] hover:border-amber-400/35 hover:text-amber-200"
                >
                  <SkipForward className="h-4 w-4" />
                  Shuffle
                </button>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Family on the Dial: 9 Preset Buttons with Unheard LED Indicators */}
      <div className="mt-5 border-t border-amber-200/10 pt-4">
        <div className="mb-2 flex items-center justify-between gap-2">
          <span className="font-mono text-[10px] font-semibold uppercase tracking-widest text-[#9C9283]">
            Family Presets · Tap to Spin Latest
          </span>
          <span className="flex items-center gap-1.5 font-mono text-[10px] text-amber-300/85">
            <span className="h-1.5 w-1.5 rounded-full bg-amber-400" />
            Unheard track
          </span>
        </div>
        <div className="flex gap-1.5 overflow-x-auto pb-1">
          {members.map((m) => {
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
                    ? `Play ${m.name}'s latest drop: ${latest.title}`
                    : `${m.name} hasn't dropped a track yet`
                }
                className={`flex min-h-[36px] shrink-0 items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-semibold transition-colors ${
                  isNowPlayingDj
                    ? 'border-emerald-400/60 bg-emerald-500/15 text-emerald-200'
                    : hasUnheard
                      ? 'border-amber-400/45 bg-amber-500/12 text-amber-200 hover:bg-amber-500/20'
                      : latest
                        ? 'border-amber-200/12 bg-[#1B1713] text-[#C8BEAE] hover:border-amber-400/35 hover:text-[#F6EFE1]'
                        : 'border-amber-200/6 bg-[#14110E] text-[#665F55] cursor-default'
                }`}
              >
                <span
                  aria-hidden="true"
                  className={`h-1.5 w-1.5 rounded-full ${
                    isNowPlayingDj
                      ? 'bg-emerald-400'
                      : hasUnheard
                        ? 'bg-amber-400'
                        : latest
                          ? 'bg-amber-500/30'
                          : 'bg-[#3C362E]'
                  }`}
                />
                <span>{m.name}</span>
              </button>
            );
          })}
        </div>
      </div>
    </section>
  );
}