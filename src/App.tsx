import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { SupabaseClient } from '@supabase/supabase-js';
import {
  BellRing,
  Check,
  Loader2,
  Lock,
  Mic,
  Radio,
  RefreshCw,
  Share2,
  Sparkles,
  X,
} from 'lucide-react';
import {
  getDefaultMusicAppForMember,
  getMemberById,
  getMusicAppById,
} from './data/roster';
import { usePWAInstall } from './hooks/usePWAInstall';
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
  triggerDropPushNotification,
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
  NotifyMode,
  PlaybackContext,
  PlaybackMode,
  PlaybackPhase,
  RadioDrop,
  ReactionLabel,
  StationRequest,
} from './types/radio';
import { playDeckClick, playTunerSweep } from './utils/analogSfx';
import {
  resolveInitialPhaseForDrop,
  resolveOnEndedTransition,
} from './utils/playerState';
import {
  getActivePushSubscription,
  getNotificationPermissionState,
  isPushConfigured,
  isPushSupported,
  subscribeDeviceToPush,
  syncExistingPushSubscription,
} from './utils/push';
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
  loadDeckSfxEnabled,
  loadHeardMap,
  loadPlaybackMode,
  loadSavedMemberId,
  loadSavedMusicApp,
  loadSavedPin,
  saveDeckSfxEnabled,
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
import { PWAInstallGate } from './components/PWAInstallGate';
import { SettingsModal } from './components/SettingsModal';
import { StationHeader } from './components/StationHeader';
import { StationRequestBanner } from './components/StationRequestBanner';

const FEED_TABS: readonly { id: FeedTab; label: string }[] = [
  { id: 'on_air', label: 'ON AIR' },
  { id: 'picked_for_me', label: 'FOR YOU' },
  { id: 'vault', label: 'THE VAULT' },
];

export default function App() {
  const { isInstallable, isInstalled, isIOS, isMobile, isInAppBrowser, install } = usePWAInstall();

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
  const [deckSfxEnabled, setDeckSfxEnabled] = useState<boolean>(() => loadDeckSfxEnabled());

  const [isPushSubscribed, setIsPushSubscribed] = useState(false);
  const [pushPermission, setPushPermission] = useState<NotificationPermission | 'unsupported'>(() =>
    getNotificationPermissionState()
  );
  const [pushBusy, setPushBusy] = useState(false);
  const [pushNotice, setPushNotice] = useState<string | null>(null);
  const [dismissedAlertBanner, setDismissedAlertBanner] = useState(false);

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
    setPushPermission(getNotificationPermissionState());
    if (!supabaseClient || !memberId) return;

    void getActivePushSubscription().then((sub) => {
      setIsPushSubscribed(Boolean(sub));
      if (sub) {
        void syncExistingPushSubscription(supabaseClient, memberId);
      }
    });
  }, [supabaseClient, memberId]);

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
          if (!result.ok) setPinError(result.error ?? 'Wrong family PIN, try again');
          setIsCheckingInitialPin(false);
        }
        return;
      }

      const savedPin = loadSavedPin();
      if (savedPin) {
        const result = await verifyPinAgainstSupabase(savedPin);
        if (!cancelled) {
          if (!result.ok) clearPin();
          setIsCheckingInitialPin(false);
        }
        return;
      }

      if (!cancelled) setIsCheckingInitialPin(false);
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
          if (!res.ok) setPinError(res.error ?? 'Wrong family PIN, try again');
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
        const nextMap = { ...prev, [memberId]: updatedHeardList };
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
        // Fallback
      }

      try {
        if (typeof MediaMetadata !== 'undefined') {
          navigator.mediaSession.metadata = new MediaMetadata({
            title: phase === 'preview' ? `${drop.title} (30s Preview)` : drop.title,
            artist: drop.artist,
            album: `DadRocks.FM · DJ ${djName}`,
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
        // Ignore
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
        playPromise.catch(() => setIsPlaying(false));
      }
    },
    [clearTransitionTimer, updateMediaSessionMetadata]
  );

  const pausePlayback = useCallback(() => {
    clearTransitionTimer();
    const audio = audioRef.current;
    if (audio && !audio.paused) audio.pause();
    setIsPlaying(false);
    isModalReplayRef.current = false;
    setIsReplayingModalClip(false);
    activeReplyIdRef.current = null;
    setActiveReplyId(null);
  }, [clearTransitionTimer]);

  const stopPlayback = useCallback(() => {
    playDeckClick();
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
        if (audio) audio.pause();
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
      playDeckClick();
      pausePlayback();
      return;
    }

    playTunerSweep();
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
      playDeckClick();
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
    playDeckClick();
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
      if (initial) playDropAtPhase(current, initial);
    }
  }, [handleTuneIn, pausePlayback, playDropAtPhase]);

  const handleNextTrack = useCallback(() => {
    playDeckClick();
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
      navigator.mediaSession.setActionHandler('play', () => handleTogglePlayPause());
      navigator.mediaSession.setActionHandler('pause', () => pausePlayback());
      navigator.mediaSession.setActionHandler('nexttrack', () => handleNextTrack());
    } catch {
      // Ignore
    }
  }, [isPlaying, handleTogglePlayPause, pausePlayback, handleNextTrack]);

  useEffect(() => {
    return () => clearTransitionTimer();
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
    if (audio && !audio.paused) audio.pause();
    isModalReplayRef.current = false;
    setIsReplayingModalClip(false);
  }, []);

  const handleEnablePush = async (targetMemberId?: MemberId) => {
    const activeId = targetMemberId ?? memberId;
    if (!supabaseClient || !activeId) return;
    setPushBusy(true);
    setPushNotice(null);
    try {
      const res = await subscribeDeviceToPush(supabaseClient, activeId);
      setPushPermission(getNotificationPermissionState());
      if (res.ok) {
        setIsPushSubscribed(true);
        setPushNotice('Drop alerts are ON for this device!');
      } else {
        setPushNotice(res.error ?? 'Could not turn on alerts.');
      }
    } finally {
      setPushBusy(false);
    }
  };

  const handleSendTestPush = async () => {
    if (!supabaseClient || !memberId) return;
    const me = getMemberById(members, memberId);
    setPushBusy(true);
    setPushNotice(null);
    try {
      const res = await triggerDropPushNotification(supabaseClient, {
        memberId,
        djName: me?.name ?? 'Family',
        trackTitle: 'Signal Check',
        artistName: 'DadRocks.FM',
        taggedMemberIds: [memberId],
        isOriginal: false,
        testSelf: true,
      });
      setPushNotice(
        res.sent > 0
          ? 'Test notification sent! Check your banner.'
          : 'No active device found — try toggling alerts off and on.'
      );
    } finally {
      setPushBusy(false);
    }
  };

  const handleChangeNotifyMode = (mode: NotifyMode) => {
    if (!memberId) return;
    setPushNotice(null);
    setMembers((prev) =>
      prev.map((m) => (m.id === memberId ? { ...m, notifyMode: mode } : m))
    );
    if (supabaseClient) {
      void updateMemberPreferences(supabaseClient, memberId, { notify_mode: mode }).catch(() => {});
    }
  };

  const handleCompleteOnboarding = async (
    chosenMember: MemberId,
    chosenApp: MusicAppId,
    chosenNotifyMode?: NotifyMode,
    enablePushNow?: boolean
  ) => {
    saveMemberId(chosenMember);
    saveMusicApp(chosenApp);
    setMemberId(chosenMember);
    setMusicAppId(chosenApp);

    const matched = getMemberById(members, chosenMember);
    const mergedHeard = mergeHeardDropIds(matched?.heardDropIds, heardByMember[chosenMember]);
    const finalNotify = chosenNotifyMode ?? matched?.notifyMode ?? 'all';

    setHeardByMember((prev) => {
      const next = { ...prev, [chosenMember]: mergedHeard };
      saveHeardMap(next);
      return next;
    });
    setMembers((prev) =>
      prev.map((m) =>
        m.id === chosenMember
          ? { ...m, musicApp: chosenApp, notifyMode: finalNotify, heardDropIds: mergedHeard }
          : m
      )
    );

    if (supabaseClient) {
      void updateMemberPreferences(supabaseClient, chosenMember, {
        music_app: chosenApp,
        notify_mode: finalNotify,
        heard_drop_ids: mergedHeard,
      }).catch(() => {});

      if (enablePushNow) {
        await handleEnablePush(chosenMember);
      }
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
    if (supabaseClient) {
      void syncExistingPushSubscription(supabaseClient, nextMember);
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
        void updateMemberPreferences(supabaseClient, memberId, { music_app: nextApp }).catch(
          () => {}
        );
      }
    }
  };

  const handleToggleDeckSfx = () => {
    setDeckSfxEnabled((prev) => {
      const next = !prev;
      saveDeckSfxEnabled(next);
      if (next) playDeckClick();
      return next;
    });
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
    playDeckClick();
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
    playDeckClick();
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

    const djName = getMemberById(members, payload.memberId)?.name ?? 'Family';
    void triggerDropPushNotification(supabaseClient, {
      memberId: payload.memberId,
      djName,
      trackTitle: payload.title,
      artistName: payload.artist,
      taggedMemberIds: payload.taggedMemberIds,
      isOriginal: payload.isOriginal,
    });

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
    if (activeDrop?.id === drop.id) stopPlayback();
    if (justPostedDrop?.id === drop.id) setJustPostedDrop(null);
  };

  const handleToggleReaction = async (drop: RadioDrop, reaction: ReactionLabel) => {
    if (!supabaseClient || !memberId) return;
    const result = await toggleReactionReply(supabaseClient, drop, memberId, reaction);
    setDrops((prev) =>
      prev.map((item) => {
        if (item.id !== drop.id) return item;
        if (result.action === 'removed') {
          return { ...item, replies: item.replies.filter((r) => r.id !== result.replyId) };
        }
        return { ...item, replies: [...item.replies, result.reply] };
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
        item.id === drop.id ? { ...item, replies: [...item.replies, createdReply] } : item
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
        if (audio) setElapsedSec(audio.currentTime);
      }}
      onLoadedMetadata={() => {
        if (isModalReplayRef.current || activeReplyIdRef.current) return;
        const audio = audioRef.current;
        if (audio && Number.isFinite(audio.duration) && audio.duration > 0) {
          setClipDurationSec(audio.duration);
        }
      }}
      onPlay={() => {
        if (!isModalReplayRef.current && !activeReplyIdRef.current) setIsPlaying(true);
      }}
      onPause={() => {
        if (isModalReplayRef.current || activeReplyIdRef.current) return;
        if (playbackPhaseRef.current !== 'transition') setIsPlaying(false);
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

  // Gate 0: Mandatory Mobile PWA Install Gate
  if (isMobile && !isInstalled) {
    return (
      <>
        {persistentAudioElement}
        <PWAInstallGate
          isIOS={isIOS}
          isInstallable={isInstallable}
          isInAppBrowser={isInAppBrowser}
          onInstall={install}
        />
      </>
    );
  }

  // Gate 1: PIN Keypad Lock Screen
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

  // Gate 2: Family Roster, Music App & Quick Alert Setup
  const currentMember = getMemberById(members, memberId);
  const currentMusicApp = getMusicAppById(musicAppId);

  if (!currentMember || !musicAppId || !currentMusicApp) {
    const canPromptPush = isPushSupported() && isPushConfigured() && pushPermission === 'default';
    return (
      <>
        {persistentAudioElement}
        <OnboardingSetup
          members={members}
          initialMemberId={currentMember?.id ?? null}
          canPromptPush={canPromptPush}
          onComplete={handleCompleteOnboarding}
        />
        <OfflineIndicator />
      </>
    );
  }

  // Gate 3: Main Stereo Receiver & Mixtape Crate
  const currentNotifyMode: NotifyMode = currentMember.notifyMode ?? 'all';
  const { unheardTotal, unheardPickedForYou } = getUnheardStats(
    drops,
    currentMember.id,
    currentHeardSet
  );
  const visibleDrops = filterDropsByTab(drops, activeTab, currentMember.id);
  const vaultedCount = drops.filter((d) => d.inVault).length;
  const showEnableAlertsBanner =
    !dismissedAlertBanner &&
    isPushSupported() &&
    isPushConfigured() &&
    !isPushSubscribed &&
    currentNotifyMode !== 'none' &&
    pushPermission !== 'denied';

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
        isPlaying={isPlaying}
        isPushSubscribed={isPushSubscribed}
        notifyMode={currentNotifyMode}
        onOpenSettings={() => {
          setPushNotice(null);
          setIsSettingsOpen(true);
        }}
      />

      <main className="mx-auto max-w-5xl space-y-5 px-4 pt-5 sm:space-y-6 sm:px-6 sm:pt-6">
        {/* Compact Hardware Alert Strip (with inline error feedback so it never silently hangs) */}
        {showEnableAlertsBanner && (
          <div className="rounded-[4px] border border-teal-400/30 bg-[#0B1F22] px-4 py-2.5 text-teal-50 shadow-md">
            <div className="flex items-center justify-between gap-3">
              <div className="flex min-w-0 items-center gap-2.5">
                <BellRing className="h-4 w-4 shrink-0 text-teal-300" />
                <p className="text-xs font-medium text-teal-100">
                  Turn on drop alerts so your phone pings when family adds a track.
                </p>
              </div>
              <div className="flex shrink-0 items-center gap-1.5">
                <button
                  type="button"
                  disabled={pushBusy}
                  onClick={() => void handleEnablePush()}
                  className="metal-key inline-flex min-h-[34px] items-center gap-1.5 rounded-[3px] px-3 py-1 font-mono text-[11px] font-bold uppercase tracking-wider disabled:opacity-50"
                >
                  {pushBusy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : 'Enable'}
                </button>
                <button
                  type="button"
                  aria-label="Dismiss alert reminder"
                  onClick={() => setDismissedAlertBanner(true)}
                  className="flex h-8 w-8 items-center justify-center rounded text-teal-200/70 hover:bg-white/10 hover:text-white"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
            {pushNotice && (
              <p className="mt-1.5 font-mono text-[11px] text-amber-300">{pushNotice}</p>
            )}
          </div>
        )}

        {/* Post-Publish Share Slip */}
        {justPostedDrop && (
          <section
            aria-label="Share your new drop"
            className="paper-jcard flex flex-col gap-3 rounded-[4px] border-l-4 border-l-[#B93815] px-4 py-3 sm:flex-row sm:items-center sm:justify-between"
          >
            <div className="min-w-0">
              <p className="font-display text-lg font-extrabold uppercase tracking-wide text-[#1A1511]">
                &ldquo;{justPostedDrop.title}&rdquo; is spinning on 19.76 FM!
              </p>
              <p className="text-xs font-medium text-[#5A4D3E]">
                Family alerts sent — or copy a direct invite link for the group chat.
              </p>
            </div>
            <div className="flex shrink-0 items-center gap-2">
              <button
                type="button"
                onClick={async () => {
                  const method = await handleShareDrop(justPostedDrop);
                  if (method === 'clipboard') setPostShareStatus('Copied!');
                  else if (method === 'native') setPostShareStatus('Shared!');
                }}
                className="inline-flex min-h-[40px] items-center gap-2 rounded-[3px] bg-[#1A1511] px-3.5 py-2 font-mono text-xs font-bold uppercase tracking-wider text-[#F4ECDD] hover:bg-[#322921]"
              >
                {postShareStatus ? (
                  <>
                    <Check className="h-4 w-4 text-amber-400" />
                    <span>{postShareStatus}</span>
                  </>
                ) : (
                  <>
                    <Share2 className="h-3.5 w-3.5 text-amber-400" />
                    <span>Share Link</span>
                  </>
                )}
              </button>
              <button
                type="button"
                onClick={() => setJustPostedDrop(null)}
                aria-label="Dismiss share banner"
                className="flex h-10 w-10 items-center justify-center rounded text-[#5A4D3E] hover:bg-black/10"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          </section>
        )}

        {/* Dad's Pinned Studio Request Slip */}
        <StationRequestBanner
          request={stationRequest}
          isDad={currentMember.id === 'dad'}
          onSaveRequest={handleSaveStationRequest}
        />

        {/* 1976 Pioneer/Marantz Stereo Receiver & TDK Cassette Deck */}
        <HeroPlayerCard
          members={members}
          currentMemberId={currentMember.id}
          musicApp={currentMusicApp}
          drops={drops}
          heardSet={currentHeardSet}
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
          onPlayDrop={handlePlaySingleDrop}
          onOpenExternalSong={pausePlayback}
        />

        {/* Crate Divider Tabs (Machined Selector Switches — Zero Giant Orange Pill) */}
        <section aria-label="Radio drop feed" className="pt-1">
          <div
            role="tablist"
            aria-label="Station feeds"
            className="grid grid-cols-3 gap-2 rounded-[4px] border border-black/80 bg-[#120E0B] p-1.5 shadow-inner"
          >
            {FEED_TABS.map((tab) => {
              const selected = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={selected}
                  onClick={() => {
                    playDeckClick();
                    setActiveTab(tab.id);
                  }}
                  className={`flex min-h-[42px] items-center justify-center gap-1.5 rounded-[3px] px-2 py-2 font-mono text-[11px] font-bold tracking-wider transition-all sm:text-xs ${
                    selected
                      ? 'metal-key text-[#14110E]'
                      : 'text-[#9F9586] hover:bg-white/[0.04] hover:text-[#F4ECDD]'
                  }`}
                >
                  <span className="whitespace-nowrap">{tab.label}</span>
                  <span
                    className={`rounded-[2px] px-1.5 py-0.5 text-[10px] tabular-nums ${
                      selected
                        ? 'bg-[#171513] text-amber-300'
                        : 'bg-white/5 text-[#8A8072]'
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
              className="brushed-faceplate mt-5 flex flex-col items-center justify-center rounded-[4px] px-6 py-12 text-center"
            >
              <Loader2 className="h-6 w-6 animate-spin text-teal-300" />
              <p className="mt-3 font-mono text-xs uppercase tracking-widest text-[#B7AEA0]">
                Warming up tubes · Tuning 19.76 FM…
              </p>
            </div>
          ) : feedError ? (
            <div
              role="alert"
              className="brushed-faceplate mt-5 flex flex-col items-center justify-center rounded-[4px] px-6 py-10 text-center"
            >
              <p className="text-sm text-amber-200">{feedError}</p>
              <button
                type="button"
                onClick={() => supabaseClient && void loadStationData(supabaseClient)}
                className="metal-key mt-4 inline-flex min-h-[42px] items-center gap-2 rounded-[3px] px-4 py-2 font-mono text-xs font-bold uppercase tracking-wider"
              >
                <RefreshCw className="h-4 w-4" />
                Retry Signal
              </button>
            </div>
          ) : visibleDrops.length > 0 ? (
            <div
              role="tabpanel"
              className="mt-5 grid grid-cols-1 items-start gap-5 md:grid-cols-2"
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
            /* Blank Archival Cassette Insert Empty State */
            <div
              role="tabpanel"
              className="paper-jcard mt-5 overflow-hidden rounded-[6px]"
            >
              <div className="retro-cassette-stripe h-2 w-full" />
              <div className="flex flex-col items-center justify-center px-6 py-10 text-center">
                <div className="flex h-12 w-12 items-center justify-center rounded-[4px] border-2 border-[#1A1511] bg-[#E5D8C0] text-[#B93815]">
                  {activeTab === 'vault' ? (
                    <Lock className="h-5 w-5" />
                  ) : activeTab === 'picked_for_me' ? (
                    <Sparkles className="h-5 w-5" />
                  ) : (
                    <Radio className="h-5 w-5" />
                  )}
                </div>
                <h2 className="font-hand mt-3 text-3xl font-bold text-[#1A1511]">
                  {activeTab === 'picked_for_me'
                    ? `No tracks dedicated to ${currentMember.name} yet`
                    : activeTab === 'vault'
                      ? 'The Vault tape box is empty'
                      : 'Side A · Track 01 is waiting'}
                </h2>
                <p className="mt-1.5 max-w-sm text-sm font-medium text-[#5A4D3E]">
                  {activeTab === 'picked_for_me'
                    ? 'When someone tags you on a drop, it lands right here and cues up first on the deck.'
                    : activeTab === 'vault'
                      ? 'Lock favorite family drops in The Vault so they never roll off the 30-day rotation.'
                      : 'Hit the red Record button below to drop the first song & voice intro on DadRocks.FM.'}
                </p>
                {activeTab === 'on_air' ? (
                  <button
                    type="button"
                    onClick={handleOpenDropModal}
                    className="mt-5 inline-flex min-h-[44px] items-center gap-2 rounded-[4px] border-2 border-[#1A1511] bg-[#B93815] px-5 py-2.5 font-mono text-xs font-bold uppercase tracking-wider text-white shadow-[3px_3px_0_#1A1511] hover:bg-[#9E2E10]"
                  >
                    <Mic className="h-4 w-4" />
                    Record Track 01
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => setActiveTab('on_air')}
                    className="mt-5 min-h-[42px] rounded-[4px] border-2 border-[#1A1511] bg-[#E5D8C0] px-4 py-2 font-mono text-xs font-bold uppercase tracking-wider text-[#1A1511] hover:bg-[#D9C7A7]"
                  >
                    Back to On Air
                  </button>
                )}
              </div>
            </div>
          )}
        </section>
      </main>

      {/* Floating Physical Studio REC / Drop a Track Button */}
      <div className="pointer-events-none fixed inset-x-0 bottom-5 z-40 flex justify-center px-4 sm:justify-end sm:px-6">
        <button
          type="button"
          onClick={handleOpenDropModal}
          className="metal-key pointer-events-auto flex min-h-[52px] items-center gap-2.5 whitespace-nowrap rounded-[5px] px-5 py-3 font-display text-lg font-extrabold tracking-wider uppercase text-[#14110E]"
        >
          <span className="h-3.5 w-3.5 rounded-full bg-red-600 shadow-[0_0_8px_rgba(220,38,38,0.85)]" />
          <span>DROP A TRACK</span>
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
        notifyMode={currentNotifyMode}
        isPushSubscribed={isPushSubscribed}
        pushPermission={pushPermission}
        pushConfigured={isPushConfigured()}
        pushBusy={pushBusy}
        pushNotice={pushNotice}
        deckSfxEnabled={deckSfxEnabled}
        onSelectMember={handleSelectMemberInSettings}
        onSelectMusicApp={handleSelectMusicAppInSettings}
        onChangeNotifyMode={handleChangeNotifyMode}
        onEnablePush={() => handleEnablePush()}
        onSendTestPush={handleSendTestPush}
        onToggleDeckSfx={handleToggleDeckSfx}
        onExportArchive={handleExportArchive}
        onLockStation={handleLockStation}
        onClose={() => setIsSettingsOpen(false)}
      />

      <OfflineIndicator />
    </div>
  );
}