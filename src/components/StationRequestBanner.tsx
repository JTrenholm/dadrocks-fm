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

  if (!request && !isDad) {
    return null;
  }

  return (
    <section
      aria-label="Station request"
      className="rounded-2xl border border-amber-400/30 bg-gradient-to-r from-amber-500/[0.11] via-[#1C1712] to-[#191511] px-4 py-3.5 sm:px-5"
    >
      {isEditing ? (
        <form onSubmit={handleSubmit} className="space-y-3">
          <div className="flex items-center justify-between gap-2">
            <label
              htmlFor="station-request-input"
              className="flex items-center gap-2 font-mono text-xs font-semibold uppercase tracking-wider text-amber-300"
            >
              <Megaphone className="h-4 w-4 shrink-0" />
              Studio Request Line
            </label>
            <button
              type="button"
              onClick={() => setIsEditing(false)}
              aria-label="Cancel editing station request"
              className="flex min-h-[36px] min-w-[36px] items-center justify-center rounded-lg text-[#C2B8A8] hover:bg-white/5 hover:text-[#F6EFE1]"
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
            placeholder="e.g., Songs that make you roll the truck windows down"
            className="min-h-[46px] w-full rounded-xl border border-amber-400/35 bg-[#100E0C] px-3.5 py-2.5 text-sm text-[#F6EFE1] placeholder:text-[#7E7568] focus:border-amber-400 focus:outline-none"
            autoFocus
          />

          <div className="flex flex-wrap items-center justify-between gap-2">
            {request ? (
              <button
                type="button"
                onClick={handleClear}
                className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl border border-amber-200/12 bg-[#1A1612] px-3.5 py-2 text-xs font-medium text-[#CEC4B4] hover:border-amber-400/35 hover:text-[#F6EFE1]"
              >
                <Trash2 className="h-3.5 w-3.5" />
                Clear Request
              </button>
            ) : (
              <span className="text-xs text-[#A99F8F]">Broadcasts at the top for the whole family</span>
            )}

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setIsEditing(false)}
                className="min-h-[42px] rounded-xl px-3.5 py-2 text-xs font-medium text-[#BEB4A4] hover:bg-white/5 hover:text-[#F6EFE1]"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="tactile-btn min-h-[42px] rounded-xl bg-amber-500 px-4 py-2 text-xs font-bold text-[#14110E] hover:bg-amber-400"
              >
                Put On Air
              </button>
            </div>
          </div>
        </form>
      ) : (
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex min-w-0 items-start gap-3">
            <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-amber-400/30 bg-amber-500/15 text-amber-300">
              <Megaphone className="h-4 w-4" />
            </div>
            <div className="min-w-0">
              {request ? (
                <p className="text-sm leading-relaxed text-[#F6EFE1]">
                  <span className="font-mono text-xs font-bold uppercase tracking-wider text-amber-300">
                    Dad&apos;s Request:
                  </span>{' '}
                  <span>{request.text}</span>
                </p>
              ) : (
                <p className="text-sm text-[#BEB4A4]">
                  Request line is open — post a theme or memory prompt for the family to drop songs to.
                </p>
              )}
            </div>
          </div>

          {isDad && (
            <button
              type="button"
              onClick={openEditor}
              className="tactile-btn inline-flex min-h-[42px] shrink-0 items-center justify-center gap-1.5 self-start whitespace-nowrap rounded-xl border border-amber-400/35 bg-[#221C16] px-3.5 py-2 text-xs font-semibold text-amber-200 hover:border-amber-300 hover:bg-[#2C241C] sm:self-center"
            >
              <PencilLine className="h-3.5 w-3.5" />
              {request ? 'Edit Request' : 'Set Request'}
            </button>
          )}
        </div>
      )}
    </section>
  );
}