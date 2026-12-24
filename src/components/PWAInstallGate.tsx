import { BellRing, Download, ExternalLink, PlusSquare, Radio, Share, Smartphone } from 'lucide-react';

interface PWAInstallGateProps {
  isIOS: boolean;
  isInstallable: boolean;
  isInAppBrowser: boolean;
  onInstall: () => Promise<boolean>;
}

export function PWAInstallGate({
  isIOS,
  isInstallable,
  isInAppBrowser,
  onInstall,
}: PWAInstallGateProps) {
  return (
    <main className="flex min-h-dvh flex-col items-center justify-center px-5 py-8">
      <div className="receiver-chassis w-full max-w-md rounded-3xl p-6 sm:p-7">
        {/* Vintage Dial Header */}
        <div className="tuner-glass mb-5 flex items-center justify-between rounded-xl px-3.5 py-2 font-mono text-[11px]">
          <span className="flex items-center gap-2 text-amber-300">
            <span className="h-2 w-2 rounded-full bg-amber-400 animate-on-air-glow" />
            19.76 FM
          </span>
          <span className="tracking-widest text-emerald-300/90">STEREO HI-FI</span>
        </div>

        {/* Brand + Warm Welcome */}
        <div className="text-center">
          <div className="mx-auto mb-3 flex h-14 w-14 items-center justify-center rounded-2xl border border-amber-400/35 bg-amber-500/15 text-amber-300 shadow-inner">
            <Radio className="h-7 w-7" />
          </div>
          <h1 className="font-display text-3xl font-semibold tracking-tight text-[#F6EFE1]">
            DadRocks.FM
          </h1>
          <p className="mt-2 text-sm leading-relaxed text-[#C7BFAF]">
            Your private family radio station. Install it to your Home Screen first so it runs full-screen and alerts you whenever the family drops a song.
          </p>
        </div>

        {isInAppBrowser && (
          <div className="mt-4 rounded-2xl border border-amber-400/45 bg-amber-500/15 px-4 py-3 text-xs leading-relaxed text-amber-100">
            <p className="flex items-center gap-1.5 font-semibold text-amber-300">
              <ExternalLink className="h-3.5 w-3.5 shrink-0" />
              Open in {isIOS ? 'Safari' : 'Chrome'} first
            </p>
            <p className="mt-1 text-amber-100/85">
              Tap the browser menu button and choose <strong>Open in {isIOS ? 'Safari' : 'Chrome'}</strong>, then follow the steps below.
            </p>
          </div>
        )}

        {/* Platform-Specific Install Card */}
        <div className="cassette-window mt-5 rounded-2xl p-4 sm:p-5">
          {isIOS ? (
            <div className="space-y-3.5">
              <p className="font-mono text-[11px] font-semibold uppercase tracking-wider text-amber-300">
                iPhone Setup · Takes 10 Seconds
              </p>
              <ol className="space-y-3 text-sm text-[#E8DFCE]">
                <li className="flex items-start gap-3">
                  <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-amber-400/40 bg-amber-500/15 font-mono text-xs font-bold text-amber-300">
                    1
                  </span>
                  <span className="pt-0.5 leading-snug">
                    Tap the{' '}
                    <span className="inline-flex items-center gap-1 rounded-md border border-white/15 bg-white/10 px-1.5 py-0.5 font-semibold text-white">
                      <Share className="h-3.5 w-3.5 text-amber-300" />
                      Share
                    </span>{' '}
                    button at the bottom of Safari.
                  </span>
                </li>
                <li className="flex items-start gap-3">
                  <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-amber-400/40 bg-amber-500/15 font-mono text-xs font-bold text-amber-300">
                    2
                  </span>
                  <span className="pt-0.5 leading-snug">
                    Scroll down and tap{' '}
                    <span className="inline-flex items-center gap-1 rounded-md border border-white/15 bg-white/10 px-1.5 py-0.5 font-semibold text-white">
                      <PlusSquare className="h-3.5 w-3.5 text-amber-300" />
                      Add to Home Screen
                    </span>
                    , then tap <strong>Add</strong>.
                  </span>
                </li>
                <li className="flex items-start gap-3">
                  <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-amber-400/40 bg-amber-500/15 font-mono text-xs font-bold text-amber-300">
                    3
                  </span>
                  <span className="pt-0.5 leading-snug">
                    Close Safari and open the new <strong>DadRocks.FM</strong> icon on your Home Screen.
                  </span>
                </li>
              </ol>
            </div>
          ) : (
            <div className="space-y-4">
              <p className="font-mono text-[11px] font-semibold uppercase tracking-wider text-amber-300">
                Android Setup · One Tap
              </p>

              {isInstallable ? (
                <button
                  type="button"
                  onClick={() => void onInstall()}
                  className="tactile-btn flex min-h-[56px] w-full items-center justify-center gap-2.5 rounded-2xl bg-amber-500 px-5 py-3.5 text-base font-bold text-[#14110E] hover:bg-amber-400"
                >
                  <Download className="h-5 w-5" />
                  Install DadRocks.FM App
                </button>
              ) : (
                <ol className="space-y-3 text-sm text-[#E8DFCE]">
                  <li className="flex items-start gap-3">
                    <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-amber-400/40 bg-amber-500/15 font-mono text-xs font-bold text-amber-300">
                      1
                    </span>
                    <span className="pt-0.5 leading-snug">
                      Tap the browser menu (<strong>⋮</strong>) in the top-right corner.
                    </span>
                  </li>
                  <li className="flex items-start gap-3">
                    <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-amber-400/40 bg-amber-500/15 font-mono text-xs font-bold text-amber-300">
                      2
                    </span>
                    <span className="pt-0.5 leading-snug">
                      Tap <strong>Install app</strong> or <strong>Add to Home screen</strong>.
                    </span>
                  </li>
                  <li className="flex items-start gap-3">
                    <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-amber-400/40 bg-amber-500/15 font-mono text-xs font-bold text-amber-300">
                      3
                    </span>
                    <span className="pt-0.5 leading-snug">
                      Launch <strong>DadRocks.FM</strong> from your Home Screen.
                    </span>
                  </li>
                </ol>
              )}
            </div>
          )}
        </div>

        {/* Why it matters */}
        <div className="mt-4 flex items-center justify-center gap-4 text-[11px] text-[#9F9687]">
          <span className="flex items-center gap-1.5">
            <BellRing className="h-3.5 w-3.5 text-amber-400/80" />
            Live drop alerts
          </span>
          <span aria-hidden="true">·</span>
          <span className="flex items-center gap-1.5">
            <Smartphone className="h-3.5 w-3.5 text-amber-400/80" />
            Full-screen stereo
          </span>
        </div>
      </div>
    </main>
  );
}