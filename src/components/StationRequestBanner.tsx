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
      className="rounded-xl border border-amber-400/25 bg-[#1D1813] px-4 py-3 sm:px-5"
    >
      {isEditing ? (
        <form onSubmit={handleSubmit} className="space-y-3">
          <div className="flex items-center justify-between gap-2">
            <label
              htmlFor="station-request-input"
              className="flex items-center gap-2 font-mono text-[11px] font-semibold uppercase tracking-wider text-amber-300"
            >
              <Megaphone className="h-3.5 w-3.5 shrink-0" />
              Dad&apos;s Station Request
            </label>
            <button
              type="button"
              onClick={() => setIsEditing(false)}
              aria-label="Cancel editing station request"
              className="flex h-8 w-8 items-center justify-center rounded-lg text-[#B8AFA1] hover:bg-white/5 hover:text-[#EFE8DC]"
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
            placeholder="e.g., Songs for a windows-down sunset drive"
            className="min-h-[44px] w-full rounded-lg border border-amber-400/35 bg-[#12100E] px-3.5 py-2 text-sm text-[#EFE8DC] placeholder:text-[#7E766B] focus:border-amber-400 focus:outline-none"
            autoFocus
          />

          <div className="flex flex-wrap items-center justify-between gap-2">
            {request ? (
              <button
                type="button"
                onClick={handleClear}
                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-[#EFE8DC]/12 bg-[#171411] px-3 py-1.5 text-xs font-medium text-[#C2B9AB] hover:text-[#EFE8DC]"
              >
                <Trash2 className="h-3.5 w-3.5" />
                Clear
              </button>
            ) : (
              <span className="text-xs text-[#9E9588]">Shown at the top for the whole family</span>
            )}

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setIsEditing(false)}
                className="min-h-[38px] px-3 text-xs font-medium text-[#B8AFA1] hover:text-[#EFE8DC]"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="hw-btn min-h-[38px] rounded-lg bg-[#EFE8DC] px-4 py-1.5 text-xs font-bold text-[#141210] hover:bg-white"
              >
                Save Request
              </button>
            </div>
          </div>
        </form>
      ) : (
        <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex min-w-0 items-center gap-3">
            <Megaphone className="h-4 w-4 shrink-0 text-amber-400" />
            <div className="min-w-0">
              {request ? (
                <p className="text-sm text-[#EFE8DC]">
                  <span className="font-semibold text-amber-300">Dad&apos;s Request:</span>{' '}
                  <span>{request.text}</span>
                </p>
              ) : (
                <p className="text-sm text-[#B8AFA1]">
                  Post a song request or theme prompt for the family.
                </p>
              )}
            </div>
          </div>

          {isDad && (
            <button
              type="button"
              onClick={openEditor}
              className="hw-btn inline-flex min-h-[38px] shrink-0 items-center justify-center gap-1.5 self-start rounded-lg border border-amber-400/30 bg-[#262019] px-3 py-1.5 text-xs font-semibold text-amber-200 hover:border-amber-400/60 sm:self-center"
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