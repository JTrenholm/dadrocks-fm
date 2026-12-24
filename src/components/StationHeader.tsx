import { useEffect, useRef, useState } from 'react';
import { Bell, BellOff, Check, Palette, Settings } from 'lucide-react';
import { THEME_PRESETS, type ThemeId } from '../data/themes';
import type { FamilyMember, MusicAppOption, NotifyMode } from '../types/radio';

interface StationHeaderProps {
  currentMember: FamilyMember;
  currentApp: MusicAppOption;
  currentThemeId: ThemeId;
  isPlaying: boolean;
  isPushSubscribed: boolean;
  notifyMode: NotifyMode;
  onSelectTheme: (themeId: ThemeId) => void;
  onOpenSettings: () => void;
}

export function StationHeader({
  currentMember,
  currentApp,
  currentThemeId,
  isPlaying,
  isPushSubscribed,
  notifyMode,
  onSelectTheme,
  onOpenSettings,
}: StationHeaderProps) {
  const [isPaletteOpen, setIsPaletteOpen] = useState(false);
  const popoverRef = useRef<HTMLDivElement | null>(null);
  const alertsActive = isPushSubscribed && notifyMode !== 'none';

  useEffect(() => {
    if (!isPaletteOpen) return;
    const onOutside = (e: MouseEvent) => {
      if (popoverRef.current && !popoverRef.current.contains(e.target as Node)) {
        setIsPaletteOpen(false);
      }
    };
    window.addEventListener('mousedown', onOutside);
    return () => window.removeEventListener('mousedown', onOutside);
  }, [isPaletteOpen]);

  return (
    <header className="relative z-20 border-b border-[var(--border-subtle)] bg-[var(--header-bg)]">
      <div className="mx-auto flex h-15 max-w-5xl items-center justify-between gap-3 px-4 sm:px-6">
        <div className="flex min-w-0 items-center gap-2.5">
          <span
            aria-hidden="true"
            className="h-2.5 w-2.5 shrink-0 rounded-full animate-on-air-glow"
            style={{ backgroundColor: isPlaying ? 'var(--rec-dot)' : 'var(--accent)' }}
          />
          <span className="font-display text-xl font-semibold tracking-tight text-[var(--text-primary)] whitespace-nowrap">
            DadRocks.FM
          </span>
          <span className="hidden font-mono text-[11px] font-medium tracking-wider text-[var(--accent-text)] sm:inline">
            19.76 FM
          </span>
        </div>

        <div className="flex shrink-0 items-center gap-2">
          {/* Quick Style Picker Popover */}
          <div className="relative" ref={popoverRef}>
            <button
              type="button"
              onClick={() => setIsPaletteOpen((o) => !o)}
              aria-label="Choose receiver style theme"
              aria-expanded={isPaletteOpen}
              className="hw-btn flex min-h-[38px] items-center gap-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--surface)] px-2.5 text-xs font-medium text-[var(--text-secondary)] hover:border-[var(--accent-border)] hover:text-[var(--text-primary)]"
            >
              <Palette className="h-4 w-4 text-[var(--accent-text)]" />
              <span className="hidden sm:inline">Style</span>
            </button>

            {isPaletteOpen && (
              <div className="cassette-card absolute right-0 top-11 z-40 w-60 rounded-xl p-2.5 shadow-2xl">
                <p className="px-2 pb-1.5 font-mono text-[10px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                  Receiver Style
                </p>
                <div className="space-y-1">
                  {THEME_PRESETS.map((preset) => {
                    const selected = preset.id === currentThemeId;
                    return (
                      <button
                        key={preset.id}
                        type="button"
                        onClick={() => {
                          onSelectTheme(preset.id);
                          setIsPaletteOpen(false);
                        }}
                        className={`flex w-full items-center justify-between gap-2 rounded-lg border px-2.5 py-2 text-left transition-colors ${
                          selected
                            ? 'border-[var(--accent-border)] bg-[var(--accent-soft)]'
                            : 'border-transparent hover:bg-[var(--surface-elevated)]'
                        }`}
                      >
                        <div className="flex min-w-0 items-center gap-2.5">
                          <div className="flex shrink-0 items-center -space-x-1">
                            {preset.swatches.map((hex, i) => (
                              <span
                                key={i}
                                className="h-3.5 w-3.5 rounded-full border border-black/35"
                                style={{ backgroundColor: hex }}
                              />
                            ))}
                          </div>
                          <div className="min-w-0">
                            <p className="truncate text-xs font-semibold text-[var(--text-primary)]">
                              {preset.name}
                            </p>
                            <p className="truncate text-[10px] text-[var(--text-muted)]">
                              {preset.vibe}
                            </p>
                          </div>
                        </div>
                        {selected && <Check className="h-3.5 w-3.5 shrink-0 text-[var(--accent-text)]" />}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={onOpenSettings}
            aria-label={`Current listener ${currentMember.name} using ${currentApp.shortName}. Open settings`}
            className="hw-btn flex min-h-[38px] items-center gap-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--surface)] pl-1.5 pr-3 text-xs font-semibold text-[var(--text-primary)] hover:border-[var(--accent-border)]"
          >
            <span
              className="flex h-6 w-6 items-center justify-center rounded-md font-mono text-[10px] font-bold"
              style={
                currentMember.isHost
                  ? { backgroundColor: 'var(--accent)', color: 'var(--btn-primary-fg)' }
                  : { backgroundColor: 'var(--surface-elevated)', color: 'var(--accent-text)' }
              }
            >
              {currentMember.initials}
            </span>
            <span className="max-w-[82px] truncate whitespace-nowrap">{currentMember.name}</span>
            <span
              title={alertsActive ? 'Drop alerts active' : 'Drop alerts off'}
              className={alertsActive ? 'text-[var(--accent-text)]' : 'text-[var(--text-muted)]'}
            >
              {alertsActive ? <Bell className="h-3.5 w-3.5" /> : <BellOff className="h-3.5 w-3.5" />}
            </span>
          </button>

          <button
            type="button"
            onClick={onOpenSettings}
            aria-label="Station settings"
            className="hw-btn flex min-h-[38px] min-w-[38px] items-center justify-center rounded-lg border border-[var(--border-subtle)] bg-[var(--surface)] text-[var(--text-secondary)] hover:border-[var(--accent-border)] hover:text-[var(--text-primary)]"
          >
            <Settings className="h-4 w-4" />
          </button>
        </div>
      </div>
    </header>
  );
}