import { Settings } from 'lucide-react';
import type { FamilyMember, MusicAppOption } from '../types/radio';

interface StationHeaderProps {
  currentMember: FamilyMember;
  currentApp: MusicAppOption;
  onOpenSettings: () => void;
}

export function StationHeader({
  currentMember,
  currentApp,
  onOpenSettings,
}: StationHeaderProps) {
  return (
    <header className="sticky top-0 z-30 border-b border-[#F5F3EE]/8 bg-[#111113]/90 backdrop-blur-md">
      <div className="mx-auto flex h-16 max-w-5xl items-center justify-between gap-4 px-4 sm:px-6">
        {/* Brand + Glowing Amber ON AIR Indicator */}
        <div className="flex min-w-0 items-center gap-3">
          <div className="flex items-center gap-2.5">
            <span
              aria-hidden="true"
              className="h-2.5 w-2.5 shrink-0 rounded-full bg-amber-400 animate-on-air-glow"
            />
            <span className="font-display text-xl font-semibold tracking-tight text-[#F5F3EE] whitespace-nowrap">
              DadRocks.FM
            </span>
          </div>
          <span className="hidden font-mono text-[11px] font-medium tracking-wider text-amber-400/90 sm:inline">
            ON AIR
          </span>
        </div>

        {/* Current User Badge + Gear Settings Trigger */}
        <div className="flex shrink-0 items-center gap-2">
          <button
            type="button"
            onClick={onOpenSettings}
            aria-label={`Current listener ${currentMember.name} using ${currentApp.shortName}. Open settings`}
            className="flex min-h-[44px] items-center gap-2 rounded-full border border-[#F5F3EE]/12 bg-[#1B1B1F] pl-1.5 pr-3.5 text-sm font-medium text-[#F5F3EE] transition-colors hover:border-amber-500/40 hover:bg-[#232329] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-400"
          >
            <span
              className={`flex h-7 w-7 items-center justify-center rounded-full font-mono text-[11px] font-semibold ${
                currentMember.isHost
                  ? 'bg-amber-500 text-[#111113]'
                  : 'bg-amber-500/20 text-amber-300'
              }`}
            >
              {currentMember.initials}
            </span>
            <span className="max-w-[100px] truncate whitespace-nowrap">{currentMember.name}</span>
          </button>

          <button
            type="button"
            onClick={onOpenSettings}
            aria-label="Station settings"
            className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl border border-[#F5F3EE]/10 bg-[#1B1B1F] text-[#B8B2A6] transition-colors hover:border-amber-500/40 hover:bg-[#232329] hover:text-amber-300 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-400"
          >
            <Settings className="h-5 w-5" />
          </button>
        </div>
      </div>
    </header>
  );
}
