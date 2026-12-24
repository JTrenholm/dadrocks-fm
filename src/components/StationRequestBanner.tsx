import { useState } from 'react';
import { PencilLine, Trash2, X } from 'lucide-react';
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
      className="relative rounded-[4px] border border-[#D4B86A] bg-[#F7E8B5] px-4 py-3 text-[#221A0E] shadow-[0_8px_18px_-10px_rgba(0,0,0,0.8)]"
    >
      {isEditing ? (
        <form onSubmit={handleSubmit} className="space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <label
              htmlFor="station-request-input"
              className="font-mono text-[10.5px] font-bold uppercase tracking-widest text-[#7C4A03]"
            >
              STUDIO REQUEST SLIP · ON THE CONSOLE
            </label>
            <button
              type="button"
              onClick={() => setIsEditing(false)}
              aria-label="Cancel editing station request"
              className="flex h-8 w-8 items-center justify-center rounded hover:bg-black/10"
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
            className="min-h-[42px] w-full rounded-[3px] border border-[#B59445] bg-[#FFFBEB] px-3 py-2 text-sm font-medium text-[#1F170B] placeholder:text-[#8E7A4E] focus:border-[#1F170B] focus:outline-none"
            autoFocus
          />

          <div className="flex flex-wrap items-center justify-between gap-2">
            {request ? (
              <button
                type="button"
                onClick={handleClear}
                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-[3px] border border-[#B59445] px-3 py-1 font-mono text-xs font-bold text-[#6E4809] hover:bg-black/5"
              >
                <Trash2 className="h-3.5 w-3.5" />
                Clear
              </button>
            ) : (
              <span className="text-xs text-[#6E5422]">Pinned above the stereo for the family</span>
            )}

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setIsEditing(false)}
                className="min-h-[38px] px-3 font-mono text-xs font-bold text-[#5E471E]"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="min-h-[38px] rounded-[3px] bg-[#1D160C] px-4 py-1.5 font-mono text-xs font-bold uppercase tracking-wider text-[#F7E8B5]"
              >
                Pin Request
              </button>
            </div>
          </div>
        </form>
      ) : (
        <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
          <div className="min-w-0">
            <span className="block font-mono text-[10px] font-bold uppercase tracking-[0.16em] text-[#8A4E04]">
              DAD&apos;S REQUEST LINE
            </span>
            {request ? (
              <p className="font-hand mt-0.5 text-2xl font-bold leading-snug text-[#1C1408]">
                &ldquo;{request.text}&rdquo;
              </p>
            ) : (
              <p className="mt-0.5 text-sm font-medium text-[#5A451E]">
                Post a song request or memory prompt for the family to drop tracks to.
              </p>
            )}
          </div>

          {isDad && (
            <button
              type="button"
              onClick={openEditor}
              className="inline-flex min-h-[38px] shrink-0 items-center justify-center gap-1.5 self-start rounded-[3px] border border-[#1C1408] bg-[#1C1408] px-3.5 py-1.5 font-mono text-[11px] font-bold uppercase tracking-wider text-[#F7E8B5] hover:bg-[#332714] sm:self-center"
            >
              <PencilLine className="h-3.5 w-3.5" />
              {request ? 'Edit Slip' : 'Pin Request'}
            </button>
          )}
        </div>
      )}
    </section>
  );
}