import { Bell, BellOff, Settings } from 'lucide-react';
import type { FamilyMember, MusicAppOption, NotifyMode } from '../types/radio';

interface StationHeaderProps {
  currentMember: FamilyMember;
  currentApp: MusicAppOption;
  isPlaying: boolean;
  isPushSubscribed: boolean;
  notifyMode: NotifyMode;
  onOpenSettings: () => void;
}

export function StationHeader({
  currentMember,
  currentApp,
  isPlaying,
  isPushSubscribed,
  notifyMode,
  onOpenSettings,
}: StationHeaderProps) {
  const alertsActive = isPushSubscribed && notifyMode !== 'none';

  return (
    <header className="sticky top-0 z-30 border-b border-amber-200/12 bg-[#14110E]/92 backdrop-blur-md">
      <div className="mx-auto flex h-16 max-w-5xl items-center justify-between gap-3 px-4 sm:px-6">
        {/* Vintage Receiver Faceplate Badge */}
        <div className="flex min-w-0 items-center gap-2.5 sm:gap-3">
          <div className="flex items-center gap-2">
            <span
              aria-hidden="true"
              className={`h-2.5 w-2.5 shrink-0 rounded-full ${
                isPlaying
                  ? 'bg-emerald-400 animate-stereo-glow'
                  : 'bg-amber-400 animate-on-air-glow'
              }`}
            />
            <span className="font-display text-xl font-semibold tracking-tight text-[#F6EFE1] whitespace-nowrap">
              DadRocks.FM
            </span>
          </div>

          <span className="hidden items-center gap-1.5 rounded-md border border-amber-400/25 bg-[#0C0B09] px-2 py-0.5 font-mono text-[11px] font-semibold tracking-wider text-amber-300 sm:inline-flex">
            <span>19.76 FM</span>
            {isPlaying && (
              <>
                <span className="text-amber-500/40">·</span>
                <span className="text-emerald-300">STEREO</span>
              </>
            )}
          </span>
        </div>

        {/* Listener Pill + Alert Status + Settings */}
        <div className="flex shrink-0 items-center gap-2">
          <button
            type="button"
            onClick={onOpenSettings}
            aria-label={`Current listener ${currentMember.name} using ${currentApp.shortName}. Open settings`}
            className="tactile-btn flex min-h-[42px] items-center gap-2 rounded-full border border-amber-200/15 bg-[#211C17] pl-1.5 pr-3 text-sm font-medium text-[#F6EFE1] hover:border-amber-400/45"
          >
            <span
              className={`flex h-7 w-7 items-center justify-center rounded-full font-mono text-[11px] font-bold ${
                currentMember.isHost
                  ? 'bg-amber-500 text-[#14110E]'
                  : 'bg-amber-500/20 text-amber-300'
              }`}
            >
              {currentMember.initials}
            </span>
            <span className="max-w-[92px] truncate whitespace-nowrap">{currentMember.name}</span>
            <span
              title={alertsActive ? 'Drop alerts active' : 'Drop alerts off'}
              className={alertsActive ? 'text-emerald-300' : 'text-[#8B8172]'}
            >
              {alertsActive ? <Bell className="h-3.5 w-3.5" /> : <BellOff className="h-3.5 w-3.5" />}
            </span>
          </button>

          <button
            type="button"
            onClick={onOpenSettings}
            aria-label="Station settings"
            className="tactile-btn flex min-h-[42px] min-w-[42px] items-center justify-center rounded-xl border border-amber-200/12 bg-[#211C17] text-[#C5BAA8] hover:border-amber-400/45 hover:text-amber-300"
          >
            <Settings className="h-5 w-5" />
          </button>
        </div>
      </div>
    </header>
  );
}