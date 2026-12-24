import { useEffect, useRef, useState } from 'react';
import type { SupabaseClient } from '@supabase/supabase-js';
import {
  Check,
  Disc3,
  Link2,
  Loader2,
  Mic,
  Pause,
  Play,
  RefreshCw,
  RotateCcw,
  Search,
  Sparkles,
  Square,
  Volume2,
  X,
} from 'lucide-react';
import { parsePastedMusicLink } from '../data/mockCatalog';
import {
  findYouTubeVideoIdViaEdge,
  resolveMusicUrlViaEdge,
  searchMusicViaEdge,
  type CreateDropPayload,
  type ResolvedMusicTrack,
} from '../services/radioApi';
import type {
  DropComposeMode,
  FamilyMember,
  MemberId,
  OriginalTakeTag,
  RadioDrop,
  StationRequest,
} from '../types/radio';
import {
  detectSupportedRecorderMimeType,
  formatCountdown,
  getActiveComposerPrompt,
  getRecordingMaxSeconds,
} from '../utils/recorder';

const OWN_TAKE_CATEGORIES: readonly Extract<OriginalTakeTag, 'Vocals' | 'Guitar' | 'Poem'>[] = [
  'Vocals',
  'Guitar',
  'Poem',
];

interface DropTrackModalProps {
  isOpen: boolean;
  supabaseClient: SupabaseClient | null;
  members: readonly FamilyMember[];
  currentMember: FamilyMember;
  stationRequest: StationRequest | null;
  promptIndex: number;
  onCyclePrompt: () => void;
  isReplayingPreview: boolean;
  onReplayRecording: (audioUrl: string) => void;
  onStopReplayRecording: () => void;
  onSubmitDrop: (payload: CreateDropPayload) => Promise<RadioDrop>;
  onClose: () => void;
}

export function DropTrackModal({
  isOpen,
  supabaseClient,
  members,
  currentMember,
  stationRequest,
  promptIndex,
  onCyclePrompt,
  isReplayingPreview,
  onReplayRecording,
  onStopReplayRecording,
  onSubmitDrop,
  onClose,
}: DropTrackModalProps) {
  const [mode, setMode] = useState<DropComposeMode>('share_song');
  const [ownTakeCategory, setOwnTakeCategory] = useState<'Vocals' | 'Guitar' | 'Poem'>('Vocals');

  // Live music resolver state
  const [searchInput, setSearchInput] = useState('');
  const [searchResults, setSearchResults] = useState<ResolvedMusicTrack[]>([]);
  const [selectedTrack, setSelectedTrack] = useState<ResolvedMusicTrack | null>(null);
  const [isLookingUp, setIsLookingUp] = useState(false);
  const [lookupNotice, setLookupNotice] = useState<string | null>(null);
  const [previewingUrl, setPreviewingUrl] = useState<string | null>(null);
  const [title, setTitle] = useState('');
  const [artist, setArtist] = useState('');

  // Voice recording state (real MediaRecorder)
  const [isRecording, setIsRecording] = useState(false);
  const [recordedBlob, setRecordedBlob] = useState<Blob | null>(null);
  const [recordedBlobUrl, setRecordedBlobUrl] = useState<string | null>(null);
  const [recordedMimeType, setRecordedMimeType] = useState<string>('');
  const [recordedDurationSec, setRecordedDurationSec] = useState<number>(0);
  const [remainingSec, setRemainingSec] = useState<number>(getRecordingMaxSeconds('share_song'));
  const [micLevel, setMicLevel] = useState<number>(0.2);
  const [micError, setMicError] = useState<string | null>(null);

  // Quiet fallback note toggle
  const [useTextNote, setUseTextNote] = useState(false);
  const [typedNote, setTypedNote] = useState('');

  // Tag who would love it (empty = Everyone)
  const [taggedMemberIds, setTaggedMemberIds] = useState<MemberId[]>([]);
  const [formError, setFormError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const countdownTimerRef = useRef<number | null>(null);
  const levelTimerRef = useRef<number | null>(null);
  const startedAtMsRef = useRef<number>(0);
  const lookupSeqRef = useRef<number>(0);
  const suppressNextLookupRef = useRef<boolean>(false);
  const ytPromiseRef = useRef<Promise<string | null> | null>(null);

  const maxSeconds = getRecordingMaxSeconds(mode);
  const activePrompt = getActiveComposerPrompt(stationRequest, promptIndex);
  const trimmedSearch = searchInput.trim();
  const isUrlInput = /^https?:\/\//i.test(trimmedSearch);
  const pastedLinkFallback = parsePastedMusicLink(trimmedSearch);

  const stopStreamAndTimers = () => {
    if (countdownTimerRef.current !== null) {
      window.clearInterval(countdownTimerRef.current);
      countdownTimerRef.current = null;
    }
    if (levelTimerRef.current !== null) {
      window.clearInterval(levelTimerRef.current);
      levelTimerRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
  };

  useEffect(() => {
    if (!isReplayingPreview) {
      setPreviewingUrl(null);
    }
  }, [isReplayingPreview]);

  useEffect(() => {
    if (!isOpen) {
      if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
        try {
          mediaRecorderRef.current.stop();
        } catch {
          // Ignore stop errors
        }
      }
      stopStreamAndTimers();
      onStopReplayRecording();
      setIsRecording(false);
      setMicError(null);
      setFormError(null);
      setPreviewingUrl(null);
    }
  }, [isOpen, onStopReplayRecording]);

  useEffect(() => {
    return () => {
      stopStreamAndTimers();
      if (recordedBlobUrl) {
        URL.revokeObjectURL(recordedBlobUrl);
      }
    };
  }, [recordedBlobUrl]);

  // Pass 4: Live universal music lookup via Supabase `resolve-music` Edge Function
  useEffect(() => {
    if (!isOpen || mode !== 'share_song' || !supabaseClient) return;

    if (suppressNextLookupRef.current) {
      suppressNextLookupRef.current = false;
      return;
    }

    const input = searchInput.trim();
    if (!input) {
      setSearchResults([]);
      setLookupNotice(null);
      setIsLookingUp(false);
      return;
    }

    const seq = ++lookupSeqRef.current;

    if (/^https?:\/\//i.test(input)) {
      setIsLookingUp(true);
      setLookupNotice(null);
      setSearchResults([]);
      void resolveMusicUrlViaEdge(supabaseClient, input).then((resolved) => {
        if (lookupSeqRef.current !== seq) return;
        setIsLookingUp(false);
        if (resolved) {
          setSelectedTrack(resolved);
          setTitle(resolved.trackTitle === 'Shared Track' ? '' : resolved.trackTitle);
          setArtist(resolved.artistName === 'Shared Link' ? '' : resolved.artistName);
          setLookupNotice(
            resolved.trackTitle === 'Shared Track'
              ? 'Link saved — type the Song Title and Artist below.'
              : 'Track matched from link! You can edit Title or Artist below if needed.'
          );
        } else {
          setSelectedTrack({
            trackTitle: '',
            artistName: '',
            sourceUrl: input,
          });
          setLookupNotice('Link saved — enter the Song Title and Artist below.');
        }
      });
      return;
    }

    if (input.length < 2) {
      setSearchResults([]);
      setIsLookingUp(false);
      return;
    }

    const timer = window.setTimeout(() => {
      setIsLookingUp(true);
      setLookupNotice(null);
      void searchMusicViaEdge(supabaseClient, input).then((results) => {
        if (lookupSeqRef.current !== seq) return;
        setIsLookingUp(false);
        setSearchResults(results);
        if (results.length === 0) {
          setLookupNotice('No instant matches — type any Song Title & Artist below to post anyway.');
        }
      });
    }, 400);

    return () => window.clearTimeout(timer);
  }, [isOpen, mode, searchInput, supabaseClient]);

  if (!isOpen) return null;

  const handleModeSwitch = (nextMode: DropComposeMode) => {
    if (isRecording || isSubmitting) return;
    setMode(nextMode);
    setFormError(null);
    setRemainingSec(getRecordingMaxSeconds(nextMode));
    if (nextMode === 'own_take') {
      setArtist(currentMember.name);
      setSelectedTrack(null);
      setSearchResults([]);
    } else if (artist === currentMember.name && !selectedTrack) {
      setArtist('');
    }
  };

  const handleSelectResolvedTrack = (track: ResolvedMusicTrack) => {
    onStopReplayRecording();
    setPreviewingUrl(null);
    setSelectedTrack(track);
    setTitle(track.trackTitle);
    setArtist(track.artistName);
    suppressNextLookupRef.current = true;
    setSearchInput(`${track.trackTitle} — ${track.artistName}`);
    setSearchResults([]);
    setLookupNotice('Song locked in! Record your DJ intro below.');
    setFormError(null);

    // Quota-smart background YouTube full-song match (runs only once user picks a track)
    if (supabaseClient && !track.youtubeVideoId) {
      const targetTitle = track.trackTitle;
      const targetArtist = track.artistName;
      const promise = findYouTubeVideoIdViaEdge(supabaseClient, targetArtist, targetTitle).then(
        (ytId) => {
          if (ytId) {
            setSelectedTrack((prev) =>
              prev && prev.trackTitle === targetTitle && prev.artistName === targetArtist
                ? { ...prev, youtubeVideoId: ytId }
                : prev
            );
          }
          return ytId;
        }
      );
      ytPromiseRef.current = promise;
    } else {
      ytPromiseRef.current = null;
    }
  };

  const handleToggleResultPreview = (e: React.MouseEvent, previewUrl: string) => {
    e.stopPropagation();
    if (previewingUrl === previewUrl && isReplayingPreview) {
      onStopReplayRecording();
      setPreviewingUrl(null);
    } else {
      setPreviewingUrl(previewUrl);
      onReplayRecording(previewUrl);
    }
  };

  const handleClearRecording = () => {
    onStopReplayRecording();
    if (recordedBlobUrl) {
      URL.revokeObjectURL(recordedBlobUrl);
    }
    setRecordedBlob(null);
    setRecordedBlobUrl(null);
    setRecordedMimeType('');
    setRecordedDurationSec(0);
    setRemainingSec(maxSeconds);
    setMicError(null);
  };

  const stopRecording = () => {
    stopStreamAndTimers();
    const recorder = mediaRecorderRef.current;
    if (recorder && recorder.state !== 'inactive') {
      try {
        recorder.stop();
      } catch {
        setIsRecording(false);
      }
    } else {
      setIsRecording(false);
    }
  };

  const startRecording = async () => {
    setMicError(null);
    setFormError(null);
    onStopReplayRecording();
    setPreviewingUrl(null);

    if (
      typeof navigator === 'undefined' ||
      !navigator.mediaDevices ||
      typeof navigator.mediaDevices.getUserMedia !== 'function' ||
      typeof MediaRecorder === 'undefined'
    ) {
      setMicError('Voice recording is not available in this browser. You can type a quick note below instead.');
      setUseTextNote(true);
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;

      const detectedMime = detectSupportedRecorderMimeType();
      const recorder = detectedMime
        ? new MediaRecorder(stream, { mimeType: detectedMime })
        : new MediaRecorder(stream);

      mediaRecorderRef.current = recorder;
      chunksRef.current = [];
      startedAtMsRef.current = Date.now();

      recorder.ondataavailable = (event: BlobEvent) => {
        if (event.data && event.data.size > 0) {
          chunksRef.current.push(event.data);
        }
      };

      recorder.onstop = () => {
        stopStreamAndTimers();
        setIsRecording(false);
        const finalMime = detectedMime || recorder.mimeType || 'audio/webm';
        const blob = new Blob(chunksRef.current, { type: finalMime });
        if (blob.size > 0) {
          if (recordedBlobUrl) {
            URL.revokeObjectURL(recordedBlobUrl);
          }
          const url = URL.createObjectURL(blob);
          const elapsed = Math.max(1, Math.round((Date.now() - startedAtMsRef.current) / 1000));
          setRecordedBlob(blob);
          setRecordedBlobUrl(url);
          setRecordedMimeType(finalMime);
          setRecordedDurationSec(Math.min(maxSeconds, elapsed));
        }
      };

      recorder.start(250);
      setIsRecording(true);
      setRemainingSec(maxSeconds);

      countdownTimerRef.current = window.setInterval(() => {
        const elapsed = Math.floor((Date.now() - startedAtMsRef.current) / 1000);
        const left = Math.max(0, maxSeconds - elapsed);
        setRemainingSec(left);
        if (left <= 0) {
          stopRecording();
        }
      }, 250);

      levelTimerRef.current = window.setInterval(() => {
        setMicLevel(0.25 + Math.random() * 0.72);
      }, 140);
    } catch {
      stopStreamAndTimers();
      setIsRecording(false);
      setMicError('Microphone access was blocked or unavailable. You can type a quick note below instead.');
      setUseTextNote(true);
    }
  };

  const toggleTaggedMember = (id: MemberId) => {
    setTaggedMemberIds((prev) =>
      prev.includes(id) ? prev.filter((member) => member !== id) : [...prev, id]
    );
  };

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (isSubmitting) return;
    setFormError(null);

    const cleanTitle = title.trim();
    const cleanArtist = mode === 'own_take' ? currentMember.name : artist.trim();
    const cleanNote = typedNote.trim();

    if (!cleanTitle) {
      setFormError(mode === 'own_take' ? 'Give your take a title before posting.' : 'Enter or pick a song title.');
      return;
    }

    if (mode === 'share_song' && !cleanArtist) {
      setFormError('Enter the artist name for this song.');
      return;
    }

    if (!recordedBlob && !cleanNote) {
      setFormError('Record a quick DJ voice intro, or tap "Type a quick note instead" below.');
      return;
    }

    onStopReplayRecording();
    setPreviewingUrl(null);
    setIsSubmitting(true);

    // Wait briefly if the background YouTube full-song lookup is still finishing
    let matchedYtId = selectedTrack?.youtubeVideoId ?? pastedLinkFallback?.youtubeVideoId ?? undefined;
    if (mode === 'share_song' && !matchedYtId && ytPromiseRef.current) {
      const bgId = await Promise.race([
        ytPromiseRef.current,
        new Promise<null>((resolve) => window.setTimeout(() => resolve(null), 1800)),
      ]);
      if (bgId) matchedYtId = bgId;
    }

    const payload: CreateDropPayload = {
      memberId: currentMember.id,
      title: cleanTitle,
      artist: cleanArtist,
      genre: mode === 'own_take' ? 'Original' : 'Indie',
      note: cleanNote,
      isOriginal: mode === 'own_take',
      originalTag: mode === 'own_take' ? ownTakeCategory : undefined,
      taggedMemberIds,
      coverArtUrl: mode === 'share_song' ? selectedTrack?.artworkUrl ?? undefined : undefined,
      previewUrl: mode === 'share_song' ? selectedTrack?.previewUrl ?? undefined : undefined,
      sourceUrl:
        selectedTrack?.sourceUrl ??
        pastedLinkFallback?.sourceUrl ??
        (isUrlInput ? trimmedSearch : undefined) ??
        selectedTrack?.appleUrl ??
        selectedTrack?.spotifyUrl ??
        undefined,
      appleUrl: selectedTrack?.appleUrl ?? pastedLinkFallback?.appleUrl ?? undefined,
      spotifyUrl: selectedTrack?.spotifyUrl ?? pastedLinkFallback?.spotifyUrl ?? undefined,
      amazonUrl: selectedTrack?.amazonUrl ?? pastedLinkFallback?.amazonUrl ?? undefined,
      youtubeVideoId: matchedYtId,
      introBlob: recordedBlob,
      introMimeType: recordedMimeType || recordedBlob?.type || undefined,
      introDurationSec: recordedBlob ? Math.max(1, recordedDurationSec) : 0,
    };

    try {
      await onSubmitDrop(payload);

      if (recordedBlobUrl) {
        URL.revokeObjectURL(recordedBlobUrl);
      }
      setTitle('');
      setArtist('');
      setSearchInput('');
      setSearchResults([]);
      setSelectedTrack(null);
      setLookupNotice(null);
      ytPromiseRef.current = null;
      setRecordedBlob(null);
      setRecordedBlobUrl(null);
      setRecordedMimeType('');
      setRecordedDurationSec(0);
      setTypedNote('');
      setUseTextNote(false);
      setTaggedMemberIds([]);
      setMode('share_song');
      setRemainingSec(45);
      onClose();
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Could not publish your drop right now.';
      setFormError(message);
    } finally {
      setIsSubmitting(false);
    }
  };

  const otherFamilyMembers = members.filter((m) => m.id !== currentMember.id);

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/80 p-0 backdrop-blur-sm sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="drop-track-modal-title"
    >
      <div className="cassette-card max-h-[92dvh] w-full max-w-xl overflow-y-auto rounded-t-3xl p-5 sm:rounded-3xl sm:p-6">
        <div
          aria-hidden="true"
          className="mx-auto mb-3 h-1.5 w-10 rounded-full bg-[#3A3A44] sm:hidden"
        />

        {/* Modal Header */}
        <div className="flex items-start justify-between gap-3 border-b border-[#F5F3EE]/8 pb-4">
          <div>
            <h2
              id="drop-track-modal-title"
              className="font-display text-2xl font-semibold text-[#F5F3EE]"
            >
              Drop a Track
            </h2>
            <p className="mt-0.5 text-xs text-[#9E988E]">
              Broadcasting as <span className="font-medium text-amber-300">{currentMember.name}</span>
            </p>
          </div>
          <button
            type="button"
            disabled={isSubmitting}
            onClick={onClose}
            aria-label="Close Drop a Track modal"
            className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl text-[#A39E93] transition-colors hover:bg-white/5 hover:text-[#F5F3EE] disabled:opacity-50"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={(e) => void handleSubmit(e)} className="mt-4 space-y-5">
          {/* Top Prompt Callout */}
          <div className="flex items-center justify-between gap-3 rounded-2xl border border-amber-500/30 bg-amber-500/[0.08] px-4 py-3">
            <div className="min-w-0">
              <div className="flex items-center gap-1.5 text-[11px] font-semibold text-amber-300">
                <Sparkles className="h-3.5 w-3.5 shrink-0" />
                <span>{activePrompt.label}</span>
              </div>
              <p className="mt-0.5 text-sm font-medium text-[#F5F3EE]">
                &ldquo;{activePrompt.text}&rdquo;
              </p>
            </div>
            {!activePrompt.isStationRequest && (
              <button
                type="button"
                onClick={onCyclePrompt}
                aria-label="Next On-Air prompt"
                className="flex min-h-[40px] min-w-[40px] shrink-0 items-center justify-center rounded-xl border border-amber-500/30 bg-[#19191E] text-amber-300 transition-colors hover:bg-amber-500/20"
              >
                <RefreshCw className="h-4 w-4" />
              </button>
            )}
          </div>

          {/* Mode Toggle */}
          <div
            role="group"
            aria-label="Drop type"
            className="grid grid-cols-2 gap-1.5 rounded-xl border border-[#F5F3EE]/8 bg-[#121215] p-1"
          >
            <button
              type="button"
              aria-pressed={mode === 'share_song'}
              onClick={() => handleModeSwitch('share_song')}
              className={`min-h-[44px] rounded-lg px-3 py-2 text-xs font-semibold transition-colors sm:text-sm ${
                mode === 'share_song'
                  ? 'bg-amber-500 text-[#111113] shadow-sm'
                  : 'text-[#A39E93] hover:text-[#F5F3EE]'
              }`}
            >
              Share a Song
            </button>
            <button
              type="button"
              aria-pressed={mode === 'own_take'}
              onClick={() => handleModeSwitch('own_take')}
              className={`min-h-[44px] rounded-lg px-3 py-2 text-xs font-semibold transition-colors sm:text-sm ${
                mode === 'own_take'
                  ? 'bg-amber-500 text-[#111113] shadow-sm'
                  : 'text-[#A39E93] hover:text-[#F5F3EE]'
              }`}
            >
              My Own Take
            </button>
          </div>

          {/* Mode-Specific Fields */}
          {mode === 'own_take' ? (
            <div className="space-y-3.5">
              <div>
                <span className="text-xs font-semibold text-[#C5BEB2]">Take Category</span>
                <div className="mt-2 flex flex-wrap gap-2" role="group" aria-label="Original take category">
                  {OWN_TAKE_CATEGORIES.map((category) => {
                    const selected = ownTakeCategory === category;
                    return (
                      <button
                        key={category}
                        type="button"
                        aria-pressed={selected}
                        onClick={() => setOwnTakeCategory(category)}
                        className={`min-h-[44px] rounded-full border px-4 py-2 text-xs font-semibold transition-colors ${
                          selected
                            ? 'border-amber-400 bg-amber-500/20 text-amber-200'
                            : 'border-[#F5F3EE]/12 bg-[#1B1B20] text-[#B8B2A6] hover:border-amber-500/35 hover:text-[#F5F3EE]'
                        }`}
                      >
                        {category}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div>
                <label htmlFor="own-take-title" className="block text-xs font-semibold text-[#C5BEB2]">
                  Take Title
                </label>
                <input
                  id="own-take-title"
                  type="text"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="e.g., Late Night Porch Riff #2"
                  className="mt-1.5 min-h-[46px] w-full rounded-xl border border-[#F5F3EE]/12 bg-[#131317] px-3.5 py-2.5 text-sm text-[#F5F3EE] placeholder:text-[#726D65] focus:border-amber-400 focus:outline-none"
                />
                <p className="mt-1.5 text-xs text-[#948E84]">
                  Artist auto-filled as <span className="font-medium text-[#E5DFD3]">{currentMember.name}</span>
                </p>
              </div>
            </div>
          ) : (
            <div className="space-y-3.5">
              <div>
                <label htmlFor="song-search-input" className="block text-xs font-semibold text-[#C5BEB2]">
                  Search a song OR paste any link (Amazon, Apple, Spotify, YouTube...)
                </label>
                <div className="relative mt-1.5">
                  <span className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-[#8A847A]">
                    {isLookingUp ? (
                      <Loader2 className="h-4 w-4 animate-spin text-amber-400" />
                    ) : isUrlInput ? (
                      <Link2 className="h-4 w-4 text-amber-400" />
                    ) : (
                      <Search className="h-4 w-4" />
                    )}
                  </span>
                  <input
                    id="song-search-input"
                    type="text"
                    value={searchInput}
                    onChange={(e) => {
                      setSearchInput(e.target.value);
                      setSelectedTrack(null);
                      ytPromiseRef.current = null;
                    }}
                    placeholder="Type a song/artist or paste any music link..."
                    className="min-h-[46px] w-full rounded-xl border border-[#F5F3EE]/12 bg-[#131317] pl-10 pr-3.5 py-2.5 text-sm text-[#F5F3EE] placeholder:text-[#726D65] focus:border-amber-400 focus:outline-none"
                  />
                </div>

                {lookupNotice && (
                  <p className="mt-1.5 text-xs text-amber-300">{lookupNotice}</p>
                )}

                {searchResults.length > 0 && (
                  <div className="mt-2 space-y-1.5">
                    {searchResults.map((track, idx) => {
                      const isPicked =
                        selectedTrack?.trackTitle === track.trackTitle &&
                        selectedTrack?.artistName === track.artistName;
                      const isThisPreviewPlaying =
                        Boolean(track.previewUrl) &&
                        previewingUrl === track.previewUrl &&
                        isReplayingPreview;

                      return (
                        <div
                          key={`${track.trackTitle}-${track.artistName}-${idx}`}
                          onClick={() => handleSelectResolvedTrack(track)}
                          role="button"
                          tabIndex={0}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter' || e.key === ' ') {
                              e.preventDefault();
                              handleSelectResolvedTrack(track);
                            }
                          }}
                          className={`flex min-h-[54px] cursor-pointer items-center gap-3 rounded-xl border px-3 py-2 text-left transition-colors ${
                            isPicked
                              ? 'border-amber-400 bg-amber-500/15'
                              : 'border-[#F5F3EE]/8 bg-[#18181D] hover:border-amber-500/35 hover:bg-[#202026]'
                          }`}
                        >
                          {track.artworkUrl ? (
                            <img
                              src={track.artworkUrl}
                              alt=""
                              className="h-10 w-10 shrink-0 rounded-lg object-cover bg-[#101013]"
                            />
                          ) : (
                            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-[#101013] text-amber-400/80">
                              <Disc3 className="h-5 w-5" />
                            </div>
                          )}

                          <div className="min-w-0 flex-1">
                            <p className="truncate text-xs font-semibold text-[#F5F3EE]">
                              {track.trackTitle}
                            </p>
                            <p className="truncate text-[11px] text-[#9E988E]">
                              {track.artistName}
                            </p>
                          </div>

                          {track.previewUrl && (
                            <button
                              type="button"
                              aria-label={isThisPreviewPlaying ? 'Stop preview' : 'Test 30s preview'}
                              onClick={(e) => handleToggleResultPreview(e, track.previewUrl!)}
                              className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border transition-colors ${
                                isThisPreviewPlaying
                                  ? 'border-amber-400 bg-amber-500 text-[#111113]'
                                  : 'border-[#F5F3EE]/12 bg-[#121216] text-amber-300 hover:border-amber-400/50'
                              }`}
                            >
                              {isThisPreviewPlaying ? (
                                <Pause className="h-3.5 w-3.5" />
                              ) : (
                                <Volume2 className="h-3.5 w-3.5" />
                              )}
                            </button>
                          )}

                          {isPicked && <Check className="h-4 w-4 shrink-0 text-amber-400" />}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label htmlFor="drop-song-title" className="block text-xs font-semibold text-[#C5BEB2]">
                    Song Title
                  </label>
                  <input
                    id="drop-song-title"
                    type="text"
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    placeholder="Song title"
                    className="mt-1.5 min-h-[46px] w-full rounded-xl border border-[#F5F3EE]/12 bg-[#131317] px-3.5 py-2.5 text-sm text-[#F5F3EE] placeholder:text-[#726D65] focus:border-amber-400 focus:outline-none"
                  />
                </div>
                <div>
                  <label htmlFor="drop-song-artist" className="block text-xs font-semibold text-[#C5BEB2]">
                    Artist
                  </label>
                  <input
                    id="drop-song-artist"
                    type="text"
                    value={artist}
                    onChange={(e) => setArtist(e.target.value)}
                    placeholder="Artist name"
                    className="mt-1.5 min-h-[46px] w-full rounded-xl border border-[#F5F3EE]/12 bg-[#131317] px-3.5 py-2.5 text-sm text-[#F5F3EE] placeholder:text-[#726D65] focus:border-amber-400 focus:outline-none"
                  />
                </div>
              </div>
            </div>
          )}

          {/* HERO STEP: DJ VOICE INTRO */}
          <div className="cassette-window rounded-2xl p-4 sm:p-5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-amber-300">
                {mode === 'own_take' ? 'Record Your Original Take' : 'DJ Voice Intro'}
              </span>
              <span className="font-mono text-xs tabular-nums text-[#A39E93]">
                {isRecording
                  ? `${formatCountdown(remainingSec)} left`
                  : recordedBlob
                    ? `${formatCountdown(recordedDurationSec)} recorded`
                    : `Max ${mode === 'own_take' ? '3:00' : '0:45'}`}
              </span>
            </div>

            <div className="mt-4 flex flex-col items-center">
              {isRecording ? (
                <div className="w-full space-y-4">
                  <div
                    aria-label="Live microphone input level"
                    className="flex h-12 items-end justify-center gap-1.5 rounded-xl bg-[#0F0F12] px-4 py-2.5"
                  >
                    {[0.45, 0.72, 1, 0.85, 0.62, 0.94, 0.76, 0.52, 0.88, 0.68].map((mult, idx) => (
                      <span
                        key={idx}
                        className="w-2 rounded-full bg-red-400 transition-[height] duration-100"
                        style={{
                          height: `${Math.max(18, Math.min(100, Math.round(micLevel * mult * 100)))}%`,
                        }}
                      />
                    ))}
                  </div>

                  <button
                    type="button"
                    onClick={stopRecording}
                    className="flex min-h-[58px] w-full items-center justify-center gap-2.5 rounded-2xl bg-red-600 px-5 py-3.5 text-sm font-semibold text-white shadow-[0_0_24px_rgba(239,68,68,0.45)] transition-colors hover:bg-red-500 animate-rec-pulse"
                  >
                    <Square className="h-4 w-4 fill-current" />
                    Stop Recording ({formatCountdown(remainingSec)})
                  </button>
                </div>
              ) : recordedBlob && recordedBlobUrl ? (
                <div className="w-full space-y-3">
                  <div className="flex items-center justify-between rounded-xl border border-amber-500/25 bg-amber-500/[0.08] px-3.5 py-2.5 text-xs text-amber-200">
                    <span className="font-medium">Voice clip ready ({recordedDurationSec}s)</span>
                    <span className="font-mono text-[11px] text-[#B8B2A6]">
                      {recordedMimeType || 'default audio'}
                    </span>
                  </div>
                  <div className="grid grid-cols-2 gap-2.5">
                    <button
                      type="button"
                      onClick={() => {
                        if (isReplayingPreview && !previewingUrl) {
                          onStopReplayRecording();
                        } else {
                          setPreviewingUrl(null);
                          onReplayRecording(recordedBlobUrl);
                        }
                      }}
                      className="flex min-h-[48px] items-center justify-center gap-2 rounded-xl border border-amber-500/35 bg-amber-500/20 px-4 py-2.5 text-xs font-semibold text-amber-200 hover:bg-amber-500/30"
                    >
                      {isReplayingPreview && !previewingUrl ? (
                        <>
                          <Pause className="h-4 w-4" />
                          Stop Replay
                        </>
                      ) : (
                        <>
                          <Play className="h-4 w-4 fill-current" />
                          Replay Intro
                        </>
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={handleClearRecording}
                      className="flex min-h-[48px] items-center justify-center gap-2 rounded-xl border border-[#F5F3EE]/12 bg-[#1D1D23] px-4 py-2.5 text-xs font-semibold text-[#D5CFC4] hover:border-red-400/50 hover:text-white"
                    >
                      <RotateCcw className="h-4 w-4" />
                      Re-record
                    </button>
                  </div>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => void startRecording()}
                  className="flex min-h-[64px] w-full items-center justify-center gap-3 rounded-2xl bg-gradient-to-b from-red-500 to-red-600 px-5 py-4 text-base font-semibold text-white shadow-[0_12px_30px_-8px_rgba(239,68,68,0.65)] transition-all hover:from-red-400 hover:to-red-500 active:scale-[0.985] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red-400"
                >
                  <span className="flex h-9 w-9 items-center justify-center rounded-full bg-white/20">
                    <Mic className="h-5 w-5" />
                  </span>
                  <span>
                    {mode === 'own_take' ? 'Tap to Record My Take' : 'Tap to Record DJ Intro'}
                  </span>
                </button>
              )}

              {micError && (
                <p role="alert" className="mt-3 text-center text-xs text-amber-300">
                  {micError}
                </p>
              )}

              {!isRecording && (
                <button
                  type="button"
                  onClick={() => setUseTextNote((prev) => !prev)}
                  className="mt-3 min-h-[36px] text-xs font-medium text-[#9E988E] underline decoration-[#5E5A53] underline-offset-4 transition-colors hover:text-[#E5DFD3]"
                >
                  {useTextNote
                    ? 'Hide quick note'
                    : "Can't talk right now? Type a quick note instead"}
                </button>
              )}
            </div>

            {useTextNote && (
              <div className="mt-3">
                <label htmlFor="dj-quick-note" className="sr-only">
                  Quick DJ note
                </label>
                <textarea
                  id="dj-quick-note"
                  rows={3}
                  maxLength={220}
                  value={typedNote}
                  onChange={(e) => setTypedNote(e.target.value)}
                  placeholder="Write a quick note about why you picked this track..."
                  className="w-full rounded-xl border border-[#F5F3EE]/12 bg-[#101013] px-3.5 py-2.5 text-sm text-[#F5F3EE] placeholder:text-[#726D65] focus:border-amber-400 focus:outline-none"
                />
              </div>
            )}
          </div>

          {/* TAG WHO WOULD LOVE IT */}
          <div>
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-[#C5BEB2]">Tag who would love it</span>
              <span className="text-[11px] text-[#8E887E]">Tagged family get 3× queue rotation</span>
            </div>
            <div className="mt-2.5 flex flex-wrap gap-2" role="group" aria-label="Tag family members">
              <button
                type="button"
                aria-pressed={taggedMemberIds.length === 0}
                onClick={() => setTaggedMemberIds([])}
                className={`min-h-[42px] rounded-full border px-3.5 py-1.5 text-xs font-semibold transition-colors ${
                  taggedMemberIds.length === 0
                    ? 'border-amber-400 bg-amber-500/20 text-amber-200'
                    : 'border-[#F5F3EE]/12 bg-[#1A1A1F] text-[#A39E93] hover:border-amber-500/35 hover:text-[#F5F3EE]'
                }`}
              >
                Everyone
              </button>
              {otherFamilyMembers.map((member) => {
                const selected = taggedMemberIds.includes(member.id);
                return (
                  <button
                    key={member.id}
                    type="button"
                    aria-pressed={selected}
                    onClick={() => toggleTaggedMember(member.id)}
                    className={`min-h-[42px] rounded-full border px-3.5 py-1.5 text-xs font-semibold transition-colors ${
                      selected
                        ? 'border-amber-400 bg-amber-500/20 text-amber-200'
                        : 'border-[#F5F3EE]/12 bg-[#1A1A1F] text-[#A39E93] hover:border-amber-500/35 hover:text-[#F5F3EE]'
                    }`}
                  >
                    {member.name}
                  </button>
                );
              })}
            </div>
          </div>

          {formError && (
            <p
              role="alert"
              className="rounded-xl border border-amber-500/35 bg-amber-500/10 px-3.5 py-2.5 text-xs font-medium text-amber-300"
            >
              {formError}
            </p>
          )}

          <button
            type="submit"
            disabled={isRecording || isSubmitting}
            className="flex min-h-[54px] w-full items-center justify-center gap-2 rounded-2xl bg-amber-500 px-5 py-3.5 text-sm font-bold text-[#111113] shadow-[0_12px_28px_-10px_rgba(245,158,11,0.55)] transition-colors hover:bg-amber-400 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {isSubmitting ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                <span>Uploading to DadRocks.FM…</span>
              </>
            ) : (
              <span>Drop on DadRocks.FM</span>
            )}
          </button>
        </form>
      </div>
    </div>
  );
}