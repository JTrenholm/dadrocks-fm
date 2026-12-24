import { useCallback, useEffect, useState } from 'react';
import { AlertTriangle, Delete, Loader2, Lock, Radio } from 'lucide-react';
import { isSupabaseConfigured } from '../lib/supabase';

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
      <div className="cassette-card w-full max-w-md rounded-3xl p-6 sm:p-8">
        {/* Station Identity */}
        <div className="flex flex-col items-center text-center">
          <div className="mb-4 flex h-14 w-14 items-center justify-center rounded-2xl border border-amber-500/30 bg-amber-500/10 text-amber-400">
            <Radio className="h-7 w-7" />
          </div>
          <div className="flex items-center gap-2.5">
            <span
              aria-hidden="true"
              className="h-2.5 w-2.5 rounded-full bg-amber-400 animate-on-air-glow"
            />
            <h1 className="font-display text-3xl font-semibold tracking-tight text-[#F5F3EE]">
              DadRocks.FM
            </h1>
          </div>
          <p className="mt-2 text-sm text-[#A39E93]">
            Private family radio. Enter the 4-digit station PIN to tune in.
          </p>
        </div>

        {!supabaseReady && (
          <div
            role="alert"
            className="mt-5 flex items-start gap-2.5 rounded-2xl border border-amber-500/40 bg-amber-500/10 px-4 py-3 text-xs leading-relaxed text-amber-200"
          >
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" />
            <span>
              Connect Supabase by setting <code className="font-mono text-amber-100">VITE_SUPABASE_URL</code> and{' '}
              <code className="font-mono text-amber-100">VITE_SUPABASE_ANON_KEY</code> in your environment secrets.
            </span>
          </div>
        )}

        {/* 4-Digit Analog Indicator Window */}
        <div
          className={`cassette-window mt-6 rounded-2xl px-6 py-5 ${isShaking ? 'animate-pin-shake' : ''}`}
          aria-live="polite"
        >
          <div className="flex items-center justify-center gap-4">
            {[0, 1, 2, 3].map((slotIndex) => {
              const filled = slotIndex < digits.length;
              return (
                <div
                  key={slotIndex}
                  aria-label={`PIN digit ${slotIndex + 1} ${filled ? 'entered' : 'empty'}`}
                  className={`flex h-12 w-12 items-center justify-center rounded-xl border font-mono text-xl tabular-nums transition-all duration-150 ${
                    filled
                      ? 'border-amber-400/70 bg-amber-500/15 text-amber-300 shadow-[0_0_16px_rgba(245,158,11,0.22)]'
                      : 'border-[#F5F3EE]/10 bg-[#141417] text-[#5C5852]'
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
                <span>Checking family station PIN…</span>
              </p>
            ) : error ? (
              <p role="alert" className="text-xs font-medium text-amber-400">
                {error}
              </p>
            ) : (
              <p className="flex items-center justify-center gap-1.5 text-xs text-[#8A847A]">
                <Lock className="h-3.5 w-3.5 text-amber-500/70" />
                <span>4-digit family passkey</span>
              </p>
            )}
          </div>
        </div>

        {/* Big Thumb-Friendly Numeric Keypad */}
        <div className="mt-6 grid grid-cols-3 gap-3" role="group" aria-label="Station PIN keypad">
          {KEYPAD_ROWS.flat().map((num) => (
            <button
              key={num}
              type="button"
              disabled={busy || !supabaseReady}
              onClick={() => submitDigit(num)}
              aria-label={`Digit ${num}`}
              className="flex min-h-[60px] items-center justify-center rounded-2xl border border-[#F5F3EE]/10 bg-[#202026] font-mono text-2xl font-medium tabular-nums text-[#F5F3EE] shadow-sm transition-all duration-150 hover:border-amber-500/40 hover:bg-[#27272E] active:scale-[0.96] active:bg-amber-500/20 disabled:cursor-not-allowed disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-400"
            >
              {num}
            </button>
          ))}

          <button
            type="button"
            disabled={busy || !supabaseReady}
            onClick={handleClear}
            aria-label="Clear PIN"
            className="flex min-h-[60px] items-center justify-center rounded-2xl border border-[#F5F3EE]/8 bg-[#18181C] text-sm font-medium text-[#A39E93] transition-colors duration-150 hover:border-[#F5F3EE]/20 hover:text-[#F5F3EE] active:scale-[0.96] disabled:cursor-not-allowed disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-400"
          >
            Clear
          </button>

          <button
            type="button"
            disabled={busy || !supabaseReady}
            onClick={() => submitDigit('0')}
            aria-label="Digit 0"
            className="flex min-h-[60px] items-center justify-center rounded-2xl border border-[#F5F3EE]/10 bg-[#202026] font-mono text-2xl font-medium tabular-nums text-[#F5F3EE] shadow-sm transition-all duration-150 hover:border-amber-500/40 hover:bg-[#27272E] active:scale-[0.96] active:bg-amber-500/20 disabled:cursor-not-allowed disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-400"
          >
            0
          </button>

          <button
            type="button"
            disabled={busy || !supabaseReady}
            onClick={handleBackspace}
            aria-label="Delete last digit"
            className="flex min-h-[60px] items-center justify-center rounded-2xl border border-[#F5F3EE]/8 bg-[#18181C] text-[#A39E93] transition-colors duration-150 hover:border-[#F5F3EE]/20 hover:text-[#F5F3EE] active:scale-[0.96] disabled:cursor-not-allowed disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-400"
          >
            <Delete className="h-5 w-5" />
          </button>
        </div>
      </div>
    </main>
  );
}
