import { useState } from 'react';
import {
  Ban,
  Bell,
  BellRing,
  Check,
  Download,
  ExternalLink,
  KeyRound,
  Loader2,
  Lock,
  Palette,
  Share2,
  UserPlus,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { MUSIC_APPS } from '../data/roster';
import { IPHONE_SHARE_SHORTCUT_URL } from '../config/shareShortcut';
import { THEME_PRESETS, type ThemeId } from '../data/themes';
import type { FamilyMember, MemberId, MusicAppId, NotifyMode, RadioDrop } from '../types/radio';
import { PWAInstallButton } from './PWAInstallButton';

interface SettingsModalProps {
  isOpen: boolean;
  members: readonly FamilyMember[];
  currentMemberId: MemberId;
  currentMusicApp: MusicAppId;
  currentThemeId: ThemeId;
  verifiedMemberPins: Record<string, string>;
  notifyMode: NotifyMode;
  isPushSubscribed: boolean;
  pushPermission: NotificationPermission | 'unsupported';
  pushConfigured: boolean;
  pushBusy: boolean;
  pushNotice: string | null;
  chromeFallbackUrl?: string | null;
  deckSfxEnabled: boolean;
  isDev?: boolean;
  canDevSwitch?: boolean;
  showDevControls?: boolean;
  devModeEnabled?: boolean;
  onToggleDevMode?: () => void;
  devSyncError?: string | null;
  onTestHeardSync?: () => Promise<string>;
  excludedDrops?: readonly RadioDrop[];
  onRestoreExcludedDrop?: (dropId: string) => void;
  onClearExcludedDrops?: () => void;
  onSelectMember: (memberId: MemberId, enteredPin?: string) => void;
  onUpdatePersonalPin: (memberId: MemberId, newPin: string | null) => Promise<void>;
  onAddFamilyMember: (name: string) => Promise<FamilyMember>;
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
  verifiedMemberPins,
  notifyMode,
  isPushSubscribed,
  pushPermission,
  pushConfigured,
  pushBusy,
  pushNotice,
  chromeFallbackUrl = null,
  deckSfxEnabled,
  isDev = false,
  canDevSwitch = false,
  showDevControls = false,
  devModeEnabled = true,
  onToggleDevMode,
  devSyncError = null,
  onTestHeardSync,
  excludedDrops = [],
  onRestoreExcludedDrop,
  onClearExcludedDrops,
  onSelectMember,
  onUpdatePersonalPin,
  onAddFamilyMember,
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
  const [pendingSwitchMember, setPendingSwitchMember] = useState<FamilyMember | null>(null);
  const [switchPinDraft, setSwitchPinDraft] = useState('');
  const [switchPinError, setSwitchPinError] = useState<string | null>(null);

  const [ownPinDraft, setOwnPinDraft] = useState('');
  const [ownPinBusy, setOwnPinBusy] = useState(false);
  const [ownPinNotice, setOwnPinNotice] = useState<string | null>(null);

  const [newMemberName, setNewMemberName] = useState('');
  const [addMemberBusy, setAddMemberBusy] = useState(false);
  const [addMemberNotice, setAddMemberNotice] = useState<string | null>(null);
  const [syncTestBusy, setSyncTestBusy] = useState(false);
  const [syncTestResult, setSyncTestResult] = useState<string | null>(null);

  if (!isOpen) return null;

  const currentMember = members.find((m) => m.id === currentMemberId);
  const isDad = currentMemberId === 'dad' || isDev || canDevSwitch;

  const handleMemberTileClick = (member: FamilyMember) => {
    if (member.id === currentMemberId) return;
    setSwitchPinError(null);
    setSwitchPinDraft('');

    // DEV session bypasses all personal PIN prompts for instant testing
    if (isDev || canDevSwitch) {
      setPendingSwitchMember(null);
      onSelectMember(member.id, member.personalPin ?? undefined);
      return;
    }

    // Already verified on this device? Switch right away
    if (member.personalPin && verifiedMemberPins[member.id] === member.personalPin) {
      setPendingSwitchMember(null);
      onSelectMember(member.id, member.personalPin);
      return;
    }

    // Require entering their PIN (or creating one if they haven't yet)
    setPendingSwitchMember(member);
  };

  const handleConfirmSwitch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pendingSwitchMember) return;
    const clean = switchPinDraft.replace(/\D/g, '');
    if (clean.length !== 4) {
      setSwitchPinError('Enter 4 digits.');
      return;
    }
    if (pendingSwitchMember.personalPin) {
      if (clean !== pendingSwitchMember.personalPin) {
        setSwitchPinError(`Wrong PIN for ${pendingSwitchMember.name}.`);
        setSwitchPinDraft('');
        return;
      }
      onSelectMember(pendingSwitchMember.id, clean);
      setPendingSwitchMember(null);
      setSwitchPinDraft('');
      return;
    }

    // Member had no PIN yet — save this new 4-digit PIN and switch
    await onUpdatePersonalPin(pendingSwitchMember.id, clean);
    onSelectMember(pendingSwitchMember.id, clean);
    setPendingSwitchMember(null);
    setSwitchPinDraft('');
  };

  const handleSaveOwnPin = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = ownPinDraft.replace(/\D/g, '');
    if (clean.length !== 4) {
      setOwnPinNotice('Enter exactly 4 numbers.');
      return;
    }
    setOwnPinBusy(true);
    setOwnPinNotice(null);
    try {
      await onUpdatePersonalPin(currentMemberId, clean);
      setOwnPinDraft('');
      setOwnPinNotice('Personal 4-digit PIN saved!');
    } catch {
      setOwnPinNotice('Could not save PIN right now.');
    } finally {
      setOwnPinBusy(false);
    }
  };

  const handleAddMemberSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = newMemberName.trim();
    if (!clean || addMemberBusy) return;
    setAddMemberBusy(true);
    setAddMemberNotice(null);
    try {
      const created = await onAddFamilyMember(clean);
      setNewMemberName('');
      setAddMemberNotice(
        `Added ${created.name} to the family dial! Majority vault vote is now ${
          Math.floor((members.length + 1) / 2) + 1
        } of ${members.length + 1}.`
      );
    } catch {
      setAddMemberNotice('Could not add member — make sure Step 1 SQL ran in Supabase.');
    } finally {
      setAddMemberBusy(false);
    }
  };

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
              Pick your style, alerts, personal login, and family roster.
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
          <div className="mt-2.5 grid grid-cols-2 gap-2 sm:grid-cols-3">
            {THEME_PRESETS.map((preset) => {
              const selected = preset.id === currentThemeId;
              return (
                <button
                  key={preset.id}
                  type="button"
                  aria-pressed={selected}
                  onClick={() => onSelectTheme(preset.id)}
                  className={`hw-btn flex min-h-[58px] flex-col items-start justify-between rounded-xl border p-2.5 text-left ${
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

        {/* Personal 4-Digit Account PIN */}
        <div className="mt-5 rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface-inset)] p-4">
          <h3 className="flex items-center gap-1.5 font-mono text-xs font-semibold uppercase tracking-wider text-[var(--accent-text)]">
            <KeyRound className="h-3.5 w-3.5" />
            {currentMember?.name}&apos;s Personal PIN
          </h3>
          <p className="mt-1 text-xs text-[var(--text-secondary)]">
            {currentMember?.personalPin
              ? 'Your account is protected with a 4-digit personal PIN. Enter 4 new digits below to change it.'
              : 'Set a personal 4-digit PIN so nobody else can hop onto your account and drop songs as you.'}
          </p>
          <form onSubmit={(e) => void handleSaveOwnPin(e)} className="mt-2.5 flex items-center gap-2">
            <input
              type="password"
              inputMode="numeric"
              pattern="[0-9]*"
              maxLength={4}
              value={ownPinDraft}
              onChange={(e) => setOwnPinDraft(e.target.value.replace(/\D/g, '').slice(0, 4))}
              placeholder="New 4-digit PIN"
              className="min-h-[40px] flex-1 rounded-xl border border-[var(--border-subtle)] bg-[var(--surface)] px-3 py-2 font-mono text-xs tracking-widest text-[var(--text-primary)] placeholder:tracking-normal placeholder:text-[var(--text-muted)] focus:border-[var(--accent-border)] focus:outline-none"
            />
            <button
              type="submit"
              disabled={ownPinBusy || ownPinDraft.length !== 4}
              className="hw-btn btn-accent min-h-[40px] rounded-xl px-4 py-2 text-xs font-bold disabled:opacity-45"
            >
              {ownPinBusy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : 'Save PIN'}
            </button>
          </form>
          {ownPinNotice && (
            <p className="mt-2 text-xs font-medium text-[var(--accent-text)]">{ownPinNotice}</p>
          )}
        </div>

        {/* Listener Roster + Personal PIN Switch Verification + Add Family Member */}
        <div className="mt-5">
          <h3 className="font-mono text-xs font-semibold uppercase tracking-wider text-[var(--accent-text)]">
            Family Roster ({members.length})
          </h3>
          <div className="mt-2.5 grid grid-cols-3 gap-2">
            {members.map((member) => {
              const selected = member.id === currentMemberId;
              return (
                <button
                  key={member.id}
                  type="button"
                  onClick={() => handleMemberTileClick(member)}
                  className={`flex min-h-[44px] items-center justify-between gap-1.5 rounded-xl border px-3 py-2 text-left text-xs font-semibold transition-colors ${
                    selected
                      ? 'border-[var(--accent-border)] bg-[var(--accent-soft)] text-[var(--accent-text)]'
                      : 'border-[var(--border-subtle)] bg-[var(--surface-inset)] text-[var(--text-secondary)] hover:border-[var(--border-strong)]'
                  }`}
                >
                  <span className="truncate">{member.name}</span>
                  {selected ? (
                    <Check className="h-3.5 w-3.5 shrink-0 text-[var(--accent-text)]" />
                  ) : member.personalPin ? (
                    <Lock className="h-3 w-3 shrink-0 opacity-45" />
                  ) : null}
                </button>
              );
            })}
          </div>

          {pendingSwitchMember && (
            <form
              onSubmit={(e) => void handleConfirmSwitch(e)}
              className="mt-3 rounded-xl border border-[var(--accent-border)] bg-[var(--accent-soft)] p-3"
            >
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs font-semibold text-[var(--accent-text)]">
                  {pendingSwitchMember.personalPin
                    ? `Enter ${pendingSwitchMember.name}'s 4-digit PIN to switch`
                    : `Set a 4-digit PIN for ${pendingSwitchMember.name}`}
                </p>
                <button
                  type="button"
                  onClick={() => setPendingSwitchMember(null)}
                  className="text-xs text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                >
                  Cancel
                </button>
              </div>
              <div className="mt-2 flex items-center gap-2">
                <input
                  type="password"
                  inputMode="numeric"
                  pattern="[0-9]*"
                  maxLength={4}
                  autoFocus
                  value={switchPinDraft}
                  onChange={(e) => {
                    setSwitchPinError(null);
                    setSwitchPinDraft(e.target.value.replace(/\D/g, '').slice(0, 4));
                  }}
                  placeholder="••••"
                  className="min-h-[38px] flex-1 rounded-lg border border-[var(--accent-border)] bg-[var(--surface-inset)] px-3 font-mono text-sm tracking-[0.35em] text-[var(--text-primary)] focus:outline-none"
                />
                <button
                  type="submit"
                  disabled={switchPinDraft.length !== 4}
                  className="hw-btn btn-accent min-h-[38px] rounded-lg px-3.5 text-xs font-bold disabled:opacity-45"
                >
                  Switch
                </button>
              </div>
              {switchPinError && (
                <p className="mt-1.5 text-xs font-medium text-[var(--accent-text)]">{switchPinError}</p>
              )}
              {isDad && pendingSwitchMember.personalPin && (
                <button
                  type="button"
                  onClick={async () => {
                    await onUpdatePersonalPin(pendingSwitchMember.id, null);
                    setPendingSwitchMember({ ...pendingSwitchMember, personalPin: null });
                    setSwitchPinError(`Cleared ${pendingSwitchMember.name}'s forgotten PIN.`);
                  }}
                  className="mt-2 text-[11px] font-medium text-[var(--text-secondary)] underline underline-offset-2 hover:text-[var(--text-primary)]"
                >
                  Host override: Reset {pendingSwitchMember.name}&apos;s forgotten PIN
                </button>
              )}
            </form>
          )}

          {/* Easy + Add Family Member (for future spouses / family additions) */}
          <form
            onSubmit={(e) => void handleAddMemberSubmit(e)}
            className="mt-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-inset)] p-3"
          >
            <label
              htmlFor="add-family-member-input"
              className="flex items-center gap-1.5 text-xs font-semibold text-[var(--text-secondary)]"
            >
              <UserPlus className="h-3.5 w-3.5 text-[var(--accent-text)]" />
              Add New Family Member
            </label>
            <div className="mt-2 flex items-center gap-2">
              <input
                id="add-family-member-input"
                type="text"
                maxLength={28}
                value={newMemberName}
                onChange={(e) => setNewMemberName(e.target.value)}
                placeholder="First name (e.g. Jordan)"
                className="min-h-[40px] flex-1 rounded-xl border border-[var(--border-subtle)] bg-[var(--surface)] px-3 py-2 text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--accent-border)] focus:outline-none"
              />
              <button
                type="submit"
                disabled={addMemberBusy || !newMemberName.trim()}
                className="hw-btn btn-accent min-h-[40px] rounded-xl px-3.5 py-2 text-xs font-bold disabled:opacity-45"
              >
                {addMemberBusy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : 'Add'}
              </button>
            </div>
            {addMemberNotice && (
              <p className="mt-2 text-xs text-[var(--accent-text)]">{addMemberNotice}</p>
            )}
          </form>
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

        {/* Share Directly from Music Apps */}
        <div className="mt-5 rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface-inset)] p-4">
          <h3 className="flex items-center gap-1.5 font-mono text-xs font-semibold uppercase tracking-wider text-[var(--accent-text)]">
            <Share2 className="h-3.5 w-3.5" />
            Share Directly from Music Apps
          </h3>
          {IPHONE_SHARE_SHORTCUT_URL ? (
            <>
              <p className="mt-1 text-xs leading-relaxed text-[var(--text-secondary)]">
                On Android (Chrome app), DadRocks.FM already appears in your Share menu. On iPhone, tap once below to add it to Apple Music, Spotify, Amazon, and YouTube&apos;s Share menu:
              </p>
              <a
                href={IPHONE_SHARE_SHORTCUT_URL}
                target="_blank"
                rel="noopener noreferrer"
                className="hw-btn btn-accent mt-3 flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl px-4 py-2 text-xs font-bold"
              >
                <Share2 className="h-4 w-4" />
                <span>Add to iPhone Share Menu (1 Tap)</span>
              </a>
            </>
          ) : (
            <p className="mt-1 text-xs leading-relaxed text-[var(--text-secondary)]">
              On Android (installed from Chrome), tap <strong>Share → DadRocks.FM</strong> inside any music app. On iPhone, copy any song link and tap <strong>Paste Link</strong> inside Drop a Track.
            </p>
          )}
        </div>

        {excludedDrops.length > 0 && onRestoreExcludedDrop && (
          <div className="mt-5 rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface-inset)] p-4">
            <div className="flex items-center justify-between gap-2">
              <h3 className="flex items-center gap-1.5 font-mono text-xs font-semibold uppercase tracking-wider text-[var(--accent-text)]">
                <Ban className="h-3.5 w-3.5" />
                Removed from Your Queue ({excludedDrops.length})
              </h3>
              {onClearExcludedDrops && (
                <button
                  type="button"
                  onClick={onClearExcludedDrops}
                  className="text-xs font-semibold text-[var(--accent-text)] hover:underline"
                >
                  Restore All
                </button>
              )}
            </div>
            <p className="mt-1 text-xs text-[var(--text-secondary)]">
              Skipped in your personal Tune In &amp; Drive Loop rotation only.
            </p>
            <div className="mt-2.5 max-h-44 space-y-1.5 overflow-y-auto">
              {excludedDrops.map((d) => (
                <div
                  key={d.id}
                  className="flex items-center justify-between gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--surface)] px-3 py-2"
                >
                  <div className="min-w-0">
                    <p className="truncate text-xs font-semibold text-[var(--text-primary)]">
                      {d.title}
                    </p>
                    <p className="truncate text-[11px] text-[var(--text-muted)]">{d.artist}</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => onRestoreExcludedDrop(d.id)}
                    className="hw-btn shrink-0 rounded-lg border border-[var(--accent-border)] bg-[var(--accent-soft)] px-2.5 py-1 text-[11px] font-semibold text-[var(--accent-text)]"
                  >
                    Restore
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}

        {(showDevControls || isDev || canDevSwitch) && (
          <div
            className={`mt-5 rounded-2xl border p-4 transition-colors ${
              devModeEnabled
                ? 'border-amber-500/40 bg-amber-500/10'
                : 'border-[var(--border-subtle)] bg-[var(--surface-inset)]'
            }`}
          >
            <div className="flex items-center justify-between gap-2">
              <h3
                className={`font-mono text-xs font-semibold uppercase tracking-wider ${
                  devModeEnabled ? 'text-amber-200' : 'text-[var(--text-secondary)]'
                }`}
              >
                DEV Controls (Jaimason)
              </h3>
              {onToggleDevMode && (
                <button
                  type="button"
                  role="switch"
                  aria-checked={devModeEnabled}
                  onClick={onToggleDevMode}
                  className={`hw-btn inline-flex min-h-[30px] items-center gap-1.5 rounded-full border px-3 py-1 font-mono text-[11px] font-bold transition-colors ${
                    devModeEnabled
                      ? 'border-amber-400/50 bg-amber-400/20 text-amber-100'
                      : 'border-[var(--border-strong)] bg-[var(--surface)] text-[var(--text-muted)]'
                  }`}
                >
                  <span
                    className={`h-2 w-2 rounded-full ${
                      devModeEnabled ? 'bg-amber-300' : 'bg-[var(--text-muted)] opacity-50'
                    }`}
                  />
                  <span>{devModeEnabled ? 'DEV ON' : 'DEV OFF'}</span>
                </button>
              )}
            </div>
            <p className="mt-1.5 text-xs leading-relaxed text-[var(--text-secondary)]">
              {devModeEnabled
                ? 'Unlimited drops, delete any drop, 1-click Vault, and PIN-free member switching are active.'
                : 'DEV mode is off — viewing the normal family experience (10 drops/day, standard Vault votes, own-drop delete only).'}
            </p>
            {devSyncError && (
              <p className="mt-2 rounded-lg bg-black/30 px-2.5 py-1.5 font-mono text-[11px] break-all text-amber-200">
                Last sync error: {devSyncError}
              </p>
            )}
            {onTestHeardSync && (
              <button
                type="button"
                disabled={syncTestBusy}
                onClick={async () => {
                  setSyncTestBusy(true);
                  setSyncTestResult(null);
                  try {
                    const res = await onTestHeardSync();
                    setSyncTestResult(res);
                  } finally {
                    setSyncTestBusy(false);
                  }
                }}
                className="hw-btn mt-3 flex min-h-[40px] w-full items-center justify-center gap-2 rounded-xl border border-amber-400/40 bg-amber-400/15 px-3 py-2 text-xs font-bold text-amber-100 hover:bg-amber-400/25 disabled:opacity-50"
              >
                {syncTestBusy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : null}
                <span>Test Heard-By Supabase Sync</span>
              </button>
            )}
            {syncTestResult && (
              <p className="mt-2 font-mono text-[11px] break-all text-amber-100">
                {syncTestResult}
              </p>
            )}
          </div>
        )}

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