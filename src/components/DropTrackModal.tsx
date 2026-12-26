import { useEffect, useRef, useState } from 'react';
import type { SupabaseClient } from '@supabase/supabase-js';
import {
  Check,
  Clipboard,
  Clock,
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
  Upload,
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
import { getDirectAudioSource, isSmuleUrl } from '../utils/links';
import {
  detectSupportedRecorderMimeType,
  formatCountdown,
  getActiveComposerPrompt,
  getRecordingMaxSeconds,
} from '../utils/recorder';

const MAX_AUDIO_UPLOAD_BYTES = 10 * 1024 * 1024;

const OWN_TAKE_CATEGORIES: readonly Extract<OriginalTakeTag, 'Vocals' | 'Guitar' | 'Poem'>[] = [
  'Vocals',
  'Guitar',
  'Poem',
];

function inferUploadedAudioMimeType(file: File): string {
  if (file.type && file.type.startsWith('audio/')) {
    return file.type;
  }
  const lower = file.name.toLowerCase();
  if (lower.endsWith('.mp3')) return 'audio/mpeg';
  if (lower.endsWith('.m4a') || lower.endsWith('.mp4') || lower.endsWith('.aac')) return 'audio/mp4';
  if (lower.endsWith('.wav')) return 'audio/wav';
  if (lower.endsWith('.ogg') || lower.endsWith('.oga')) return 'audio/ogg';
  if (lower.endsWith('.webm')) return 'audio/webm';
  return 'audio/mpeg';
}

function readAudioDurationFromUrl(objectUrl: string): Promise<number> {
  return new Promise((resolve) => {
    if (typeof Audio === 'undefined') {
      resolve(15);
      return;
    }
    const probe = new Audio();
    probe.preload = 'metadata';
    let settled = false;

    const finish = (seconds: number) => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timer);
      probe.onloadedmetadata = null;
      probe.onerror = null;
      probe.src = '';
      resolve(seconds);
    };

    const timer = window.setTimeout(() => finish(15), 3500);
    probe.onloadedmetadata = () => {
      const dur = probe.duration;
      finish(Number.isFinite(dur) && dur > 0 ? Math.max(1, Math.round(dur)) : 15);
    };
    probe.onerror = () => finish(15);
    probe.src = objectUrl;
  });
}

interface DropTrackModalProps {
  isOpen: boolean;
  supabaseClient: SupabaseClient | null;
  members: readonly FamilyMember[];
  currentMember: FamilyMember;
  stationRequest: StationRequest | null;
  promptIndex: number;
  dropsUsedToday: number;
  dailyDropLimit: number;
  isDev?: boolean;
  hasUnlimitedDrops?: boolean;
  nextDropResetLabel: string | null;
  initialSharedUrl?: string | null;
  onConsumeSharedUrl?: () => void;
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
  dropsUsedToday,
  dailyDropLimit,
  isDev = false,
  hasUnlimitedDrops = false,
  nextDropResetLabel,
  initialSharedUrl = null,
  onConsumeSharedUrl,
  onCyclePrompt,
  isReplayingPreview,
  onReplayRecording,
  onStopReplayRecording,
  onSubmitDrop,
  onClose,
}: DropTrackModalProps) {
  const [mode, setMode] = useState<DropComposeMode>('share_song');
  const [ownTakeCategory, setOwnTakeCategory] = useState<'Vocals' | 'Guitar' | 'Poem'>('Vocals');

  const [searchInput, setSearchInput] = useState('');
  const [searchResults, setSearchResults] = useState<ResolvedMusicTrack[]>([]);
  const [selectedTrack, setSelectedTrack] = useState<ResolvedMusicTrack | null>(null);
  const [isLookingUp, setIsLookingUp] = useState(false);
  const [lookupNotice, setLookupNotice] = useState<string | null>(null);
  const [previewingUrl, setPreviewingUrl] = useState<string | null>(null);
  const [title, setTitle] = useState('');
  const [artist, setArtist] = useState('');

  const [ownTakeLinkInput, setOwnTakeLinkInput] = useState('');
  const [isResolvingOwnTakeLink, setIsResolvingOwnTakeLink] = useState(false);
  const [ownTakeLinkNotice, setOwnTakeLinkNotice] = useState<string | null>(null);

  const [isFindingPreview, setIsFindingPreview] = useState(false);
  const [previewCandidates, setPreviewCandidates] = useState<ResolvedMusicTrack[]>([]);
  const [previewSearchNotice, setPreviewSearchNotice] = useState<string | null>(null);
  const [previewAttachedNotice, setPreviewAttachedNotice] = useState<string | null>(null);

  const [isRecording, setIsRecording] = useState(false);
  const [recordedBlob, setRecordedBlob] = useState<Blob | null>(null);
  const [recordedBlobUrl, setRecordedBlobUrl] = useState<string | null>(null);
  const [recordedMimeType, setRecordedMimeType] = useState<string>('');
  const [recordedDurationSec, setRecordedDurationSec] = useState<number>(0);
  const [uploadedFileName, setUploadedFileName] = useState<string | null>(null);
  const [remainingSec, setRemainingSec] = useState<number>(getRecordingMaxSeconds('share_song'));
  const [micLevel, setMicLevel] = useState<number>(0.2);
  const [micError, setMicError] = useState<string | null>(null);

  const [useTextNote, setUseTextNote] = useState(false);
  const [typedNote, setTypedNote] = useState('');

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
  const ownTakeLookupSeqRef = useRef<number>(0);
  const suppressNextLookupRef = useRef<boolean>(false);
  const ytPromiseRef = useRef<Promise<string | null> | null>(null);
  const audioFileInputRef = useRef<HTMLInputElement | null>(null);

  const maxSeconds = getRecordingMaxSeconds(mode);
  const activePrompt = getActiveComposerPrompt(stationRequest, promptIndex);
  const trimmedSearch = searchInput.trim();
  const isUrlInput = /^https?:\/\//i.test(trimmedSearch);
  const pastedLinkFallback = parsePastedMusicLink(trimmedSearch);
  const dropsRemaining = Math.max(0, dailyDropLimit - dropsUsedToday);
  const atDailyLimit = !(isDev || hasUnlimitedDrops) && dropsRemaining <= 0;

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
    if (isOpen && initialSharedUrl) {
      setMode('share_song');
      setSelectedTrack(null);
      setSearchInput(initialSharedUrl);
      onConsumeSharedUrl?.();
    }
  }, [isOpen, initialSharedUrl, onConsumeSharedUrl]);

  useEffect(() => {
    if (!isReplayingPreview) setPreviewingUrl(null);
  }, [isReplayingPreview]);

  useEffect(() => {
    if (!isOpen) {
      if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
        try {
          mediaRecorderRef.current.stop();
        } catch {
          // Ignore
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
      if (recordedBlobUrl) URL.revokeObjectURL(recordedBlobUrl);
    };
  }, [recordedBlobUrl]);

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
      const pastedIsSmule = isSmuleUrl(input);
      setIsLookingUp(true);
      setLookupNotice(null);
      setSearchResults([]);
      setPreviewCandidates([]);
      setPreviewSearchNotice(null);
      setPreviewAttachedNotice(null);
      void resolveMusicUrlViaEdge(supabaseClient, input).then((resolved) => {
        if (lookupSeqRef.current !== seq) return;
        setIsLookingUp(false);
        if (pastedIsSmule) {
          const smuleTitle =
            resolved && resolved.trackTitle && resolved.trackTitle !== 'Shared Track'
              ? resolved.trackTitle
              : '';
          const smuleArtist =
            resolved && resolved.artistName && resolved.artistName !== 'Shared Link'
              ? resolved.artistName
              : '';
          setSelectedTrack({
            trackTitle: smuleTitle,
            artistName: smuleArtist,
            artworkUrl: resolved?.artworkUrl ?? null,
            previewUrl: null,
            sourceUrl: resolved?.sourceUrl || input,
            appleUrl: null,
            spotifyUrl: null,
            amazonUrl: null,
            youtubeVideoId: null,
          });
          setTitle(smuleTitle);
          setArtist(smuleArtist);
          setLookupNotice(
            smuleTitle
              ? 'Smule recording linked! Full song will open & embed directly from Smule.'
              : 'Smule link saved — type the Song Title and Singer below.'
          );
          return;
        }
        if (resolved) {
          setSelectedTrack({
            ...resolved,
            sourceUrl: resolved.sourceUrl || input,
          });
          setTitle(resolved.trackTitle === 'Shared Track' ? '' : resolved.trackTitle);
          setArtist(resolved.artistName === 'Shared Link' ? '' : resolved.artistName);
          setLookupNotice(
            resolved.trackTitle === 'Shared Track'
              ? 'Link saved — type the Song Title and Artist below.'
              : 'Track matched from link! You can edit Title or Artist below if needed.'
          );
        } else {
          setSelectedTrack({ trackTitle: '', artistName: '', sourceUrl: input });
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

  useEffect(() => {
    if (!isOpen || mode !== 'own_take') return;

    const raw = ownTakeLinkInput.trim();
    if (!raw) {
      setIsResolvingOwnTakeLink(false);
      setOwnTakeLinkNotice(null);
      setSelectedTrack(null);
      return;
    }

    if (!/^https?:\/\//i.test(raw)) {
      setIsResolvingOwnTakeLink(false);
      setOwnTakeLinkNotice('Paste a full https:// Smule or YouTube link to attach it.');
      return;
    }

    const seq = ++ownTakeLookupSeqRef.current;
    if (!supabaseClient) {
      setSelectedTrack({
        trackTitle: title.trim(),
        artistName: currentMember.name,
        sourceUrl: raw,
      });
      setArtist((prev) => (prev.trim() ? prev : currentMember.name));
      setOwnTakeLinkNotice('Smule link saved - enter your take title below.');
      return;
    }

    setIsResolvingOwnTakeLink(true);
    setOwnTakeLinkNotice(null);

    const timer = window.setTimeout(() => {
      void resolveMusicUrlViaEdge(supabaseClient, raw).then((resolved) => {
        if (ownTakeLookupSeqRef.current !== seq) return;
        setIsResolvingOwnTakeLink(false);
        const resolvedTitle =
          resolved && resolved.trackTitle && resolved.trackTitle !== 'Shared Track'
            ? resolved.trackTitle
            : '';
        setSelectedTrack({
          trackTitle: resolvedTitle || title.trim(),
          artistName: currentMember.name,
          artworkUrl: resolved?.artworkUrl ?? null,
          previewUrl: null,
          sourceUrl: resolved?.sourceUrl || raw,
          appleUrl: null,
          spotifyUrl: null,
          amazonUrl: null,
          youtubeVideoId: resolved?.youtubeVideoId ?? null,
        });
        if (resolvedTitle) {
          setTitle(resolvedTitle);
        }
        setArtist((prev) => (prev.trim() ? prev : currentMember.name));
        setOwnTakeLinkNotice(
          resolvedTitle
            ? 'Recording matched! Title & artwork pulled in.'
            : 'Link attached - give your take a title below.'
        );
      });
    }, 350);

    return () => window.clearTimeout(timer);
  }, [isOpen, mode, ownTakeLinkInput, supabaseClient, currentMember.name]);

  if (!isOpen) return null;

  const handleModeSwitch = (nextMode: DropComposeMode) => {
    if (isRecording || isSubmitting) return;
    setMode(nextMode);
    setFormError(null);
    setPreviewCandidates([]);
    setPreviewSearchNotice(null);
    setPreviewAttachedNotice(null);
    setRemainingSec(getRecordingMaxSeconds(nextMode));
    if (nextMode === 'own_take') {
      setArtist(currentMember.name);
      setSelectedTrack(null);
      setSearchResults([]);
    } else {
      setOwnTakeLinkInput('');
      setOwnTakeLinkNotice(null);
      if (artist === currentMember.name && !selectedTrack) {
        setArtist('');
      }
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
    setPreviewCandidates([]);
    setPreviewSearchNotice(null);
    setPreviewAttachedNotice(null);
    setLookupNotice('Song locked in! Record your DJ intro below.');
    setFormError(null);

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

  const handlePasteOwnTakeLink = async () => {
    setFormError(null);
    try {
      const text = (await navigator.clipboard.readText()).trim();
      if (!text) {
        setOwnTakeLinkNotice('Clipboard is empty - copy a Smule link first.');
        return;
      }
      const urlMatch = text.match(/https?:\/\/[^\s]+/i);
      setOwnTakeLinkInput(urlMatch ? urlMatch[0] : text);
    } catch {
      setOwnTakeLinkNotice('Tap the Smule box and paste your copied link directly.');
    }
  };

  const handleFindPreview = async () => {
    if (!supabaseClient || isFindingPreview) return;
    const queryText = `${title.trim() || selectedTrack?.trackTitle || ''} ${artist.trim() || selectedTrack?.artistName || ''}`.trim();
    if (!queryText) {
      setPreviewSearchNotice('Enter a Song Title and Artist first to search for a preview.');
      return;
    }

    setIsFindingPreview(true);
    setPreviewSearchNotice(null);
    setPreviewAttachedNotice(null);
    setPreviewCandidates([]);
    try {
      const results = await searchMusicViaEdge(supabaseClient, queryText);
      const withPreviews = results.filter((item) => Boolean(item.previewUrl));
      setPreviewCandidates(withPreviews);
      if (withPreviews.length === 0) {
        setPreviewSearchNotice(
          'Still no 30s preview in the catalog — no worries, your full song link still works for everyone.'
        );
      }
    } finally {
      setIsFindingPreview(false);
    }
  };

  const handleAttachPreviewCandidate = (candidate: ResolvedMusicTrack) => {
    if (!candidate.previewUrl) return;
    onStopReplayRecording();
    setPreviewingUrl(null);
    setSelectedTrack((prev) =>
      prev
        ? {
            ...prev,
            previewUrl: candidate.previewUrl,
            artworkUrl: prev.artworkUrl || candidate.artworkUrl || null,
          }
        : {
            trackTitle: title.trim() || candidate.trackTitle,
            artistName: artist.trim() || candidate.artistName,
            previewUrl: candidate.previewUrl,
            artworkUrl: candidate.artworkUrl ?? null,
          }
    );
    setPreviewCandidates([]);
    setPreviewSearchNotice(null);
    setPreviewAttachedNotice('30s preview attached — your original song link is preserved.');
  };

  const handleAudioFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setMicError(null);
    setFormError(null);
    onStopReplayRecording();
    setPreviewingUrl(null);

    if (file.size > MAX_AUDIO_UPLOAD_BYTES) {
      setMicError('Audio file is over 10 MB. Please choose a smaller audio file (max 10 MB).');
      return;
    }

    const looksLikeAudio =
      file.type.startsWith('audio/') ||
      /\.(mp3|m4a|mp4|aac|wav|ogg|oga|webm|flac)$/i.test(file.name);
    if (!looksLikeAudio) {
      setMicError('Please choose an audio file (MP3, M4A, WAV, OGG, or WebM).');
      return;
    }

    const mimeType = inferUploadedAudioMimeType(file);
    const objectUrl = URL.createObjectURL(file);
    const durationSec = await readAudioDurationFromUrl(objectUrl);

    if (recordedBlobUrl) URL.revokeObjectURL(recordedBlobUrl);
    setRecordedBlob(file);
    setRecordedBlobUrl(objectUrl);
    setRecordedMimeType(mimeType);
    setRecordedDurationSec(durationSec);
    setUploadedFileName(file.name);
  };

  const handleClearRecording = () => {
    onStopReplayRecording();
    if (recordedBlobUrl) URL.revokeObjectURL(recordedBlobUrl);
    setRecordedBlob(null);
    setRecordedBlobUrl(null);
    setRecordedMimeType('');
    setRecordedDurationSec(0);
    setUploadedFileName(null);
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
        if (event.data && event.data.size > 0) chunksRef.current.push(event.data);
      };

      recorder.onstop = () => {
        stopStreamAndTimers();
        setIsRecording(false);
        const finalMime = detectedMime || recorder.mimeType || 'audio/webm';
        const blob = new Blob(chunksRef.current, { type: finalMime });
        if (blob.size > 0) {
          if (recordedBlobUrl) URL.revokeObjectURL(recordedBlobUrl);
          const url = URL.createObjectURL(blob);
          const elapsed = Math.max(1, Math.round((Date.now() - startedAtMsRef.current) / 1000));
          setRecordedBlob(blob);
          setRecordedBlobUrl(url);
          setRecordedMimeType(finalMime);
          setRecordedDurationSec(Math.min(maxSeconds, elapsed));
          setUploadedFileName(null);
        }
      };

      recorder.start(250);
      setIsRecording(true);
      setRemainingSec(maxSeconds);

      countdownTimerRef.current = window.setInterval(() => {
        const elapsed = Math.floor((Date.now() - startedAtMsRef.current) / 1000);
        const left = Math.max(0, maxSeconds - elapsed);
        setRemainingSec(left);
        if (left <= 0) stopRecording();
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

  const handlePasteSongLink = async () => {
    setFormError(null);
    try {
      const text = (await navigator.clipboard.readText()).trim();
      if (!text) {
        setLookupNotice('Clipboard is empty — copy a song link from your music app first.');
        return;
      }
      const urlMatch = text.match(/https?:\/\/[^\s]+/i);
      const value = urlMatch ? urlMatch[0] : text;
      setMode('share_song');
      setSelectedTrack(null);
      ytPromiseRef.current = null;
      setSearchInput(value);
    } catch {
      setLookupNotice('Tap the search box and paste your copied link directly.');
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

    if (atDailyLimit) {
      setFormError(
        `You've used all ${dailyDropLimit} drops for the last 24 hours${nextDropResetLabel ? ` (next slot in ${nextDropResetLabel})` : ''}. Delete a recent drop if you want to swap it.`
      );
      return;
    }

    const cleanTitle = title.trim();
    const cleanArtist = mode === 'own_take' ? artist.trim() || currentMember.name : artist.trim();
    const cleanNote = typedNote.trim();
    const trimmedOwnTakeLink = ownTakeLinkInput.trim();
    const ownTakeSourceUrl = /^https?:\/\//i.test(trimmedOwnTakeLink)
      ? trimmedOwnTakeLink
      : undefined;

    if (!cleanTitle) {
      setFormError(mode === 'own_take' ? 'Give your take a title before posting.' : 'Enter or pick a song title.');
      return;
    }

    if (mode === 'share_song' && !cleanArtist) {
      setFormError('Enter the artist name for this song.');
      return;
    }

    if (!recordedBlob && !cleanNote && !(mode === 'own_take' && ownTakeSourceUrl)) {
      setFormError('Record a quick DJ voice intro, or tap "Type a quick note instead" below.');
      return;
    }

    onStopReplayRecording();
    setPreviewingUrl(null);
    setIsSubmitting(true);

    const isDirectSource =
      mode === 'share_song' &&
      Boolean(getDirectAudioSource(selectedTrack?.sourceUrl ?? (isUrlInput ? trimmedSearch : undefined)));

    let matchedYtId = isDirectSource
      ? undefined
      : mode === 'own_take'
        ? selectedTrack?.youtubeVideoId ?? undefined
        : selectedTrack?.youtubeVideoId ?? pastedLinkFallback?.youtubeVideoId ?? undefined;
    if (mode === 'share_song' && !isDirectSource && !matchedYtId && ytPromiseRef.current) {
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
      coverArtUrl: selectedTrack?.artworkUrl ?? undefined,
      previewUrl: mode === 'share_song' ? selectedTrack?.previewUrl ?? undefined : undefined,
      sourceUrl:
        mode === 'own_take'
          ? selectedTrack?.sourceUrl ?? ownTakeSourceUrl ?? undefined
          : selectedTrack?.sourceUrl ??
            pastedLinkFallback?.sourceUrl ??
            (isUrlInput ? trimmedSearch : undefined) ??
            selectedTrack?.appleUrl ??
            selectedTrack?.spotifyUrl ??
            undefined,
      appleUrl:
        mode === 'own_take' || isDirectSource
          ? undefined
          : selectedTrack?.appleUrl ?? pastedLinkFallback?.appleUrl ?? undefined,
      spotifyUrl:
        mode === 'own_take' || isDirectSource
          ? undefined
          : selectedTrack?.spotifyUrl ?? pastedLinkFallback?.spotifyUrl ?? undefined,
      amazonUrl:
        mode === 'own_take' || isDirectSource
          ? undefined
          : selectedTrack?.amazonUrl ?? pastedLinkFallback?.amazonUrl ?? undefined,
      youtubeVideoId: matchedYtId,
      introBlob: recordedBlob,
      introMimeType: recordedMimeType || recordedBlob?.type || undefined,
      introDurationSec: recordedBlob ? Math.max(1, recordedDurationSec) : 0,
    };

    try {
      await onSubmitDrop(payload);

      if (recordedBlobUrl) URL.revokeObjectURL(recordedBlobUrl);
      setTitle('');
      setArtist('');
      setSearchInput('');
      setSearchResults([]);
      setSelectedTrack(null);
      setLookupNotice(null);
      setOwnTakeLinkInput('');
      setOwnTakeLinkNotice(null);
      setPreviewCandidates([]);
      setPreviewSearchNotice(null);
      setPreviewAttachedNotice(null);
      ytPromiseRef.current = null;
      setRecordedBlob(null);
      setRecordedBlobUrl(null);
      setRecordedMimeType('');
      setRecordedDurationSec(0);
      setUploadedFileName(null);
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
          className="mx-auto mb-3 h-1.5 w-10 rounded-full bg-[var(--border-strong)] sm:hidden"
        />

        {/* Modal Header + Intentional Daily Drop Counter */}
        <div className="flex items-start justify-between gap-3 border-b border-[var(--border-subtle)] pb-4">
          <div>
            <h2
              id="drop-track-modal-title"
              className="font-display text-2xl font-semibold text-[var(--text-primary)]"
            >
              Drop a Track
            </h2>
            <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-[var(--text-secondary)]">
              <span>
                Broadcasting as <span className="font-semibold text-[var(--accent-text)]">{currentMember.name}</span>
              </span>
              <span aria-hidden="true">·</span>
              <span className="font-mono text-[11px] tabular-nums text-[var(--text-muted)]">
                {isDev ? 'DEV \u00b7 Unlimited drops' : hasUnlimitedDrops ? 'Host \u00b7 Unlimited drops' : dropsRemaining + '/' + dailyDropLimit + ' drops left today'}
              </span>
            </div>
          </div>
          <button
            type="button"
            disabled={isSubmitting}
            onClick={onClose}
            aria-label="Close Drop a Track modal"
            className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl text-[var(--text-secondary)] hover:bg-[var(--surface-elevated)] hover:text-[var(--text-primary)] disabled:opacity-50"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {atDailyLimit && (
          <div className="mt-4 flex items-start gap-2.5 rounded-2xl border border-[var(--accent-border)] bg-[var(--accent-soft)] px-4 py-3 text-xs leading-relaxed text-[var(--text-primary)]">
            <Clock className="mt-0.5 h-4 w-4 shrink-0 text-[var(--accent-text)]" />
            <div>
              <p className="font-semibold text-[var(--accent-text)]">
                Daily drop limit reached ({dailyDropLimit}/{dailyDropLimit})
              </p>
              <p className="mt-0.5 text-[var(--text-secondary)]">
                To keep every track intentional, each DJ gets {dailyDropLimit} drops per 24 hours.
                {nextDropResetLabel ? ` Your next slot opens in ${nextDropResetLabel}.` : ''}{' '}
                You can also delete a recent drop if you want to swap one out.
              </p>
            </div>
          </div>
        )}

        <form onSubmit={(e) => void handleSubmit(e)} className="mt-4 space-y-5">
          {/* Top Prompt Callout */}
          <div className="flex items-center justify-between gap-3 rounded-2xl border border-[var(--accent-border)] bg-[var(--accent-soft)] px-4 py-3">
            <div className="min-w-0">
              <div className="flex items-center gap-1.5 text-[11px] font-semibold text-[var(--accent-text)]">
                <Sparkles className="h-3.5 w-3.5 shrink-0" />
                <span>{activePrompt.label}</span>
              </div>
              <p className="mt-0.5 text-sm font-medium text-[var(--text-primary)]">
                &ldquo;{activePrompt.text}&rdquo;
              </p>
            </div>
            {!activePrompt.isStationRequest && (
              <button
                type="button"
                onClick={onCyclePrompt}
                aria-label="Next On-Air prompt"
                className="flex min-h-[40px] min-w-[40px] shrink-0 items-center justify-center rounded-xl border border-[var(--accent-border)] bg-[var(--surface)] text-[var(--accent-text)] hover:brightness-110"
              >
                <RefreshCw className="h-4 w-4" />
              </button>
            )}
          </div>

          {/* Mode Toggle */}
          <div
            role="group"
            aria-label="Drop type"
            className="grid grid-cols-2 gap-1.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-inset)] p-1"
          >
            <button
              type="button"
              aria-pressed={mode === 'share_song'}
              onClick={() => handleModeSwitch('share_song')}
              className={`min-h-[44px] rounded-lg px-3 py-2 text-xs font-semibold transition-colors sm:text-sm ${
                mode === 'share_song'
                  ? 'btn-accent shadow-sm'
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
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
                  ? 'btn-accent shadow-sm'
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              My Own Take
            </button>
          </div>

          {mode === 'own_take' ? (
            <div className="space-y-3.5">
              <div>
                <span className="text-xs font-semibold text-[var(--text-secondary)]">Take Category</span>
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
                            ? 'border-[var(--accent-border)] bg-[var(--accent-soft)] text-[var(--accent-text)]'
                            : 'border-[var(--border-subtle)] bg-[var(--surface)] text-[var(--text-secondary)] hover:border-[var(--accent-border)]'
                        }`}
                      >
                        {category}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div>
                <label htmlFor="own-take-smule-link" className="block text-xs font-semibold text-[var(--text-secondary)]">
                  Or paste a Smule or YouTube link (optional)
                </label>
                <div className="mt-1.5 flex items-stretch gap-2">
                  <div className="relative flex-1">
                    <span className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-[var(--text-muted)]">
                      {isResolvingOwnTakeLink ? (
                        <Loader2 className="h-4 w-4 animate-spin text-[var(--accent-text)]" />
                      ) : (
                        <Link2 className="h-4 w-4 text-[var(--accent-text)]" />
                      )}
                    </span>
                    <input
                      id="own-take-smule-link"
                      type="url"
                      value={ownTakeLinkInput}
                      onChange={(e) => setOwnTakeLinkInput(e.target.value)}
                      placeholder="Paste a Smule or YouTube link..."
                      className="min-h-[46px] w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-inset)] pl-10 pr-3 py-2.5 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--accent-border)] focus:outline-none"
                    />
                  </div>
                  <button
                    type="button"
                    onClick={() => void handlePasteOwnTakeLink()}
                    title="Paste Smule link from clipboard"
                    className="hw-btn inline-flex min-h-[46px] shrink-0 items-center gap-1.5 rounded-xl border border-[var(--accent-border)] bg-[var(--accent-soft)] px-3 text-xs font-bold text-[var(--accent-text)] hover:brightness-110"
                  >
                    <Clipboard className="h-4 w-4 shrink-0" />
                    <span>Paste Link</span>
                  </button>
                </div>
                {ownTakeLinkNotice && (
                  <p className="mt-1.5 text-xs text-[var(--accent-text)]">{ownTakeLinkNotice}</p>
                )}
              </div>

              <div>
                <label htmlFor="own-take-title" className="block text-xs font-semibold text-[var(--text-secondary)]">
                  Take Title
                </label>
                <input
                  id="own-take-title"
                  type="text"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="e.g., Late Night Porch Riff #2"
                  className="mt-1.5 min-h-[46px] w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-inset)] px-3.5 py-2.5 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--accent-border)] focus:outline-none"
                />
                <p className="mt-1.5 text-xs text-[var(--text-muted)]">
                  Artist auto-filled as <span className="font-medium text-[var(--text-primary)]">{currentMember.name}</span>
                </p>
              </div>
            </div>
          ) : (
            <div className="space-y-3.5">
              <div>
                <label htmlFor="song-search-input" className="block text-xs font-semibold text-[var(--text-secondary)]">
                  Search a song OR paste any link (Amazon, Apple, Spotify, YouTube...)
                </label>
                <div className="mt-1.5 flex items-stretch gap-2">
                  <div className="relative flex-1">
                    <span className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-[var(--text-muted)]">
                      {isLookingUp ? (
                        <Loader2 className="h-4 w-4 animate-spin text-[var(--accent-text)]" />
                      ) : isUrlInput ? (
                        <Link2 className="h-4 w-4 text-[var(--accent-text)]" />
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
                        setPreviewCandidates([]);
                        setPreviewSearchNotice(null);
                        setPreviewAttachedNotice(null);
                        ytPromiseRef.current = null;
                      }}
                      placeholder="Search song or paste link..."
                      className="min-h-[46px] w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-inset)] pl-10 pr-3 py-2.5 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--accent-border)] focus:outline-none"
                    />
                  </div>
                  <button
                    type="button"
                    onClick={() => void handlePasteSongLink()}
                    title="Paste song link from clipboard"
                    className="hw-btn inline-flex min-h-[46px] shrink-0 items-center gap-1.5 rounded-xl border border-[var(--accent-border)] bg-[var(--accent-soft)] px-3 text-xs font-bold text-[var(--accent-text)] hover:brightness-110"
                  >
                    <Clipboard className="h-4 w-4 shrink-0" />
                    <span>Paste Link</span>
                  </button>
                </div>

                {lookupNotice && (
                  <p className="mt-1.5 text-xs text-[var(--accent-text)]">{lookupNotice}</p>
                )}

                {selectedTrack &&
                  !selectedTrack.previewUrl &&
                  !getDirectAudioSource(selectedTrack.sourceUrl ?? undefined) && (
                    <div className="mt-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--surface)] px-3.5 py-2.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <p className="text-xs leading-relaxed text-[var(--text-secondary)]">
                          No 30s preview found — full song will still open in everyone&apos;s music app
                        </p>
                        <button
                          type="button"
                          disabled={isFindingPreview || !supabaseClient}
                          onClick={() => void handleFindPreview()}
                          className="hw-btn inline-flex min-h-[34px] shrink-0 items-center gap-1.5 rounded-lg border border-[var(--accent-border)] bg-[var(--accent-soft)] px-2.5 py-1 text-xs font-semibold text-[var(--accent-text)] hover:brightness-110 disabled:opacity-50"
                        >
                          {isFindingPreview ? (
                            <>
                              <Loader2 className="h-3.5 w-3.5 animate-spin" />
                              <span>Searching…</span>
                            </>
                          ) : (
                            <>
                              <Search className="h-3.5 w-3.5" />
                              <span>Find Preview</span>
                            </>
                          )}
                        </button>
                      </div>

                      {previewSearchNotice && (
                        <p className="mt-2 text-xs text-[var(--text-muted)]">{previewSearchNotice}</p>
                      )}

                      {previewCandidates.length > 0 && (
                        <div className="mt-2.5 space-y-1.5 border-t border-[var(--border-subtle)] pt-2.5">
                          <p className="text-[11px] font-medium text-[var(--text-muted)]">
                            Pick a 30s preview to attach (keeps your original link):
                          </p>
                          {previewCandidates.slice(0, 4).map((candidate, idx) => {
                            const isThisPlaying =
                              Boolean(candidate.previewUrl) &&
                              previewingUrl === candidate.previewUrl &&
                              isReplayingPreview;
                            return (
                              <div
                                key={`${candidate.trackTitle}-${candidate.artistName}-${idx}`}
                                className="flex items-center gap-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-inset)] px-2.5 py-1.5"
                              >
                                <div className="min-w-0 flex-1">
                                  <p className="truncate text-xs font-semibold text-[var(--text-primary)]">
                                    {candidate.trackTitle}
                                  </p>
                                  <p className="truncate text-[11px] text-[var(--text-secondary)]">
                                    {candidate.artistName}
                                  </p>
                                </div>
                                {candidate.previewUrl && (
                                  <button
                                    type="button"
                                    aria-label={isThisPlaying ? 'Stop preview' : `Test preview for ${candidate.trackTitle}`}
                                    onClick={(e) => handleToggleResultPreview(e, candidate.previewUrl!)}
                                    className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border ${
                                      isThisPlaying
                                        ? 'btn-accent border-transparent'
                                        : 'border-[var(--border-subtle)] bg-[var(--surface)] text-[var(--accent-text)]'
                                    }`}
                                  >
                                    {isThisPlaying ? (
                                      <Pause className="h-3.5 w-3.5" />
                                    ) : (
                                      <Volume2 className="h-3.5 w-3.5" />
                                    )}
                                  </button>
                                )}
                                <button
                                  type="button"
                                  onClick={() => handleAttachPreviewCandidate(candidate)}
                                  className="hw-btn min-h-[32px] shrink-0 rounded-lg border border-[var(--accent-border)] bg-[var(--accent-soft)] px-2.5 py-1 text-[11px] font-semibold text-[var(--accent-text)]"
                                >
                                  Use Preview
                                </button>
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  )}

                {previewAttachedNotice && selectedTrack?.previewUrl && (
                  <div className="mt-2 flex items-center justify-between gap-2 rounded-xl border border-[var(--accent-border)] bg-[var(--accent-soft)] px-3 py-2 text-xs text-[var(--accent-text)]">
                    <span>{previewAttachedNotice}</span>
                    <button
                      type="button"
                      onClick={(e) => handleToggleResultPreview(e, selectedTrack.previewUrl!)}
                      className="inline-flex min-h-[30px] shrink-0 items-center gap-1 rounded-lg border border-[var(--accent-border)] bg-[var(--surface)] px-2 py-0.5 text-[11px] font-semibold text-[var(--accent-text)]"
                    >
                      {previewingUrl === selectedTrack.previewUrl && isReplayingPreview ? (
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
                  </div>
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
                              ? 'border-[var(--accent-border)] bg-[var(--accent-soft)]'
                              : 'border-[var(--border-subtle)] bg-[var(--surface)] hover:border-[var(--accent-border)]'
                          }`}
                        >
                          {track.artworkUrl ? (
                            <img
                              src={track.artworkUrl}
                              alt=""
                              className="h-10 w-10 shrink-0 rounded-lg object-cover bg-[var(--surface-inset)]"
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
                            </p>
                          </div>

                          {track.previewUrl && (
                            <button
                              type="button"
                              aria-label={isThisPreviewPlaying ? 'Stop preview' : 'Test 30s preview'}
                              onClick={(e) => handleToggleResultPreview(e, track.previewUrl!)}
                              className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border transition-colors ${
                                isThisPreviewPlaying
                                  ? 'btn-accent border-transparent'
                                  : 'border-[var(--border-subtle)] bg-[var(--surface-inset)] text-[var(--accent-text)] hover:border-[var(--accent-border)]'
                              }`}
                            >
                              {isThisPreviewPlaying ? (
                                <Pause className="h-3.5 w-3.5" />
                              ) : (
                                <Volume2 className="h-3.5 w-3.5" />
                              )}
                            </button>
                          )}

                          {isPicked && <Check className="h-4 w-4 shrink-0 text-[var(--accent-text)]" />}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label htmlFor="drop-song-title" className="block text-xs font-semibold text-[var(--text-secondary)]">
                    Song Title
                  </label>
                  <input
                    id="drop-song-title"
                    type="text"
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    placeholder="Song title"
                    className="mt-1.5 min-h-[46px] w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-inset)] px-3.5 py-2.5 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--accent-border)] focus:outline-none"
                  />
                </div>
                <div>
                  <label htmlFor="drop-song-artist" className="block text-xs font-semibold text-[var(--text-secondary)]">
                    Artist
                  </label>
                  <input
                    id="drop-song-artist"
                    type="text"
                    value={artist}
                    onChange={(e) => setArtist(e.target.value)}
                    placeholder="Artist name"
                    className="mt-1.5 min-h-[46px] w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-inset)] px-3.5 py-2.5 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--accent-border)] focus:outline-none"
                  />
                </div>
              </div>
            </div>
          )}

          {/* DJ Voice Intro Recorder */}
          <div className="cassette-window rounded-2xl p-4 sm:p-5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-[var(--accent-text)]">
                {mode === 'own_take' ? 'Record Your Original Take' : 'DJ Voice Intro'}
              </span>
              <span className="font-mono text-xs tabular-nums text-[var(--text-muted)]">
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
                    className="flex h-12 items-end justify-center gap-1.5 rounded-xl bg-[var(--surface-inset)] px-4 py-2.5"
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
                    className="flex min-h-[56px] w-full items-center justify-center gap-2.5 rounded-2xl bg-red-600 px-5 py-3.5 text-sm font-semibold text-white shadow-[0_0_24px_rgba(239,68,68,0.45)] hover:bg-red-500 animate-rec-pulse"
                  >
                    <Square className="h-4 w-4 fill-current" />
                    Stop Recording ({formatCountdown(remainingSec)})
                  </button>
                </div>
              ) : recordedBlob && recordedBlobUrl ? (
                <div className="w-full space-y-3">
                  <div className="flex items-center justify-between gap-2 rounded-xl border border-[var(--accent-border)] bg-[var(--accent-soft)] px-3.5 py-2.5 text-xs text-[var(--accent-text)]">
                    <span className="truncate font-medium">
                      {uploadedFileName
                        ? `${uploadedFileName} (${formatCountdown(recordedDurationSec)})`
                        : `Voice clip ready (${recordedDurationSec}s)`}
                    </span>
                    <span className="shrink-0 font-mono text-[11px] opacity-80">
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
                      className="flex min-h-[46px] items-center justify-center gap-2 rounded-xl border border-[var(--accent-border)] bg-[var(--accent-soft)] px-4 py-2 text-xs font-semibold text-[var(--accent-text)]"
                    >
                      {isReplayingPreview && !previewingUrl ? (
                        <>
                          <Pause className="h-4 w-4" />
                          Stop Replay
                        </>
                      ) : (
                        <>
                          <Play className="h-4 w-4 fill-current" />
                          {mode === 'own_take' ? 'Replay Take' : 'Replay Intro'}
                        </>
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={handleClearRecording}
                      className="flex min-h-[46px] items-center justify-center gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-elevated)] px-4 py-2 text-xs font-semibold text-[var(--text-primary)] hover:border-red-400/50"
                    >
                      <RotateCcw className="h-4 w-4" />
                      {uploadedFileName ? 'Replace Audio' : 'Re-record'}
                    </button>
                  </div>
                </div>
              ) : mode === 'own_take' ? (
                <div className="grid w-full grid-cols-1 gap-2.5 sm:grid-cols-2">
                  <button
                    type="button"
                    onClick={() => void startRecording()}
                    className="flex min-h-[60px] w-full items-center justify-center gap-2.5 rounded-2xl bg-gradient-to-b from-red-500 to-red-600 px-4 py-3 text-sm font-semibold text-white shadow-[0_12px_30px_-8px_rgba(239,68,68,0.55)] hover:from-red-400 hover:to-red-500"
                  >
                    <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-white/20">
                      <Mic className="h-4 w-4" />
                    </span>
                    <span>Tap to Record My Take</span>
                  </button>

                  <input
                    ref={audioFileInputRef}
                    type="file"
                    accept="audio/*"
                    onChange={(e) => void handleAudioFileChange(e)}
                    className="hidden"
                  />
                  <button
                    type="button"
                    onClick={() => audioFileInputRef.current?.click()}
                    className="hw-btn flex min-h-[60px] w-full items-center justify-center gap-2.5 rounded-2xl border border-[var(--accent-border)] bg-[var(--surface-elevated)] px-4 py-3 text-sm font-semibold text-[var(--text-primary)] hover:bg-[var(--accent-soft)] hover:text-[var(--accent-text)]"
                  >
                    <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[var(--accent-soft)] text-[var(--accent-text)]">
                      <Upload className="h-4 w-4" />
                    </span>
                    <span className="text-left leading-tight">
                      <span className="block">Upload Audio File</span>
                      <span className="block font-mono text-[10px] font-normal text-[var(--text-muted)]">
                        Max 10 MB
                      </span>
                    </span>
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => void startRecording()}
                  className="flex min-h-[60px] w-full items-center justify-center gap-3 rounded-2xl bg-gradient-to-b from-red-500 to-red-600 px-5 py-3.5 text-base font-semibold text-white shadow-[0_12px_30px_-8px_rgba(239,68,68,0.55)] hover:from-red-400 hover:to-red-500"
                >
                  <span className="flex h-8 w-8 items-center justify-center rounded-full bg-white/20">
                    <Mic className="h-4 w-4" />
                  </span>
                  <span>Tap to Record DJ Intro</span>
                </button>
              )}

              {micError && (
                <p role="alert" className="mt-3 text-center text-xs text-[var(--accent-text)]">
                  {micError}
                </p>
              )}

              {!isRecording && (
                <button
                  type="button"
                  onClick={() => setUseTextNote((prev) => !prev)}
                  className="mt-3 min-h-[36px] text-xs font-medium text-[var(--text-muted)] underline underline-offset-4 hover:text-[var(--text-primary)]"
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
                  className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-inset)] px-3.5 py-2.5 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--accent-border)] focus:outline-none"
                />
              </div>
            )}
          </div>

          {/* Tag Family */}
          <div>
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-[var(--text-secondary)]">Tag who would love it</span>
              <span className="text-[11px] text-[var(--text-muted)]">Tagged family get 3× queue rotation</span>
            </div>
            <div className="mt-2.5 flex flex-wrap gap-2" role="group" aria-label="Tag family members">
              <button
                type="button"
                aria-pressed={taggedMemberIds.length === 0}
                onClick={() => setTaggedMemberIds([])}
                className={`min-h-[40px] rounded-full border px-3.5 py-1.5 text-xs font-semibold transition-colors ${
                  taggedMemberIds.length === 0
                    ? 'border-[var(--accent-border)] bg-[var(--accent-soft)] text-[var(--accent-text)]'
                    : 'border-[var(--border-subtle)] bg-[var(--surface)] text-[var(--text-secondary)]'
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
                    className={`min-h-[40px] rounded-full border px-3.5 py-1.5 text-xs font-semibold transition-colors ${
                      selected
                        ? 'border-[var(--accent-border)] bg-[var(--accent-soft)] text-[var(--accent-text)]'
                        : 'border-[var(--border-subtle)] bg-[var(--surface)] text-[var(--text-secondary)]'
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
              className="rounded-xl border border-[var(--accent-border)] bg-[var(--accent-soft)] px-3.5 py-2.5 text-xs font-medium text-[var(--accent-text)]"
            >
              {formError}
            </p>
          )}

          <button
            type="submit"
            disabled={isRecording || isSubmitting || atDailyLimit}
            className="hw-btn btn-accent flex min-h-[52px] w-full items-center justify-center gap-2 rounded-2xl px-5 py-3.5 text-sm font-bold disabled:cursor-not-allowed disabled:opacity-45"
          >
            {isSubmitting ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                <span>Uploading to DadRocks.FM…</span>
              </>
            ) : atDailyLimit ? (
              <span>Daily Limit Reached ({dailyDropLimit}/{dailyDropLimit})</span>
            ) : (
              <span>Drop on DadRocks.FM</span>
            )}
          </button>
        </form>
      </div>
    </div>
  );
}