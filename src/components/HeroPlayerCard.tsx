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

function AnalogVuMeter({ label, active, side }: { label: string; active: boolean; side: 'L' | 'R' }) {
  return (
    <div className="vu-meter-glass relative h-11 w-16 overflow-hidden rounded-[3px] sm:h-12 sm:w-20">
      <svg viewBox="0 0 80 48" className="h-full w-full" aria-hidden="true">
        {/* Curved dB scale */}
        <path
          d="M 10 34 A 34 34 0 0 1 56 17"
          fill="none"
          stroke="#271908"
          strokeWidth="1.5"
        />
        <path
          d="M 56 17 A 34 34 0 0 1 70 34"
          fill="none"
          stroke="#b91c1c"
          strokeWidth="2.2"
        />
        {/* Tick marks */}
        <line x1="16" y1="29" x2="18" y2="32" stroke="#271908" strokeWidth="1" />
        <line x1="28" y1="20" x2="29" y2="24" stroke="#271908" strokeWidth="1" />
        <line x1="40" y1="16" x2="40" y2="20" stroke="#271908" strokeWidth="1" />
        <line x1="52" y1="18" x2="51" y2="22" stroke="#b91c1c" strokeWidth="1.2" />
        <line x1="63" y1="26" x2="61" y2="29" stroke="#b91c1c" strokeWidth="1.2" />
        <text x="8" y="13" fontSize="7" fontFamily="monospace" fontWeight="700" fill="#2b1b07">
          {label}
        </text>
        <text x="58" y="13" fontSize="6.5" fontFamily="monospace" fontWeight="700" fill="#991b1b">
          +3
        </text>
        {/* Swinging Needle */}
        <line
          x1="40"
          y1="44"
          x2="40"
          y2="13"
          stroke="#18120c"
          strokeWidth="1.5"
          strokeLinecap="round"
          className={active ? (side === 'L' ? 'animate-vu-left' : 'animate-vu-right') : ''}
          style={
            !active
              ? { transform: 'rotate(-36deg)', transformOrigin: '50% 88%' }
              : undefined
          }
        />
        <circle cx="40" cy="44" r="3.5" fill="#1b1510" />
      </svg>
    </div>
  );
}

function CassetteReel({ spinning, tapeRadius }: { spinning: boolean; tapeRadius: number }) {
  return (
    <div className="relative flex h-12 w-12 items-center justify-center sm:h-14 sm:w-14">
      {/* Dark brown coiled magnetic tape pack */}
      <div
        className="absolute rounded-full border border-[#3a2618] bg-[#21150d]"
        style={{ width: `${tapeRadius}px`, height: `${tapeRadius}px` }}
      />
      {/* White toothed sprocket hub */}
      <svg
        viewBox="0 0 40 40"
        aria-hidden="true"
        className={`relative h-8 w-8 text-[#EDE6D8] ${spinning ? 'animate-reel-spin' : ''}`}
      >
        <circle cx="20" cy="20" r="14" fill="none" stroke="currentColor" strokeWidth="3.5" />
        <circle cx="20" cy="20" r="8" fill="#0B0A09" />
        {[0, 60, 120, 180, 240, 300].map((deg) => (
          <rect
            key={deg}
            x="18.6"
            y="8.5"
            width="2.8"
            height="4.8"
            rx="0.6"
            fill="currentColor"
            transform={`rotate(${deg} 20 20)`}
          />
        ))}
      </svg>
    </div>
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

  // Slide red tuning needle based on active DJ's preset position (or park on 19.76 center)
  const activeDjIdx = activeDrop
    ? members.findIndex((m) => m.id === activeDrop.djMemberId)
    : -1;
  const needleLeftPct =
    activeDjIdx >= 0 && members.length > 1
      ? 12 + Math.round((activeDjIdx / (members.length - 1)) * 76)
      : 50;

  const isTapeSpinning = isPlaying && playbackPhase !== 'transition';

  return (
    <section
      aria-label="1976 Stereo Receiver and Cassette Deck"
      className="flex items-stretch overflow-hidden rounded-md shadow-[0_26px_54px_-18px_rgba(0,0,0,0.95)]"
    >
      {/* Left Walnut Wood Side Cheek */}
      <div aria-hidden="true" className="walnut-wood hidden w-3.5 shrink-0 sm:block" />

      {/* Main Brushed Gunmetal Receiver Faceplate */}
      <div className="brushed-faceplate relative flex-1 p-3.5 sm:p-5">
        {/* 4 Tiny Recessed Faceplate Screws */}
        <span aria-hidden="true" className="pointer-events-none absolute left-2 top-2 h-1.5 w-1.5 rounded-full bg-black/70 ring-1 ring-white/20" />
        <span aria-hidden="true" className="pointer-events-none absolute right-2 top-2 h-1.5 w-1.5 rounded-full bg-black/70 ring-1 ring-white/20" />
        <span aria-hidden="true" className="pointer-events-none absolute bottom-2 left-2 h-1.5 w-1.5 rounded-full bg-black/70 ring-1 ring-white/20" />
        <span aria-hidden="true" className="pointer-events-none absolute bottom-2 right-2 h-1.5 w-1.5 rounded-full bg-black/70 ring-1 ring-white/20" />

        {/* Engraved Top Silkscreen Label */}
        <div className="mb-2.5 flex items-center justify-between px-1 font-mono text-[10px] tracking-[0.18em] text-[#A9A195] uppercase">
          <span>MODEL DR-1976 · SOLID STATE STEREO</span>
          <span className="hidden sm:inline">
            {currentMemberId === 'dad' ? 'FOR DAD · WITH LOVE' : '9-CHANNEL FAMILY BROADCAST'}
          </span>
        </div>

        {/* === TOP BAY: MARANTZ BACKLIT GLASS DIAL + DUAL ANALOG VU METERS === */}
        <div className="marantz-glass relative rounded-[4px] p-3 sm:p-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            {/* Dual Analog Swinging-Needle VU Meters */}
            <div className="flex items-center gap-2">
              <AnalogVuMeter label="VU-L" active={isTapeSpinning} side="L" />
              <AnalogVuMeter label="VU-R" active={isTapeSpinning} side="R" />
            </div>

            {/* FM Scale with Sliding Red Needle */}
            <div className="relative min-w-[210px] flex-1">
              <div className="mb-1 flex items-center justify-between font-mono text-[10px] tracking-widest">
                <span className="text-teal-300/90">FM MHz</span>
                <span className="flex items-center gap-2">
                  <span
                    className={`rounded-[2px] px-1.5 py-0.5 text-[9px] font-bold tracking-widest ${
                      isPlaying
                        ? 'bg-red-600/90 text-white shadow-[0_0_10px_rgba(239,68,68,0.85)]'
                        : 'bg-red-950/60 text-red-400/50'
                    }`}
                  >
                    STEREO
                  </span>
                  <span className="font-bold text-amber-300 drop-shadow-[0_0_8px_rgba(251,191,36,0.75)]">
                    19.76 FM
                  </span>
                </span>
              </div>

              {/* Frequency Numbers */}
              <div className="flex items-center justify-between font-mono text-[11px] font-semibold tabular-nums text-teal-200/90 drop-shadow-[0_0_6px_rgba(45,212,191,0.55)]">
                <span>88</span>
                <span>92</span>
                <span>96</span>
                <span className="text-amber-300">19.76</span>
                <span>104</span>
                <span>108</span>
              </div>

              {/* Illuminated Tick Ruler + Sliding Red Tuning Needle */}
              <div className="dial-ticks relative mt-1 h-4 w-full border-y border-teal-300/25">
                <div
                  aria-hidden="true"
                  className="absolute -top-1 bottom-0 w-[2.5px] -translate-x-1/2 bg-red-500 shadow-[0_0_9px_2px_rgba(239,68,68,0.9)] transition-[left] duration-500 ease-out"
                  style={{ left: `${needleLeftPct}%` }}
                />
              </div>
            </div>
          </div>
        </div>

        {/* === MIDDLE BAY: REALISTIC TDK CASSETTE TAPE + TRANSPORT KEYS === */}
        <div className="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-12 lg:items-center">
          {/* Physical Cassette Tape Inside Deck Well */}
          <div className="rounded-[4px] border-2 border-[#0E0D0C] bg-[#0B0A09] p-3 shadow-[inset_0_4px_14px_rgba(0,0,0,0.95)] lg:col-span-7">
            <div className="relative overflow-hidden rounded-[6px] border border-[#44403A] bg-gradient-to-b from-[#2A2825] to-[#1A1816] p-3 shadow-lg">
              {/* 4 Tiny Cassette Shell Screws */}
              <span aria-hidden="true" className="absolute left-1.5 top-1.5 h-1.5 w-1.5 rounded-full bg-[#111] ring-1 ring-white/25" />
              <span aria-hidden="true" className="absolute right-1.5 top-1.5 h-1.5 w-1.5 rounded-full bg-[#111] ring-1 ring-white/25" />
              <span aria-hidden="true" className="absolute bottom-1.5 left-1.5 h-1.5 w-1.5 rounded-full bg-[#111] ring-1 ring-white/25" />
              <span aria-hidden="true" className="absolute bottom-1.5 right-1.5 h-1.5 w-1.5 rounded-full bg-[#111] ring-1 ring-white/25" />

              {/* Cream Sticker Label with Retro 70s Stripes & Handwritten Sharpie Title */}
              <div className="overflow-hidden rounded-[3px] border border-[#CFC2AA] bg-[#F3EAD8] text-[#1A1511]">
                <div className="retro-cassette-stripe h-2 w-full" />
                <div className="flex items-center justify-between gap-2 border-b border-[#D8CBB3] px-3 py-1 font-mono text-[9.5px] font-bold uppercase tracking-wider text-[#5A4E3F]">
                  <span>
                    {activeDrop
                      ? playbackPhase === 'intro'
                        ? `SIDE A · DJ ${activeDjName}`
                        : playbackPhase === 'transition'
                          ? 'SIDE A · CUEING PREVIEW'
                          : `SIDE A · 30S PREVIEW`
                      : 'TDK D-90 · DADROCKS MIXTAPE'}
                  </span>
                  <span className="tabular-nums">
                    {activeDrop
                      ? `${formatSeconds(elapsedSec)} / ${formatSeconds(totalDurationSec)}`
                      : `${unheardTotal} NEW`}
                  </span>
                </div>

                {/* Handwritten Sharpie Line */}
                <div className="px-3 py-2">
                  <p className="font-hand truncate text-2xl font-bold leading-none text-[#17120E] sm:text-[26px]">
                    {activeDrop
                      ? `${activeDrop.title} — ${activeDrop.artist}`
                      : currentMemberId === 'dad'
                        ? 'Mixtape for Dad (Press Tune In!)'
                        : 'Family Mixtape — Side A'}
                  </p>
                  <p className="mt-1 truncate text-[11px] font-medium text-[#5D5143]">
                    {activeDrop?.djIntroNote
                      ? `"${activeDrop.djIntroNote}"`
                      : unheardPickedForYou > 0
                        ? `${unheardPickedForYou} track${unheardPickedForYou === 1 ? '' : 's'} tagged just for you`
                        : 'Hit Tune In or push any family preset below'}
                  </p>
                </div>
              </div>

              {/* Smoked Acrylic Center Tape Window + Spinning Spools */}
              <div className="mx-auto mt-2.5 flex max-w-[300px] items-center justify-between rounded-[4px] border border-[#47423B] bg-[#090807] px-4 py-2 shadow-inner">
                <CassetteReel spinning={isTapeSpinning} tapeRadius={44 - Math.round(progressPct * 0.1)} />

                {/* Tape Progress Bridge */}
                <div className="mx-3 flex-1 text-center">
                  <div className="h-1.5 w-full overflow-hidden rounded-[2px] bg-[#24201B]">
                    <div
                      className="h-full bg-amber-400 transition-[width] duration-200"
                      style={{ width: `${activeDrop ? progressPct : 0}%` }}
                    />
                  </div>
                  <span className="mt-1 block font-mono text-[9px] tracking-widest text-[#8E8477]">
                    {activeDrop
                      ? `TRK ${String(queuePosition + 1).padStart(2, '0')}/${String(Math.max(1, queueLength)).padStart(2, '0')}`
                      : 'CHROME 120μs'}
                  </span>
                </div>

                <CassetteReel spinning={isTapeSpinning} tapeRadius={34 + Math.round(progressPct * 0.1)} />
              </div>

              {/* Bottom Cassette Trapezoid Head Guide */}
              <div className="mx-auto mt-2 flex h-3 w-3/5 items-center justify-around rounded-t-sm border-x border-t border-white/10 bg-[#141311]">
                <span className="h-1.5 w-1.5 rounded-full bg-[#3A352F]" />
                <span className="h-1 w-6 rounded-sm bg-[#2D2924]" />
                <span className="h-1.5 w-1.5 rounded-full bg-[#3A352F]" />
              </div>
            </div>
          </div>

          {/* Mechanical Silver Piano-Key Transport Panel */}
          <div className="flex flex-col gap-3 lg:col-span-5">
            {/* Primary Mechanical TUNE IN / PLAY Lever */}
            <button
              type="button"
              onClick={onTuneIn}
              className="metal-key flex min-h-[60px] w-full items-center justify-between gap-3 rounded-[4px] px-4 py-2.5 text-left"
            >
              <div className="flex items-center gap-3">
                <span
                  aria-hidden="true"
                  className={`h-3 w-3 rounded-full border border-black/50 ${
                    isPlaying
                      ? 'bg-emerald-500 shadow-[0_0_8px_#10b981]'
                      : 'bg-amber-500 shadow-[0_0_8px_#f59e0b]'
                  }`}
                />
                <div>
                  <span className="block font-display text-2xl font-extrabold leading-none tracking-wider uppercase text-[#141210]">
                    {isPlaying ? 'PAUSE DECK' : 'TUNE IN'}
                  </span>
                  <span className="mt-0.5 block font-mono text-[10px] font-semibold uppercase tracking-wider text-[#443E37]">
                    {unheardTotal > 0
                      ? `${unheardTotal} fresh drop${unheardTotal === 1 ? '' : 's'} queued`
                      : 'Weighted family shuffle'}
                  </span>
                </div>
              </div>
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[3px] bg-[#1D1B18] text-amber-400">
                {isPlaying ? (
                  <Pause className="h-4 w-4 fill-current" />
                ) : (
                  <Play className="h-4 w-4 fill-current" />
                )}
              </span>
            </button>

            {/* Secondary Mechanical Transport Keys: PLAY/PAUSE, NEXT, STOP */}
            <div className="grid grid-cols-3 gap-2">
              <button
                type="button"
                onClick={onTogglePlayPause}
                aria-label={isPlaying ? 'Pause' : 'Play'}
                className="metal-key-dark flex min-h-[44px] flex-col items-center justify-center gap-0.5 rounded-[4px] px-2 py-1.5"
              >
                {isPlaying ? <Pause className="h-4 w-4 text-amber-300" /> : <Play className="h-4 w-4 fill-current text-amber-300" />}
                <span className="font-mono text-[9.5px] font-bold tracking-widest uppercase text-[#B9B0A2]">
                  {isPlaying ? 'PAUSE' : 'PLAY'}
                </span>
              </button>
              <button
                type="button"
                onClick={onNextTrack}
                aria-label="Next track"
                className="metal-key-dark flex min-h-[44px] flex-col items-center justify-center gap-0.5 rounded-[4px] px-2 py-1.5"
              >
                <SkipForward className="h-4 w-4 text-[#EAE1D3]" />
                <span className="font-mono text-[9.5px] font-bold tracking-widest uppercase text-[#B9B0A2]">
                  NEXT
                </span>
              </button>
              <button
                type="button"
                onClick={onStop}
                aria-label="Stop"
                className="metal-key-dark flex min-h-[44px] flex-col items-center justify-center gap-0.5 rounded-[4px] px-2 py-1.5"
              >
                <Square className="h-3.5 w-3.5 fill-current text-[#CFC5B4]" />
                <span className="font-mono text-[9.5px] font-bold tracking-widest uppercase text-[#B9B0A2]">
                  STOP
                </span>
              </button>
            </div>

            {/* Hardware Mode Selector Switch */}
            <div
              role="group"
              aria-label="Radio playback mode"
              className="grid grid-cols-2 gap-1 rounded-[4px] border border-black/80 bg-[#121110] p-1 shadow-inner"
            >
              <button
                type="button"
                aria-pressed={playbackMode === 'full_radio'}
                onClick={() => onChangePlaybackMode('full_radio')}
                className={`min-h-[36px] rounded-[2px] px-2 py-1 font-mono text-[10px] font-bold tracking-wider uppercase transition-colors ${
                  playbackMode === 'full_radio'
                    ? 'bg-[#D6CFC2] text-[#141210] shadow-sm'
                    : 'text-[#8F877B] hover:text-[#EAE1D3]'
                }`}
              >
                Full Radio
              </button>
              <button
                type="button"
                aria-pressed={playbackMode === 'intros_only'}
                onClick={() => onChangePlaybackMode('intros_only')}
                className={`min-h-[36px] rounded-[2px] px-2 py-1 font-mono text-[10px] font-bold tracking-wider uppercase transition-colors ${
                  playbackMode === 'intros_only'
                    ? 'bg-[#D6CFC2] text-[#141210] shadow-sm'
                    : 'text-[#8F877B] hover:text-[#EAE1D3]'
                }`}
              >
                Intros Only
              </button>
            </div>

            {/* Open Active Song in Preferred Streaming App */}
            {universalSongUrl && (
              <a
                href={universalSongUrl}
                target="_blank"
                rel="noopener noreferrer"
                onClick={onOpenExternalSong}
                className="metal-key-dark flex min-h-[40px] w-full items-center justify-center gap-2 rounded-[4px] border-amber-400/40 px-3 py-2 font-mono text-[11px] font-bold uppercase tracking-wider text-amber-300 hover:text-amber-200"
              >
                <span className="truncate">Open Full Song in {musicApp.shortName}</span>
                <ExternalLink className="h-3.5 w-3.5 shrink-0" />
              </a>
            )}
          </div>
        </div>

        {/* === BOTTOM STRIP: CAR-STEREO PUSHBUTTON FAMILY PRESETS (01 - 09) === */}
        <div className="mt-4 border-t border-white/10 pt-3">
          <div className="mb-2 flex items-center justify-between font-mono text-[9.5px] font-semibold tracking-[0.16em] uppercase text-[#9A9184]">
            <span>STATION PRESETS · PUSH TO PLAY LATEST</span>
            <span className="flex items-center gap-1.5 text-amber-300">
              <span className="h-1.5 w-1.5 rounded-full bg-amber-400 shadow-[0_0_5px_#f59e0b]" />
              UNHEARD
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
                      : `${m.name} hasn't dropped a song yet`
                  }
                  className={`flex min-h-[38px] flex-col items-start justify-between rounded-[3px] border px-2 py-1 text-left transition-all ${
                    isNowPlayingDj
                      ? 'border-teal-300 bg-[#0D2E33] text-teal-100 shadow-[inset_0_0_10px_rgba(45,212,191,0.3)]'
                      : hasUnheard
                        ? 'metal-key-dark border-amber-400/50 text-[#F4ECDD]'
                        : latest
                          ? 'metal-key-dark text-[#C8BFB0]'
                          : 'border-white/5 bg-[#151412] text-[#5B554D] cursor-default'
                  }`}
                >
                  <div className="flex w-full items-center justify-between">
                    <span className="font-mono text-[9px] opacity-65">0{idx + 1}</span>
                    <span
                      aria-hidden="true"
                      className={`h-1.5 w-1.5 rounded-full ${
                        isNowPlayingDj
                          ? 'bg-teal-300 shadow-[0_0_6px_#5eead4]'
                          : hasUnheard
                            ? 'bg-amber-400 shadow-[0_0_6px_#f59e0b]'
                            : latest
                              ? 'bg-white/25'
                              : 'bg-white/8'
                      }`}
                    />
                  </div>
                  <span className="w-full truncate font-display text-sm font-bold tracking-wide uppercase">
                    {m.name}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Right Walnut Wood Side Cheek */}
      <div aria-hidden="true" className="walnut-wood hidden w-3.5 shrink-0 sm:block" />
    </section>
  );
}