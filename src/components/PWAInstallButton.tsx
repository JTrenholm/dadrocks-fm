import { useState } from 'react';
import { Download, Smartphone, X } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';

interface PWAInstallButtonProps {
  variant?: 'compact' | 'panel';
}

export function PWAInstallButton({ variant = 'compact' }: PWAInstallButtonProps) {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  if (isInstalled) {
    if (variant === 'panel') {
      return (
        <div className="rounded-xl border border-amber-500/20 bg-amber-500/[0.06] px-4 py-3 text-sm text-amber-200/90">
          DadRocks.FM is installed on your home screen.
        </div>
      );
    }
    return null;
  }

  if (isInstallable) {
    return (
      <button
        type="button"
        onClick={() => void install()}
        className={
          variant === 'panel'
            ? 'flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl bg-amber-500 px-4 py-3 text-sm font-semibold text-[#111113] transition-colors hover:bg-amber-400 active:scale-[0.99]'
            : 'flex min-h-[44px] items-center gap-2 whitespace-nowrap rounded-xl border border-amber-500/35 bg-amber-500/15 px-3.5 py-2 text-xs font-semibold text-amber-200 transition-colors hover:bg-amber-500/25'
        }
      >
        <Download className="h-4 w-4 shrink-0" />
        Install DadRocks.FM App
      </button>
    );
  }

  if (isIOS || variant === 'panel') {
    return (
      <>
        <button
          type="button"
          onClick={() => setShowIOSGuide(true)}
          className={
            variant === 'panel'
              ? 'flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl border border-[#F5F3EE]/15 bg-[#202025] px-4 py-3 text-sm font-medium text-[#F5F3EE] transition-colors hover:border-amber-500/40 hover:bg-[#26262c]'
              : 'flex min-h-[44px] items-center gap-1.5 whitespace-nowrap rounded-xl border border-[#F5F3EE]/15 bg-[#1B1B1F] px-3 py-2 text-xs font-medium text-[#E5DFD3] transition-colors hover:border-amber-500/40'
          }
        >
          <Smartphone className="h-4 w-4 shrink-0 text-amber-400" />
          Add to Home Screen
        </button>

        {showIOSGuide && (
          <div
            className="fixed inset-0 z-50 flex items-end justify-center bg-black/75 p-4 backdrop-blur-sm sm:items-center"
            role="dialog"
            aria-modal="true"
            aria-labelledby="pwa-guide-title"
          >
            <div className="cassette-card w-full max-w-sm rounded-3xl p-6">
              <div className="flex items-start justify-between gap-3">
                <h3 id="pwa-guide-title" className="font-display text-xl font-semibold text-[#F5F3EE]">
                  Install DadRocks.FM
                </h3>
                <button
                  type="button"
                  onClick={() => setShowIOSGuide(false)}
                  aria-label="Close install instructions"
                  className="flex min-h-[44px] min-w-[44px] -mr-2 -mt-2 items-center justify-center rounded-xl text-[#A39E93] transition-colors hover:bg-white/5 hover:text-[#F5F3EE]"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>
              <ol className="mt-4 space-y-2.5 text-sm leading-relaxed text-[#D0CAC0]">
                <li>
                  1. Open your browser menu or tap the <strong className="text-[#F5F3EE]">Share</strong> button in Safari.
                </li>
                <li>
                  2. Choose <strong className="text-[#F5F3EE]">Add to Home Screen</strong> (or <strong className="text-[#F5F3EE]">Install App</strong> on Chrome).
                </li>
                <li>
                  3. Tap <strong className="text-[#F5F3EE]">Add</strong> to launch DadRocks.FM like a native radio app.
                </li>
              </ol>
              <button
                type="button"
                onClick={() => setShowIOSGuide(false)}
                className="mt-6 flex min-h-[48px] w-full items-center justify-center rounded-xl bg-amber-500 px-4 py-3 text-sm font-semibold text-[#111113] transition-colors hover:bg-amber-400"
              >
                Got It
              </button>
            </div>
          </div>
        )}
      </>
    );
  }

  return null;
}
