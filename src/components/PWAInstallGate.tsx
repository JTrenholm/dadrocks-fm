import { useState } from 'react';
import {
  BellRing,
  Check,
  Copy,
  Download,
  ExternalLink,
  PlusSquare,
  Radio,
  Share,
  Smartphone,
} from 'lucide-react';
import type { AndroidBrowser } from '../hooks/usePWAInstall';

interface PWAInstallGateProps {
  isIOS: boolean;
  isInstallable: boolean;
  isInAppBrowser: boolean;
  androidBrowser: AndroidBrowser;
  chromeIntentUrl: string | null;
  onInstall: () => Promise<boolean>;
}

export function PWAInstallGate({
  isIOS,
  isInstallable,
  isInAppBrowser,
  androidBrowser,
  chromeIntentUrl,
  onInstall,
}: PWAInstallGateProps) {
  const [copiedLink, setCopiedLink] = useState(false);

  const needsChromeOnAndroid =
    !isIOS &&
    Boolean(chromeIntentUrl) &&
    (isInAppBrowser ||
      androidBrowser === 'samsung' ||
      androidBrowser === 'brave' ||
      androidBrowser === 'other');

  const handleCopyUrl = async () => {
    try {
      await navigator.clipboard.writeText(window.location.href);
      setCopiedLink(true);
      window.setTimeout(() => setCopiedLink(false), 2200);
    } catch {
      // Ignore clipboard restrictions
    }
  };

  return (
    <main className="flex min-h-dvh flex-col items-center justify-center px-5 py-8">
      <div className="stereo-deck w-full max-w-md rounded-3xl p-6 sm:p-7">
        {/* Vintage Dial Header */}
        <div className="tuner-strip mb-5 flex items-center justify-between rounded-xl px-3.5 py-2 font-mono text-[11px]">
          <span className="flex items-center gap-2 text-[var(--accent-text)]">
            <span
              className="h-2 w-2 rounded-full animate-on-air-glow"
              style={{ backgroundColor: 'var(--accent)' }}
            />
            19.76 FM
          </span>
          <span className="tracking-widest text-[var(--text-muted)]">FAMILY STEREO</span>
        </div>

        {/* Brand + Warm Welcome */}
        <div className="text-center">
          <div className="mx-auto mb-3 flex h-14 w-14 items-center justify-center rounded-2xl border border-[var(--accent-border)] bg-[var(--accent-soft)] text-[var(--accent-text)]">
            <Radio className="h-7 w-7" />
          </div>
          <h1 className="font-display text-3xl font-semibold tracking-tight text-[var(--text-primary)]">
            DadRocks.FM
          </h1>
          <p className="mt-2 text-sm leading-relaxed text-[var(--text-secondary)]">
            Your private family radio station. Add it to your Home Screen first so it runs full-screen and alerts you whenever family drops a song.
          </p>
        </div>

        {/* Android Non-Chrome Redirect (Prevents Samsung Internet / Brave Push Errors) */}
        {needsChromeOnAndroid && chromeIntentUrl && (
          <div className="mt-5 rounded-2xl border border-[var(--accent-border)] bg-[var(--accent-soft)] p-4">
            <p className="text-xs font-semibold text-[var(--accent-text)]">
              Step 1: Open in Chrome so song alerts work
            </p>
            <p className="mt-1 text-xs leading-relaxed text-[var(--text-secondary)]">
              {androidBrowser === 'samsung'
                ? 'Samsung Internet blocks song alerts on some phones. Tap below to open in Chrome, then install.'
                : androidBrowser === 'brave'
                  ? 'Brave blocks song alerts by default. Tap below to open in Chrome, then install.'
                  : 'Open this page in Google Chrome first so installing and song alerts work smoothly.'}
            </p>
            <div className="mt-3 flex gap-2">
              <a
                href={chromeIntentUrl}
                className="hw-btn btn-accent flex min-h-[48px] flex-1 items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-sm font-bold"
              >
                <ExternalLink className="h-4 w-4 shrink-0" />
                <span>Open in Chrome</span>
              </a>
              <button
                type="button"
                onClick={() => void handleCopyUrl()}
                aria-label="Copy station link"
                className="hw-btn flex min-h-[48px] items-center justify-center gap-1.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--surface)] px-3 text-xs font-semibold text-[var(--text-secondary)]"
              >
                {copiedLink ? <Check className="h-4 w-4 text-[var(--accent-text)]" /> : <Copy className="h-4 w-4" />}
              </button>
            </div>
          </div>
        )}

        {isIOS && isInAppBrowser && (
          <div className="mt-4 rounded-2xl border border-[var(--accent-border)] bg-[var(--accent-soft)] px-4 py-3 text-xs leading-relaxed text-[var(--text-primary)]">
            <p className="flex items-center gap-1.5 font-semibold text-[var(--accent-text)]">
              <ExternalLink className="h-3.5 w-3.5 shrink-0" />
              Open in Safari first
            </p>
            <p className="mt-1 text-[var(--text-secondary)]">
              Tap the menu button and choose <strong>Open in Safari</strong>, then follow the steps below.
            </p>
          </div>
        )}

        {/* Platform-Specific Install Card */}
        <div className="cassette-window mt-5 rounded-2xl p-4 sm:p-5">
          {isIOS ? (
            <div className="space-y-3.5">
              <p className="font-mono text-[11px] font-semibold uppercase tracking-wider text-[var(--accent-text)]">
                iPhone Setup · Takes 10 Seconds
              </p>
              <ol className="space-y-3 text-sm text-[var(--text-primary)]">
                <li className="flex items-start gap-3">
                  <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-[var(--accent-border)] bg-[var(--accent-soft)] font-mono text-xs font-bold text-[var(--accent-text)]">
                    1
                  </span>
                  <span className="pt-0.5 leading-snug">
                    Tap the{' '}
                    <span className="inline-flex items-center gap-1 rounded-md border border-[var(--border-strong)] bg-[var(--surface-elevated)] px-1.5 py-0.5 font-semibold">
                      <Share className="h-3.5 w-3.5 text-[var(--accent-text)]" />
                      Share
                    </span>{' '}
                    button at the bottom of Safari.
                  </span>
                </li>
                <li className="flex items-start gap-3">
                  <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-[var(--accent-border)] bg-[var(--accent-soft)] font-mono text-xs font-bold text-[var(--accent-text)]">
                    2
                  </span>
                  <span className="pt-0.5 leading-snug">
                    Scroll down and tap{' '}
                    <span className="inline-flex items-center gap-1 rounded-md border border-[var(--border-strong)] bg-[var(--surface-elevated)] px-1.5 py-0.5 font-semibold">
                      <PlusSquare className="h-3.5 w-3.5 text-[var(--accent-text)]" />
                      Add to Home Screen
                    </span>
                    , then tap <strong>Add</strong>.
                  </span>
                </li>
                <li className="flex items-start gap-3">
                  <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-[var(--accent-border)] bg-[var(--accent-soft)] font-mono text-xs font-bold text-[var(--accent-text)]">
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
              <p className="font-mono text-[11px] font-semibold uppercase tracking-wider text-[var(--accent-text)]">
                {needsChromeOnAndroid ? 'Step 2: Once in Chrome' : 'Android Setup · One Tap'}
              </p>

              {isInstallable && !needsChromeOnAndroid ? (
                <button
                  type="button"
                  onClick={() => void onInstall()}
                  className="hw-btn btn-accent flex min-h-[54px] w-full items-center justify-center gap-2.5 rounded-2xl px-5 py-3.5 text-base font-bold"
                >
                  <Download className="h-5 w-5" />
                  Install DadRocks.FM App
                </button>
              ) : (
                <ol className="space-y-3 text-sm text-[var(--text-primary)]">
                  <li className="flex items-start gap-3">
                    <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-[var(--accent-border)] bg-[var(--accent-soft)] font-mono text-xs font-bold text-[var(--accent-text)]">
                      1
                    </span>
                    <span className="pt-0.5 leading-snug">
                      Tap the menu (<strong>⋮</strong>) in the top-right corner of Chrome.
                    </span>
                  </li>
                  <li className="flex items-start gap-3">
                    <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-[var(--accent-border)] bg-[var(--accent-soft)] font-mono text-xs font-bold text-[var(--accent-text)]">
                      2
                    </span>
                    <span className="pt-0.5 leading-snug">
                      Tap <strong>Install app</strong> (or <strong>Add to Home screen</strong>).
                    </span>
                  </li>
                  <li className="flex items-start gap-3">
                    <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-[var(--accent-border)] bg-[var(--accent-soft)] font-mono text-xs font-bold text-[var(--accent-text)]">
                      3
                    </span>
                    <span className="pt-0.5 leading-snug">
                      Open the new <strong>DadRocks.FM</strong> icon from your Home Screen.
                    </span>
                  </li>
                </ol>
              )}
            </div>
          )}
        </div>

        <div className="mt-4 flex items-center justify-center gap-4 text-[11px] text-[var(--text-muted)]">
          <span className="flex items-center gap-1.5">
            <BellRing className="h-3.5 w-3.5 text-[var(--accent-text)]" />
            Live drop alerts
          </span>
          <span aria-hidden="true">·</span>
          <span className="flex items-center gap-1.5">
            <Smartphone className="h-3.5 w-3.5 text-[var(--accent-text)]" />
            Full-screen stereo
          </span>
        </div>
      </div>
    </main>
  );
}