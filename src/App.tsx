import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { SupabaseClient } from '@supabase/supabase-js';
import {
  BellRing,
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  Download,
  ExternalLink,
  KeyRound,
  ListMusic,
  Loader2,
  Lock,
  Mic,
  Radio,
  RefreshCw,
  Search,
  Share2,
  Sparkles,
  X,
} from 'lucide-react';
import {
  getDefaultMusicAppForMember,
  getMemberById,
  getMusicAppById,
} from './data/roster';
import { getThemePresetById, type ThemeId } from './data/themes';
import { usePWAInstall } from './hooks/usePWAInstall';
import { createPinSupabaseClient, isSupabaseConfigured } from './lib/supabase';
import {
  addFamilyMemberInSupabase,
  createDropInSupabase,
  createVoiceReplyInSupabase,
  deleteDropInSupabase,
  fetchActiveAndVaultedDrops,
  fetchMembersForPin,
  fetchStationRequest,
  toggleReactionReply,
  toggleVaultVoteInSupabase,
  triggerDropPushNotification,
  updateMemberPreferences,
  updateStationRequestInSupabase,
  updateDropTrackInSupabase,
  type CreateDropPayload,
  type UpdateDropTrackPayload,
} from './services/radioApi';
import {
  DAILY_DROP_LIMIT,
  MAX_VAULTED_DROPS,
  getVaultMajorityThreshold,
  type DropReply,
  type FamilyMember,
  type FeedTab,
  type MemberId,
  type MusicAppId,
  type NotifyMode,
  type PlaybackContext,
  type PlaybackMode,
  type PlaybackPhase,
  type RadioDrop,
  type ReactionLabel,
  type StationRequest,
} from './types/radio';
import { playDeckClick, playTunerSweep } from './utils/analogSfx';
import {
  resolveInitialPhaseForDrop,
  resolveOnEndedTransition,
} from './utils/playerState';
import {
  buildCsvTracklist,
  buildPlainTextTracklist,
  buildYouTubePlaylistUrl,
  downloadTextFile,
} from './utils/playlistExport';
import {
  buildOpenInChromeIntentUrl,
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
  clearVerifiedMemberPin,
  loadCachedStationRequest,
  loadDeckSfxEnabled,
  loadHeardMap,
  loadLoopEnabled,
  loadPlaybackMode,
  loadSavedMemberId,
  loadSavedMusicApp,
  loadSavedPin,
  loadSavedTheme,
  loadVerifiedMemberPins,
  saveDeckSfxEnabled,
  saveHeardMap,
  saveLoopEnabled,
  saveMemberId,
  saveMusicApp,
  savePin,
  savePlaybackMode,
  saveStationRequest,
  saveTheme,
  saveVerifiedMemberPin,
} from './utils/storage';
import { mergeHeardDropIds } from './utils/supabaseMappers';
import { SILENT_UNLOCK_WAV_DATA_URI } from './utils/wavGenerator';
import { CompactDropRow } from './components/CompactDropRow';
import { DropCard } from './components/DropCard';
import { DropTrackModal } from './components/DropTrackModal';
import { EditDropModal } from './components/EditDropModal';
import { HeroPlayerCard } from './components/HeroPlayerCard';
import { OfflineIndicator } from './components/OfflineIndicator';
import { OnboardingSetup } from './components/OnboardingSetup';
import { PinLockScreen } from './components/PinLockScreen';
import { PWAInstallGate } from './components/PWAInstallGate';
import { SettingsModal } from './components/SettingsModal';
import { StationHeader } from './components/StationHeader';
import { StationRequestBanner } from './components/StationRequestBanner';

const FEED_TABS: readonly { id: FeedTab; label: string }[] = [
  { id: 'on_air', label: 'On Air' },
  { id: 'picked_for_me', label: 'Picked For Me' },
  { id: 'vault', label: 'The Vault' },
];

const FEATURED_CARD_COUNT = 6;
const ONE_DAY_MS = 24 * 60 * 60 * 1000;

function extractPinFromLocation(): string | null {
  if (typeof window === 'undefined') return null;
  const fromHash = parsePinFromHash(window.location.hash);
  if (fromHash) return fromHash;
  const fromQuery = new URLSearchParams(window.location.search).get('pin')?.trim() ?? null;
  return fromQuery && /^\d{4}$/.test(fromQuery) ? fromQuery : null;
}

function extractSharedUrlFromLocation(): string | null {
  if (typeof window === 'undefined') return null;
  const params = new URLSearchParams(window.location.search);
  const direct = params.get('share_url')?.trim();
  if (direct && /^https?:\/\//i.test(direct)) return direct;

  const text = params.get('share_text')?.trim() ?? '';
  const urlMatch = text.match(/https?:\/\/[^\s]+/i);
  if (urlMatch) return urlMatch[0];

  const title = params.get('share_title')?.trim();
  if (title) return title;
  return null;
}

function computeStationFingerprint(
  list: readonly RadioDrop[],
  req: StationRequest | null
): string {
  const dropsSig = list
    .map(
      (d) =>
        `${d.id}:${d.inVault ? 1 : 0}:${d.daysLeft ?? ''}:${d.replies
          .map((r) => `${r.id}:${r.reaction ?? ''}:${r.audioUrl ? 1 : 0}`)
          .join(',')}:${(d.vaultVotes ?? [])
          .map((v) => `${v.memberId}:${v.voteType}`)
          .join(',')}`
    )
    .join('|');
  return `${req?.text ?? ''}::${req?.updatedAt ?? ''}::${dropsSig}`;
}

function formatRemainingWindow(ms: number): string {
  const mins = Math.max(1, Math.ceil(ms / 60000));
  if (mins < 60) return `${mins}m`;
  const hrs = Math.floor(mins / 60);
  const rem = mins % 60;
  return rem > 0 ? `${hrs}h ${rem}m` : `${hrs}h`;
}

export default function App() {
  const {
    isInstallable,
    isInstalled,
    isIOS,
    isMobile,
    isInAppBrowser,
    androidBrowser,
    install,
  } = usePWAInstall();

  const audioRef = useRef<HTMLAudioElement | null>(null);
  const transitionTimerRef = useRef<number | null>(null);
  const isModalReplayRef = useRef<boolean>(false);
  const activeReplyIdRef = useRef<string | null>(null);
  const lastSilentSyncRef = useRef<number>(0);

  const [themeId, setThemeId] = useState<ThemeId>(() => loadSavedTheme());
  const [incomingSharedUrl, setIncomingSharedUrl] = useState<string | null>(() =>
    extractSharedUrlFromLocation()
  );

  const [activePin, setActivePin] = useState<string | null>(null);
  const [supabaseClient, setSupabaseClient] = useState<SupabaseClient | null>(null);
  const [members, setMembers] = useState<FamilyMember[]>([]);
  const [isCheckingInitialPin, setIsCheckingInitialPin] = useState<boolean>(() =>
    isSupabaseConfigured()
  );
  const [pinError, setPinError] = useState<string | null>(null);

  const [memberId, setMemberId] = useState<MemberId | null>(() => loadSavedMemberId());
  const [verifiedMemberPins, setVerifiedMemberPins] = useState<Record<string, string>>(() =>
    loadVerifiedMemberPins()
  );
  const [personalPinChallengeDraft, setPersonalPinChallengeDraft] = useState('');
  const [personalPinChallengeError, setPersonalPinChallengeError] = useState<string | null>(null);
  const [musicAppId, setMusicAppId] = useState<MusicAppId | null>(() => loadSavedMusicApp());

  const [drops, setDrops] = useState<RadioDrop[]>([]);
  const [isLoadingFeed, setIsLoadingFeed] = useState(false);
  const [feedError, setFeedError] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<FeedTab>('on_air');
  const [showFullQueue, setShowFullQueue] = useState(false);
  const [queueFilterText, setQueueFilterText] = useState('');
  const [expandedRowIds, setExpandedRowIds] = useState<Set<string>>(() => new Set());
  const [isExportMenuOpen, setIsExportMenuOpen] = useState(false);
  const [exportFeedback, setExportFeedback] = useState<string | null>(null);

  const [playbackMode, setPlaybackMode] = useState<PlaybackMode>(() => loadPlaybackMode());
  const [loopEnabled, setLoopEnabled] = useState<boolean>(() => loadLoopEnabled());
  const [heardByMember, setHeardByMember] = useState<Record<string, string[]>>(() =>
    loadHeardMap()
  );
  const [stationRequest, setStationRequest] = useState<StationRequest | null>(() =>
    loadCachedStationRequest()
  );
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const [editingDrop, setEditingDrop] = useState<RadioDrop | null>(null);
  const [devSyncError, setDevSyncError] = useState<string | null>(null);
  const [hiddenDjIds, setHiddenDjIds] = useState<string[]>(() => {
    try {
      const raw = window.localStorage.getItem('dadrocks_hidden_djs_v1');
      const parsed: unknown = raw ? JSON.parse(raw) : [];
      return Array.isArray(parsed) ? parsed.filter((id): id is string => typeof id === 'string') : [];
    } catch {
      return [];
    }
  });
  const hiddenDjIdsRef = useRef<string[]>(hiddenDjIds);
  hiddenDjIdsRef.current = hiddenDjIds;

  const isDevAccount = useMemo(() => {
    if (!memberId) return false;
    const matched = getMemberById(members, memberId);
    return (
      memberId.toLowerCase() === 'jaimason' ||
      (matched?.name ?? '').trim().toLowerCase() === 'jaimason'
    );
  }, [memberId, members]);

  const [devModeEnabled, setDevModeEnabled] = useState<boolean>(() => {
    try {
      const saved = window.localStorage.getItem('dadrocks_dev_mode_enabled_v1');
      return saved === null ? true : saved === 'true';
    } catch {
      return true;
    }
  });

  const isDev = isDevAccount && devModeEnabled;

  const isHostAccount = useMemo(() => {
    if (!memberId) return false;
    const matched = getMemberById(members, memberId);
    return Boolean(matched?.isHost || memberId.toLowerCase() === 'dad');
  }, [memberId, members]);

  const hasUnlimitedDrops = isDev || isHostAccount;

  const toggleDevMode = useCallback(() => {
    setDevModeEnabled((prev) => {
      const next = !prev;
      try {
        window.localStorage.setItem('dadrocks_dev_mode_enabled_v1', String(next));
      } catch {
        // Ignore storage errors
      }
      return next;
    });
  }, []);

  const [devSessionActive, setDevSessionActive] = useState(false);
  const [excludedByMember, setExcludedByMember] = useState<Record<string, string[]>>(() => {
    try {
      const raw = window.localStorage.getItem('dadrocks_excluded_drops_v1');
      const parsed: unknown = raw ? JSON.parse(raw) : {};
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        return parsed as Record<string, string[]>;
      }
      return {};
    } catch {
      return {};
    }
  });

  const toggleHiddenDj = useCallback((djId: string) => {
    setHiddenDjIds((prev) => {
      const next = prev.includes(djId) ? prev.filter((id) => id !== djId) : [...prev, djId];
      try {
        window.localStorage.setItem('dadrocks_hidden_djs_v1', JSON.stringify(next));
      } catch {
        // Ignore storage quota errors
      }
      return next;
    });
  }, []);

  const clearHiddenDjs = useCallback(() => {
    setHiddenDjIds([]);
    try {
      window.localStorage.removeItem('dadrocks_hidden_djs_v1');
    } catch {
      // Ignore
    }
  }, []);
  const [deckSfxEnabled, setDeckSfxEnabled] = useState<boolean>(() => loadDeckSfxEnabled());

  const [isPushSubscribed, setIsPushSubscribed] = useState(false);
  const [pushPermission, setPushPermission] = useState<NotificationPermission | 'unsupported'>(() =>
    getNotificationPermissionState()
  );
  const [pushBusy, setPushBusy] = useState(false);
  const [pushNotice, setPushNotice] = useState<string | null>(null);
  const [pushRecommendChrome, setPushRecommendChrome] = useState(false);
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

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', themeId);
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) {
      meta.setAttribute('content', getThemePresetById(themeId).metaThemeColor);
    }
  }, [themeId]);

  const handleSelectTheme = (nextTheme: ThemeId) => {
    playDeckClick();
    setThemeId(nextTheme);
    saveTheme(nextTheme);
  };

  // Backfill local heard_drop_ids to Supabase if device has listens not yet synced
  useEffect(() => {
    if (!supabaseClient || !memberId || members.length === 0) return;
    const me = members.find((m) => m.id === memberId);
    if (!me) return;
    const remoteIds = me.heardDropIds ?? [];
    const localIds = heardByMember[memberId] ?? [];
    if (localIds.length === 0) return;
    const remoteSet = new Set(remoteIds);
    if (!localIds.some((id) => !remoteSet.has(id))) return;

    const merged = mergeHeardDropIds(remoteIds, localIds);
    setMembers((prev) =>
      prev.map((m) => (m.id === memberId ? { ...m, heardDropIds: merged } : m))
    );
    void updateMemberPreferences(supabaseClient, memberId, {
      heard_drop_ids: merged,
    }).catch((err: unknown) => {
      const msg = err instanceof Error ? err.message : JSON.stringify(err);
      setDevSyncError(`heard_drop_ids backfill failed: ${msg}`);
    });
  }, [supabaseClient, memberId, members, heardByMember]);

  useEffect(() => {
    if (!isDevAccount || !memberId) return;
    const me = getMemberById(members, memberId);
    const pinOk = !me?.personalPin || verifiedMemberPins[me.id] === me.personalPin;
    if (pinOk) setDevSessionActive(true);
  }, [isDevAccount, memberId, members, verifiedMemberPins]);

  const currentHeardSet = useMemo(() => {
    if (!memberId) return new Set<string>();
    return new Set(heardByMember[memberId] ?? []);
  }, [heardByMember, memberId]);

  const stationFingerprint = useMemo(
    () => computeStationFingerprint(drops, stationRequest),
    [drops, stationRequest]
  );

  const queueRef = useRef(queue);
  const queueIndexRef = useRef(queueIndex);
  const playContextRef = useRef(playContext);
  const playbackPhaseRef = useRef(playbackPhase);
  const playbackModeRef = useRef(playbackMode);
  const loopEnabledRef = useRef(loopEnabled);
  const isPlayingRef = useRef(isPlaying);
  const isDropModalOpenRef = useRef(isDropModalOpen);
  const membersRef = useRef(members);
  const dropsRef = useRef(drops);
  const memberIdRef = useRef(memberId);
  const currentHeardSetRef = useRef(currentHeardSet);
  const supabaseClientRef = useRef(supabaseClient);
  const stationFingerprintRef = useRef(stationFingerprint);

  queueRef.current = queue;
  queueIndexRef.current = queueIndex;
  playContextRef.current = playContext;
  playbackPhaseRef.current = playbackPhase;
  playbackModeRef.current = playbackMode;
  loopEnabledRef.current = loopEnabled;
  isPlayingRef.current = isPlaying;
  isDropModalOpenRef.current = isDropModalOpen;
  membersRef.current = members;
  dropsRef.current = drops;
  memberIdRef.current = memberId;
  currentHeardSetRef.current = currentHeardSet;

  const currentExcludedSet = useMemo(() => {
    if (!memberId) return new Set<string>();
    const me = members.find((m) => m.id === memberId);
    const ids =
      me?.excludedDropIds !== undefined
        ? me.excludedDropIds
        : (excludedByMember[memberId] ?? []);
    return new Set(ids);
  }, [excludedByMember, memberId, members]);
  const currentExcludedSetRef = useRef<ReadonlySet<string>>(currentExcludedSet);
  currentExcludedSetRef.current = currentExcludedSet;
  supabaseClientRef.current = supabaseClient;
  stationFingerprintRef.current = stationFingerprint;
  activeReplyIdRef.current = activeReplyId;

  const chromeIntentUrl = useMemo(
    () => buildOpenInChromeIntentUrl(activePin ?? extractPinFromLocation() ?? loadSavedPin()),
    [activePin]
  );

  const majorityThreshold = useMemo(
    () => getVaultMajorityThreshold(members.length),
    [members.length]
  );

  const { dropsUsedToday, nextDropResetLabel } = useMemo(() => {
    if (!memberId) return { dropsUsedToday: 0, nextDropResetLabel: null };
    const now = Date.now();
    const recentTimestamps = drops
      .filter((d) => d.djMemberId === memberId)
      .map((d) => new Date(d.createdAt).getTime())
      .filter((ts) => Number.isFinite(ts) && now - ts < ONE_DAY_MS)
      .sort((a, b) => a - b);

    if (recentTimestamps.length < DAILY_DROP_LIMIT) {
      return { dropsUsedToday: recentTimestamps.length, nextDropResetLabel: null };
    }
    const oldestRelevant = recentTimestamps[recentTimestamps.length - DAILY_DROP_LIMIT];
    const remainingMs = Math.max(60000, oldestRelevant + ONE_DAY_MS - now);
    return {
      dropsUsedToday: recentTimestamps.length,
      nextDropResetLabel: formatRemainingWindow(remainingMs),
    };
  }, [drops, memberId]);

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
      lastSilentSyncRef.current = Date.now();
      setDrops(liveDrops);
      setStationRequest(liveRequest);
      saveStationRequest(liveRequest);
    } catch {
      setFeedError('Could not load station drops right now. Tap Retry to refresh.');
    } finally {
      setIsLoadingFeed(false);
    }
  }, []);

  const refreshStationDataSilently = useCallback(async (client: SupabaseClient, force = false) => {
    const now = Date.now();
    if (!force && now - lastSilentSyncRef.current < 3000) return;
    lastSilentSyncRef.current = now;
    try {
      const [liveDrops, liveRequest, liveMembers] = await Promise.all([
        fetchActiveAndVaultedDrops(client),
        fetchStationRequest(client).catch(() => null),
        fetchMembersForPin(client).catch(() => null),
      ]);
      if (liveMembers && liveMembers.length > 0) {
        const myId = memberIdRef.current;
        const myLocalHeard = myId ? Array.from(currentHeardSetRef.current) : [];
        const mergedLiveMembers = liveMembers.map((m) =>
          m.id === myId && myLocalHeard.length > 0
            ? { ...m, heardDropIds: mergeHeardDropIds(m.heardDropIds, myLocalHeard) }
            : m
        );
        const prevSig = JSON.stringify(
          membersRef.current.map((m) => [m.id, m.heardDropIds ?? [], m.excludedDropIds ?? [], m.personalPin ?? ''])
        );
        const nextSig = JSON.stringify(
          mergedLiveMembers.map((m) => [m.id, m.heardDropIds ?? [], m.excludedDropIds ?? [], m.personalPin ?? ''])
        );
        if (prevSig !== nextSig) {
          setMembers(mergedLiveMembers);
        }
      }
      const nextFp = computeStationFingerprint(liveDrops, liveRequest);
      if (nextFp === stationFingerprintRef.current) return;
      stationFingerprintRef.current = nextFp;
      setDrops(liveDrops);
      setStationRequest(liveRequest);
      saveStationRequest(liveRequest);
    } catch {
      // Background refresh failures stay silent
    }
  }, []);

  useEffect(() => {
    if (!supabaseClient) return;

    const triggerSync = () => {
      if (document.visibilityState === 'visible') {
        void refreshStationDataSilently(supabaseClient);
      }
    };

    const intervalId = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        void refreshStationDataSilently(supabaseClient);
      }
    }, 15000);

    document.addEventListener('visibilitychange', triggerSync);
    window.addEventListener('focus', triggerSync);
    window.addEventListener('pageshow', triggerSync);
    window.addEventListener('online', triggerSync);

    return () => {
      window.clearInterval(intervalId);
      document.removeEventListener('visibilitychange', triggerSync);
      window.removeEventListener('focus', triggerSync);
      window.removeEventListener('pageshow', triggerSync);
      window.removeEventListener('online', triggerSync);
    };
  }, [supabaseClient, refreshStationDataSilently]);

  useEffect(() => {
    if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return;
    let reloaded = false;
    const hadController = Boolean(navigator.serviceWorker.controller);

    const onControllerChange = () => {
      if (!hadController || reloaded) return;
      if (isPlayingRef.current || isDropModalOpenRef.current) return;
      reloaded = true;
      window.location.reload();
    };

    const checkForSwUpdate = () => {
      if (document.visibilityState === 'visible') {
        void navigator.serviceWorker
          .getRegistration()
          .then((reg) => reg?.update())
          .catch(() => {});
      }
    };

    navigator.serviceWorker.addEventListener('controllerchange', onControllerChange);
    document.addEventListener('visibilitychange', checkForSwUpdate);
    window.addEventListener('focus', checkForSwUpdate);
    window.addEventListener('pageshow', checkForSwUpdate);
    checkForSwUpdate();

    return () => {
      navigator.serviceWorker.removeEventListener('controllerchange', onControllerChange);
      document.removeEventListener('visibilitychange', checkForSwUpdate);
      window.removeEventListener('focus', checkForSwUpdate);
      window.removeEventListener('pageshow', checkForSwUpdate);
    };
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
      options?: { stripUrlOnSuccess?: boolean }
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

        if (
          options?.stripUrlOnSuccess &&
          (window.location.hash ||
            window.location.search.includes('pin=') ||
            window.location.search.includes('share_'))
        ) {
          const cleanUrl = new URL(window.location.href);
          cleanUrl.hash = '';
          cleanUrl.searchParams.delete('pin');
          cleanUrl.searchParams.delete('share_url');
          cleanUrl.searchParams.delete('share_text');
          cleanUrl.searchParams.delete('share_title');
          window.history.replaceState(null, '', cleanUrl.pathname + cleanUrl.search);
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

  // Open Drop Track modal automatically if user shared a song from another app
  useEffect(() => {
    if (!incomingSharedUrl || !supabaseClient || !memberId || !musicAppId) return;
    const current = getMemberById(members, memberId);
    if (!current) return;
    if (current.personalPin && verifiedMemberPins[current.id] !== current.personalPin) return;
    setIsDropModalOpen(true);
  }, [incomingSharedUrl, supabaseClient, memberId, musicAppId, members, verifiedMemberPins]);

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

      const urlPin = extractPinFromLocation();
      if (urlPin) {
        const result = await verifyPinAgainstSupabase(urlPin, { stripUrlOnSuccess: true });
        if (!cancelled) {
          if (!result.ok) setPinError(result.error ?? 'Wrong family PIN, try again');
          setIsCheckingInitialPin(false);
        }
        return;
      }

      const savedPin = loadSavedPin();
      if (savedPin) {
        const result = await verifyPinAgainstSupabase(savedPin, { stripUrlOnSuccess: true });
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
      const urlPin = extractPinFromLocation();
      if (urlPin) {
        void verifyPinAgainstSupabase(urlPin, { stripUrlOnSuccess: true }).then((res) => {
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
      if (currentHeardSetRef.current.has(dropId)) return;

      const updatedHeardList = [...Array.from(currentHeardSetRef.current), dropId];
      currentHeardSetRef.current = new Set(updatedHeardList);

      setHeardByMember((prev) => {
        const existing = prev[memberId] ?? [];
        const merged = existing.includes(dropId) ? existing : [...existing, dropId];
        const nextMap = { ...prev, [memberId]: merged };
        saveHeardMap(nextMap);
        return nextMap;
      });

      setMembers((prev) =>
        prev.map((m) => (m.id === memberId ? { ...m, heardDropIds: updatedHeardList } : m))
      );

      if (supabaseClient) {
        void updateMemberPreferences(supabaseClient, memberId, {
          heard_drop_ids: updatedHeardList,
        }).catch((err: unknown) => {
          const msg = err instanceof Error ? err.message : JSON.stringify(err);
          setDevSyncError(`heard_drop_ids save failed: ${msg}`);
        });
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
    (drop: RadioDrop, phase: 'intro' | 'preview' | 'youtube') => {
      const audio = audioRef.current;
      if (!audio) return;

      clearTransitionTimer();
      isModalReplayRef.current = false;
      activeReplyIdRef.current = null;
      setIsReplayingModalClip(false);
      setActiveReplyId(null);

      if (phase === 'youtube') {
        audio.pause();
        audio.removeAttribute('src');
        playbackPhaseRef.current = 'youtube';
        setPlaybackPhase('youtube');
        setElapsedSec(0);
        setClipDurationSec(0);
        updateMediaSessionMetadata(drop, 'youtube');
        setIsPlaying(Boolean(drop.youtubeVideoId));
        return;
      }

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
    const eligibleDrops = drops.filter((d) => !hiddenDjIdsRef.current.includes(d.djMemberId) && !currentExcludedSetRef.current.has(d.id));
    const orderedQueue = buildTagWeightedQueue(eligibleDrops, memberId, currentHeardSet);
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
        drops.filter((d) => d.id !== drop.id && !hiddenDjIdsRef.current.includes(d.djMemberId) && !currentExcludedSetRef.current.has(d.id)),
        memberId,
        currentHeardSet
      );
      startDropAtIndex([drop, ...orderedRest], 0, loopEnabledRef.current ? 'queue' : 'single');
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

    if (playbackPhaseRef.current === 'youtube' && current.youtubeVideoId) {
      setIsPlaying(true);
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

    const nextIdx = queueIndexRef.current + 1;
    if (nextIdx < queueRef.current.length) {
      startDropAtIndex(queueRef.current, nextIdx, 'queue');
      return;
    }

    const eligible = dropsRef.current.filter(
      (d) => !hiddenDjIdsRef.current.includes(d.djMemberId) && !currentExcludedSetRef.current.has(d.id)
    );
    const fresh = buildTagWeightedQueue(eligible, memberId, currentHeardSetRef.current);
    if (fresh.length === 0) {
      stopPlayback();
      return;
    }
    const current = queueRef.current[queueIndexRef.current];
    if (fresh.length > 1 && current && fresh[0].id === current.id) {
      const first = fresh.shift();
      if (first) fresh.push(first);
    }
    startDropAtIndex(fresh, 0, 'queue');
  }, [clearTransitionTimer, handleTuneIn, memberId, startDropAtIndex, stopPlayback]);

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

    if (supabaseClientRef.current) {
      void refreshStationDataSilently(supabaseClientRef.current);
    }

    const decision = resolveOnEndedTransition({
      drop: currentDrop,
      phase: playbackPhaseRef.current,
      playbackMode: playbackModeRef.current,
      playContext: loopEnabledRef.current ? 'queue' : playContextRef.current,
      queueIndex: queueIndexRef.current,
      queueLength: queueRef.current.length,
    });

    if (decision.action === 'play_youtube_after_pause') {
      if (currentDrop.youtubeVideoId) {
        playDropAtPhase(currentDrop, 'youtube');
      } else {
        setIsPlaying(false);
      }
      return;
    }

    if (decision.action === 'play_preview_after_pause') {
      if (loopEnabledRef.current && currentDrop.previewUrl) {
        playDropAtPhase(currentDrop, 'preview');
        return;
      }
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
      if (loopEnabledRef.current) {
        startDropAtIndex(queueRef.current, decision.nextIndex, 'queue');
        return;
      }
      playbackPhaseRef.current = 'transition';
      setPlaybackPhase('transition');
      clearTransitionTimer();
      transitionTimerRef.current = window.setTimeout(() => {
        transitionTimerRef.current = null;
        startDropAtIndex(queueRef.current, decision.nextIndex, 'queue');
      }, decision.delayMs);
      return;
    }

    if (loopEnabledRef.current && memberIdRef.current && dropsRef.current.length > 0) {
      const fresh = buildTagWeightedQueue(
        dropsRef.current.filter((d) => !hiddenDjIdsRef.current.includes(d.djMemberId) && !currentExcludedSetRef.current.has(d.id)),
        memberIdRef.current,
        currentHeardSetRef.current
      );
      if (fresh.length > 0) {
        if (fresh.length > 1 && fresh[0].id === currentDrop.id) {
          const first = fresh.shift();
          if (first) fresh.push(first);
        }
        startDropAtIndex(fresh, 0, 'queue');
        return;
      }
    }

    setIsPlaying(false);
    setElapsedSec(0);
  }, [clearTransitionTimer, markDropHeard, playDropAtPhase, refreshStationDataSilently, startDropAtIndex]);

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

  const handleYouTubeEnded = useCallback(() => {
    const currentDrop = queueRef.current[queueIndexRef.current];
    if (!currentDrop) {
      setIsPlaying(false);
      return;
    }

    markDropHeard(currentDrop.id);
    if (supabaseClientRef.current) {
      void refreshStationDataSilently(supabaseClientRef.current);
    }

    const decision = resolveOnEndedTransition({
      drop: currentDrop,
      phase: 'youtube',
      playbackMode: playbackModeRef.current,
      playContext: loopEnabledRef.current ? 'queue' : playContextRef.current,
      queueIndex: queueIndexRef.current,
      queueLength: queueRef.current.length,
    });

    if (decision.action === 'advance_queue_after_pause') {
      startDropAtIndex(queueRef.current, decision.nextIndex, playContextRef.current);
      return;
    }

    if (loopEnabledRef.current && memberIdRef.current && dropsRef.current.length > 0) {
      const fresh = buildTagWeightedQueue(
        dropsRef.current.filter((d) => !hiddenDjIdsRef.current.includes(d.djMemberId) && !currentExcludedSetRef.current.has(d.id)),
        memberIdRef.current,
        currentHeardSetRef.current
      );
      if (fresh.length > 0) {
        if (fresh.length > 1 && fresh[0].id === currentDrop.id) {
          const first = fresh.shift();
          if (first) fresh.push(first);
        }
        startDropAtIndex(fresh, 0, 'queue');
        return;
      }
    }

    setIsPlaying(false);
    setElapsedSec(0);
  }, [markDropHeard, refreshStationDataSilently, startDropAtIndex]);

  const handleYouTubeError = useCallback(() => {
    if (loopEnabledRef.current || playContextRef.current === 'queue') {
      clearTransitionTimer();
      transitionTimerRef.current = window.setTimeout(() => {
        transitionTimerRef.current = null;
        handleYouTubeEnded();
      }, 2500);
    } else {
      setIsPlaying(false);
    }
  }, [clearTransitionTimer, handleYouTubeEnded]);

  const handleTestHeardSync = useCallback(async (): Promise<string> => {
    if (!supabaseClient || !memberId) return 'Not connected to Supabase.';
    const list = Array.from(currentHeardSetRef.current);
    try {
      await updateMemberPreferences(supabaseClient, memberId, { heard_drop_ids: list });
      setDevSyncError(null);
      return `OK - saved ${list.length} heard drop IDs to Supabase for ${memberId}.`;
    } catch (err) {
      const msg = err instanceof Error ? err.message : JSON.stringify(err);
      setDevSyncError(`heard_drop_ids test failed: ${msg}`);
      return `FAILED: ${msg}`;
    }
  }, [memberId, supabaseClient]);

  const toggleExcludeDropFromQueue = useCallback(
    (dropId: string) => {
      if (!memberId) return;
      const isExcluded = currentExcludedSetRef.current.has(dropId);
      const nextList = isExcluded
        ? Array.from(currentExcludedSetRef.current).filter((id) => id !== dropId)
        : [...Array.from(currentExcludedSetRef.current), dropId];

      currentExcludedSetRef.current = new Set(nextList);

      setExcludedByMember((prev) => {
        const nextMap = { ...prev, [memberId]: nextList };
        try {
          window.localStorage.setItem('dadrocks_excluded_drops_v1', JSON.stringify(nextMap));
        } catch {
          // Ignore storage quota errors
        }
        return nextMap;
      });

      setMembers((prev) =>
        prev.map((m) => (m.id === memberId ? { ...m, excludedDropIds: nextList } : m))
      );

      if (supabaseClient) {
        void updateMemberPreferences(supabaseClient, memberId, {
          excluded_drop_ids: nextList,
        }).catch(() => {});
      }

      if (!isExcluded && queueRef.current.some((d) => d.id === dropId)) {
        const current = queueRef.current[queueIndexRef.current];
        const filteredQueue = queueRef.current.filter((d) => d.id !== dropId);
        if (current?.id === dropId) {
          if (filteredQueue.length === 0) {
            stopPlayback();
          } else {
            const nextIndex = Math.min(queueIndexRef.current, filteredQueue.length - 1);
            startDropAtIndex(filteredQueue, nextIndex, playContextRef.current);
          }
        } else {
          const removedBefore = queueRef.current
            .slice(0, queueIndexRef.current)
            .filter((d) => d.id === dropId).length;
          const adjustedIdx = Math.max(0, queueIndexRef.current - removedBefore);
          queueRef.current = filteredQueue;
          queueIndexRef.current = adjustedIdx;
          setQueue(filteredQueue);
          setQueueIndex(adjustedIdx);
        }
      }
    },
    [memberId, startDropAtIndex, stopPlayback, supabaseClient]
  );

  const clearExcludedDrops = useCallback(() => {
    if (!memberId) return;
    currentExcludedSetRef.current = new Set();
    setExcludedByMember((prev) => {
      const nextMap = { ...prev, [memberId]: [] };
      try {
        window.localStorage.setItem('dadrocks_excluded_drops_v1', JSON.stringify(nextMap));
      } catch {
        // Ignore
      }
      return nextMap;
    });
    setMembers((prev) =>
      prev.map((m) => (m.id === memberId ? { ...m, excludedDropIds: [] } : m))
    );
    if (supabaseClient) {
      void updateMemberPreferences(supabaseClient, memberId, {
        excluded_drop_ids: [],
      }).catch(() => {});
    }
  }, [memberId, supabaseClient]);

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
    setPushRecommendChrome(false);
    try {
      const res = await subscribeDeviceToPush(supabaseClient, activeId);
      setPushPermission(getNotificationPermissionState());
      if (res.ok) {
        setIsPushSubscribed(true);
        setPushNotice('Drop alerts are ON for this device!');
      } else {
        setPushRecommendChrome(Boolean(res.recommendChrome));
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
    setPushRecommendChrome(false);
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
    setPushRecommendChrome(false);
    setMembers((prev) =>
      prev.map((m) => (m.id === memberId ? { ...m, notifyMode: mode } : m))
    );
    if (supabaseClient) {
      void updateMemberPreferences(supabaseClient, memberId, { notify_mode: mode }).catch(() => {});
    }
  };

  const handleUpdatePersonalPin = async (targetId: MemberId, newPin: string | null) => {
    if (supabaseClient) {
      await updateMemberPreferences(supabaseClient, targetId, { personal_pin: newPin });
    }
    setMembers((prev) =>
      prev.map((m) => (m.id === targetId ? { ...m, personalPin: newPin } : m))
    );
    if (newPin) {
      saveVerifiedMemberPin(targetId, newPin);
      setVerifiedMemberPins((prev) => ({ ...prev, [targetId]: newPin }));
    } else {
      clearVerifiedMemberPin(targetId);
      setVerifiedMemberPins((prev) => {
        const next = { ...prev };
        delete next[targetId];
        return next;
      });
    }
  };

  const handleAddFamilyMember = async (name: string): Promise<FamilyMember> => {
    if (!supabaseClient) throw new Error('Station not connected.');
    const created = await addFamilyMemberInSupabase(supabaseClient, name, members);
    setMembers((prev) => [...prev, created]);
    return created;
  };

  const handleCompleteOnboarding = async (
    chosenMember: MemberId,
    chosenApp: MusicAppId,
    chosenNotifyMode?: NotifyMode,
    enablePushNow?: boolean,
    chosenPersonalPin?: string
  ) => {
    saveMemberId(chosenMember);
    saveMusicApp(chosenApp);
    setMemberId(chosenMember);
    setMusicAppId(chosenApp);

    const matched = getMemberById(members, chosenMember);
    const mergedHeard = mergeHeardDropIds(matched?.heardDropIds, heardByMember[chosenMember]);
    const finalNotify = chosenNotifyMode ?? matched?.notifyMode ?? 'all';
    const finalPin = chosenPersonalPin ?? matched?.personalPin ?? null;

    if (finalPin) {
      saveVerifiedMemberPin(chosenMember, finalPin);
      setVerifiedMemberPins((prev) => ({ ...prev, [chosenMember]: finalPin }));
    }

    setHeardByMember((prev) => {
      const next = { ...prev, [chosenMember]: mergedHeard };
      saveHeardMap(next);
      return next;
    });
    setMembers((prev) =>
      prev.map((m) =>
        m.id === chosenMember
          ? {
              ...m,
              musicApp: chosenApp,
              notifyMode: finalNotify,
              personalPin: finalPin,
              heardDropIds: mergedHeard,
            }
          : m
      )
    );

    if (supabaseClient) {
      const patch: {
        music_app: MusicAppId;
        notify_mode: NotifyMode;
        heard_drop_ids: string[];
        personal_pin?: string;
      } = {
        music_app: chosenApp,
        notify_mode: finalNotify,
        heard_drop_ids: mergedHeard,
      };
      if (chosenPersonalPin && !matched?.personalPin) {
        patch.personal_pin = chosenPersonalPin;
      }
      void updateMemberPreferences(supabaseClient, chosenMember, patch).catch(() => {});

      if (enablePushNow) {
        await handleEnablePush(chosenMember);
      }
    }
  };

  const handleSelectMemberInSettings = (nextMember: MemberId, enteredPin?: string) => {
    if (enteredPin) {
      saveVerifiedMemberPin(nextMember, enteredPin);
      setVerifiedMemberPins((prev) => ({ ...prev, [nextMember]: enteredPin }));
    }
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

  const handleToggleLoop = () => {
    playDeckClick();
    setLoopEnabled((prev) => {
      const next = !prev;
      loopEnabledRef.current = next;
      saveLoopEnabled(next);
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
    downloadTextFile(
      `dadrocks-fm-archive-${new Date().toISOString().slice(0, 10)}.json`,
      JSON.stringify(payload, null, 2),
      'application/json'
    );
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
    if (!hasUnlimitedDrops && dropsUsedToday >= DAILY_DROP_LIMIT) {
      throw new Error(
        `Daily limit reached (${DAILY_DROP_LIMIT} drops per 24h). Delete a recent drop to swap one out.`
      );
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

  const handleVoteVault = async (drop: RadioDrop) => {
    if (!supabaseClient || !memberId) return;
    const currentVaultedCount = drops.filter((d) => d.inVault).length;
    const res = await toggleVaultVoteInSupabase(
      supabaseClient,
      drop,
      memberId,
      isDev ? 1 : majorityThreshold,
      currentVaultedCount
    );
    setDrops((prev) => prev.map((d) => (d.id === res.drop.id ? res.drop : d)));
    return {
      thresholdReached: res.thresholdReached,
      newVaultState: res.newVaultState,
      vaultFull: res.vaultFull,
    };
  };

  const handleUpdateDropTrack = async (
    dropId: string,
    payload: UpdateDropTrackPayload,
    options?: { notifyFamily: boolean }
  ) => {
    if (!supabaseClient) {
      throw new Error('Station connection is not ready.');
    }
    const updated = await updateDropTrackInSupabase(supabaseClient, dropId, payload);
    setDrops((prev) => prev.map((d) => (d.id === updated.id ? updated : d)));
    setQueue((prev) => {
      const next = prev.map((d) => (d.id === updated.id ? updated : d));
      queueRef.current = next;
      return next;
    });

    if (options?.notifyFamily && memberId) {
      const djName = getMemberById(members, updated.djMemberId)?.name ?? 'Family';
      const taggedWithDj = Array.from(
        new Set([...updated.taggedMemberIds, updated.djMemberId])
      );
      void triggerDropPushNotification(supabaseClient, {
        memberId,
        djName,
        trackTitle: updated.title,
        artistName: updated.artist,
        taggedMemberIds: taggedWithDj,
        isOriginal: Boolean(updated.isOriginal),
        eventType: 'track_fixed',
        customTitle: 'Listening Link Fixed - DadRocks.FM',
        customBody: `DJ ${djName}'s "${updated.title}" by ${updated.artist} is fixed and ready to play!`,
      });
    }
  };

  const handleDeleteDrop = async (drop: RadioDrop) => {
    if (!supabaseClient || (!isDev && drop.djMemberId !== memberId)) return;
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
      <div style={{ paddingTop: 'env(safe-area-inset-top, 0px)', paddingBottom: 'env(safe-area-inset-bottom, 0px)' }}>
        {persistentAudioElement}
        <PWAInstallGate
          isIOS={isIOS}
          isInstallable={isInstallable}
          isInAppBrowser={isInAppBrowser}
          androidBrowser={androidBrowser}
          chromeIntentUrl={chromeIntentUrl}
          onInstall={install}
        />
      </div>
    );
  }

  // Gate 1: Family Station PIN Keypad (1976)
  const isUnlocked = Boolean(activePin && supabaseClient && members.length > 0);
  if (!isUnlocked) {
    return (
      <div style={{ paddingTop: 'env(safe-area-inset-top, 0px)', paddingBottom: 'env(safe-area-inset-bottom, 0px)' }}>
        {persistentAudioElement}
        <PinLockScreen
          initialError={pinError}
          isCheckingInitialPin={isCheckingInitialPin}
          onVerifyPin={(pin) => verifyPinAgainstSupabase(pin, { stripUrlOnSuccess: true })}
        />
        <OfflineIndicator />
      </div>
    );
  }

  // Gate 2: Family Roster, Personal PIN, Music App & Quick Alert Setup
  const currentMember = getMemberById(members, memberId);
  const currentMusicApp = getMusicAppById(musicAppId);

  if (!currentMember || !musicAppId || !currentMusicApp) {
    const canPromptPush = isPushSupported() && isPushConfigured() && pushPermission === 'default';
    return (
      <div style={{ paddingTop: 'env(safe-area-inset-top, 0px)', paddingBottom: 'env(safe-area-inset-bottom, 0px)' }}>
        {persistentAudioElement}
        <OnboardingSetup
          members={members}
          initialMemberId={currentMember?.id ?? null}
          verifiedMemberPins={verifiedMemberPins}
          canPromptPush={canPromptPush}
          onComplete={handleCompleteOnboarding}
        />
        <OfflineIndicator />
      </div>
    );
  }

  // Gate 2.5: If this member has a personal PIN set on another device and hasn't verified on this phone yet
  const needsPersonalPinUnlock =
    !devSessionActive &&
    Boolean(currentMember.personalPin) &&
    verifiedMemberPins[currentMember.id] !== currentMember.personalPin;

  if (needsPersonalPinUnlock) {
    return (
      <main
        className="flex min-h-dvh flex-col items-center justify-center px-5 py-8"
        style={{ paddingTop: 'env(safe-area-inset-top, 0px)', paddingBottom: 'env(safe-area-inset-bottom, 0px)' }}
      >
        {persistentAudioElement}
        <div className="stereo-deck w-full max-w-sm rounded-3xl p-6 text-center">
          <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-2xl border border-[var(--accent-border)] bg-[var(--accent-soft)] text-[var(--accent-text)]">
            <KeyRound className="h-6 w-6" />
          </div>
          <h1 className="font-display text-2xl font-semibold text-[var(--text-primary)]">
            Verify {currentMember.name}
          </h1>
          <p className="mt-1.5 text-xs text-[var(--text-secondary)]">
            Enter {currentMember.name}&apos;s personal 4-digit PIN to continue on this phone.
          </p>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              const clean = personalPinChallengeDraft.replace(/\D/g, '');
              if (clean === currentMember.personalPin) {
                saveVerifiedMemberPin(currentMember.id, clean);
                setVerifiedMemberPins((prev) => ({ ...prev, [currentMember.id]: clean }));
                setPersonalPinChallengeDraft('');
                setPersonalPinChallengeError(null);
              } else {
                setPersonalPinChallengeError('Wrong personal PIN. Try again.');
                setPersonalPinChallengeDraft('');
              }
            }}
            className="mt-5 space-y-3"
          >
            <input
              type="password"
              inputMode="numeric"
              pattern="[0-9]*"
              maxLength={4}
              autoFocus
              value={personalPinChallengeDraft}
              onChange={(e) => {
                setPersonalPinChallengeError(null);
                setPersonalPinChallengeDraft(e.target.value.replace(/\D/g, '').slice(0, 4));
              }}
              placeholder="••••"
              className="min-h-[52px] w-full rounded-2xl border border-[var(--accent-border)] bg-[var(--surface-inset)] px-4 text-center font-mono text-2xl tracking-[0.5em] text-[var(--text-primary)] focus:outline-none"
            />
            {personalPinChallengeError && (
              <p role="alert" className="text-xs font-medium text-[var(--accent-text)]">
                {personalPinChallengeError}
              </p>
            )}
            <button
              type="submit"
              disabled={personalPinChallengeDraft.length !== 4}
              className="hw-btn btn-accent min-h-[48px] w-full rounded-xl text-sm font-bold disabled:opacity-45"
            >
              Unlock
            </button>
            <button
              type="button"
              onClick={() => {
                clearMemberId();
                setMemberId(null);
              }}
              className="min-h-[40px] w-full text-xs font-medium text-[var(--text-muted)] hover:text-[var(--text-primary)]"
            >
              Not {currentMember.name}? Switch family member
            </button>
          </form>
        </div>
      </main>
    );
  }

  // Gate 3: Main Stereo Radio Screen
  const currentNotifyMode: NotifyMode = currentMember.notifyMode ?? 'all';
  const djFilteredDrops =
    hiddenDjIds.length === 0
      ? drops
      : drops.filter((d) => !hiddenDjIds.includes(d.djMemberId));
  const queueEligibleDrops = djFilteredDrops.filter((d) => !currentExcludedSet.has(d.id));
  const excludedDropsForMember = drops.filter((d) => currentExcludedSet.has(d.id));
  const { unheardTotal, unheardPickedForYou } = getUnheardStats(
    queueEligibleDrops,
    currentMember.id,
    currentHeardSet
  );
  const visibleDrops = filterDropsByTab(djFilteredDrops, activeTab, currentMember.id);
  const vaultedCount = drops.filter((d) => d.inVault).length;
  const showEnableAlertsBanner =
    !dismissedAlertBanner &&
    isPushSupported() &&
    isPushConfigured() &&
    !isPushSubscribed &&
    currentNotifyMode !== 'none' &&
    pushPermission !== 'denied';

  const tabCounts: Record<FeedTab, number> = {
    on_air: filterDropsByTab(djFilteredDrops, 'on_air', currentMember.id).length,
    picked_for_me: filterDropsByTab(djFilteredDrops, 'picked_for_me', currentMember.id).length,
    vault: filterDropsByTab(djFilteredDrops, 'vault', currentMember.id).length,
  };

  const featuredDrops = visibleDrops.slice(0, FEATURED_CARD_COUNT);
  const olderDrops = visibleDrops.slice(FEATURED_CARD_COUNT);
  const normalizedFilter = queueFilterText.trim().toLowerCase();
  const filteredOlderDrops = normalizedFilter
    ? olderDrops.filter((d) => {
        const djName = getMemberById(members, d.djMemberId)?.name?.toLowerCase() ?? '';
        return (
          d.title.toLowerCase().includes(normalizedFilter) ||
          d.artist.toLowerCase().includes(normalizedFilter) ||
          djName.includes(normalizedFilter)
        );
      })
    : olderDrops;

  const activeTabLabel = FEED_TABS.find((t) => t.id === activeTab)?.label ?? 'On Air';
  const youtubePlaylistUrl = buildYouTubePlaylistUrl(visibleDrops);
  const chromeFallbackLink = pushRecommendChrome ? chromeIntentUrl : null;

  const handleCopyTracklist = async () => {
    const text = buildPlainTextTracklist(visibleDrops, members, activeTabLabel);
    try {
      await navigator.clipboard.writeText(text);
      setExportFeedback('Tracklist copied!');
    } catch {
      setExportFeedback('Could not copy');
    }
    setIsExportMenuOpen(false);
    window.setTimeout(() => setExportFeedback(null), 2400);
  };

  const handleDownloadCsv = () => {
    const csv = buildCsvTracklist(visibleDrops, members, currentMusicApp.id);
    const slug = activeTabLabel.toLowerCase().replace(/\s+/g, '-');
    downloadTextFile(`dadrocks-fm-${slug}.csv`, csv, 'text/csv;charset=utf-8');
    setExportFeedback('CSV downloaded!');
    setIsExportMenuOpen(false);
    window.setTimeout(() => setExportFeedback(null), 2400);
  };

  return (
    <div
      className="min-h-dvh"
      style={{ paddingBottom: 'calc(7rem + env(safe-area-inset-bottom, 0px))' }}
    >
      {persistentAudioElement}

      <StationHeader
        currentMember={currentMember}
        currentApp={currentMusicApp}
        currentThemeId={themeId}
        isPlaying={isPlaying}
        isPushSubscribed={isPushSubscribed}
        notifyMode={currentNotifyMode}
        onSelectTheme={handleSelectTheme}
        onOpenSettings={() => {
          setPushNotice(null);
          setPushRecommendChrome(false);
          setIsSettingsOpen(true);
        }}
      />

      <main className="mx-auto max-w-5xl space-y-5 px-4 pt-5 sm:space-y-6 sm:px-6 sm:pt-6">
        {showEnableAlertsBanner && (
          <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--surface)] px-4 py-2.5">
            <div className="flex items-center justify-between gap-3">
              <div className="flex min-w-0 items-center gap-2.5">
                <BellRing className="h-4 w-4 shrink-0 text-[var(--accent-text)]" />
                <p className="text-xs text-[var(--text-secondary)]">
                  Turn on drop alerts so your phone pings when family adds a song.
                </p>
              </div>
              <div className="flex shrink-0 items-center gap-1.5">
                <button
                  type="button"
                  disabled={pushBusy}
                  onClick={() => void handleEnablePush()}
                  className="hw-btn inline-flex min-h-[34px] items-center gap-1.5 rounded-lg border border-[var(--accent-border)] bg-[var(--accent-soft)] px-3 py-1 text-xs font-bold text-[var(--accent-text)] disabled:opacity-50"
                >
                  {pushBusy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : 'Turn On'}
                </button>
                <button
                  type="button"
                  aria-label="Dismiss alert reminder"
                  onClick={() => setDismissedAlertBanner(true)}
                  className="flex h-8 w-8 items-center justify-center rounded-lg text-[var(--text-muted)] hover:bg-[var(--surface-elevated)] hover:text-[var(--text-primary)]"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
            {pushNotice && (
              <p className="mt-2 text-xs leading-relaxed text-[var(--accent-text)]">{pushNotice}</p>
            )}
            {chromeFallbackLink && (
              <a
                href={chromeFallbackLink}
                className="hw-btn mt-2 inline-flex min-h-[34px] items-center gap-1.5 rounded-lg border border-[var(--accent-border)] bg-[var(--accent-soft)] px-3 py-1 text-xs font-bold text-[var(--accent-text)]"
              >
                <ExternalLink className="h-3.5 w-3.5" />
                <span>Open in Chrome</span>
              </a>
            )}
          </div>
        )}

        {justPostedDrop && (
          <section
            aria-label="Share your new drop"
            className="flex flex-col gap-3 rounded-xl border border-[var(--accent-border)] bg-[var(--surface)] px-4 py-3.5 sm:flex-row sm:items-center sm:justify-between"
          >
            <div className="min-w-0">
              <p className="text-sm font-semibold text-[var(--text-primary)]">
                &ldquo;{justPostedDrop.title}&rdquo; is now On Air
              </p>
              <p className="mt-0.5 text-xs text-[var(--text-secondary)]">
                Family alerts sent — or share a direct link to the group chat.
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
                className="hw-btn btn-accent inline-flex min-h-[38px] items-center gap-2 rounded-lg px-3.5 py-1.5 text-xs font-bold"
              >
                {postShareStatus ? (
                  <>
                    <Check className="h-3.5 w-3.5" />
                    <span>{postShareStatus}</span>
                  </>
                ) : (
                  <>
                    <Share2 className="h-3.5 w-3.5" />
                    <span>Share Link</span>
                  </>
                )}
              </button>
              <button
                type="button"
                onClick={() => setJustPostedDrop(null)}
                aria-label="Dismiss share banner"
                className="flex h-9 w-9 items-center justify-center rounded-lg text-[var(--text-secondary)] hover:bg-[var(--surface-elevated)]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          </section>
        )}

        <StationRequestBanner
          request={stationRequest}
          isDad={currentMember.id === 'dad'}
          onSaveRequest={handleSaveStationRequest}
        />

        <HeroPlayerCard
          members={members}
          currentMemberId={currentMember.id}
          musicApp={currentMusicApp}
          drops={drops}
          heardSet={currentHeardSet}
          unheardTotal={unheardTotal}
          unheardPickedForYou={unheardPickedForYou}
          playbackMode={playbackMode}
          loopEnabled={loopEnabled}
          onChangePlaybackMode={handleChangePlaybackMode}
          onToggleLoop={handleToggleLoop}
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
          isActiveDropExcluded={Boolean(activeDrop && currentExcludedSet.has(activeDrop.id))}
          onToggleExcludeDrop={toggleExcludeDropFromQueue}
          onOpenExternalSong={() => {
            pausePlayback();
            if (activeDrop) markDropHeard(activeDrop.id);
          }}
          onYouTubeTimeUpdate={(cur, dur) => {
            setElapsedSec(cur);
            setClipDurationSec(dur);
          }}
          onYouTubeStateChange={(playing) => setIsPlaying(playing)}
          onYouTubeEnded={handleYouTubeEnded}
          onYouTubeError={handleYouTubeError}
        />

        <section aria-label="Radio drop feed" className="pt-1">
          {isDev && devSyncError && (
            <div
              role="alert"
              className="mb-3 flex items-center justify-between gap-2 rounded-xl border border-amber-500/40 bg-amber-500/10 px-3.5 py-2 text-xs text-amber-200"
            >
              <span className="font-mono break-all">DEV SYNC: {devSyncError}</span>
              <button
                type="button"
                onClick={() => setDevSyncError(null)}
                className="shrink-0 rounded-md border border-amber-400/30 px-2 py-0.5 text-[11px] font-semibold hover:bg-amber-400/20"
              >
                Dismiss
              </button>
            </div>
          )}

          {/* Filter Out Specific DJs (Applies to Feed + Tune In / Drive Loop) */}
          <div className="mb-3 flex flex-wrap items-center gap-1.5">
            <span className="mr-1 font-mono text-[10px] uppercase tracking-wider text-[var(--text-muted)]">
              Filter DJs:
            </span>
            {members.map((m) => {
              const isHidden = hiddenDjIds.includes(m.id);
              return (
                <button
                  key={m.id}
                  type="button"
                  aria-pressed={!isHidden}
                  onClick={() => toggleHiddenDj(m.id)}
                  title={isHidden ? `Show ${m.name}'s drops` : `Hide ${m.name}'s drops`}
                  className={`min-h-[30px] rounded-full border px-2.5 py-0.5 text-[11px] font-semibold transition-colors ${
                    isHidden
                      ? 'border-[var(--border-subtle)] bg-[var(--surface-inset)] text-[var(--text-muted)] line-through opacity-55 hover:opacity-85'
                      : 'border-[var(--border-strong)] bg-[var(--surface)] text-[var(--text-secondary)] hover:border-[var(--accent-border)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  {m.name}
                </button>
              );
            })}
            {hiddenDjIds.length > 0 && (
              <button
                type="button"
                onClick={clearHiddenDjs}
                className="min-h-[30px] rounded-full border border-[var(--accent-border)] bg-[var(--accent-soft)] px-2.5 py-0.5 text-[11px] font-semibold text-[var(--accent-text)]"
              >
                Show All
              </button>
            )}
          </div>

          {/* Feed Tabs + Playlist Export Control */}
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
            <div
              role="tablist"
              aria-label="Station feeds"
              className="grid flex-1 grid-cols-3 gap-1.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-inset)] p-1"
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
                      setShowFullQueue(false);
                      setQueueFilterText('');
                      setIsExportMenuOpen(false);
                    }}
                    className={`flex min-h-[42px] items-center justify-center gap-1.5 rounded-lg border px-2 py-2 text-xs font-semibold transition-colors sm:text-sm ${
                      selected
                        ? 'border-[var(--accent-border)] bg-[var(--accent-soft)] text-[var(--accent-text)]'
                        : 'border-transparent text-[var(--text-secondary)] hover:bg-[var(--surface)] hover:text-[var(--text-primary)]'
                    }`}
                  >
                    <span className="whitespace-nowrap">{tab.label}</span>
                    <span className="font-mono text-[10.5px] tabular-nums opacity-75">
                      {tabCounts[tab.id]}
                    </span>
                  </button>
                );
              })}
            </div>

            {visibleDrops.length > 0 && (
              <div className="relative self-end sm:self-auto">
                <button
                  type="button"
                  onClick={() => setIsExportMenuOpen((o) => !o)}
                  className="hw-btn inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--surface)] px-3.5 text-xs font-semibold text-[var(--text-secondary)] hover:border-[var(--accent-border)] hover:text-[var(--accent-text)]"
                >
                  <ListMusic className="h-4 w-4 text-[var(--accent-text)]" />
                  <span>{exportFeedback || 'Export Playlist'}</span>
                </button>

                {isExportMenuOpen && (
                  <div className="cassette-card absolute right-0 top-12 z-30 w-60 rounded-xl p-2 shadow-2xl">
                    <p className="px-2.5 pb-1.5 font-mono text-[10px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                      Export {activeTabLabel} ({visibleDrops.length})
                    </p>
                    {youtubePlaylistUrl && (
                      <a
                        href={youtubePlaylistUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        onClick={() => setIsExportMenuOpen(false)}
                        className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-xs font-semibold text-[var(--text-primary)] hover:bg-[var(--surface-elevated)]"
                      >
                        <ExternalLink className="h-3.5 w-3.5 text-[var(--accent-text)]" />
                        <span>Open YouTube Playlist</span>
                      </a>
                    )}
                    <button
                      type="button"
                      onClick={() => void handleCopyTracklist()}
                      className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-xs font-semibold text-[var(--text-primary)] hover:bg-[var(--surface-elevated)]"
                    >
                      <Copy className="h-3.5 w-3.5 text-[var(--accent-text)]" />
                      <span>Copy Tracklist</span>
                    </button>
                    <button
                      type="button"
                      onClick={handleDownloadCsv}
                      className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-xs font-semibold text-[var(--text-primary)] hover:bg-[var(--surface-elevated)]"
                    >
                      <Download className="h-3.5 w-3.5 text-[var(--accent-text)]" />
                      <span>Download CSV (Spotify / Apple)</span>
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>

          {isLoadingFeed ? (
            <div
              role="status"
              className="cassette-card mt-5 flex flex-col items-center justify-center rounded-2xl px-6 py-12 text-center"
            >
              <Loader2 className="h-5 w-5 animate-spin text-[var(--accent-text)]" />
              <p className="mt-3 text-sm text-[var(--text-secondary)]">Tuning into 19.76 FM…</p>
            </div>
          ) : feedError ? (
            <div
              role="alert"
              className="cassette-card mt-5 flex flex-col items-center justify-center rounded-2xl px-6 py-10 text-center"
            >
              <p className="text-sm text-[var(--accent-text)]">{feedError}</p>
              <button
                type="button"
                onClick={() => supabaseClient && void loadStationData(supabaseClient)}
                className="hw-btn btn-accent mt-4 inline-flex min-h-[42px] items-center gap-2 rounded-lg px-4 py-2 text-xs font-bold"
              >
                <RefreshCw className="h-4 w-4" />
                Retry Connection
              </button>
            </div>
          ) : visibleDrops.length > 0 ? (
            <div role="tabpanel" className="mt-5 space-y-5">
              {/* Top 6 Newest Drops as Full Cards */}
              <div className="grid grid-cols-1 items-start gap-4 md:grid-cols-2 md:gap-5">
                {featuredDrops.map((drop) => (
                  <DropCard
                    key={drop.id}
                    drop={drop}
                    members={members}
                    currentMember={currentMember}
                    musicApp={currentMusicApp}
                    vaultedCount={vaultedCount}
                    majorityThreshold={isDev ? 1 : majorityThreshold}
                    isDev={isDev}
                    isPlayingThisDrop={isPlaying && activeDrop?.id === drop.id}
                    activeReplyId={activeReplyId}
                    isHeard={currentHeardSet.has(drop.id)}
                    onPlayDrop={handlePlaySingleDrop}
                    onOpenExternalSong={() => {
                      pausePlayback();
                      markDropHeard(drop.id);
                    }}
                    onVoteVault={handleVoteVault}
                    isExcludedFromQueue={currentExcludedSet.has(drop.id)}
                    onToggleExcludeFromQueue={toggleExcludeDropFromQueue}
                    onDeleteDrop={handleDeleteDrop}
                    onEditDrop={isDev ? setEditingDrop : undefined}
                    onToggleReaction={handleToggleReaction}
                    onSubmitVoiceReply={handleSubmitVoiceReply}
                    onPlayVoiceReply={handlePlayVoiceReply}
                    onShareDrop={handleShareDrop}
                  />
                ))}
              </div>

              {/* Show Full Queue Toggle + Spotify-style Compact Horizontal Cards for up to 250 tracks */}
              {olderDrops.length > 0 && (
                <div className="space-y-3 pt-1">
                  <button
                    type="button"
                    onClick={() => {
                      playDeckClick();
                      setShowFullQueue((open) => !open);
                    }}
                    className="hw-btn flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--surface)] px-4 py-3 text-sm font-semibold text-[var(--text-primary)] hover:border-[var(--accent-border)] hover:text-[var(--accent-text)]"
                  >
                    {showFullQueue ? (
                      <>
                        <ChevronUp className="h-4 w-4 text-[var(--accent-text)]" />
                        <span>Hide full queue</span>
                      </>
                    ) : (
                      <>
                        <ChevronDown className="h-4 w-4 text-[var(--accent-text)]" />
                        <span>
                          Show full queue ({olderDrops.length} more{' '}
                          {olderDrops.length === 1 ? 'track' : 'tracks'})
                        </span>
                      </>
                    )}
                  </button>

                  {showFullQueue && (
                    <div className="space-y-2.5">
                      {olderDrops.length >= 6 && (
                        <div className="relative">
                          <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--text-muted)]" />
                          <input
                            type="text"
                            value={queueFilterText}
                            onChange={(e) => setQueueFilterText(e.target.value)}
                            placeholder={`Filter ${olderDrops.length} tracks by song, artist, or DJ…`}
                            className="min-h-[42px] w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-inset)] pl-10 pr-3.5 text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--accent-border)] focus:outline-none"
                          />
                        </div>
                      )}

                      <div className="space-y-2">
                        {filteredOlderDrops.map((drop, idx) =>
                          expandedRowIds.has(drop.id) ? (
                            <DropCard
                              key={drop.id}
                              drop={drop}
                              members={members}
                              currentMember={currentMember}
                              musicApp={currentMusicApp}
                              vaultedCount={vaultedCount}
                              majorityThreshold={isDev ? 1 : majorityThreshold}
                    isDev={isDev}
                              isPlayingThisDrop={isPlaying && activeDrop?.id === drop.id}
                              activeReplyId={activeReplyId}
                              isHeard={currentHeardSet.has(drop.id)}
                              onPlayDrop={handlePlaySingleDrop}
                              onOpenExternalSong={() => {
                                pausePlayback();
                                markDropHeard(drop.id);
                              }}
                              onVoteVault={handleVoteVault}
                              isExcludedFromQueue={currentExcludedSet.has(drop.id)}
                    onToggleExcludeFromQueue={toggleExcludeDropFromQueue}
                    onDeleteDrop={handleDeleteDrop}
                    onEditDrop={isDev ? setEditingDrop : undefined}
                              onToggleReaction={handleToggleReaction}
                              onSubmitVoiceReply={handleSubmitVoiceReply}
                              onPlayVoiceReply={handlePlayVoiceReply}
                              onShareDrop={handleShareDrop}
                              onCollapseRow={() =>
                                setExpandedRowIds((prev) => {
                                  const next = new Set(prev);
                                  next.delete(drop.id);
                                  return next;
                                })
                              }
                            />
                          ) : (
                            <CompactDropRow
                              key={drop.id}
                              drop={drop}
                              indexNumber={FEATURED_CARD_COUNT + idx + 1}
                              members={members}
                              currentMemberId={currentMember.id}
                              musicApp={currentMusicApp}
                              isPlayingThisDrop={isPlaying && activeDrop?.id === drop.id}
                              isHeard={currentHeardSet.has(drop.id)}
                              onPlayDrop={handlePlaySingleDrop}
                              onExpandDrop={(id) =>
                                setExpandedRowIds((prev) => new Set(prev).add(id))
                              }
                              onOpenExternalSong={() => {
                                pausePlayback();
                                markDropHeard(drop.id);
                              }}
                            />
                          )
                        )}
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>
          ) : (
            <div
              role="tabpanel"
              className="cassette-card mt-5 flex flex-col items-center justify-center rounded-2xl px-6 py-12 text-center"
            >
              <div className="flex h-11 w-11 items-center justify-center rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-inset)] text-[var(--accent-text)]">
                {activeTab === 'vault' ? (
                  <Lock className="h-5 w-5" />
                ) : activeTab === 'picked_for_me' ? (
                  <Sparkles className="h-5 w-5" />
                ) : (
                  <Radio className="h-5 w-5" />
                )}
              </div>
              <h2 className="mt-3 font-display text-xl font-semibold text-[var(--text-primary)]">
                {activeTab === 'picked_for_me'
                  ? `No tracks picked for ${currentMember.name} yet`
                  : activeTab === 'vault'
                    ? 'The Vault is empty'
                    : 'Side A · Track 01 is waiting'}
              </h2>
              <p className="mt-1.5 max-w-sm text-sm text-[var(--text-secondary)]">
                {activeTab === 'picked_for_me'
                  ? 'When someone tags you on a song, it shows up here and plays first.'
                  : activeTab === 'vault'
                    ? `Vote to lock favorite drops in The Vault (${majorityThreshold} of ${members.length} family votes) to preserve voice intros and tracks forever (up to ${MAX_VAULTED_DROPS}).`
                    : 'Record a quick voice intro and drop the first song on DadRocks.FM.'}
              </p>
              {activeTab === 'on_air' ? (
                <button
                  type="button"
                  onClick={handleOpenDropModal}
                  className="hw-btn btn-accent mt-5 inline-flex min-h-[44px] items-center gap-2 rounded-xl px-5 py-2.5 text-xs font-bold"
                >
                  <Mic className="h-4 w-4" />
                  Drop Track 01
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => setActiveTab('on_air')}
                  className="hw-btn mt-5 min-h-[42px] rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-elevated)] px-4 py-2 text-xs font-semibold text-[var(--text-primary)]"
                >
                  Back to On Air
                </button>
              )}
            </div>
          )}
        </section>
      </main>

      <div
        className="pointer-events-none fixed inset-x-0 z-40 flex justify-center px-4 sm:justify-end sm:px-6"
        style={{ bottom: 'calc(1.25rem + env(safe-area-inset-bottom, 0px))' }}
      >
        <button
          type="button"
          onClick={handleOpenDropModal}
          className="hw-btn pointer-events-auto flex min-h-[50px] items-center gap-2.5 whitespace-nowrap rounded-full border px-5 py-3 text-sm font-bold shadow-[0_12px_28px_-6px_rgba(0,0,0,0.65)] hover:brightness-110"
          style={{
            backgroundColor: 'var(--fab-bg)',
            color: 'var(--fab-fg)',
            borderColor: 'var(--fab-border)',
          }}
        >
          <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: 'var(--rec-dot)' }} />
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
        dropsUsedToday={dropsUsedToday}
        dailyDropLimit={DAILY_DROP_LIMIT}
        isDev={isDev}
        hasUnlimitedDrops={hasUnlimitedDrops}
        nextDropResetLabel={nextDropResetLabel}
        initialSharedUrl={incomingSharedUrl}
        onConsumeSharedUrl={() => setIncomingSharedUrl(null)}
        onCyclePrompt={() => setComposerPromptIndex((prev) => prev + 1)}
        isReplayingPreview={isReplayingModalClip}
        onReplayRecording={handleReplayModalRecording}
        onStopReplayRecording={handleStopModalReplay}
        onSubmitDrop={handleSubmitNewDrop}
        onClose={() => setIsDropModalOpen(false)}
      />

      <EditDropModal
        drop={editingDrop}
        djName={editingDrop ? (getMemberById(members, editingDrop.djMemberId)?.name ?? 'Family') : 'Family'}
        supabaseClient={supabaseClient}
        isReplayingPreview={isReplayingModalClip}
        onReplayRecording={handleReplayModalRecording}
        onStopReplayRecording={handleStopModalReplay}
        onSave={handleUpdateDropTrack}
        onClose={() => setEditingDrop(null)}
      />

      <SettingsModal
        isOpen={isSettingsOpen}
        members={members}
        currentMemberId={currentMember.id}
        currentMusicApp={currentMusicApp.id}
        currentThemeId={themeId}
        verifiedMemberPins={verifiedMemberPins}
        notifyMode={currentNotifyMode}
        isPushSubscribed={isPushSubscribed}
        pushPermission={pushPermission}
        pushConfigured={isPushConfigured()}
        pushBusy={pushBusy}
        pushNotice={pushNotice}
        chromeFallbackUrl={chromeFallbackLink}
        deckSfxEnabled={deckSfxEnabled}
        isDev={isDev}
        canDevSwitch={devSessionActive && devModeEnabled}
        showDevControls={isDevAccount || devSessionActive}
        devModeEnabled={devModeEnabled}
        onToggleDevMode={toggleDevMode}
        devSyncError={devSyncError}
        onTestHeardSync={handleTestHeardSync}
        excludedDrops={excludedDropsForMember}
        onRestoreExcludedDrop={toggleExcludeDropFromQueue}
        onClearExcludedDrops={clearExcludedDrops}
        onSelectMember={handleSelectMemberInSettings}
        onUpdatePersonalPin={handleUpdatePersonalPin}
        onAddFamilyMember={handleAddFamilyMember}
        onSelectMusicApp={handleSelectMusicAppInSettings}
        onSelectTheme={handleSelectTheme}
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