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
      className="rounded-xl border border-[var(--accent-border)] bg-[var(--surface)] px-4 py-3 sm:px-5"
    >
      {isEditing ? (
        <form onSubmit={handleSubmit} className="space-y-3">
          <div className="flex items-center justify-between gap-2">
            <label
              htmlFor="station-request-input"
              className="flex items-center gap-2 font-mono text-[11px] font-semibold uppercase tracking-wider text-[var(--accent-text)]"
            >
              <Megaphone className="h-3.5 w-3.5 shrink-0" />
              Dad&apos;s Station Request
            </label>
            <button
              type="button"
              onClick={() => setIsEditing(false)}
              aria-label="Cancel editing station request"
              className="flex h-8 w-8 items-center justify-center rounded-lg text-[var(--text-secondary)] hover:bg-[var(--surface-elevated)] hover:text-[var(--text-primary)]"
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
            className="min-h-[44px] w-full rounded-lg border border-[var(--accent-border)] bg-[var(--surface-inset)] px-3.5 py-2 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none"
            autoFocus
          />

          <div className="flex flex-wrap items-center justify-between gap-2">
            {request ? (
              <button
                type="button"
                onClick={handleClear}
                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-inset)] px-3 py-1.5 text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
              >
                <Trash2 className="h-3.5 w-3.5" />
                Clear
              </button>
            ) : (
              <span className="text-xs text-[var(--text-muted)]">Shown at the top for the whole family</span>
            )}

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setIsEditing(false)}
                className="min-h-[38px] px-3 text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="hw-btn btn-accent min-h-[38px] rounded-lg px-4 py-1.5 text-xs font-bold"
              >
                Save Request
              </button>
            </div>
          </div>
        </form>
      ) : (
        <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex min-w-0 items-center gap-3">
            <Megaphone className="h-4 w-4 shrink-0 text-[var(--accent-text)]" />
            <div className="min-w-0">
              {request ? (
                <p className="text-sm text-[var(--text-primary)]">
                  <span className="font-semibold text-[var(--accent-text)]">Dad&apos;s Request:</span>{' '}
                  <span>{request.text}</span>
                </p>
              ) : (
                <p className="text-sm text-[var(--text-secondary)]">
                  Post a song request or theme prompt for the family.
                </p>
              )}
            </div>
          </div>

          {isDad && (
            <button
              type="button"
              onClick={openEditor}
              className="hw-btn inline-flex min-h-[38px] shrink-0 items-center justify-center gap-1.5 self-start rounded-lg border border-[var(--accent-border)] bg-[var(--accent-soft)] px-3 py-1.5 text-xs font-semibold text-[var(--accent-text)] sm:self-center"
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