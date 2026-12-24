import { useCallback, useEffect, useState } from 'react';
import { AlertTriangle, Delete, Loader2, Lock, Radio } from 'lucide-react';
import { isSupabaseConfigured } from '../lib/supabase';
import { playDeckClick } from '../utils/analogSfx';

interface PinLockScreenProps {
  initialError?: string | null;
  isCheckingInitialPin?: boolean;
  onVerifyPin: (pin: string) => Promise<{ ok: boolean; error?: string }>;
}

const KEYPAD_ROWS = [
  ['1', '2', '3'],
  ['4', '5', '6'],
  ['7', '8', '9'],
] as const;

export function PinLockScreen({
  initialError = null,
  isCheckingInitialPin = false,
  onVerifyPin,
}: PinLockScreenProps) {
  const [digits, setDigits] = useState('');
  const [error, setError] = useState<string | null>(initialError);
  const [isVerifying, setIsVerifying] = useState(false);
  const [isShaking, setIsShaking] = useState(false);

  const supabaseReady = isSupabaseConfigured();

  useEffect(() => {
    if (initialError) {
      setError(initialError);
    }
  }, [initialError]);

  const verifyEnteredPin = useCallback(
    async (entered: string) => {
      setIsVerifying(true);
      setError(null);
      try {
        const result = await onVerifyPin(entered);
        if (!result.ok) {
          setIsShaking(true);
          setError(result.error || 'Wrong family PIN, try again');
          window.setTimeout(() => {
            setIsShaking(false);
            setDigits('');
          }, 380);
        }
      } finally {
        setIsVerifying(false);
      }
    },
    [onVerifyPin]
  );

  const submitDigit = useCallback(
    (digit: string) => {
      if (isVerifying || isCheckingInitialPin || !supabaseReady) return;
      playDeckClick();
      setError(null);
      setDigits((prev) => {
        if (prev.length >= 4) return prev;
        const next = prev + digit;
        if (next.length === 4) {
          void verifyEnteredPin(next);
        }
        return next;
      });
    },
    [isVerifying, isCheckingInitialPin, supabaseReady, verifyEnteredPin]
  );

  const handleBackspace = useCallback(() => {
    if (isVerifying || isCheckingInitialPin) return;
    setError(null);
    setDigits((prev) => prev.slice(0, -1));
  }, [isVerifying, isCheckingInitialPin]);

  const handleClear = useCallback(() => {
    if (isVerifying || isCheckingInitialPin) return;
    setError(null);
    setDigits('');
  }, [isVerifying, isCheckingInitialPin]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key >= '0' && event.key <= '9') {
        submitDigit(event.key);
      } else if (event.key === 'Backspace') {
        handleBackspace();
      } else if (event.key === 'Escape') {
        handleClear();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [submitDigit, handleBackspace, handleClear]);

  const busy = isVerifying || isCheckingInitialPin;

  return (
    <main className="flex min-h-dvh flex-col items-center justify-center px-5 py-8">
      <div className="receiver-chassis w-full max-w-md rounded-3xl p-6 sm:p-7">
        <div className="tuner-glass mb-5 flex items-center justify-between rounded-xl px-3.5 py-2 font-mono text-[11px]">
          <span className="flex items-center gap-2 text-amber-300">
            <span className="h-2 w-2 rounded-full bg-amber-400 animate-on-air-glow" />
            19.76 FM
          </span>
          <span className="tracking-widest text-[#9C9283]">PRIVATE FAMILY DIAL</span>
        </div>

        <div className="flex flex-col items-center text-center">
          <div className="mb-3 flex h-14 w-14 items-center justify-center rounded-2xl border border-amber-400/35 bg-amber-500/12 text-amber-300">
            <Radio className="h-7 w-7" />
          </div>
          <h1 className="font-display text-3xl font-semibold tracking-tight text-[#F6EFE1]">
            DadRocks.FM
          </h1>
          <p className="mt-1.5 text-sm text-[#B7AEA0]">
            Enter the 4-digit family passkey to unlock the stereo.
          </p>
        </div>

        {!supabaseReady && (
          <div
            role="alert"
            className="mt-5 flex items-start gap-2.5 rounded-2xl border border-amber-500/40 bg-amber-500/10 px-4 py-3 text-xs leading-relaxed text-amber-200"
          >
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" />
            <span>
              Set <code className="font-mono text-amber-100">VITE_SUPABASE_URL</code> and{' '}
              <code className="font-mono text-amber-100">VITE_SUPABASE_ANON_KEY</code> in your secrets.
            </span>
          </div>
        )}

        <div
          className={`cassette-window mt-6 rounded-2xl px-6 py-5 ${isShaking ? 'animate-pin-shake' : ''}`}
          aria-live="polite"
        >
          <div className="flex items-center justify-center gap-3.5">
            {[0, 1, 2, 3].map((slotIndex) => {
              const filled = slotIndex < digits.length;
              return (
                <div
                  key={slotIndex}
                  aria-label={`PIN digit ${slotIndex + 1} ${filled ? 'entered' : 'empty'}`}
                  className={`flex h-12 w-12 items-center justify-center rounded-xl border font-mono text-xl tabular-nums transition-all duration-150 ${
                    filled
                      ? 'border-amber-400/75 bg-amber-500/18 text-amber-300 shadow-[0_0_16px_rgba(245,158,11,0.28)]'
                      : 'border-amber-200/10 bg-[#100E0C] text-[#5C5449]'
                  }`}
                >
                  {filled ? '•' : ''}
                </div>
              );
            })}
          </div>
          <div className="mt-3 min-h-[20px] text-center">
            {busy ? (
              <p className="flex items-center justify-center gap-2 text-xs font-medium text-amber-300">
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                <span>Locking onto 19.76 FM…</span>
              </p>
            ) : error ? (
              <p role="alert" className="text-xs font-medium text-amber-400">
                {error}
              </p>
            ) : (
              <p className="flex items-center justify-center gap-1.5 font-mono text-[11px] text-[#8F8576]">
                <Lock className="h-3.5 w-3.5 text-amber-500/70" />
                <span>4-DIGIT STATION PASSKEY</span>
              </p>
            )}
          </div>
        </div>

        <div className="mt-5 grid grid-cols-3 gap-2.5" role="group" aria-label="Station PIN keypad">
          {KEYPAD_ROWS.flat().map((num) => (
            <button
              key={num}
              type="button"
              disabled={busy || !supabaseReady}
              onClick={() => submitDigit(num)}
              aria-label={`Digit ${num}`}
              className="tactile-btn flex min-h-[58px] items-center justify-center rounded-2xl border border-amber-200/12 bg-[#231E19] font-mono text-2xl font-semibold tabular-nums text-[#F6EFE1] hover:border-amber-400/45 hover:bg-[#2C251F] disabled:opacity-50"
            >
              {num}
            </button>
          ))}

          <button
            type="button"
            disabled={busy || !supabaseReady}
            onClick={handleClear}
            aria-label="Clear PIN"
            className="tactile-btn flex min-h-[58px] items-center justify-center rounded-2xl border border-amber-200/8 bg-[#191511] text-sm font-medium text-[#A99F8F] hover:text-[#F6EFE1] disabled:opacity-50"
          >
            Clear
          </button>

          <button
            type="button"
            disabled={busy || !supabaseReady}
            onClick={() => submitDigit('0')}
            aria-label="Digit 0"
            className="tactile-btn flex min-h-[58px] items-center justify-center rounded-2xl border border-amber-200/12 bg-[#231E19] font-mono text-2xl font-semibold tabular-nums text-[#F6EFE1] hover:border-amber-400/45 hover:bg-[#2C251F] disabled:opacity-50"
          >
            0
          </button>

          <button
            type="button"
            disabled={busy || !supabaseReady}
            onClick={handleBackspace}
            aria-label="Delete last digit"
            className="tactile-btn flex min-h-[58px] items-center justify-center rounded-2xl border border-amber-200/8 bg-[#191511] text-[#A99F8F] hover:text-[#F6EFE1] disabled:opacity-50"
          >
            <Delete className="h-5 w-5" />
          </button>
        </div>
      </div>
    </main>
  );
}