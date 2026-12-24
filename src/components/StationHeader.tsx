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
    <header className="relative z-20 border-b border-[#EFE8DC]/10 bg-[#141210]">
      <div className="mx-auto flex h-15 max-w-5xl items-center justify-between gap-3 px-4 sm:px-6">
        <div className="flex min-w-0 items-center gap-2.5">
          <span
            aria-hidden="true"
            className={`h-2.5 w-2.5 shrink-0 rounded-full ${
              isPlaying
                ? 'bg-red-500 shadow-[0_0_9px_rgba(239,68,68,0.85)]'
                : 'bg-amber-400 animate-on-air-glow'
            }`}
          />
          <span className="font-display text-xl font-semibold tracking-tight text-[#EFE8DC] whitespace-nowrap">
            DadRocks.FM
          </span>
          <span className="hidden font-mono text-[11px] font-medium tracking-wider text-amber-300/80 sm:inline">
            19.76 FM
          </span>
        </div>

        <div className="flex shrink-0 items-center gap-2">
          <button
            type="button"
            onClick={onOpenSettings}
            aria-label={`Current listener ${currentMember.name} using ${currentApp.shortName}. Open settings`}
            className="hw-btn flex min-h-[40px] items-center gap-2 rounded-lg border border-[#EFE8DC]/12 bg-[#1E1B17] pl-1.5 pr-3 text-xs font-semibold text-[#EFE8DC] hover:border-amber-400/40"
          >
            <span
              className={`flex h-6 w-6 items-center justify-center rounded-md font-mono text-[10px] font-bold ${
                currentMember.isHost
                  ? 'bg-amber-400 text-[#141210]'
                  : 'bg-[#2C2722] text-amber-300'
              }`}
            >
              {currentMember.initials}
            </span>
            <span className="max-w-[90px] truncate whitespace-nowrap">{currentMember.name}</span>
            <span
              title={alertsActive ? 'Drop alerts active' : 'Drop alerts off'}
              className={alertsActive ? 'text-amber-300' : 'text-[#7F776B]'}
            >
              {alertsActive ? <Bell className="h-3.5 w-3.5" /> : <BellOff className="h-3.5 w-3.5" />}
            </span>
          </button>

          <button
            type="button"
            onClick={onOpenSettings}
            aria-label="Station settings"
            className="hw-btn flex min-h-[40px] min-w-[40px] items-center justify-center rounded-lg border border-[#EFE8DC]/12 bg-[#1E1B17] text-[#B8AFA1] hover:border-amber-400/40 hover:text-[#EFE8DC]"
          >
            <Settings className="h-4 w-4" />
          </button>
        </div>
      </div>
    </header>
  );
}