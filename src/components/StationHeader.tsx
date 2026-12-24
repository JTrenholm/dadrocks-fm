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
    <header className="sticky top-0 z-30 border-b-2 border-[#0B0907] bg-gradient-to-b from-[#2B2926] to-[#1D1B19] shadow-[0_6px_18px_rgba(0,0,0,0.65)]">
      <div className="mx-auto flex h-14 max-w-5xl items-center justify-between gap-3 px-4 sm:px-6">
        {/* Engraved Metal Nameplate + Pilot Jewel Lamp */}
        <div className="flex min-w-0 items-center gap-3">
          <span
            aria-hidden="true"
            className={`h-3 w-3 shrink-0 rounded-full border border-black/70 ${
              isPlaying
                ? 'bg-red-500 shadow-[0_0_10px_2px_rgba(239,68,68,0.9)]'
                : 'bg-amber-400 animate-on-air-glow'
            }`}
          />
          <div className="flex items-baseline gap-2.5">
            <span className="font-display text-2xl font-extrabold tracking-[0.06em] uppercase text-[#F4ECDD] whitespace-nowrap">
              DADROCKS.FM
            </span>
            <span className="hidden font-mono text-[10px] font-semibold tracking-[0.2em] text-teal-300/80 uppercase sm:inline">
              EST. 1976 · HI-FI
            </span>
          </div>
        </div>

        {/* Machined Listener Switch + Settings */}
        <div className="flex shrink-0 items-center gap-2">
          <button
            type="button"
            onClick={onOpenSettings}
            aria-label={`Current listener ${currentMember.name} using ${currentApp.shortName}. Open settings`}
            className="metal-key-dark flex min-h-[38px] items-center gap-2 rounded-md px-2.5 py-1 text-xs font-semibold text-[#F4ECDD]"
          >
            <span className="font-mono text-[10px] font-bold uppercase tracking-wider text-amber-300">
              {currentMember.isHost ? 'HOST' : 'DJ'}
            </span>
            <span className="max-w-[88px] truncate whitespace-nowrap">{currentMember.name}</span>
            <span
              title={alertsActive ? 'Drop alerts active' : 'Drop alerts off'}
              className={alertsActive ? 'text-teal-300' : 'text-[#8C8377]'}
            >
              {alertsActive ? <Bell className="h-3.5 w-3.5" /> : <BellOff className="h-3.5 w-3.5" />}
            </span>
          </button>

          <button
            type="button"
            onClick={onOpenSettings}
            aria-label="Station settings"
            className="metal-key-dark flex min-h-[38px] min-w-[38px] items-center justify-center rounded-md text-[#CFC5B4] hover:text-amber-300"
          >
            <Settings className="h-4 w-4" />
          </button>
        </div>
      </div>
    </header>
  );
}