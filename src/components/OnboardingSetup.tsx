import { useState } from 'react';
import { ArrowLeft, Check, Headphones, Radio } from 'lucide-react';
import {
  MUSIC_APPS,
  getDefaultMusicAppForMember,
  getMemberById,
} from '../data/roster';
import type { FamilyMember, MemberId, MusicAppId } from '../types/radio';

interface OnboardingSetupProps {
  members: readonly FamilyMember[];
  initialMemberId?: MemberId | null;
  onComplete: (memberId: MemberId, musicApp: MusicAppId) => void;
}

export function OnboardingSetup({
  members,
  initialMemberId = null,
  onComplete,
}: OnboardingSetupProps) {
  const [selectedMemberId, setSelectedMemberId] = useState<MemberId | null>(initialMemberId);
  const step: 1 | 2 = selectedMemberId ? 2 : 1;

  const selectedMember = getMemberById(members, selectedMemberId);
  const recommendedApp: MusicAppId = selectedMember?.musicApp
    ? selectedMember.musicApp
    : selectedMemberId
      ? getDefaultMusicAppForMember(selectedMemberId)
      : 'apple';

  return (
    <main className="flex min-h-dvh flex-col items-center justify-center px-5 py-8">
      <div className="cassette-card w-full max-w-2xl rounded-3xl p-6 sm:p-8">
        {/* Top Station Marker & Step Progress */}
        <div className="flex items-center justify-between gap-4 border-b border-[#F5F3EE]/8 pb-5">
          <div className="flex items-center gap-2.5">
            <span
              aria-hidden="true"
              className="h-2.5 w-2.5 rounded-full bg-amber-400 animate-on-air-glow"
            />
            <span className="font-display text-xl font-semibold text-[#F5F3EE]">
              DadRocks.FM
            </span>
          </div>
          <span className="font-mono text-xs tabular-nums text-[#A39E93]">
            Step {step} of 2
          </span>
        </div>

        {step === 1 ? (
          <section className="mt-6" aria-labelledby="setup-roster-heading">
            <div className="flex items-center gap-2.5 text-amber-400">
              <Radio className="h-5 w-5" />
              <span className="text-xs font-medium text-amber-300/90">Family Roster</span>
            </div>
            <h1
              id="setup-roster-heading"
              className="mt-2 font-display text-3xl font-semibold tracking-tight text-[#F5F3EE] [text-wrap:balance]"
            >
              Who&apos;s tuning in?
            </h1>
            <p className="mt-2 text-sm text-[#A39E93]">
              Tap your name below so we can spin drops picked just for you.
            </p>

            <div className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-3">
              {members.map((member) => (
                <button
                  key={member.id}
                  type="button"
                  onClick={() => {
                    // If member already saved a music app in Supabase, hydrate & skip straight in OR let them confirm in step 2
                    setSelectedMemberId(member.id);
                  }}
                  className={`group flex min-h-[72px] flex-col items-start justify-center rounded-2xl border px-4 py-3.5 text-left transition-all duration-150 active:scale-[0.98] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-400 ${
                    member.isHost
                      ? 'border-amber-500/35 bg-amber-500/[0.09] hover:border-amber-400 hover:bg-amber-500/[0.15]'
                      : 'border-[#F5F3EE]/12 bg-[#1E1E24] hover:border-amber-500/50 hover:bg-[#26262D]'
                  }`}
                >
                  <div className="flex w-full items-center justify-between gap-2">
                    <span className="truncate text-base font-semibold text-[#F5F3EE] group-hover:text-amber-200">
                      {member.name}
                    </span>
                    <span
                      className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-lg font-mono text-[11px] font-medium ${
                        member.isHost
                          ? 'bg-amber-500 text-[#111113]'
                          : 'bg-[#2A2A32] text-[#B8B2A6]'
                      }`}
                    >
                      {member.initials}
                    </span>
                  </div>
                  <span className="mt-1 text-xs text-[#9E988E]">{member.roleLabel}</span>
                </button>
              ))}
            </div>
          </section>
        ) : (
          <section className="mt-6" aria-labelledby="setup-app-heading">
            <button
              type="button"
              onClick={() => setSelectedMemberId(null)}
              className="-ml-2 mb-3 inline-flex min-h-[44px] items-center gap-1.5 rounded-xl px-2.5 py-2 text-sm font-medium text-[#A39E93] transition-colors hover:bg-white/5 hover:text-[#F5F3EE]"
            >
              <ArrowLeft className="h-4 w-4" />
              Back to roster
            </button>

            <div className="flex items-center gap-2 text-amber-400">
              <Headphones className="h-5 w-5" />
              <span className="text-xs font-medium text-amber-300/90">
                Tuning in as {selectedMember?.name}
              </span>
            </div>

            <h1
              id="setup-app-heading"
              className="mt-2 font-display text-3xl font-semibold tracking-tight text-[#F5F3EE] [text-wrap:balance]"
            >
              What music app do you use?
            </h1>
            <p className="mt-2 text-sm text-[#A39E93]">
              Tap your go-to player so every drop opens straight into your library.
            </p>

            <div className="mt-6 grid grid-cols-1 gap-3 sm:grid-cols-2">
              {MUSIC_APPS.map((app) => {
                const isPreHighlighted = app.id === recommendedApp;
                return (
                  <button
                    key={app.id}
                    type="button"
                    data-recommended={isPreHighlighted ? 'true' : 'false'}
                    onClick={() => {
                      if (selectedMemberId) {
                        onComplete(selectedMemberId, app.id);
                      }
                    }}
                    className={`group flex min-h-[72px] items-center justify-between gap-3 rounded-2xl border px-5 py-4 text-left transition-all duration-150 active:scale-[0.98] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-400 ${
                      isPreHighlighted
                        ? 'border-amber-400 bg-amber-500/15 shadow-[0_0_24px_-8px_rgba(245,158,11,0.45)] hover:bg-amber-500/20'
                        : 'border-[#F5F3EE]/12 bg-[#1E1E24] hover:border-amber-500/45 hover:bg-[#25252C]'
                    }`}
                  >
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="text-base font-semibold text-[#F5F3EE]">
                          {app.name}
                        </span>
                        {isPreHighlighted && (
                          <span className="rounded-full bg-amber-500/25 px-2 py-0.5 text-[11px] font-semibold text-amber-300">
                            {selectedMember?.musicApp === app.id ? 'Saved' : 'Suggested'}
                          </span>
                        )}
                      </div>
                      <p className="mt-0.5 text-xs text-[#A39E93]">{app.tagline}</p>
                    </div>
                    <div
                      className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full border transition-colors ${
                        isPreHighlighted
                          ? 'border-amber-400 bg-amber-500 text-[#111113]'
                          : 'border-[#F5F3EE]/15 bg-[#151519] text-[#8A847A] group-hover:border-amber-400/60 group-hover:text-amber-300'
                      }`}
                    >
                      <Check className="h-4 w-4" />
                    </div>
                  </button>
                );
              })}
            </div>
          </section>
        )}
      </div>
    </main>
  );
}
