import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { SupabaseClient } from '@supabase/supabase-js';
import {
  Check,
  Loader2,
  Lock,
  Plus,
  Radio,
  RefreshCw,
  Share2,
  Smartphone,
  Sparkles,
  X,
} from 'lucide-react';
import {
  getDefaultMusicAppForMember,
  getMemberById,
  getMusicAppById,
} from './data/roster';
import { createPinSupabaseClient, isSupabaseConfigured } from './lib/supabase';
import {
  createDropInSupabase,
  createVoiceReplyInSupabase,
  deleteDropInSupabase,
  fetchActiveAndVaultedDrops,
  fetchMembersForPin,
  fetchStationRequest,
  setDropVaultStatus,
  toggleReactionReply,
  updateMemberPreferences,
  updateStationRequestInSupabase,
  type CreateDropPayload,
} from './services/radioApi';
import type {
  DropReply,
  FamilyMember,
  FeedTab,
  MemberId,
  MusicAppId,
  PlaybackContext,
  PlaybackMode,
  PlaybackPhase,
  RadioDrop,
  ReactionLabel,
  StationRequest,
} from './types/radio';
import {
  resolveInitialPhaseForDrop,
  resolveOnEndedTransition,
} from './utils/playerState';
import {
  buildTagWeightedQueue,
  filterDropsByTab,
  getUnheardStats,
  parsePinFromHash,
} from './utils/queue';
import { buildFamilySharePayload, shareToFamilyChat } from './utils/share';
import {
  clearMemberId,
  clearPin,
  loadCachedStationRequest,
  loadDismissedIosTip,
  loadHeardMap,
  loadPlaybackMode,
  loadSavedMemberId,
  loadSavedMusicApp,
  loadSavedPin,
  saveDismissedIosTip,
  saveHeardMap,
  saveMemberId,
  saveMusicApp,
  savePin,
  savePlaybackMode,
  saveStationRequest,
} from './utils/storage';
import { mergeHeardDropIds } from './utils/supabaseMappers';
import { SILENT_UNLOCK_WAV_DATA_URI } from './utils/wavGenerator';
import { DropCard } from './components/DropCard';
import { DropTrackModal } from './components/DropTrackModal';
import { HeroPlayerCard } from './components/HeroPlayerCard';
import { OfflineIndicator } from './components/OfflineIndicator';
import { OnboardingSetup } from './components/OnboardingSetup';
import { PinLockScreen } from './components/PinLockScreen';
import { SettingsModal } from './components/SettingsModal';
import { StationHeader } from './components/StationHeader';
import { StationRequestBanner } from './components/StationRequestBanner';

const FEED_TABS: readonly { id: FeedTab; label: string }[] = [
  { id: 'on_air', label: 'On Air' },
  { id: 'picked_for_me', label: 'Picked For Me' },
  { id: 'vault', label: 'The Vault' },
];

export default function App() {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const transitionTimerRef = useRef<number | null>(null);
  const isModalReplayRef = useRef<boolean>(false);
  const activeReplyIdRef = useRef<string | null>(null);

  const [activePin, setActivePin] = useState<string | null>(null);
  const [supabaseClient, setSupabaseClient] = useState<SupabaseClient | null>(null);
  const [members, setMembers] = useState<FamilyMember[]>([]);
  const [isCheckingInitialPin, setIsCheckingInitialPin] = useState<boolean>(() =>
    isSupabaseConfigured()
  );
  const [pinError, setPinError] = useState<string | null>(null);

  const [memberId, setMemberId] = useState<MemberId | null>(() => loadSavedMemberId());
  const [musicAppId, setMusicAppId] = useState<MusicAppId | null>(() => loadSavedMusicApp());

  const [drops, setDrops] = useState<RadioDrop[]>([]);
  const [isLoadingFeed, setIsLoadingFeed] = useState(false);
  const [feedError, setFeedError] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<FeedTab>('on_air');
  const [playbackMode, setPlaybackMode] = useState<PlaybackMode>(() => loadPlaybackMode());
  const [heardByMember, setHeardByMember] = useState<Record<string, string[]>>(() =>
    loadHeardMap()
  );
  const [stationRequest, setStationRequest] = useState<StationRequest | null>(() =>
    loadCachedStationRequest()
  );
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const [isIosTipDismissed, setIsIosTipDismissed] = useState<boolean>(() => loadDismissedIosTip());

  const [isDropModalOpen, setIsDropModalOpen] = useState(false);
  const [composerPromptIndex, setComposerPromptIndex] = useState(0);
  const [isReplayingModalClip, setIsReplayingModalClip] = useState(false);
  const [justPostedDrop, setJustPostedDrop] = useState<RadioDrop | null>(null);
  const [postShareStatus, setPostShareStatus] = useState<string | null>(null);

  const [queue, setQueue] = useState<RadioDrop[]>([]);
  const [queueIndex, setQueueIndex] = useState(0);
  const [playContext, setPlayContext] = useState<PlaybackContext>('queue');
  const [playbackPhase, setPlaybackPhase] = useState<PlaybackPhase>('intro');
  const [isPlaying, setIsPlaying] = useState(false);
  const [elapsedSec, setElapsedSec] = useState(0);
  const [clipDurationSec, setClipDurationSec] = useState(0);
  const [activeReplyId, setActiveReplyId] = useState<string | null>(null);

  const activeDrop = queue[queueIndex] ?? null;

  const isStandalone = useMemo(() => {
    if (typeof window === 'undefined') return false;
    return (
      window.matchMedia?.('(display-mode: standalone)').matches ||
      Boolean((window.navigator as { standalone?: boolean }).standalone)
    );
  }, []);

  const queueRef = useRef(queue);
  const queueIndexRef = useRef(queueIndex);
  const playContextRef = useRef(playContext);
  const playbackPhaseRef = useRef(playbackPhase);
  const playbackModeRef = useRef(playbackMode);
  const isPlayingRef = useRef(isPlaying);
  const membersRef = useRef(members);

  queueRef.current = queue;
  queueIndexRef.current = queueIndex;
  playContextRef.current = playContext;
  playbackPhaseRef.current = playbackPhase;
  playbackModeRef.current = playbackMode;
  isPlayingRef.current = isPlaying;
  membersRef.current = members;
  activeReplyIdRef.current = activeReplyId;

  const currentHeardSet = useMemo(() => {
    if (!memberId) return new Set<string>();
    return new Set(heardByMember[memberId] ?? []);
  }, [heardByMember, memberId]);

  const clearTransitionTimer = useCallback(() => {
    if (transitionTimerRef.current !== null) {
      window.clearTimeout(transitionTimerRef.current);
      transitionTimerRef.current = null;
    }
  }, []);

  const loadStationData = useCallback(async (client: SupabaseClient) => {
    setIsLoadingFeed(true);
    setFeedError(null);
    try {
      const [liveDrops, liveRequest] = await Promise.all([
        fetchActiveAndVaultedDrops(client),
        fetchStationRequest(client).catch(() => null),
      ]);
      setDrops(liveDrops);
      setStationRequest(liveRequest);
      saveStationRequest(liveRequest);
    } catch {
      setFeedError('Could not load station drops right now. Tap Retry to refresh.');
    } finally {
      setIsLoadingFeed(false);
    }
  }, []);

  const hydrateMemberFromRoster = useCallback(
    (selectedId: MemberId, roster: readonly FamilyMember[]) => {
      const matched = getMemberById(roster, selectedId);
      if (!matched) {
        clearMemberId();
        setMemberId(null);
        return;
      }

      const localApp = loadSavedMusicApp();
      const hydratedApp = matched.musicApp ?? localApp ?? null;
      if (hydratedApp) {
        saveMusicApp(hydratedApp);
        setMusicAppId(hydratedApp);
      }

      setHeardByMember((prev) => {
        const merged = mergeHeardDropIds(matched.heardDropIds, prev[selectedId]);
        const nextMap = { ...prev, [selectedId]: merged };
        saveHeardMap(nextMap);
        return nextMap;
      });
    },
    []
  );

  const verifyPinAgainstSupabase = useCallback(
    async (
      pin: string,
      options?: { stripHashOnSuccess?: boolean }
    ): Promise<{ ok: boolean; error?: string }> => {
      if (!isSupabaseConfigured()) {
        return {
          ok: false,
          error: 'Supabase environment variables are not configured yet.',
        };
      }

      try {
        const client = createPinSupabaseClient(pin);
        const roster = await fetchMembersForPin(client);
        if (roster.length === 0) {
          return { ok: false, error: 'Wrong family PIN, try again' };
        }

        savePin(pin);
        setActivePin(pin);
        setSupabaseClient(client);
        setMembers(roster);
        setPinError(null);

        if (options?.stripHashOnSuccess && window.location.hash) {
          window.history.replaceState(null, '', window.location.pathname + window.location.search);
        }

        const savedMember = loadSavedMemberId();
        if (savedMember) {
          hydrateMemberFromRoster(savedMember, roster);
        }

        void loadStationData(client);
        return { ok: true };
      } catch {
        return { ok: false, error: 'Wrong family PIN, try again' };
      }
    },
    [hydrateMemberFromRoster, loadStationData]
  );

  useEffect(() => {
    let cancelled = false;

    const bootstrap = async () => {
      if (!isSupabaseConfigured()) {
        setIsCheckingInitialPin(false);
        return;
      }

      const hashPin = parsePinFromHash(window.location.hash);
      if (hashPin) {
        const result = await verifyPinAgainstSupabase(hashPin, { stripHashOnSuccess: true });
        if (!cancelled) {
          if (!result.ok) {
            setPinError(result.error ?? 'Wrong family PIN, try again');
          }
          setIsCheckingInitialPin(false);
        }
        return;
      }

      const savedPin = loadSavedPin();
      if (savedPin) {
        const result = await verifyPinAgainstSupabase(savedPin);
        if (!cancelled) {
          if (!result.ok) {
            clearPin();
          }
          setIsCheckingInitialPin(false);
        }
        return;
      }

      if (!cancelled) {
        setIsCheckingInitialPin(false);
      }
    };

    void bootstrap();
    return () => {
      cancelled = true;
    };
  }, [verifyPinAgainstSupabase]);

  useEffect(() => {
    const onHashChange = () => {
      const hashPin = parsePinFromHash(window.location.hash);
      if (hashPin) {
        void verifyPinAgainstSupabase(hashPin, { stripHashOnSuccess: true }).then((res) => {
          if (!res.ok) {
            setPinError(res.error ?? 'Wrong family PIN, try again');
          }
        });
      }
    };
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, [verifyPinAgainstSupabase]);

  const markDropHeard = useCallback(
    (dropId: string) => {
      if (!memberId) return;
      let updatedHeardList: string[] | null = null;

      setHeardByMember((prev) => {
        const existing = prev[memberId] ?? [];
        if (existing.includes(dropId)) return prev;
        updatedHeardList = [...existing, dropId];
        const nextMap = {
          ...prev,
          [memberId]: updatedHeardList,
        };
        saveHeardMap(nextMap);
        return nextMap;
      });

      if (updatedHeardList && supabaseClient) {
        const toSync = updatedHeardList;
        setMembers((prev) =>
          prev.map((m) => (m.id === memberId ? { ...m, heardDropIds: toSync } : m))
        );
        void updateMemberPreferences(supabaseClient, memberId, {
          heard_drop_ids: toSync,
        }).catch(() => {});
      }
    },
    [memberId, supabaseClient]
  );

  const updateMediaSessionMetadata = useCallback(
    (drop: RadioDrop, phase: PlaybackPhase) => {
      if (typeof navigator === 'undefined' || !('mediaSession' in navigator)) return;
      const djName = getMemberById(membersRef.current, drop.djMemberId)?.name ?? 'Family';
      const artPath = drop.coverArtUrl || './pwa-512x512.png';
      let absoluteArtUrl = artPath;
      try {
        absoluteArtUrl = new URL(artPath, window.location.href).href;
      } catch {
        // Keep fallback
      }

      try {
        if (typeof MediaMetadata !== 'undefined') {
          navigator.mediaSession.metadata = new MediaMetadata({
            title: phase === 'preview' ? `${drop.title} (30s Preview)` : drop.title,
            artist: drop.artist,
            album: `DJ: ${djName}`,
            artwork: [
              {
                src: absoluteArtUrl,
                sizes: '512x512',
                type: absoluteArtUrl.endsWith('.jpg') ? 'image/jpeg' : 'image/png',
              },
            ],
          });
        }
      } catch {
        // Ignore MediaMetadata edge cases
      }
    },
    []
  );

  const playDropAtPhase = useCallback(
    (drop: RadioDrop, phase: 'intro' | 'preview') => {
      const audio = audioRef.current;
      if (!audio) return;

      clearTransitionTimer();
      isModalReplayRef.current = false;
      activeReplyIdRef.current = null;
      setIsReplayingModalClip(false);
      setActiveReplyId(null);

      const src = phase === 'intro' ? drop.voiceIntroUrl : drop.previewUrl;
      const fallbackDur = phase === 'intro' ? drop.introDurationSec : drop.previewDurationSec;

      playbackPhaseRef.current = phase;
      setPlaybackPhase(phase);
      setElapsedSec(0);
      setClipDurationSec(fallbackDur);
      updateMediaSessionMetadata(drop, phase);

      if (!src) {
        audio.pause();
        audio.removeAttribute('src');
        setIsPlaying(false);
        return;
      }

      audio.src = src;
      audio.currentTime = 0;
      const playPromise = audio.play();
      setIsPlaying(true);
      if (playPromise && typeof playPromise.catch === 'function') {
        playPromise.catch(() => {
          setIsPlaying(false);
        });
      }
    },
    [clearTransitionTimer, updateMediaSessionMetadata]
  );

  const pausePlayback = useCallback(() => {
    clearTransitionTimer();
    const audio = audioRef.current;
    if (audio && !audio.paused) {
      audio.pause();
    }
    setIsPlaying(false);
    isModalReplayRef.current = false;
    setIsReplayingModalClip(false);
    activeReplyIdRef.current = null;
    setActiveReplyId(null);
  }, [clearTransitionTimer]);

  const stopPlayback = useCallback(() => {
    clearTransitionTimer();
    const audio = audioRef.current;
    if (audio) {
      audio.pause();
      audio.currentTime = 0;
    }
    setIsPlaying(false);
    setQueue([]);
    setQueueIndex(0);
    setElapsedSec(0);
    setClipDurationSec(0);
    setPlaybackPhase('intro');
    isModalReplayRef.current = false;
    setIsReplayingModalClip(false);
    activeReplyIdRef.current = null;
    setActiveReplyId(null);
  }, [clearTransitionTimer]);

  const startDropAtIndex = useCallback(
    (targetQueue: RadioDrop[], targetIndex: number, context: PlaybackContext) => {
      const drop = targetQueue[targetIndex];
      if (!drop) {
        pausePlayback();
        return;
      }

      const mode = playbackModeRef.current;
      const initialPhase = resolveInitialPhaseForDrop(drop, mode);

      queueRef.current = targetQueue;
      queueIndexRef.current = targetIndex;
      playContextRef.current = context;

      setQueue(targetQueue);
      setQueueIndex(targetIndex);
      setPlayContext(context);
      markDropHeard(drop.id);

      if (!initialPhase) {
        if (context === 'queue' && targetIndex + 1 < targetQueue.length) {
          startDropAtIndex(targetQueue, targetIndex + 1, context);
          return;
        }
        const audio = audioRef.current;
        if (audio) {
          audio.pause();
        }
        setPlaybackPhase('intro');
        setElapsedSec(0);
        setClipDurationSec(0);
        setIsPlaying(false);
        updateMediaSessionMetadata(drop, 'intro');
        return;
      }

      playDropAtPhase(drop, initialPhase);
    },
    [markDropHeard, pausePlayback, playDropAtPhase, updateMediaSessionMetadata]
  );

  const handleTuneIn = useCallback(() => {
    if (!memberId) return;
    const audio = audioRef.current;

    if (isPlayingRef.current) {
      pausePlayback();
      return;
    }

    const orderedQueue = buildTagWeightedQueue(drops, memberId, currentHeardSet);
    if (orderedQueue.length === 0) return;

    if (audio && !audio.src) {
      audio.src = SILENT_UNLOCK_WAV_DATA_URI;
      void audio.play().catch(() => {});
    }

    startDropAtIndex(orderedQueue, 0, 'queue');
  }, [currentHeardSet, drops, memberId, pausePlayback, startDropAtIndex]);

  const handlePlaySingleDrop = useCallback(
    (drop: RadioDrop) => {
      if (!memberId) return;
      const current = queueRef.current[queueIndexRef.current];
      if (current?.id === drop.id && isPlayingRef.current && !activeReplyIdRef.current) {
        pausePlayback();
        return;
      }

      const audio = audioRef.current;
      if (audio && !audio.src) {
        audio.src = SILENT_UNLOCK_WAV_DATA_URI;
        void audio.play().catch(() => {});
      }

      const orderedRest = buildTagWeightedQueue(
        drops.filter((d) => d.id !== drop.id),
        memberId,
        currentHeardSet
      );
      startDropAtIndex([drop, ...orderedRest], 0, 'single');
    },
    [currentHeardSet, drops, memberId, pausePlayback, startDropAtIndex]
  );

  const handlePlayVoiceReply = useCallback(
    (reply: DropReply) => {
      const audio = audioRef.current;
      if (!audio || !reply.audioUrl) return;

      clearTransitionTimer();
      if (activeReplyIdRef.current === reply.id && !audio.paused) {
        audio.pause();
        activeReplyIdRef.current = null;
        setActiveReplyId(null);
        return;
      }

      setIsPlaying(false);
      isModalReplayRef.current = false;
      setIsReplayingModalClip(false);
      activeReplyIdRef.current = reply.id;
      setActiveReplyId(reply.id);

      audio.src = reply.audioUrl;
      audio.currentTime = 0;
      const p = audio.play();
      if (p && typeof p.catch === 'function') {
        p.catch(() => {
          activeReplyIdRef.current = null;
          setActiveReplyId(null);
        });
      }
    },
    [clearTransitionTimer]
  );

  const handleTogglePlayPause = useCallback(() => {
    const audio = audioRef.current;
    const current = queueRef.current[queueIndexRef.current];

    if (!current) {
      handleTuneIn();
      return;
    }

    if (isPlayingRef.current) {
      pausePlayback();
      return;
    }

    if (audio && audio.src && !activeReplyIdRef.current) {
      const p = audio.play();
      setIsPlaying(true);
      if (p && typeof p.catch === 'function') {
        p.catch(() => setIsPlaying(false));
      }
    } else {
      const initial = resolveInitialPhaseForDrop(current, playbackModeRef.current);
      if (initial) {
        playDropAtPhase(current, initial);
      }
    }
  }, [handleTuneIn, pausePlayback, playDropAtPhase]);

  const handleNextTrack = useCallback(() => {
    clearTransitionTimer();
    if (!memberId) return;

    if (queueRef.current.length === 0) {
      handleTuneIn();
      return;
    }

    const nextIdx = (queueIndexRef.current + 1) % queueRef.current.length;
    startDropAtIndex(queueRef.current, nextIdx, 'queue');
  }, [clearTransitionTimer, handleTuneIn, memberId, startDropAtIndex]);

  const handleAudioEnded = useCallback(() => {
    if (isModalReplayRef.current) {
      isModalReplayRef.current = false;
      setIsReplayingModalClip(false);
      return;
    }

    if (activeReplyIdRef.current) {
      activeReplyIdRef.current = null;
      setActiveReplyId(null);
      return;
    }

    const currentDrop = queueRef.current[queueIndexRef.current];
    if (!currentDrop) {
      setIsPlaying(false);
      return;
    }

    markDropHeard(currentDrop.id);

    const decision = resolveOnEndedTransition({
      drop: currentDrop,
      phase: playbackPhaseRef.current,
      playbackMode: playbackModeRef.current,
      playContext: playContextRef.current,
      queueIndex: queueIndexRef.current,
      queueLength: queueRef.current.length,
    });

    if (decision.action === 'play_preview_after_pause') {
      playbackPhaseRef.current = 'transition';
      setPlaybackPhase('transition');
      clearTransitionTimer();
      transitionTimerRef.current = window.setTimeout(() => {
        transitionTimerRef.current = null;
        const latestDrop = queueRef.current[queueIndexRef.current];
        if (latestDrop && latestDrop.previewUrl) {
          playDropAtPhase(latestDrop, 'preview');
        } else {
          setIsPlaying(false);
        }
      }, decision.delayMs);
      return;
    }

    if (decision.action === 'advance_queue_after_pause') {
      playbackPhaseRef.current = 'transition';
      setPlaybackPhase('transition');
      clearTransitionTimer();
      transitionTimerRef.current = window.setTimeout(() => {
        transitionTimerRef.current = null;
        startDropAtIndex(queueRef.current, decision.nextIndex, 'queue');
      }, decision.delayMs);
      return;
    }

    setIsPlaying(false);
    setElapsedSec(0);
  }, [clearTransitionTimer, markDropHeard, playDropAtPhase, startDropAtIndex]);

  useEffect(() => {
    if (typeof navigator === 'undefined' || !('mediaSession' in navigator)) return;

    try {
      navigator.mediaSession.playbackState = isPlaying ? 'playing' : 'paused';
      navigator.mediaSession.setActionHandler('play', () => {
        handleTogglePlayPause();
      });
      navigator.mediaSession.setActionHandler('pause', () => {
        pausePlayback();
      });
      navigator.mediaSession.setActionHandler('nexttrack', () => {
        handleNextTrack();
      });
    } catch {
      // Ignore browser restrictions
    }
  }, [isPlaying, handleTogglePlayPause, pausePlayback, handleNextTrack]);

  useEffect(() => {
    return () => {
      clearTransitionTimer();
    };
  }, [clearTransitionTimer]);

  const handleReplayModalRecording = useCallback(
    (audioUrl: string) => {
      clearTransitionTimer();
      const audio = audioRef.current;
      if (!audio) return;
      setIsPlaying(false);
      activeReplyIdRef.current = null;
      setActiveReplyId(null);
      isModalReplayRef.current = true;
      setIsReplayingModalClip(true);
      audio.src = audioUrl;
      audio.currentTime = 0;
      const p = audio.play();
      if (p && typeof p.catch === 'function') {
        p.catch(() => {
          isModalReplayRef.current = false;
          setIsReplayingModalClip(false);
        });
      }
    },
    [clearTransitionTimer]
  );

  const handleStopModalReplay = useCallback(() => {
    if (!isModalReplayRef.current) return;
    const audio = audioRef.current;
    if (audio && !audio.paused) {
      audio.pause();
    }
    isModalReplayRef.current = false;
    setIsReplayingModalClip(false);
  }, []);

  const handleCompleteOnboarding = (chosenMember: MemberId, chosenApp: MusicAppId) => {
    saveMemberId(chosenMember);
    saveMusicApp(chosenApp);
    setMemberId(chosenMember);
    setMusicAppId(chosenApp);

    const matched = getMemberById(members, chosenMember);
    const mergedHeard = mergeHeardDropIds(matched?.heardDropIds, heardByMember[chosenMember]);
    setHeardByMember((prev) => {
      const next = { ...prev, [chosenMember]: mergedHeard };
      saveHeardMap(next);
      return next;
    });
    setMembers((prev) =>
      prev.map((m) =>
        m.id === chosenMember
          ? { ...m, musicApp: chosenApp, heardDropIds: mergedHeard }
          : m
      )
    );

    if (supabaseClient) {
      void updateMemberPreferences(supabaseClient, chosenMember, {
        music_app: chosenApp,
        heard_drop_ids: mergedHeard,
      }).catch(() => {});
    }
  };

  const handleSelectMemberInSettings = (nextMember: MemberId) => {
    saveMemberId(nextMember);
    setMemberId(nextMember);
    stopPlayback();

    const matched = getMemberById(members, nextMember);
    if (matched) {
      const nextApp = matched.musicApp ?? getDefaultMusicAppForMember(nextMember);
      saveMusicApp(nextApp);
      setMusicAppId(nextApp);
      const mergedHeard = mergeHeardDropIds(matched.heardDropIds, heardByMember[nextMember]);
      setHeardByMember((prev) => {
        const next = { ...prev, [nextMember]: mergedHeard };
        saveHeardMap(next);
        return next;
      });
    }
  };

  const handleSelectMusicAppInSettings = (nextApp: MusicAppId) => {
    saveMusicApp(nextApp);
    setMusicAppId(nextApp);
    if (memberId) {
      setMembers((prev) =>
        prev.map((m) => (m.id === memberId ? { ...m, musicApp: nextApp } : m))
      );
      if (supabaseClient) {
        void updateMemberPreferences(supabaseClient, memberId, {
          music_app: nextApp,
        }).catch(() => {});
      }
    }
  };

  const handleExportArchive = () => {
    const payload = {
      station: 'DadRocks.FM',
      exportedAt: new Date().toISOString(),
      members,
      drops,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `dadrocks-fm-archive-${new Date().toISOString().slice(0, 10)}.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const handleLockStation = () => {
    stopPlayback();
    setIsSettingsOpen(false);
    clearPin();
    setActivePin(null);
    setSupabaseClient(null);
    setMembers([]);
    setDrops([]);
  };

  const handleChangePlaybackMode = (mode: PlaybackMode) => {
    setPlaybackMode(mode);
    playbackModeRef.current = mode;
    savePlaybackMode(mode);
    if (mode === 'intros_only' && playbackPhaseRef.current === 'preview') {
      pausePlayback();
      setPlaybackPhase('intro');
      setElapsedSec(0);
    }
  };

  const handleSaveStationRequest = (nextText: string | null) => {
    const optimistic: StationRequest | null = nextText
      ? { text: nextText, updatedAt: new Date().toISOString() }
      : null;
    setStationRequest(optimistic);
    saveStationRequest(optimistic);

    if (supabaseClient && memberId === 'dad') {
      void updateStationRequestInSupabase(supabaseClient, nextText)
        .then((saved) => {
          setStationRequest(saved);
          saveStationRequest(saved);
        })
        .catch(() => {});
    }
  };

  const handleOpenDropModal = () => {
    pausePlayback();
    setComposerPromptIndex((prev) => prev + 1);
    setIsDropModalOpen(true);
  };

  const handleSubmitNewDrop = async (payload: CreateDropPayload): Promise<RadioDrop> => {
    if (!supabaseClient) {
      throw new Error('Station connection is not ready.');
    }
    const created = await createDropInSupabase(supabaseClient, payload);
    setDrops((prev) => [created, ...prev]);
    setActiveTab('on_air');
    setJustPostedDrop(created);
    setPostShareStatus(null);
    return created;
  };

  const handleToggleVault = async (drop: RadioDrop) => {
    if (!supabaseClient) return;
    if (drop.inVault && memberId !== 'dad') return;
    const updated = await setDropVaultStatus(supabaseClient, drop.id, !drop.inVault);
    setDrops((prev) => prev.map((d) => (d.id === updated.id ? updated : d)));
  };

  const handleDeleteDrop = async (drop: RadioDrop) => {
    if (!supabaseClient || drop.djMemberId !== memberId) return;
    await deleteDropInSupabase(supabaseClient, drop);
    setDrops((prev) => prev.filter((d) => d.id !== drop.id));
    if (activeDrop?.id === drop.id) {
      stopPlayback();
    }
    if (justPostedDrop?.id === drop.id) {
      setJustPostedDrop(null);
    }
  };

  const handleToggleReaction = async (drop: RadioDrop, reaction: ReactionLabel) => {
    if (!supabaseClient || !memberId) return;
    const result = await toggleReactionReply(supabaseClient, drop, memberId, reaction);
    setDrops((prev) =>
      prev.map((item) => {
        if (item.id !== drop.id) return item;
        if (result.action === 'removed') {
          return {
            ...item,
            replies: item.replies.filter((r) => r.id !== result.replyId),
          };
        }
        return {
          ...item,
          replies: [...item.replies, result.reply],
        };
      })
    );
  };

  const handleSubmitVoiceReply = async (
    drop: RadioDrop,
    blob: Blob,
    mimeType: string,
    durationSec: number
  ) => {
    if (!supabaseClient || !memberId) return;
    const createdReply = await createVoiceReplyInSupabase(supabaseClient, {
      dropId: drop.id,
      memberId,
      blob,
      mimeType,
      durationSec,
    });
    setDrops((prev) =>
      prev.map((item) =>
        item.id === drop.id
          ? { ...item, replies: [...item.replies, createdReply] }
          : item
      )
    );
  };

  const handleShareDrop = async (
    drop: RadioDrop
  ): Promise<'native' | 'clipboard' | 'cancelled'> => {
    const djName = getMemberById(members, drop.djMemberId)?.name ?? 'Family';
    const payload = buildFamilySharePayload({
      drop,
      djName,
      pin: activePin ?? '',
      origin: window.location.origin,
      pathname: window.location.pathname,
    });
    const res = await shareToFamilyChat(payload);
    return res.method;
  };

  const persistentAudioElement = (
    <audio
      ref={audioRef}
      playsInline
      preload="auto"
      className="hidden"
      onTimeUpdate={() => {
        if (isModalReplayRef.current || activeReplyIdRef.current) return;
        const audio = audioRef.current;
        if (audio) {
          setElapsedSec(audio.currentTime);
        }
      }}
      onLoadedMetadata={() => {
        if (isModalReplayRef.current || activeReplyIdRef.current) return;
        const audio = audioRef.current;
        if (audio && Number.isFinite(audio.duration) && audio.duration > 0) {
          setClipDurationSec(audio.duration);
        }
      }}
      onPlay={() => {
        if (!isModalReplayRef.current && !activeReplyIdRef.current) {
          setIsPlaying(true);
        }
      }}
      onPause={() => {
        if (isModalReplayRef.current || activeReplyIdRef.current) return;
        if (playbackPhaseRef.current !== 'transition') {
          setIsPlaying(false);
        }
      }}
      onEnded={handleAudioEnded}
      onError={() => {
        if (isModalReplayRef.current) {
          isModalReplayRef.current = false;
          setIsReplayingModalClip(false);
          return;
        }
        if (activeReplyIdRef.current) {
          activeReplyIdRef.current = null;
          setActiveReplyId(null);
          return;
        }
        handleAudioEnded();
      }}
    />
  );

  const isUnlocked = Boolean(activePin && supabaseClient && members.length > 0);
  if (!isUnlocked) {
    return (
      <>
        {persistentAudioElement}
        <PinLockScreen
          initialError={pinError}
          isCheckingInitialPin={isCheckingInitialPin}
          onVerifyPin={(pin) => verifyPinAgainstSupabase(pin)}
        />
        <OfflineIndicator />
      </>
    );
  }

  const currentMember = getMemberById(members, memberId);
  const currentMusicApp = getMusicAppById(musicAppId);

  if (!currentMember || !musicAppId || !currentMusicApp) {
    return (
      <>
        {persistentAudioElement}
        <OnboardingSetup
          members={members}
          initialMemberId={currentMember?.id ?? null}
          onComplete={handleCompleteOnboarding}
        />
        <OfflineIndicator />
      </>
    );
  }

  const { unheardTotal, unheardPickedForYou } = getUnheardStats(
    drops,
    currentMember.id,
    currentHeardSet
  );
  const visibleDrops = filterDropsByTab(drops, activeTab, currentMember.id);
  const vaultedCount = drops.filter((d) => d.inVault).length;
  const showIosHomeTip = currentHeardSet.size >= 1 && !isIosTipDismissed && !isStandalone;

  const tabCounts: Record<FeedTab, number> = {
    on_air: filterDropsByTab(drops, 'on_air', currentMember.id).length,
    picked_for_me: filterDropsByTab(drops, 'picked_for_me', currentMember.id).length,
    vault: vaultedCount,
  };

  return (
    <div className="min-h-dvh pb-28">
      {persistentAudioElement}

      <StationHeader
        currentMember={currentMember}
        currentApp={currentMusicApp}
        onOpenSettings={() => setIsSettingsOpen(true)}
      />

      <main className="mx-auto max-w-5xl space-y-5 px-4 pt-5 sm:space-y-6 sm:px-6 sm:pt-7">
        {/* Post-Publish "Share to Family Chat" Callout */}
        {justPostedDrop && (
          <section
            aria-label="Share your new drop"
            className="flex flex-col gap-3 rounded-2xl border border-amber-400/45 bg-amber-500/15 px-4 py-3.5 sm:flex-row sm:items-center sm:justify-between"
          >
            <div className="min-w-0">
              <p className="text-sm font-semibold text-amber-100">
                &ldquo;{justPostedDrop.title}&rdquo; is now On Air!
              </p>
              <p className="mt-0.5 text-xs text-amber-200/80">
                Send a quick invite link so the family can tune right in.
              </p>
            </div>
            <div className="flex shrink-0 items-center gap-2">
              <button
                type="button"
                onClick={async () => {
                  const method = await handleShareDrop(justPostedDrop);
                  if (method === 'clipboard') {
                    setPostShareStatus('Copied family chat invite!');
                  } else if (method === 'native') {
                    setPostShareStatus('Shared to Family Chat!');
                  }
                }}
                className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-amber-500 px-4 py-2 text-xs font-bold text-[#111113] transition-colors hover:bg-amber-400"
              >
                {postShareStatus ? (
                  <>
                    <Check className="h-4 w-4" />
                    <span>{postShareStatus}</span>
                  </>
                ) : (
                  <>
                    <Share2 className="h-4 w-4" />
                    <span>Share to Family Chat</span>
                  </>
                )}
              </button>
              <button
                type="button"
                onClick={() => setJustPostedDrop(null)}
                aria-label="Dismiss share banner"
                className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl text-amber-200/80 hover:bg-white/10 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          </section>
        )}

        {/* Dad's Live Station Request Banner */}
        <StationRequestBanner
          request={stationRequest}
          isDad={currentMember.id === 'dad'}
          onSaveRequest={handleSaveStationRequest}
        />

        {/* Hero Player Card */}
        <HeroPlayerCard
          members={members}
          currentMemberId={currentMember.id}
          musicApp={currentMusicApp}
          unheardTotal={unheardTotal}
          unheardPickedForYou={unheardPickedForYou}
          playbackMode={playbackMode}
          onChangePlaybackMode={handleChangePlaybackMode}
          activeDrop={activeDrop}
          isPlaying={isPlaying}
          playbackPhase={playbackPhase}
          elapsedSec={elapsedSec}
          totalDurationSec={clipDurationSec}
          queuePosition={queueIndex}
          queueLength={queue.length}
          onTuneIn={handleTuneIn}
          onTogglePlayPause={handleTogglePlayPause}
          onNextTrack={handleNextTrack}
          onStop={stopPlayback}
          onOpenExternalSong={pausePlayback}
        />

        {/* Subtle 1-Line iPhone Home Screen Tip (only after >= 1 listen) */}
        {showIosHomeTip && (
          <div className="flex items-center justify-between gap-3 rounded-xl border border-[#F5F3EE]/10 bg-[#17171B] px-3.5 py-2.5 text-xs text-[#C5BEB2]">
            <div className="flex items-center gap-2 min-w-0">
              <Smartphone className="h-4 w-4 shrink-0 text-amber-400" />
              <span className="truncate">
                iPhone tip: Tap <strong>Share → Add to Home Screen</strong> for 1-tap access.
              </span>
            </div>
            <button
              type="button"
              aria-label="Dismiss Home Screen tip"
              onClick={() => {
                saveDismissedIosTip();
                setIsIosTipDismissed(true);
              }}
              className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-[#9E988E] hover:bg-white/5 hover:text-[#F5F3EE]"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        )}

        {/* 3 Clean Feed Tabs */}
        <section aria-label="Radio drop feed" className="pt-1">
          <div
            role="tablist"
            aria-label="Station feeds"
            className="grid grid-cols-3 gap-1.5 rounded-2xl border border-[#F5F3EE]/8 bg-[#16161A] p-1.5"
          >
            {FEED_TABS.map((tab) => {
              const selected = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={selected}
                  onClick={() => setActiveTab(tab.id)}
                  className={`flex min-h-[46px] items-center justify-center gap-1 rounded-xl px-1.5 py-2 text-[11px] font-semibold transition-all sm:gap-1.5 sm:px-2.5 sm:text-sm ${
                    selected
                      ? 'bg-amber-500 text-[#111113] shadow-sm'
                      : 'text-[#A39E93] hover:bg-white/[0.04] hover:text-[#F5F3EE]'
                  }`}
                >
                  <span className="whitespace-nowrap">{tab.label}</span>
                  <span
                    className={`font-mono text-[10px] tabular-nums sm:text-[11px] ${
                      selected ? 'text-[#111113]/75' : 'text-[#757067]'
                    }`}
                  >
                    {tabCounts[tab.id]}
                  </span>
                </button>
              );
            })}
          </div>

          {isLoadingFeed ? (
            <div
              role="status"
              className="cassette-card mt-5 flex flex-col items-center justify-center rounded-2xl px-6 py-12 text-center"
            >
              <Loader2 className="h-6 w-6 animate-spin text-amber-400" />
              <p className="mt-3 text-sm text-[#A39E93]">Tuning into DadRocks.FM…</p>
            </div>
          ) : feedError ? (
            <div
              role="alert"
              className="cassette-card mt-5 flex flex-col items-center justify-center rounded-2xl px-6 py-10 text-center"
            >
              <p className="text-sm text-amber-200">{feedError}</p>
              <button
                type="button"
                onClick={() => supabaseClient && void loadStationData(supabaseClient)}
                className="mt-4 inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-amber-500/35 bg-amber-500/15 px-4 py-2 text-xs font-semibold text-amber-200 hover:bg-amber-500/25"
              >
                <RefreshCw className="h-4 w-4" />
                Retry Connection
              </button>
            </div>
          ) : visibleDrops.length > 0 ? (
            <div
              role="tabpanel"
              className="mt-5 grid grid-cols-1 items-start gap-4 md:grid-cols-2 md:gap-5"
            >
              {visibleDrops.map((drop) => (
                <DropCard
                  key={drop.id}
                  drop={drop}
                  members={members}
                  currentMember={currentMember}
                  musicApp={currentMusicApp}
                  vaultedCount={vaultedCount}
                  isPlayingThisDrop={isPlaying && activeDrop?.id === drop.id}
                  activeReplyId={activeReplyId}
                  isHeard={currentHeardSet.has(drop.id)}
                  onPlayDrop={handlePlaySingleDrop}
                  onOpenExternalSong={pausePlayback}
                  onToggleVault={handleToggleVault}
                  onDeleteDrop={handleDeleteDrop}
                  onToggleReaction={handleToggleReaction}
                  onSubmitVoiceReply={handleSubmitVoiceReply}
                  onPlayVoiceReply={handlePlayVoiceReply}
                  onShareDrop={handleShareDrop}
                />
              ))}
            </div>
          ) : (
            <div
              role="tabpanel"
              className="cassette-card mt-5 flex flex-col items-center justify-center rounded-2xl px-6 py-12 text-center"
            >
              <div className="flex h-12 w-12 items-center justify-center rounded-full border border-amber-500/25 bg-amber-500/10 text-amber-400">
                {activeTab === 'vault' ? (
                  <Lock className="h-5 w-5" />
                ) : activeTab === 'picked_for_me' ? (
                  <Sparkles className="h-5 w-5" />
                ) : (
                  <Radio className="h-5 w-5" />
                )}
              </div>
              <h2 className="mt-3 font-display text-xl font-semibold text-[#F5F3EE]">
                {activeTab === 'picked_for_me'
                  ? `No drops tagged for ${currentMember.name} yet`
                  : activeTab === 'vault'
                    ? 'The Vault is empty'
                    : 'The airwaves are quiet'}
              </h2>
              <p className="mt-1.5 max-w-sm text-sm text-[#9E988E]">
                {activeTab === 'picked_for_me'
                  ? 'When someone tags you on a drop, it will show up here and play first in your queue.'
                  : activeTab === 'vault'
                    ? 'Lock favorite family drops in The Vault to preserve them forever (up to 25 tracks).'
                    : 'Tap "+ Drop a Track" below to record the first DJ intro or porch take on DadRocks.FM.'}
              </p>
              {activeTab === 'on_air' ? (
                <button
                  type="button"
                  onClick={handleOpenDropModal}
                  className="mt-5 inline-flex min-h-[46px] items-center gap-2 rounded-xl bg-amber-500 px-5 py-2.5 text-xs font-bold text-[#111113] transition-colors hover:bg-amber-400"
                >
                  <Plus className="h-4 w-4 stroke-[2.5]" />
                  Drop the First Track
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => setActiveTab('on_air')}
                  className="mt-5 min-h-[44px] rounded-xl border border-amber-500/35 bg-amber-500/15 px-4 py-2 text-xs font-semibold text-amber-200 hover:bg-amber-500/25"
                >
                  Browse On Air Drops
                </button>
              )}
            </div>
          )}
        </section>
      </main>

      {/* Floating Amber "+ Drop a Track" Button */}
      <div className="pointer-events-none fixed inset-x-0 bottom-5 z-40 flex justify-center px-4 sm:justify-end sm:px-6">
        <button
          type="button"
          onClick={handleOpenDropModal}
          className="pointer-events-auto flex min-h-[52px] items-center gap-2 whitespace-nowrap rounded-full bg-amber-500 px-6 py-3 text-sm font-bold text-[#111113] shadow-[0_14px_34px_-6px_rgba(245,158,11,0.65)] ring-1 ring-amber-300/60 transition-transform duration-150 hover:bg-amber-400 active:scale-[0.97] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-300"
        >
          <Plus className="h-5 w-5 stroke-[2.5]" />
          <span>Drop a Track</span>
        </button>
      </div>

      <DropTrackModal
        isOpen={isDropModalOpen}
        supabaseClient={supabaseClient}
        members={members}
        currentMember={currentMember}
        stationRequest={stationRequest}
        promptIndex={composerPromptIndex}
        onCyclePrompt={() => setComposerPromptIndex((prev) => prev + 1)}
        isReplayingPreview={isReplayingModalClip}
        onReplayRecording={handleReplayModalRecording}
        onStopReplayRecording={handleStopModalReplay}
        onSubmitDrop={handleSubmitNewDrop}
        onClose={() => setIsDropModalOpen(false)}
      />

      <SettingsModal
        isOpen={isSettingsOpen}
        members={members}
        currentMemberId={currentMember.id}
        currentMusicApp={currentMusicApp.id}
        onSelectMember={handleSelectMemberInSettings}
        onSelectMusicApp={handleSelectMusicAppInSettings}
        onExportArchive={handleExportArchive}
        onLockStation={handleLockStation}
        onClose={() => setIsSettingsOpen(false)}
      />

      <OfflineIndicator />
    </div>
  );
}