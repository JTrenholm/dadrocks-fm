import { Check, Download, Lock, X } from 'lucide-react';
import { MUSIC_APPS } from '../data/roster';
import type { FamilyMember, MemberId, MusicAppId } from '../types/radio';
import { PWAInstallButton } from './PWAInstallButton';

interface SettingsModalProps {
  isOpen: boolean;
  members: readonly FamilyMember[];
  currentMemberId: MemberId;
  currentMusicApp: MusicAppId;
  onSelectMember: (memberId: MemberId) => void;
  onSelectMusicApp: (app: MusicAppId) => void;
  onExportArchive: () => void;
  onLockStation: () => void;
  onClose: () => void;
}

export function SettingsModal({
  isOpen,
  members,
  currentMemberId,
  currentMusicApp,
  onSelectMember,
  onSelectMusicApp,
  onExportArchive,
  onLockStation,
  onClose,
}: SettingsModalProps) {
  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/75 p-0 backdrop-blur-sm sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="station-settings-title"
    >
      <div className="cassette-card max-h-[90dvh] w-full max-w-lg overflow-y-auto rounded-t-3xl p-5 sm:rounded-3xl sm:p-6">
        <div
          aria-hidden="true"
          className="mx-auto mb-3 h-1.5 w-10 rounded-full bg-[#3A3A44] sm:hidden"
        />

        <div className="flex items-center justify-between gap-3 border-b border-[#F5F3EE]/8 pb-4">
          <div>
            <h2 id="station-settings-title" className="font-display text-2xl font-semibold text-[#F5F3EE]">
              Station Settings
            </h2>
            <p className="mt-0.5 text-xs text-[#9E988E]">
              Switch listener or change your default music app anytime.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close station settings"
            className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl text-[#A39E93] transition-colors hover:bg-white/5 hover:text-[#F5F3EE]"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Strict Family Roster Selector */}
        <div className="mt-5">
          <h3 className="text-xs font-semibold text-amber-300/90">Listener (Family Roster)</h3>
          <div className="mt-2.5 grid grid-cols-3 gap-2">
            {members.map((member) => {
              const selected = member.id === currentMemberId;
              return (
                <button
                  key={member.id}
                  type="button"
                  onClick={() => onSelectMember(member.id)}
                  className={`flex min-h-[46px] items-center justify-between gap-1.5 rounded-xl border px-3 py-2 text-left text-xs font-semibold transition-colors ${
                    selected
                      ? 'border-amber-400 bg-amber-500/20 text-amber-200'
                      : 'border-[#F5F3EE]/10 bg-[#1B1B20] text-[#D5CFC4] hover:border-amber-500/35'
                  }`}
                >
                  <span className="truncate">{member.name}</span>
                  {selected && <Check className="h-3.5 w-3.5 shrink-0 text-amber-400" />}
                </button>
              );
            })}
          </div>
        </div>

        {/* Music App Selector */}
        <div className="mt-6">
          <h3 className="text-xs font-semibold text-amber-300/90">Music App</h3>
          <div className="mt-2.5 grid grid-cols-2 gap-2">
            {MUSIC_APPS.map((app) => {
              const selected = app.id === currentMusicApp;
              return (
                <button
                  key={app.id}
                  type="button"
                  onClick={() => onSelectMusicApp(app.id)}
                  className={`flex min-h-[48px] items-center justify-between gap-2 rounded-xl border px-3.5 py-2.5 text-left text-xs font-semibold transition-colors ${
                    selected
                      ? 'border-amber-400 bg-amber-500/20 text-amber-200'
                      : 'border-[#F5F3EE]/10 bg-[#1B1B20] text-[#D5CFC4] hover:border-amber-500/35'
                  }`}
                >
                  <span className="truncate">{app.name}</span>
                  {selected && <Check className="h-3.5 w-3.5 shrink-0 text-amber-400" />}
                </button>
              );
            })}
          </div>
        </div>

        {/* Install PWA + Export Backup + Lock */}
        <div className="mt-6 space-y-2.5 border-t border-[#F5F3EE]/8 pt-5">
          <PWAInstallButton variant="panel" />

          <button
            type="button"
            onClick={onExportArchive}
            className="flex min-h-[46px] w-full items-center justify-center gap-2 rounded-xl border border-[#F5F3EE]/10 bg-[#17171B] px-4 py-2.5 text-xs font-medium text-[#D5CFC4] transition-colors hover:border-amber-500/35 hover:text-amber-200"
          >
            <Download className="h-3.5 w-3.5" />
            Export Family Archive (JSON)
          </button>

          <button
            type="button"
            onClick={onLockStation}
            className="flex min-h-[46px] w-full items-center justify-center gap-2 rounded-xl border border-[#F5F3EE]/10 bg-[#17171B] px-4 py-2.5 text-xs font-medium text-[#A39E93] transition-colors hover:border-[#F5F3EE]/25 hover:text-[#F5F3EE]"
          >
            <Lock className="h-3.5 w-3.5" />
            Lock Station (Return to PIN Keypad)
          </button>
        </div>

        <div className="mt-4">
          <button
            type="button"
            onClick={onClose}
            className="flex min-h-[48px] w-full items-center justify-center rounded-xl bg-amber-500 px-4 py-3 text-sm font-semibold text-[#111113] transition-colors hover:bg-amber-400"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
}