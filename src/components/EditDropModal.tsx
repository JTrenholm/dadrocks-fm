import { useEffect, useState } from 'react';
import type { SupabaseClient } from '@supabase/supabase-js';
import {
  Bell,
  Check,
  ChevronDown,
  ChevronUp,
  Clipboard,
  Disc3,
  Link2,
  Loader2,
  Pause,
  Search,
  Sparkles,
  Trash2,
  Volume2,
  Wrench,
  X,
} from 'lucide-react';
import {
  findYouTubeVideoIdViaEdge,
  resolveMusicUrlViaEdge,
  searchMusicViaEdge,
  type ResolvedMusicTrack,
  type UpdateDropTrackPayload,
} from '../services/radioApi';
import type { RadioDrop } from '../types/radio';

interface EditDropModalProps {
  drop: RadioDrop | null;
  djName: string;
  supabaseClient: SupabaseClient | null;
  isReplayingPreview: boolean;
  onReplayRecording: (url: string) => void;
  onStopReplayRecording: () => void;
  onSave: (
    dropId: string,
    payload: UpdateDropTrackPayload,
    options?: { notifyFamily: boolean }
  ) => Promise<void>;
  onClose: () => void;
}

function extractYouTubeId(input: string): string {
  const trimmed = input.trim();
  if (!trimmed) return '';
  if (/^[A-Za-z0-9_-]{11}$/.test(trimmed)) return trimmed;
  const match = trimmed.match(
    /(?:youtube\.com\/(?:watch\?v=|embed\/|shorts\/|live\/)|youtu\.be\/|music\.youtube\.com\/watch\?v=)([A-Za-z0-9_-]{11})/i
  );
  return match?.[1] ?? trimmed;
}

export function EditDropModal({
  drop,
  djName,
  supabaseClient,
  isReplayingPreview,
  onReplayRecording,
  onStopReplayRecording,
  onSave,
  onClose,
}: EditDropModalProps) {
  const [searchInput, setSearchInput] = useState('');
  const [isSearching, setIsSearching] = useState(false);
  const [searchNotice, setSearchNotice] = useState<string | null>(null);
  const [searchResults, setSearchResults] = useState<ResolvedMusicTrack[]>([]);
  const [previewingUrl, setPreviewingUrl] = useState<string | null>(null);

  const [title, setTitle] = useState('');
  const [artist, setArtist] = useState('');
  const [coverArtUrl, setCoverArtUrl] = useState('');
  const [previewUrl, setPreviewUrl] = useState('');
  const [youtubeInput, setYoutubeInput] = useState('');
  const [sourceUrl, setSourceUrl] = useState('');
  const [spotifyUrl, setSpotifyUrl] = useState('');
  const [appleUrl, setAppleUrl] = useState('');
  const [amazonUrl, setAmazonUrl] = useState('');

  const [notifyFamily, setNotifyFamily] = useState(true);
  const [showAdvanced, setShowAdvanced] = useState(false);
  const [isFindingYt, setIsFindingYt] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!drop) return;
    setSearchInput(`${drop.title} ${drop.artist}`.trim());
    setSearchResults([]);
    setSearchNotice(null);
    setPreviewingUrl(null);
    setTitle(drop.title);
    setArtist(drop.artist);
    setCoverArtUrl(drop.coverArtUrl ?? '');
    setPreviewUrl(drop.previewUrl ?? '');
    setYoutubeInput(drop.youtubeVideoId ?? '');
    setSourceUrl(drop.sourceUrl ?? '');
    setSpotifyUrl(drop.spotifyUrl ?? '');
    setAppleUrl(drop.appleUrl ?? '');
    setAmazonUrl(drop.amazonUrl ?? '');
    setNotifyFamily(true);
    setShowAdvanced(false);
    setErrorMsg(null);
  }, [drop]);

  useEffect(() => {
    return () => {
      onStopReplayRecording();
    };
  }, [onStopReplayRecording]);

  if (!drop) return null;

  const isUrlQuery = /^https?:\/\//i.test(searchInput.trim());
  const parsedYtId = extractYouTubeId(youtubeInput);

  const applyMatchedTrack = (track: ResolvedMusicTrack, notice: string) => {
    if (track.trackTitle && track.trackTitle !== 'Shared Track') {
      setTitle(track.trackTitle);
    }
    if (track.artistName && track.artistName !== 'Shared Link') {
      setArtist(track.artistName);
    }
    if (track.artworkUrl) setCoverArtUrl(track.artworkUrl);
    setPreviewUrl(track.previewUrl ?? '');
    if (track.sourceUrl) setSourceUrl(track.sourceUrl);
    if (track.spotifyUrl !== undefined) setSpotifyUrl(track.spotifyUrl ?? '');
    if (track.appleUrl !== undefined) setAppleUrl(track.appleUrl ?? '');
    if (track.amazonUrl !== undefined) setAmazonUrl(track.amazonUrl ?? '');
    if (track.youtubeVideoId) setYoutubeInput(track.youtubeVideoId);
    setSearchNotice(notice);
    setErrorMsg(null);
  };

  const runSearchOrResolve = async (overrideInput?: string) => {
    if (!supabaseClient) {
      setErrorMsg('Supabase connection is not ready.');
      return;
    }
    const q = (overrideInput ?? searchInput).trim();
    if (!q) return;

    setIsSearching(true);
    setSearchNotice(null);
    setErrorMsg(null);
    onStopReplayRecording();
    setPreviewingUrl(null);

    try {
      if (/^https?:\/\//i.test(q)) {
        const resolved = await resolveMusicUrlViaEdge(supabaseClient, q);
        setSearchResults([]);
        if (!resolved) {
          setSearchNotice('Could not resolve metadata from that link — you can still paste fields below.');
          return;
        }
        applyMatchedTrack(
          resolved,
          resolved.previewUrl
            ? 'Resolved link with 30s audio preview!'
            : resolved.youtubeVideoId
              ? 'Resolved link with hands-free YouTube playback!'
              : 'Resolved link metadata (no 30s preview — attach a YouTube link below for autoplay).'
        );
      } else {
        const results = await searchMusicViaEdge(supabaseClient, q);
        setSearchResults(results);
        if (results.length === 0) {
          setSearchNotice('No catalog matches found — try a shorter query or paste a Spotify/YouTube link.');
        }
      }
    } finally {
      setIsSearching(false);
    }
  };

  const handlePasteLink = async () => {
    setErrorMsg(null);
    try {
      const text = (await navigator.clipboard.readText()).trim();
      if (!text) {
        setSearchNotice('Clipboard is empty — copy a Spotify, Apple Music, or YouTube link first.');
        return;
      }
      const urlMatch = text.match(/https?:\/\/[^\s]+/i);
      const next = urlMatch ? urlMatch[0] : text;
      setSearchInput(next);
      void runSearchOrResolve(next);
    } catch {
      setSearchNotice('Tap the search box and paste your link directly.');
    }
  };

  const handleTogglePreviewTest = (url: string) => {
    if (previewingUrl === url && isReplayingPreview) {
      onStopReplayRecording();
      setPreviewingUrl(null);
      return;
    }
    setPreviewingUrl(url);
    onReplayRecording(url);
  };

  const handleAutoFindYouTube = async () => {
    if (!supabaseClient) return;
    const cleanTitle = title.trim();
    const cleanArtist = artist.trim();
    if (!cleanTitle) {
      setErrorMsg('Enter a song title first.');
      return;
    }
    setIsFindingYt(true);
    setErrorMsg(null);
    try {
      const foundId = await findYouTubeVideoIdViaEdge(supabaseClient, cleanArtist, cleanTitle);
      if (foundId) {
        setYoutubeInput(foundId);
        setSearchNotice(`Matched YouTube video (${foundId}).`);
      } else {
        setSearchNotice('No YouTube video matched — paste the exact YouTube URL manually.');
      }
    } finally {
      setIsFindingYt(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanTitle = title.trim();
    const cleanArtist = artist.trim();
    if (!cleanTitle || !cleanArtist) {
      setErrorMsg('Song Title and Artist are required.');
      return;
    }

    onStopReplayRecording();
    setPreviewingUrl(null);
    setIsSaving(true);
    setErrorMsg(null);

    try {
      let finalYtId = extractYouTubeId(youtubeInput) || null;
      if (!finalYtId && !previewUrl.trim() && supabaseClient) {
        finalYtId = await findYouTubeVideoIdViaEdge(supabaseClient, cleanArtist, cleanTitle);
      }

      await onSave(
        drop.id,
        {
          title: cleanTitle,
          artist: cleanArtist,
          coverArtUrl: coverArtUrl.trim() || null,
          previewUrl: previewUrl.trim() || null,
          sourceUrl: sourceUrl.trim() || null,
          spotifyUrl: spotifyUrl.trim() || null,
          appleUrl: appleUrl.trim() || null,
          amazonUrl: amazonUrl.trim() || null,
          youtubeVideoId: finalYtId,
        },
        { notifyFamily }
      );
      onClose();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to save track changes.');
    } finally {
      setIsSaving(false);
    }
  };

  const handleCloseModal = () => {
    onStopReplayRecording();
    setPreviewingUrl(null);
    onClose();
  };

  const autoplayMode =
    !drop.isOriginal && previewUrl.trim()
      ? 'preview'
      : parsedYtId
        ? 'youtube'
        : 'none';

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/75 p-0 backdrop-blur-sm sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="edit-drop-modal-title"
    >
      <div className="cassette-card max-h-[92dvh] w-full max-w-xl overflow-y-auto rounded-t-3xl p-5 sm:rounded-3xl sm:p-6">
        <div
          aria-hidden="true"
          className="mx-auto mb-3 h-1.5 w-10 rounded-full bg-[var(--border-strong)] sm:hidden"
        />

        <div className="flex items-start justify-between gap-3 border-b border-[var(--border-subtle)] pb-4">
          <div>
            <h2
              id="edit-drop-modal-title"
              className="flex items-center gap-2 font-display text-2xl font-semibold text-amber-200"
            >
              <Wrench className="h-5 w-5" />
              <span>Fix Track (DEV)</span>
            </h2>
            <p className="mt-1 text-xs text-[var(--text-secondary)]">
              DJ <span className="font-semibold text-[var(--text-primary)]">{djName}</span> &middot; Keeps voice intro, replies, Heard-by &amp; Vault votes intact.
            </p>
          </div>
          <button
            type="button"
            onClick={handleCloseModal}
            aria-label="Close Fix Track modal"
            className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl text-[var(--text-secondary)] hover:bg-[var(--surface-elevated)] hover:text-[var(--text-primary)]"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={(e) => void handleSubmit(e)} className="mt-4 space-y-4">
          {/* Search Catalog or Paste Exact Link */}
          <div>
            <label htmlFor="dev-fix-search" className="block text-xs font-semibold text-[var(--text-secondary)]">
              Search real version OR paste Spotify / Apple / YouTube link
            </label>
            <div className="mt-1.5 flex items-stretch gap-2">
              <div className="relative flex-1">
                <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[var(--text-muted)]">
                  {isSearching ? (
                    <Loader2 className="h-4 w-4 animate-spin text-amber-300" />
                  ) : isUrlQuery ? (
                    <Link2 className="h-4 w-4 text-amber-300" />
                  ) : (
                    <Search className="h-4 w-4" />
                  )}
                </span>
                <input
                  id="dev-fix-search"
                  type="text"
                  value={searchInput}
                  onChange={(e) => setSearchInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      void runSearchOrResolve();
                    }
                  }}
                  placeholder="e.g. Fat Lip Diamond Version Sum 41 or paste link..."
                  className="min-h-[44px] w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-inset)] pl-9 pr-3 py-2 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-amber-400/60 focus:outline-none"
                />
              </div>
              <button
                type="button"
                disabled={isSearching}
                onClick={() => void runSearchOrResolve()}
                className="hw-btn inline-flex min-h-[44px] shrink-0 items-center gap-1.5 rounded-xl border border-amber-400/40 bg-amber-400/15 px-3 text-xs font-bold text-amber-100 hover:bg-amber-400/25 disabled:opacity-50"
              >
                <span>{isUrlQuery ? 'Resolve' : 'Search'}</span>
              </button>
              <button
                type="button"
                onClick={() => void handlePasteLink()}
                title="Paste link from clipboard and resolve"
                className="hw-btn inline-flex min-h-[44px] shrink-0 items-center justify-center rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-elevated)] px-3 text-xs font-semibold text-[var(--text-secondary)] hover:border-amber-400/50 hover:text-amber-200"
              >
                <Clipboard className="h-4 w-4" />
              </button>
            </div>

            {searchNotice && (
              <p className="mt-2 text-xs font-medium text-amber-200">{searchNotice}</p>
            )}

            {searchResults.length > 0 && (
              <div className="mt-2.5 max-h-56 space-y-1.5 overflow-y-auto pr-1">
                {searchResults.map((track, idx) => {
                  const isPlayingThis =
                    Boolean(track.previewUrl) &&
                    previewingUrl === track.previewUrl &&
                    isReplayingPreview;
                  return (
                    <div
                      key={`${track.trackTitle}-${track.artistName}-${idx}`}
                      className="flex items-center gap-2.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--surface)] p-2"
                    >
                      {track.artworkUrl ? (
                        <img
                          src={track.artworkUrl}
                          alt=""
                          className="h-10 w-10 shrink-0 rounded-lg object-cover"
                        />
                      ) : (
                        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-[var(--surface-inset)] text-[var(--accent-text)]">
                          <Disc3 className="h-5 w-5" />
                        </div>
                      )}
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-xs font-semibold text-[var(--text-primary)]">
                          {track.trackTitle}
                        </p>
                        <p className="truncate text-[11px] text-[var(--text-secondary)]">
                          {track.artistName}
                          {track.previewUrl ? ' · 30s preview' : ' · no preview'}
                        </p>
                      </div>
                      {track.previewUrl && (
                        <button
                          type="button"
                          aria-label={isPlayingThis ? 'Stop preview' : 'Test 30s preview'}
                          onClick={() => handleTogglePreviewTest(track.previewUrl!)}
                          className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border ${
                            isPlayingThis
                              ? 'btn-accent border-transparent'
                              : 'border-[var(--border-subtle)] bg-[var(--surface-inset)] text-[var(--accent-text)]'
                          }`}
                        >
                          {isPlayingThis ? (
                            <Pause className="h-3.5 w-3.5" />
                          ) : (
                            <Volume2 className="h-3.5 w-3.5" />
                          )}
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => {
                          applyMatchedTrack(
                            track,
                            `Applied "${track.trackTitle}" by ${track.artistName}.`
                          );
                          setSearchResults([]);
                        }}
                        className="hw-btn inline-flex min-h-[32px] shrink-0 items-center gap-1 rounded-lg border border-amber-400/40 bg-amber-400/15 px-2.5 py-1 text-[11px] font-bold text-amber-100 hover:bg-amber-400/25"
                      >
                        <Check className="h-3 w-3" />
                        <span>Use</span>
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Live Autoplay Diagnostic Box */}
          <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-inset)] px-3.5 py-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="min-w-0">
                <p className="font-mono text-[10px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                  Drive Loop Autoplay Mode
                </p>
                <p className="mt-0.5 text-xs font-semibold text-[var(--text-primary)]">
                  {autoplayMode === 'preview'
                    ? '30s Audio Preview (works with screen locked)'
                    : autoplayMode === 'youtube'
                      ? `Hands-Free YouTube Audio (${parsedYtId})`
                      : 'Voice Intro Only — add a preview or YouTube link below'}
                </p>
              </div>
              {previewUrl.trim() && (
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => handleTogglePreviewTest(previewUrl.trim())}
                    className="inline-flex min-h-[30px] items-center gap-1 rounded-lg border border-[var(--accent-border)] bg-[var(--accent-soft)] px-2.5 text-[11px] font-semibold text-[var(--accent-text)]"
                  >
                    {previewingUrl === previewUrl.trim() && isReplayingPreview ? (
                      <>
                        <Pause className="h-3 w-3" />
                        <span>Stop</span>
                      </>
                    ) : (
                      <>
                        <Volume2 className="h-3 w-3" />
                        <span>Test</span>
                      </>
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      onStopReplayRecording();
                      setPreviewingUrl(null);
                      setPreviewUrl('');
                    }}
                    title="Clear 30s preview so Drive Loop plays the YouTube version instead"
                    className="inline-flex min-h-[30px] items-center gap-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--surface)] px-2 text-[11px] font-medium text-[var(--text-secondary)] hover:text-amber-200"
                  >
                    <Trash2 className="h-3 w-3" />
                    <span>Clear</span>
                  </button>
                </div>
              )}
            </div>
          </div>

          {/* Title & Artist */}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label htmlFor="dev-edit-title" className="block text-xs font-semibold text-[var(--text-secondary)]">
                Song Title
              </label>
              <input
                id="dev-edit-title"
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                className="mt-1 min-h-[42px] w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-inset)] px-3 py-2 text-sm text-[var(--text-primary)] focus:border-amber-400/60 focus:outline-none"
              />
            </div>
            <div>
              <label htmlFor="dev-edit-artist" className="block text-xs font-semibold text-[var(--text-secondary)]">
                Artist
              </label>
              <input
                id="dev-edit-artist"
                type="text"
                value={artist}
                onChange={(e) => setArtist(e.target.value)}
                className="mt-1 min-h-[42px] w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-inset)] px-3 py-2 text-sm text-[var(--text-primary)] focus:border-amber-400/60 focus:outline-none"
              />
            </div>
          </div>

          {/* YouTube Fallback / Full Song Autoplay */}
          <div>
            <div className="flex items-center justify-between gap-2">
              <label htmlFor="dev-edit-yt" className="text-xs font-semibold text-[var(--text-secondary)]">
                YouTube Link or Video ID (powers inline player &amp; YouTube autoplay)
              </label>
              <button
                type="button"
                disabled={isFindingYt || !supabaseClient}
                onClick={() => void handleAutoFindYouTube()}
                className="inline-flex items-center gap-1 text-[11px] font-semibold text-amber-200 hover:underline disabled:opacity-50"
              >
                {isFindingYt ? (
                  <Loader2 className="h-3 w-3 animate-spin" />
                ) : (
                  <Sparkles className="h-3 w-3" />
                )}
                <span>Auto-Find YouTube</span>
              </button>
            </div>
            <input
              id="dev-edit-yt"
              type="text"
              value={youtubeInput}
              onChange={(e) => setYoutubeInput(e.target.value)}
              placeholder="Paste https://youtu.be/... or 11-char video ID"
              className="mt-1 min-h-[42px] w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-inset)] px-3 py-2 font-mono text-xs text-[var(--text-primary)] placeholder:font-sans placeholder:text-[var(--text-muted)] focus:border-amber-400/60 focus:outline-none"
            />
          </div>

          {/* Collapsible Advanced URLs */}
          <div>
            <button
              type="button"
              onClick={() => setShowAdvanced((v) => !v)}
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--text-muted)] hover:text-[var(--text-primary)]"
            >
              {showAdvanced ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
              <span>Advanced URLs (Preview, Spotify, Apple, Amazon, Cover Art)</span>
            </button>

            {showAdvanced && (
              <div className="mt-2.5 space-y-2.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-inset)] p-3">
                <div>
                  <label className="block text-[11px] font-semibold text-[var(--text-muted)]">30s Preview Audio URL</label>
                  <input
                    type="url"
                    value={previewUrl}
                    onChange={(e) => setPreviewUrl(e.target.value)}
                    placeholder="https://audio-ssl.itunes.apple.com/..."
                    className="mt-1 min-h-[38px] w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--surface)] px-2.5 py-1.5 font-mono text-[11px] text-[var(--text-primary)] focus:border-amber-400/60 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-[var(--text-muted)]">Source URL</label>
                  <input
                    type="url"
                    value={sourceUrl}
                    onChange={(e) => setSourceUrl(e.target.value)}
                    className="mt-1 min-h-[38px] w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--surface)] px-2.5 py-1.5 font-mono text-[11px] text-[var(--text-primary)] focus:border-amber-400/60 focus:outline-none"
                  />
                </div>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  <div>
                    <label className="block text-[11px] font-semibold text-[var(--text-muted)]">Spotify URL</label>
                    <input
                      type="url"
                      value={spotifyUrl}
                      onChange={(e) => setSpotifyUrl(e.target.value)}
                      className="mt-1 min-h-[38px] w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--surface)] px-2.5 py-1.5 font-mono text-[11px] text-[var(--text-primary)] focus:border-amber-400/60 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-[var(--text-muted)]">Apple Music URL</label>
                    <input
                      type="url"
                      value={appleUrl}
                      onChange={(e) => setAppleUrl(e.target.value)}
                      className="mt-1 min-h-[38px] w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--surface)] px-2.5 py-1.5 font-mono text-[11px] text-[var(--text-primary)] focus:border-amber-400/60 focus:outline-none"
                    />
                  </div>
                </div>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  <div>
                    <label className="block text-[11px] font-semibold text-[var(--text-muted)]">Amazon Music URL</label>
                    <input
                      type="url"
                      value={amazonUrl}
                      onChange={(e) => setAmazonUrl(e.target.value)}
                      className="mt-1 min-h-[38px] w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--surface)] px-2.5 py-1.5 font-mono text-[11px] text-[var(--text-primary)] focus:border-amber-400/60 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-[var(--text-muted)]">Cover Art URL</label>
                    <input
                      type="url"
                      value={coverArtUrl}
                      onChange={(e) => setCoverArtUrl(e.target.value)}
                      className="mt-1 min-h-[38px] w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--surface)] px-2.5 py-1.5 font-mono text-[11px] text-[var(--text-primary)] focus:border-amber-400/60 focus:outline-none"
                    />
                  </div>
                </div>
              </div>
            )}
          </div>

          <label className="flex cursor-pointer items-start gap-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-inset)] px-3.5 py-2.5">
            <input
              type="checkbox"
              checked={notifyFamily}
              onChange={(e) => setNotifyFamily(e.target.checked)}
              className="mt-0.5 h-4 w-4 shrink-0 accent-amber-400"
            />
            <div className="min-w-0 flex-1">
              <span className="flex items-center gap-1.5 text-xs font-semibold text-[var(--text-primary)]">
                <Bell className="h-3.5 w-3.5 text-amber-300" />
                <span>Notify family that the listening link is fixed</span>
              </span>
              <span className="mt-0.5 block text-[11px] text-[var(--text-muted)]">
                Sends a push alert (including to DJ {djName}) so everyone knows it&apos;s ready to play.
              </span>
            </div>
          </label>

          {errorMsg && (
            <p
              role="alert"
              className="rounded-xl border border-amber-500/40 bg-amber-500/10 px-3.5 py-2 text-xs font-medium text-amber-200"
            >
              {errorMsg}
            </p>
          )}

          <div className="flex items-center gap-2 pt-1">
            <button
              type="button"
              onClick={handleCloseModal}
              className="hw-btn min-h-[48px] rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-inset)] px-4 text-xs font-semibold text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isSaving}
              className="hw-btn btn-accent flex min-h-[48px] flex-1 items-center justify-center gap-2 rounded-xl px-5 text-sm font-bold disabled:opacity-50"
            >
              {isSaving ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  <span>Saving Fix...</span>
                </>
              ) : (
                <span>Save Track Fix</span>
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}