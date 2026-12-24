import { Bell, BellRing, Check, Download, Loader2, Lock, Volume2, VolumeX, X } from 'lucide-react';
import { MUSIC_APPS } from '../data/roster';
import type { FamilyMember, MemberId, MusicAppId, NotifyMode } from '../types/radio';
import { PWAInstallButton } from './PWAInstallButton';

interface SettingsModalProps {
  isOpen: boolean;
  members: readonly FamilyMember[];
  currentMemberId: MemberId;
  currentMusicApp: MusicAppId;
  notifyMode: NotifyMode;
  isPushSubscribed: boolean;
  pushPermission: NotificationPermission | 'unsupported';
  pushConfigured: boolean;
  pushBusy: boolean;
  pushNotice: string | null;
  deckSfxEnabled: boolean;
  onSelectMember: (memberId: MemberId) => void;
  onSelectMusicApp: (app: MusicAppId) => void;
  onChangeNotifyMode: (mode: NotifyMode) => void;
  onEnablePush: () => Promise<void>;
  onSendTestPush: () => Promise<void>;
  onToggleDeckSfx: () => void;
  onExportArchive: () => void;
  onLockStation: () => void;
  onClose: () => void;
}

const NOTIFY_MODES: readonly { id: NotifyMode; label: string; sub: string }[] = [
  { id: 'all', label: 'Everyone', sub: 'All drops' },
  { id: 'tagged', label: 'Just Me', sub: 'When tagged' },
  { id: 'none', label: 'Off', sub: 'Silent' },
];

export function SettingsModal({
  isOpen,
  members,
  currentMemberId,
  currentMusicApp,
  notifyMode,
  isPushSubscribed,
  pushPermission,
  pushConfigured,
  pushBusy,
  pushNotice,
  deckSfxEnabled,
  onSelectMember,
  onSelectMusicApp,
  onChangeNotifyMode,
  onEnablePush,
  onSendTestPush,
  onToggleDeckSfx,
  onExportArchive,
  onLockStation,
  onClose,
}: SettingsModalProps) {
  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/80 p-0 backdrop-blur-sm sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="station-settings-title"
    >
      <div className="receiver-chassis max-h-[92dvh] w-full max-w-lg overflow-y-auto rounded-t-3xl p-5 sm:rounded-3xl sm:p-6">
        <div
          aria-hidden="true"
          className="mx-auto mb-3 h-1.5 w-10 rounded-full bg-[#4A4137] sm:hidden"
        />

        <div className="flex items-center justify-between gap-3 border-b border-amber-200/10 pb-4">
          <div>
            <h2 id="station-settings-title" className="font-display text-2xl font-semibold text-[#F6EFE1]">
              Station Settings
            </h2>
            <p className="mt-0.5 text-xs text-[#A99F8F]">
              Customize your alerts, listener preset, and music player.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close station settings"
            className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl text-[#B7AEA0] hover:bg-white/5 hover:text-[#F6EFE1]"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Drop Notifications Section */}
        <div className="mt-5 rounded-2xl border border-amber-400/25 bg-[#120F0D] p-4">
          <div className="flex items-center justify-between gap-2">
            <h3 className="flex items-center gap-1.5 font-mono text-xs font-semibold uppercase tracking-wider text-amber-300">
              <BellRing className="h-3.5 w-3.5" />
              Drop Notifications
            </h3>
            <span
              className={`rounded-full px-2 py-0.5 font-mono text-[10px] font-semibold ${
                isPushSubscribed && notifyMode !== 'none'
                  ? 'bg-emerald-500/20 text-emerald-300'
                  : 'bg-[#241F1A] text-[#9C9283]'
              }`}
            >
              {isPushSubscribed && notifyMode !== 'none'
                ? 'ACTIVE'
                : notifyMode === 'none'
                  ? 'MUTED'
                  : 'NOT ENABLED'}
            </span>
          </div>

          <p className="mt-1.5 text-xs text-[#B7AEA0]">
            Choose who triggers a push alert on your phone when a song drops:
          </p>

          <div
            role="group"
            aria-label="Notification filter"
            className="mt-3 grid grid-cols-3 gap-1.5"
          >
            {NOTIFY_MODES.map((opt) => {
              const selected = notifyMode === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  aria-pressed={selected}
                  onClick={() => onChangeNotifyMode(opt.id)}
                  className={`flex min-h-[54px] flex-col items-center justify-center rounded-xl border px-2 py-2 text-center transition-colors ${
                    selected
                      ? 'border-amber-400 bg-amber-500/20 text-amber-200'
                      : 'border-amber-200/10 bg-[#1B1713] text-[#C5BAA8] hover:border-amber-400/35'
                  }`}
                >
                  <span className="text-xs font-bold">{opt.label}</span>
                  <span className="mt-0.5 text-[10px] opacity-75">{opt.sub}</span>
                </button>
              );
            })}
          </div>

          {/* Device Permission Action */}
          <div className="mt-3 flex flex-col gap-2 sm:flex-row">
            {pushPermission === 'unsupported' ? (
              <p className="text-[11px] leading-relaxed text-[#A99F8F]">
                On iPhone, open DadRocks.FM from your <strong>Home Screen</strong> to turn on push alerts.
              </p>
            ) : !isPushSubscribed ? (
              <button
                type="button"
                disabled={pushBusy || !pushConfigured}
                onClick={() => void onEnablePush()}
                className="tactile-btn flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl bg-amber-500 px-4 py-2 text-xs font-bold text-[#14110E] hover:bg-amber-400 disabled:opacity-50"
              >
                {pushBusy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Bell className="h-4 w-4" />}
                <span>
                  {pushConfigured
                    ? 'Turn On Alerts on This Phone'
                    : 'Waiting on VAPID Public Key Secret'}
                </span>
              </button>
            ) : (
              <button
                type="button"
                disabled={pushBusy}
                onClick={() => void onSendTestPush()}
                className="flex min-h-[42px] w-full items-center justify-center gap-2 rounded-xl border border-emerald-400/35 bg-emerald-500/12 px-4 py-2 text-xs font-semibold text-emerald-200 hover:bg-emerald-500/20 disabled:opacity-50"
              >
                {pushBusy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <BellRing className="h-3.5 w-3.5" />}
                <span>Send Test Notification to This Phone</span>
              </button>
            )}
          </div>

          {pushNotice && (
            <p className="mt-2.5 text-xs font-medium text-amber-300">{pushNotice}</p>
          )}
        </div>

        {/* Strict Family Roster Selector */}
        <div className="mt-5">
          <h3 className="font-mono text-xs font-semibold uppercase tracking-wider text-amber-300/90">
            Listener (Family Roster)
          </h3>
          <div className="mt-2.5 grid grid-cols-3 gap-2">
            {members.map((member) => {
              const selected = member.id === currentMemberId;
              return (
                <button
                  key={member.id}
                  type="button"
                  onClick={() => onSelectMember(member.id)}
                  className={`flex min-h-[44px] items-center justify-between gap-1.5 rounded-xl border px-3 py-2 text-left text-xs font-semibold transition-colors ${
                    selected
                      ? 'border-amber-400 bg-amber-500/20 text-amber-200'
                      : 'border-amber-200/10 bg-[#1D1814] text-[#D8CFC0] hover:border-amber-400/35'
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
        <div className="mt-5">
          <h3 className="font-mono text-xs font-semibold uppercase tracking-wider text-amber-300/90">
            Music App
          </h3>
          <div className="mt-2.5 grid grid-cols-2 gap-2">
            {MUSIC_APPS.map((app) => {
              const selected = app.id === currentMusicApp;
              return (
                <button
                  key={app.id}
                  type="button"
                  onClick={() => onSelectMusicApp(app.id)}
                  className={`flex min-h-[46px] items-center justify-between gap-2 rounded-xl border px-3.5 py-2.5 text-left text-xs font-semibold transition-colors ${
                    selected
                      ? 'border-amber-400 bg-amber-500/20 text-amber-200'
                      : 'border-amber-200/10 bg-[#1D1814] text-[#D8CFC0] hover:border-amber-400/35'
                  }`}
                >
                  <span className="truncate">{app.name}</span>
                  {selected && <Check className="h-3.5 w-3.5 shrink-0 text-amber-400" />}
                </button>
              );
            })}
          </div>
        </div>

        {/* Stereo Sound FX + PWA + Backup + Lock */}
        <div className="mt-5 space-y-2.5 border-t border-amber-200/10 pt-5">
          <button
            type="button"
            onClick={onToggleDeckSfx}
            className="flex min-h-[44px] w-full items-center justify-between rounded-xl border border-amber-200/10 bg-[#171310] px-4 py-2.5 text-xs font-medium text-[#D8CFC0] hover:border-amber-400/35"
          >
            <span className="flex items-center gap-2">
              {deckSfxEnabled ? (
                <Volume2 className="h-4 w-4 text-amber-400" />
              ) : (
                <VolumeX className="h-4 w-4 text-[#8F8576]" />
              )}
              Analog Stereo Clicks &amp; Tuner Sound
            </span>
            <span className={`font-mono text-[11px] font-bold ${deckSfxEnabled ? 'text-emerald-300' : 'text-[#8F8576]'}`}>
              {deckSfxEnabled ? 'ON' : 'OFF'}
            </span>
          </button>

          <PWAInstallButton variant="panel" />

          <button
            type="button"
            onClick={onExportArchive}
            className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl border border-amber-200/10 bg-[#171310] px-4 py-2.5 text-xs font-medium text-[#D8CFC0] hover:border-amber-400/35 hover:text-amber-200"
          >
            <Download className="h-3.5 w-3.5" />
            Export Family Archive (JSON)
          </button>

          <button
            type="button"
            onClick={onLockStation}
            className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl border border-amber-200/10 bg-[#171310] px-4 py-2.5 text-xs font-medium text-[#A99F8F] hover:border-amber-200/25 hover:text-[#F6EFE1]"
          >
            <Lock className="h-3.5 w-3.5" />
            Lock Station (Return to PIN Keypad)
          </button>
        </div>

        <div className="mt-4">
          <button
            type="button"
            onClick={onClose}
            className="tactile-btn flex min-h-[48px] w-full items-center justify-center rounded-xl bg-amber-500 px-4 py-3 text-sm font-bold text-[#14110E] hover:bg-amber-400"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
}