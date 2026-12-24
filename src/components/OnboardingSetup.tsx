import { useState } from 'react';
import { ArrowLeft, BellRing, Check, Headphones, Loader2, Radio } from 'lucide-react';
import {
  MUSIC_APPS,
  getDefaultMusicAppForMember,
  getMemberById,
} from '../data/roster';
import type { FamilyMember, MemberId, MusicAppId, NotifyMode } from '../types/radio';

interface OnboardingSetupProps {
  members: readonly FamilyMember[];
  initialMemberId?: MemberId | null;
  canPromptPush: boolean;
  onComplete: (
    memberId: MemberId,
    musicApp: MusicAppId,
    notifyMode?: NotifyMode,
    enablePushNow?: boolean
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
  canPromptPush,
  onComplete,
}: OnboardingSetupProps) {
  const [selectedMemberId, setSelectedMemberId] = useState<MemberId | null>(initialMemberId);
  const [selectedApp, setSelectedApp] = useState<MusicAppId | null>(null);
  const [notifyMode, setNotifyMode] = useState<NotifyMode>('all');
  const [isFinishing, setIsFinishing] = useState(false);

  const totalSteps = canPromptPush ? 3 : 2;
  const step: 1 | 2 | 3 = !selectedMemberId ? 1 : !selectedApp ? 2 : 3;

  const selectedMember = getMemberById(members, selectedMemberId);
  const recommendedApp: MusicAppId = selectedMember?.musicApp
    ? selectedMember.musicApp
    : selectedMemberId
      ? getDefaultMusicAppForMember(selectedMemberId)
      : 'apple';

  const handlePickApp = (appId: MusicAppId) => {
    if (!selectedMemberId) return;
    if (!canPromptPush) {
      void onComplete(selectedMemberId, appId);
      return;
    }
    setSelectedApp(appId);
    setNotifyMode(selectedMember?.notifyMode ?? 'all');
  };

  const handleFinishWithAlerts = async (enablePushNow: boolean) => {
    if (!selectedMemberId || !selectedApp || isFinishing) return;
    setIsFinishing(true);
    try {
      await onComplete(
        selectedMemberId,
        selectedApp,
        enablePushNow ? notifyMode : 'none',
        enablePushNow && notifyMode !== 'none'
      );
    } finally {
      setIsFinishing(false);
    }
  };

  return (
    <main className="flex min-h-dvh flex-col items-center justify-center px-5 py-8">
      <div className="receiver-chassis w-full max-w-2xl rounded-3xl p-6 sm:p-8">
        {/* Top Station Marker & Step Progress */}
        <div className="tuner-glass flex items-center justify-between gap-4 rounded-xl px-4 py-2.5">
          <div className="flex items-center gap-2.5">
            <span
              aria-hidden="true"
              className="h-2.5 w-2.5 rounded-full bg-amber-400 animate-on-air-glow"
            />
            <span className="font-display text-lg font-semibold text-[#F6EFE1]">
              DadRocks.FM
            </span>
            <span className="hidden font-mono text-[11px] text-amber-300/85 sm:inline">
              19.76 FM
            </span>
          </div>
          <span className="font-mono text-xs tabular-nums text-[#B7AEA0]">
            Step {step} of {totalSteps}
          </span>
        </div>

        {step === 1 ? (
          <section className="mt-6" aria-labelledby="setup-roster-heading">
            <div className="flex items-center gap-2 text-amber-400">
              <Radio className="h-4 w-4" />
              <span className="font-mono text-xs font-semibold uppercase tracking-wider text-amber-300/90">
                Family Presets
              </span>
            </div>
            <h1
              id="setup-roster-heading"
              className="mt-2 font-display text-3xl font-semibold tracking-tight text-[#F6EFE1] [text-wrap:balance]"
            >
              Who&apos;s tuning in?
            </h1>
            <p className="mt-1.5 text-sm text-[#B7AEA0]">
              Tap your name below so songs picked for you spin first.
            </p>

            <div className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-3">
              {members.map((member) => (
                <button
                  key={member.id}
                  type="button"
                  onClick={() => setSelectedMemberId(member.id)}
                  className={`tactile-btn group flex min-h-[72px] flex-col items-start justify-center rounded-2xl border px-4 py-3.5 text-left ${
                    member.isHost
                      ? 'border-amber-400/45 bg-amber-500/[0.12] hover:border-amber-300 hover:bg-amber-500/[0.18]'
                      : 'border-amber-200/12 bg-[#211C17] hover:border-amber-400/50 hover:bg-[#29221C]'
                  }`}
                >
                  <div className="flex w-full items-center justify-between gap-2">
                    <span className="truncate text-base font-semibold text-[#F6EFE1] group-hover:text-amber-200">
                      {member.name}
                    </span>
                    <span
                      className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-lg font-mono text-[11px] font-bold ${
                        member.isHost
                          ? 'bg-amber-500 text-[#14110E]'
                          : 'bg-[#2E2720] text-[#C8BEAE]'
                      }`}
                    >
                      {member.initials}
                    </span>
                  </div>
                  <span className="mt-1 text-xs text-[#A39889]">{member.roleLabel}</span>
                </button>
              ))}
            </div>
          </section>
        ) : step === 2 ? (
          <section className="mt-6" aria-labelledby="setup-app-heading">
            <button
              type="button"
              onClick={() => setSelectedMemberId(null)}
              className="-ml-2 mb-3 inline-flex min-h-[42px] items-center gap-1.5 rounded-xl px-2.5 py-2 text-sm font-medium text-[#B7AEA0] hover:bg-white/5 hover:text-[#F6EFE1]"
            >
              <ArrowLeft className="h-4 w-4" />
              Back to roster
            </button>

            <div className="flex items-center gap-2 text-amber-400">
              <Headphones className="h-4 w-4" />
              <span className="font-mono text-xs font-semibold uppercase tracking-wider text-amber-300/90">
                Tuning in as {selectedMember?.name}
              </span>
            </div>

            <h1
              id="setup-app-heading"
              className="mt-2 font-display text-3xl font-semibold tracking-tight text-[#F6EFE1] [text-wrap:balance]"
            >
              What music app do you use?
            </h1>
            <p className="mt-1.5 text-sm text-[#B7AEA0]">
              Every track on the station will open straight in your go-to player.
            </p>

            <div className="mt-6 grid grid-cols-1 gap-3 sm:grid-cols-2">
              {MUSIC_APPS.map((app) => {
                const isPreHighlighted = app.id === recommendedApp;
                return (
                  <button
                    key={app.id}
                    type="button"
                    data-recommended={isPreHighlighted ? 'true' : 'false'}
                    onClick={() => handlePickApp(app.id)}
                    className={`tactile-btn group flex min-h-[72px] items-center justify-between gap-3 rounded-2xl border px-5 py-4 text-left ${
                      isPreHighlighted
                        ? 'border-amber-400 bg-amber-500/15 hover:bg-amber-500/22'
                        : 'border-amber-200/12 bg-[#211C17] hover:border-amber-400/45 hover:bg-[#29221C]'
                    }`}
                  >
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="text-base font-semibold text-[#F6EFE1]">
                          {app.name}
                        </span>
                        {isPreHighlighted && (
                          <span className="rounded-full bg-amber-500/25 px-2 py-0.5 text-[11px] font-semibold text-amber-300">
                            {selectedMember?.musicApp === app.id ? 'Saved' : 'Suggested'}
                          </span>
                        )}
                      </div>
                      <p className="mt-0.5 text-xs text-[#B7AEA0]">{app.tagline}</p>
                    </div>
                    <div
                      className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full border ${
                        isPreHighlighted
                          ? 'border-amber-400 bg-amber-500 text-[#14110E]'
                          : 'border-amber-200/15 bg-[#15120F] text-[#9C9283] group-hover:border-amber-400/60 group-hover:text-amber-300'
                      }`}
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
              className="-ml-2 mb-3 inline-flex min-h-[42px] items-center gap-1.5 rounded-xl px-2.5 py-2 text-sm font-medium text-[#B7AEA0] hover:bg-white/5 hover:text-[#F6EFE1]"
            >
              <ArrowLeft className="h-4 w-4" />
              Back to music apps
            </button>

            <div className="flex items-center gap-2 text-amber-400">
              <BellRing className="h-4 w-4" />
              <span className="font-mono text-xs font-semibold uppercase tracking-wider text-amber-300/90">
                Drop Alerts
              </span>
            </div>

            <h1
              id="setup-alerts-heading"
              className="mt-2 font-display text-3xl font-semibold tracking-tight text-[#F6EFE1] [text-wrap:balance]"
            >
              When should we ping you?
            </h1>
            <p className="mt-1.5 text-sm text-[#B7AEA0]">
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
                        ? 'border-amber-400 bg-amber-500/15'
                        : 'border-amber-200/12 bg-[#211C17] hover:border-amber-400/40'
                    }`}
                  >
                    <div>
                      <p className="text-sm font-semibold text-[#F6EFE1]">{opt.title}</p>
                      <p className="mt-0.5 text-xs text-[#B7AEA0]">{opt.desc}</p>
                    </div>
                    <span
                      className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full border ${
                        picked
                          ? 'border-amber-400 bg-amber-500 text-[#14110E]'
                          : 'border-amber-200/20 bg-[#14110E]'
                      }`}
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
                className="tactile-btn flex min-h-[52px] flex-1 items-center justify-center gap-2 rounded-2xl bg-amber-500 px-5 py-3 text-sm font-bold text-[#14110E] hover:bg-amber-400 disabled:opacity-50"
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
                  className="min-h-[52px] rounded-2xl border border-amber-200/12 bg-[#1A1612] px-5 py-3 text-xs font-semibold text-[#B7AEA0] hover:text-[#F6EFE1] disabled:opacity-50"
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