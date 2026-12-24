import { useState } from 'react';
import { ArrowLeft, BellRing, Check, Headphones, KeyRound, Loader2, Radio } from 'lucide-react';
import {
  MUSIC_APPS,
  getDefaultMusicAppForMember,
  getMemberById,
} from '../data/roster';
import type { FamilyMember, MemberId, MusicAppId, NotifyMode } from '../types/radio';

interface OnboardingSetupProps {
  members: readonly FamilyMember[];
  initialMemberId?: MemberId | null;
  verifiedMemberPins: Record<string, string>;
  canPromptPush: boolean;
  onComplete: (
    memberId: MemberId,
    musicApp: MusicAppId,
    notifyMode?: NotifyMode,
    enablePushNow?: boolean,
    personalPin?: string
  ) => Promise<void> | void;
}

const ALERT_OPTIONS: readonly { id: NotifyMode; title: string; desc: string }[] = [
  { id: 'all', title: 'Everyone', desc: 'Ping me whenever anyone in the family drops a song.' },
  { id: 'tagged', title: 'Just Me', desc: 'Only ping me when someone tags me on a track.' },
  { id: 'none', title: 'No Alerts', desc: 'Keep it quiet — I will check the dial myself.' },
];

export function OnboardingSetup({
  members,
  initialMemberId = null,
  verifiedMemberPins,
  canPromptPush,
  onComplete,
}: OnboardingSetupProps) {
  const [selectedMemberId, setSelectedMemberId] = useState<MemberId | null>(initialMemberId);
  const [verifiedPinForMember, setVerifiedPinForMember] = useState<string | null>(() => {
    if (!initialMemberId) return null;
    const m = getMemberById(members, initialMemberId);
    if (m?.personalPin && verifiedMemberPins[initialMemberId] === m.personalPin) {
      return m.personalPin;
    }
    return null;
  });
  const [pinDraft, setPinDraft] = useState('');
  const [pinError, setPinError] = useState<string | null>(null);
  const [selectedApp, setSelectedApp] = useState<MusicAppId | null>(null);
  const [notifyMode, setNotifyMode] = useState<NotifyMode>('all');
  const [isFinishing, setIsFinishing] = useState(false);

  const selectedMember = getMemberById(members, selectedMemberId);
  const hasExistingPersonalPin = Boolean(selectedMember?.personalPin);

  const totalSteps = canPromptPush ? 4 : 3;
  const step: 1 | 2 | 3 | 4 = !selectedMemberId
    ? 1
    : !verifiedPinForMember
      ? 2
      : !selectedApp
        ? 3
        : 4;

  const recommendedApp: MusicAppId = selectedMember?.musicApp
    ? selectedMember.musicApp
    : selectedMemberId
      ? getDefaultMusicAppForMember(selectedMemberId)
      : 'apple';

  const handleSelectMember = (member: FamilyMember) => {
    setSelectedMemberId(member.id);
    setPinDraft('');
    setPinError(null);
    if (member.personalPin && verifiedMemberPins[member.id] === member.personalPin) {
      setVerifiedPinForMember(member.personalPin);
    } else {
      setVerifiedPinForMember(null);
    }
  };

  const handlePinSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = pinDraft.replace(/\D/g, '');
    if (clean.length !== 4) {
      setPinError('Enter a 4-digit PIN.');
      return;
    }
    if (hasExistingPersonalPin) {
      if (clean !== selectedMember?.personalPin) {
        setPinError(`Wrong personal PIN for ${selectedMember?.name}. Try again.`);
        setPinDraft('');
        return;
      }
    }
    setPinError(null);
    setVerifiedPinForMember(clean);
  };

  const handlePickApp = (appId: MusicAppId) => {
    if (!selectedMemberId || !verifiedPinForMember) return;
    if (!canPromptPush) {
      void onComplete(selectedMemberId, appId, undefined, undefined, verifiedPinForMember);
      return;
    }
    setSelectedApp(appId);
    setNotifyMode(selectedMember?.notifyMode ?? 'all');
  };

  const handleFinishWithAlerts = async (enablePushNow: boolean) => {
    if (!selectedMemberId || !selectedApp || !verifiedPinForMember || isFinishing) return;
    setIsFinishing(true);
    try {
      await onComplete(
        selectedMemberId,
        selectedApp,
        enablePushNow ? notifyMode : 'none',
        enablePushNow && notifyMode !== 'none',
        verifiedPinForMember
      );
    } finally {
      setIsFinishing(false);
    }
  };

  return (
    <main className="flex min-h-dvh flex-col items-center justify-center px-5 py-8">
      <div className="stereo-deck w-full max-w-2xl rounded-3xl p-6 sm:p-8">
        <div className="tuner-strip flex items-center justify-between gap-4 rounded-xl px-4 py-2.5">
          <div className="flex items-center gap-2.5">
            <span
              aria-hidden="true"
              className="h-2.5 w-2.5 rounded-full animate-on-air-glow"
              style={{ backgroundColor: 'var(--accent)' }}
            />
            <span className="font-display text-lg font-semibold text-[var(--text-primary)]">
              DadRocks.FM
            </span>
            <span className="hidden font-mono text-[11px] text-[var(--accent-text)] sm:inline">
              19.76 FM
            </span>
          </div>
          <span className="font-mono text-xs tabular-nums text-[var(--text-secondary)]">
            Step {step} of {totalSteps}
          </span>
        </div>

        {step === 1 ? (
          <section className="mt-6" aria-labelledby="setup-roster-heading">
            <div className="flex items-center gap-2 text-[var(--accent-text)]">
              <Radio className="h-4 w-4" />
              <span className="font-mono text-xs font-semibold uppercase tracking-wider">
                Family Presets
              </span>
            </div>
            <h1
              id="setup-roster-heading"
              className="mt-2 font-display text-3xl font-semibold tracking-tight text-[var(--text-primary)] [text-wrap:balance]"
            >
              Who&apos;s tuning in?
            </h1>
            <p className="mt-1.5 text-sm text-[var(--text-secondary)]">
              Tap your name below so songs picked for you spin first.
            </p>

            <div className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-3">
              {members.map((member) => (
                <button
                  key={member.id}
                  type="button"
                  onClick={() => handleSelectMember(member)}
                  className={`hw-btn group flex min-h-[72px] flex-col items-start justify-center rounded-2xl border px-4 py-3.5 text-left ${
                    member.isHost
                      ? 'border-[var(--accent-border)] bg-[var(--accent-soft)]'
                      : 'border-[var(--border-subtle)] bg-[var(--surface)] hover:border-[var(--accent-border)]'
                  }`}
                >
                  <div className="flex w-full items-center justify-between gap-2">
                    <span className="truncate text-base font-semibold text-[var(--text-primary)]">
                      {member.name}
                    </span>
                    <span
                      className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg font-mono text-[11px] font-bold"
                      style={
                        member.isHost
                          ? { backgroundColor: 'var(--accent)', color: 'var(--btn-primary-fg)' }
                          : { backgroundColor: 'var(--surface-elevated)', color: 'var(--text-secondary)' }
                      }
                    >
                      {member.initials}
                    </span>
                  </div>
                  <span className="mt-1 text-xs text-[var(--text-muted)]">{member.roleLabel}</span>
                </button>
              ))}
            </div>
          </section>
        ) : step === 2 ? (
          <section className="mt-6" aria-labelledby="setup-pin-heading">
            <button
              type="button"
              onClick={() => {
                setSelectedMemberId(null);
                setPinDraft('');
                setPinError(null);
              }}
              className="-ml-2 mb-3 inline-flex min-h-[42px] items-center gap-1.5 rounded-xl px-2.5 py-2 text-sm font-medium text-[var(--text-secondary)] hover:bg-[var(--surface-elevated)] hover:text-[var(--text-primary)]"
            >
              <ArrowLeft className="h-4 w-4" />
              Back to roster
            </button>

            <div className="flex items-center gap-2 text-[var(--accent-text)]">
              <KeyRound className="h-4 w-4" />
              <span className="font-mono text-xs font-semibold uppercase tracking-wider">
                Personal Login · {selectedMember?.name}
              </span>
            </div>

            <h1
              id="setup-pin-heading"
              className="mt-2 font-display text-3xl font-semibold tracking-tight text-[var(--text-primary)] [text-wrap:balance]"
            >
              {hasExistingPersonalPin
                ? `Enter ${selectedMember?.name}'s 4-digit PIN`
                : `Create your personal 4-digit PIN`}
            </h1>
            <p className="mt-1.5 text-sm text-[var(--text-secondary)]">
              {hasExistingPersonalPin
                ? 'This keeps everyone on their own account. Saved automatically on your phone.'
                : 'Pick any 4 numbers just for you so siblings can’t drop songs from your account.'}
            </p>

            <form onSubmit={handlePinSubmit} className="mt-6 max-w-sm space-y-4">
              <input
                type="password"
                inputMode="numeric"
                pattern="[0-9]*"
                maxLength={4}
                autoFocus
                value={pinDraft}
                onChange={(e) => {
                  setPinError(null);
                  setPinDraft(e.target.value.replace(/\D/g, '').slice(0, 4));
                }}
                placeholder="••••"
                aria-label="4-digit personal PIN"
                className="min-h-[56px] w-full rounded-2xl border border-[var(--accent-border)] bg-[var(--surface-inset)] px-4 text-center font-mono text-2xl tracking-[0.5em] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none"
              />

              {pinError && (
                <p role="alert" className="text-xs font-medium text-[var(--accent-text)]">
                  {pinError}
                </p>
              )}

              <button
                type="submit"
                disabled={pinDraft.length !== 4}
                className="hw-btn btn-accent flex min-h-[50px] w-full items-center justify-center rounded-2xl px-5 py-3 text-sm font-bold disabled:opacity-45"
              >
                {hasExistingPersonalPin ? 'Unlock My Account' : 'Save PIN & Continue'}
              </button>
            </form>
          </section>
        ) : step === 3 ? (
          <section className="mt-6" aria-labelledby="setup-app-heading">
            <button
              type="button"
              onClick={() => {
                setSelectedMemberId(null);
                setVerifiedPinForMember(null);
              }}
              className="-ml-2 mb-3 inline-flex min-h-[42px] items-center gap-1.5 rounded-xl px-2.5 py-2 text-sm font-medium text-[var(--text-secondary)] hover:bg-[var(--surface-elevated)] hover:text-[var(--text-primary)]"
            >
              <ArrowLeft className="h-4 w-4" />
              Back to roster
            </button>

            <div className="flex items-center gap-2 text-[var(--accent-text)]">
              <Headphones className="h-4 w-4" />
              <span className="font-mono text-xs font-semibold uppercase tracking-wider">
                Tuning in as {selectedMember?.name}
              </span>
            </div>

            <h1
              id="setup-app-heading"
              className="mt-2 font-display text-3xl font-semibold tracking-tight text-[var(--text-primary)] [text-wrap:balance]"
            >
              What music app do you use?
            </h1>
            <p className="mt-1.5 text-sm text-[var(--text-secondary)]">
              Every track on the station will open straight in your go-to player.
            </p>

            <div className="mt-6 grid grid-cols-1 gap-3 sm:grid-cols-2">
              {MUSIC_APPS.map((app) => {
                const isPreHighlighted = app.id === recommendedApp;
                return (
                  <button
                    key={app.id}
                    type="button"
                    onClick={() => handlePickApp(app.id)}
                    className={`hw-btn group flex min-h-[72px] items-center justify-between gap-3 rounded-2xl border px-5 py-4 text-left ${
                      isPreHighlighted
                        ? 'border-[var(--accent-border)] bg-[var(--accent-soft)]'
                        : 'border-[var(--border-subtle)] bg-[var(--surface)] hover:border-[var(--accent-border)]'
                    }`}
                  >
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="text-base font-semibold text-[var(--text-primary)]">
                          {app.name}
                        </span>
                        {isPreHighlighted && (
                          <span className="rounded-full bg-[var(--accent-soft)] px-2 py-0.5 text-[11px] font-semibold text-[var(--accent-text)]">
                            {selectedMember?.musicApp === app.id ? 'Saved' : 'Suggested'}
                          </span>
                        )}
                      </div>
                      <p className="mt-0.5 text-xs text-[var(--text-secondary)]">{app.tagline}</p>
                    </div>
                    <div
                      className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border"
                      style={
                        isPreHighlighted
                          ? {
                              borderColor: 'var(--accent)',
                              backgroundColor: 'var(--accent)',
                              color: 'var(--btn-primary-fg)',
                            }
                          : {
                              borderColor: 'var(--border-subtle)',
                              backgroundColor: 'var(--surface-inset)',
                              color: 'var(--text-muted)',
                            }
                      }
                    >
                      <Check className="h-4 w-4" />
                    </div>
                  </button>
                );
              })}
            </div>
          </section>
        ) : (
          <section className="mt-6" aria-labelledby="setup-alerts-heading">
            <button
              type="button"
              onClick={() => setSelectedApp(null)}
              className="-ml-2 mb-3 inline-flex min-h-[42px] items-center gap-1.5 rounded-xl px-2.5 py-2 text-sm font-medium text-[var(--text-secondary)] hover:bg-[var(--surface-elevated)] hover:text-[var(--text-primary)]"
            >
              <ArrowLeft className="h-4 w-4" />
              Back to music apps
            </button>

            <div className="flex items-center gap-2 text-[var(--accent-text)]">
              <BellRing className="h-4 w-4" />
              <span className="font-mono text-xs font-semibold uppercase tracking-wider">
                Drop Alerts
              </span>
            </div>

            <h1
              id="setup-alerts-heading"
              className="mt-2 font-display text-3xl font-semibold tracking-tight text-[var(--text-primary)] [text-wrap:balance]"
            >
              When should we ping you?
            </h1>
            <p className="mt-1.5 text-sm text-[var(--text-secondary)]">
              You can change this anytime in Station Settings.
            </p>

            <div className="mt-5 space-y-2.5">
              {ALERT_OPTIONS.map((opt) => {
                const picked = notifyMode === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setNotifyMode(opt.id)}
                    className={`flex min-h-[62px] w-full items-center justify-between gap-3 rounded-2xl border px-4 py-3 text-left transition-colors ${
                      picked
                        ? 'border-[var(--accent-border)] bg-[var(--accent-soft)]'
                        : 'border-[var(--border-subtle)] bg-[var(--surface)] hover:border-[var(--accent-border)]'
                    }`}
                  >
                    <div>
                      <p className="text-sm font-semibold text-[var(--text-primary)]">{opt.title}</p>
                      <p className="mt-0.5 text-xs text-[var(--text-secondary)]">{opt.desc}</p>
                    </div>
                    <span
                      className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full border"
                      style={
                        picked
                          ? {
                              borderColor: 'var(--accent)',
                              backgroundColor: 'var(--accent)',
                              color: 'var(--btn-primary-fg)',
                            }
                          : {
                              borderColor: 'var(--border-strong)',
                              backgroundColor: 'var(--surface-inset)',
                            }
                      }
                    >
                      {picked && <Check className="h-3.5 w-3.5" />}
                    </span>
                  </button>
                );
              })}
            </div>

            <div className="mt-6 flex flex-col gap-2.5 sm:flex-row">
              <button
                type="button"
                disabled={isFinishing}
                onClick={() => void handleFinishWithAlerts(true)}
                className="hw-btn btn-accent flex min-h-[52px] flex-1 items-center justify-center gap-2 rounded-2xl px-5 py-3 text-sm font-bold disabled:opacity-50"
              >
                {isFinishing ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <BellRing className="h-4 w-4" />
                )}
                <span>{notifyMode === 'none' ? 'Tune In Quietly' : 'Turn On Alerts & Tune In'}</span>
              </button>
              {notifyMode !== 'none' && (
                <button
                  type="button"
                  disabled={isFinishing}
                  onClick={() => void handleFinishWithAlerts(false)}
                  className="min-h-[52px] rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface-inset)] px-5 py-3 text-xs font-semibold text-[var(--text-secondary)] hover:text-[var(--text-primary)] disabled:opacity-50"
                >
                  Skip for Now
                </button>
              )}
            </div>
          </section>
        )}
      </div>
    </main>
  );
}