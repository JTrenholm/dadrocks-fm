import { useState } from 'react';
import { Megaphone, PencilLine, Trash2, X } from 'lucide-react';
import type { StationRequest } from '../types/radio';

interface StationRequestBannerProps {
  request: StationRequest | null;
  isDad: boolean;
  onSaveRequest: (nextText: string | null) => void;
}

export function StationRequestBanner({
  request,
  isDad,
  onSaveRequest,
}: StationRequestBannerProps) {
  const [isEditing, setIsEditing] = useState(false);
  const [draft, setDraft] = useState(request?.text ?? '');

  const openEditor = () => {
    setDraft(request?.text ?? '');
    setIsEditing(true);
  };

  const handleSubmit = (event: React.FormEvent) => {
    event.preventDefault();
    const trimmed = draft.trim();
    onSaveRequest(trimmed.length > 0 ? trimmed : null);
    setIsEditing(false);
  };

  const handleClear = () => {
    setDraft('');
    onSaveRequest(null);
    setIsEditing(false);
  };

  // Non-Dad users only see the banner when a request is actively set
  if (!request && !isDad) {
    return null;
  }

  return (
    <section
      aria-label="Station request"
      className="rounded-2xl border border-amber-500/30 bg-amber-500/[0.08] px-4 py-3.5 sm:px-5"
    >
      {isEditing ? (
        <form onSubmit={handleSubmit} className="space-y-3">
          <div className="flex items-center justify-between gap-2">
            <label
              htmlFor="station-request-input"
              className="flex items-center gap-2 text-xs font-semibold text-amber-300"
            >
              <Megaphone className="h-4 w-4 shrink-0" />
              Dad&apos;s Live Station Request
            </label>
            <button
              type="button"
              onClick={() => setIsEditing(false)}
              aria-label="Cancel editing station request"
              className="flex min-h-[36px] min-w-[36px] items-center justify-center rounded-lg text-[#B8B2A6] hover:bg-white/5 hover:text-[#F5F3EE]"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <input
            id="station-request-input"
            type="text"
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            maxLength={140}
            placeholder="e.g., Songs for a sunset drive out of Meridian"
            className="min-h-[46px] w-full rounded-xl border border-amber-500/35 bg-[#121215] px-3.5 py-2.5 text-sm text-[#F5F3EE] placeholder:text-[#7A756D] focus:border-amber-400 focus:outline-none"
            autoFocus
          />

          <div className="flex flex-wrap items-center justify-between gap-2">
            {request ? (
              <button
                type="button"
                onClick={handleClear}
                className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-[#F5F3EE]/12 bg-[#1A1A1E] px-3.5 py-2 text-xs font-medium text-[#C8C2B7] transition-colors hover:border-amber-500/30 hover:text-[#F5F3EE]"
              >
                <Trash2 className="h-3.5 w-3.5" />
                Clear Request
              </button>
            ) : (
              <span className="text-xs text-[#A39E93]">Shown at the top for the whole family</span>
            )}

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setIsEditing(false)}
                className="min-h-[44px] rounded-xl px-3.5 py-2 text-xs font-medium text-[#B8B2A6] hover:bg-white/5 hover:text-[#F5F3EE]"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="min-h-[44px] rounded-xl bg-amber-500 px-4 py-2 text-xs font-semibold text-[#111113] transition-colors hover:bg-amber-400"
              >
                Save Request
              </button>
            </div>
          </div>
        </form>
      ) : (
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex min-w-0 items-start gap-3">
            <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-amber-500/20 text-amber-400">
              <Megaphone className="h-4 w-4" />
            </div>
            <div className="min-w-0">
              {request ? (
                <p className="text-sm leading-relaxed text-[#F5F3EE]">
                  <span className="font-semibold text-amber-300">Dad&apos;s Request:</span>{' '}
                  <span>{request.text}</span>
                </p>
              ) : (
                <p className="text-sm text-[#B8B2A6]">
                  No active Station Request right now. Post a theme prompt for the family.
                </p>
              )}
            </div>
          </div>

          {isDad && (
            <button
              type="button"
              onClick={openEditor}
              className="inline-flex min-h-[44px] shrink-0 items-center justify-center gap-1.5 self-start whitespace-nowrap rounded-xl border border-amber-500/35 bg-[#19191D]/80 px-3.5 py-2 text-xs font-semibold text-amber-200 transition-colors hover:border-amber-400 hover:bg-amber-500/20 sm:self-center"
            >
              <PencilLine className="h-3.5 w-3.5" />
              Set Request
            </button>
          )}
        </div>
      )}
    </section>
  );
}
