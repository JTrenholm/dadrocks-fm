import {
  Bell,
  BellRing,
  Check,
  Download,
  ExternalLink,
  Loader2,
  Lock,
  Palette,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { MUSIC_APPS } from '../data/roster';
import { THEME_PRESETS, type ThemeId } from '../data/themes';
import type { FamilyMember, MemberId, MusicAppId, NotifyMode } from '../types/radio';
import { PWAInstallButton } from './PWAInstallButton';

interface SettingsModalProps {
  isOpen: boolean;
  members: readonly FamilyMember[];
  currentMemberId: MemberId;
  currentMusicApp: MusicAppId;
  currentThemeId: ThemeId;
  notifyMode: NotifyMode;
  isPushSubscribed: boolean;
  pushPermission: NotificationPermission | 'unsupported';
  pushConfigured: boolean;
  pushBusy: boolean;
  pushNotice: string | null;
  chromeFallbackUrl?: string | null;
  deckSfxEnabled: boolean;
  onSelectMember: (memberId: MemberId) => void;
  onSelectMusicApp: (app: MusicAppId) => void;
  onSelectTheme: (themeId: ThemeId) => void;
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
  currentThemeId,
  notifyMode,
  isPushSubscribed,
  pushPermission,
  pushConfigured,
  pushBusy,
  pushNotice,
  chromeFallbackUrl = null,
  deckSfxEnabled,
  onSelectMember,
  onSelectMusicApp,
  onSelectTheme,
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
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/75 p-0 backdrop-blur-sm sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="station-settings-title"
    >
      <div className="receiver-chassis max-h-[92dvh] w-full max-w-lg overflow-y-auto rounded-t-3xl p-5 sm:rounded-3xl sm:p-6">
        <div
          aria-hidden="true"
          className="mx-auto mb-3 h-1.5 w-10 rounded-full bg-[var(--border-strong)] sm:hidden"
        />

        <div className="flex items-center justify-between gap-3 border-b border-[var(--border-subtle)] pb-4">
          <div>
            <h2 id="station-settings-title" className="font-display text-2xl font-semibold text-[var(--text-primary)]">
              Station Settings
            </h2>
            <p className="mt-0.5 text-xs text-[var(--text-muted)]">
              Pick your style, alerts, listener preset, and music app.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close station settings"
            className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl text-[var(--text-secondary)] hover:bg-[var(--surface-elevated)] hover:text-[var(--text-primary)]"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Receiver Style Theme Presets */}
        <div className="mt-5">
          <h3 className="flex items-center gap-1.5 font-mono text-xs font-semibold uppercase tracking-wider text-[var(--accent-text)]">
            <Palette className="h-3.5 w-3.5" />
            Receiver Style
          </h3>
          <p className="mt-1 text-xs text-[var(--text-muted)]">
            Saved on this device only — pick whichever look fits you best.
          </p>
          <div className="mt-2.5 grid grid-cols-2 gap-2 sm:grid-cols-3">
            {THEME_PRESETS.map((preset) => {
              const selected = preset.id === currentThemeId;
              return (
                <button
                  key={preset.id}
                  type="button"
                  aria-pressed={selected}
                  onClick={() => onSelectTheme(preset.id)}
                  className={`hw-btn flex min-h-[60px] flex-col items-start justify-between rounded-xl border p-2.5 text-left ${
                    selected
                      ? 'border-[var(--accent-border)] bg-[var(--accent-soft)]'
                      : 'border-[var(--border-subtle)] bg-[var(--surface-inset)] hover:border-[var(--border-strong)]'
                  }`}
                >
                  <div className="flex w-full items-center justify-between">
                    <div className="flex items-center -space-x-1">
                      {preset.swatches.map((hex, i) => (
                        <span
                          key={i}
                          className="h-3.5 w-3.5 rounded-full border border-black/35"
                          style={{ backgroundColor: hex }}
                        />
                      ))}
                    </div>
                    {selected && <Check className="h-3.5 w-3.5 text-[var(--accent-text)]" />}
                  </div>
                  <span className="text-xs font-semibold text-[var(--text-primary)]">
                    {preset.name}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Drop Notifications */}
        <div className="mt-5 rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface-inset)] p-4">
          <div className="flex items-center justify-between gap-2">
            <h3 className="flex items-center gap-1.5 font-mono text-xs font-semibold uppercase tracking-wider text-[var(--accent-text)]">
              <BellRing className="h-3.5 w-3.5" />
              Drop Notifications
            </h3>
            <span
              className="rounded-full px-2 py-0.5 font-mono text-[10px] font-semibold"
              style={
                isPushSubscribed && notifyMode !== 'none'
                  ? { backgroundColor: 'var(--accent-soft)', color: 'var(--accent-text)' }
                  : { backgroundColor: 'var(--surface-elevated)', color: 'var(--text-muted)' }
              }
            >
              {isPushSubscribed && notifyMode !== 'none'
                ? 'ACTIVE'
                : notifyMode === 'none'
                  ? 'MUTED'
                  : 'NOT ENABLED'}
            </span>
          </div>

          <p className="mt-1.5 text-xs text-[var(--text-secondary)]">
            Choose who triggers a push alert on your phone when a song drops:
          </p>

          <div role="group" aria-label="Notification filter" className="mt-3 grid grid-cols-3 gap-1.5">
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
                      ? 'border-[var(--accent-border)] bg-[var(--accent-soft)] text-[var(--accent-text)]'
                      : 'border-[var(--border-subtle)] bg-[var(--surface)] text-[var(--text-secondary)] hover:border-[var(--border-strong)]'
                  }`}
                >
                  <span className="text-xs font-bold">{opt.label}</span>
                  <span className="mt-0.5 text-[10px] opacity-75">{opt.sub}</span>
                </button>
              );
            })}
          </div>

          <div className="mt-3 flex flex-col gap-2 sm:flex-row">
            {pushPermission === 'unsupported' ? (
              <p className="text-[11px] leading-relaxed text-[var(--text-muted)]">
                On iPhone, open DadRocks.FM from your <strong>Home Screen</strong> to turn on push alerts.
              </p>
            ) : !isPushSubscribed ? (
              <button
                type="button"
                disabled={pushBusy || !pushConfigured}
                onClick={() => void onEnablePush()}
                className="hw-btn btn-accent flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl px-4 py-2 text-xs font-bold disabled:opacity-50"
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
                className="flex min-h-[42px] w-full items-center justify-center gap-2 rounded-xl border border-[var(--accent-border)] bg-[var(--accent-soft)] px-4 py-2 text-xs font-semibold text-[var(--accent-text)] disabled:opacity-50"
              >
                {pushBusy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <BellRing className="h-3.5 w-3.5" />}
                <span>Send Test Notification to This Phone</span>
              </button>
            )}
          </div>

          {pushNotice && (
            <p className="mt-2.5 text-xs font-medium leading-relaxed text-[var(--accent-text)]">
              {pushNotice}
            </p>
          )}

          {chromeFallbackUrl && (
            <a
              href={chromeFallbackUrl}
              className="hw-btn mt-2.5 flex min-h-[40px] w-full items-center justify-center gap-2 rounded-xl border border-[var(--accent-border)] bg-[var(--accent-soft)] px-3 py-2 text-xs font-bold text-[var(--accent-text)]"
            >
              <ExternalLink className="h-3.5 w-3.5 shrink-0" />
              <span>Open in Chrome</span>
            </a>
          )}
        </div>

        {/* Listener Roster */}
        <div className="mt-5">
          <h3 className="font-mono text-xs font-semibold uppercase tracking-wider text-[var(--accent-text)]">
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
                      ? 'border-[var(--accent-border)] bg-[var(--accent-soft)] text-[var(--accent-text)]'
                      : 'border-[var(--border-subtle)] bg-[var(--surface-inset)] text-[var(--text-secondary)] hover:border-[var(--border-strong)]'
                  }`}
                >
                  <span className="truncate">{member.name}</span>
                  {selected && <Check className="h-3.5 w-3.5 shrink-0 text-[var(--accent-text)]" />}
                </button>
              );
            })}
          </div>
        </div>

        {/* Music App */}
        <div className="mt-5">
          <h3 className="font-mono text-xs font-semibold uppercase tracking-wider text-[var(--accent-text)]">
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
                      ? 'border-[var(--accent-border)] bg-[var(--accent-soft)] text-[var(--accent-text)]'
                      : 'border-[var(--border-subtle)] bg-[var(--surface-inset)] text-[var(--text-secondary)] hover:border-[var(--border-strong)]'
                  }`}
                >
                  <span className="truncate">{app.name}</span>
                  {selected && <Check className="h-3.5 w-3.5 shrink-0 text-[var(--accent-text)]" />}
                </button>
              );
            })}
          </div>
        </div>

        {/* Utility Controls */}
        <div className="mt-5 space-y-2.5 border-t border-[var(--border-subtle)] pt-5">
          <button
            type="button"
            onClick={onToggleDeckSfx}
            className="flex min-h-[44px] w-full items-center justify-between rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-inset)] px-4 py-2.5 text-xs font-medium text-[var(--text-secondary)] hover:border-[var(--border-strong)]"
          >
            <span className="flex items-center gap-2">
              {deckSfxEnabled ? (
                <Volume2 className="h-4 w-4 text-[var(--accent-text)]" />
              ) : (
                <VolumeX className="h-4 w-4 text-[var(--text-muted)]" />
              )}
              Analog Stereo Clicks &amp; Tuner Sound
            </span>
            <span className={`font-mono text-[11px] font-bold ${deckSfxEnabled ? 'text-[var(--accent-text)]' : 'text-[var(--text-muted)]'}`}>
              {deckSfxEnabled ? 'ON' : 'OFF'}
            </span>
          </button>

          <PWAInstallButton variant="panel" />

          <button
            type="button"
            onClick={onExportArchive}
            className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-inset)] px-4 py-2.5 text-xs font-medium text-[var(--text-secondary)] hover:border-[var(--accent-border)] hover:text-[var(--text-primary)]"
          >
            <Download className="h-3.5 w-3.5" />
            Export Family Archive (JSON)
          </button>

          <button
            type="button"
            onClick={onLockStation}
            className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-inset)] px-4 py-2.5 text-xs font-medium text-[var(--text-muted)] hover:border-[var(--border-strong)] hover:text-[var(--text-primary)]"
          >
            <Lock className="h-3.5 w-3.5" />
            Lock Station (Return to PIN Keypad)
          </button>
        </div>

        <div className="mt-4">
          <button
            type="button"
            onClick={onClose}
            className="hw-btn btn-accent flex min-h-[48px] w-full items-center justify-center rounded-xl px-4 py-3 text-sm font-bold"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
}