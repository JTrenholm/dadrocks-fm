import { useEffect, useRef, useState } from 'react';

interface YTPlayerInstance {
  playVideo: () => void;
  pauseVideo: () => void;
  stopVideo: () => void;
  loadVideoById: (videoId: string) => void;
  getCurrentTime: () => number;
  getDuration: () => number;
  getIframe?: () => HTMLIFrameElement;
  destroy: () => void;
}

interface YTNamespace {
  Player: new (
    element: HTMLElement,
    options: {
      width?: string | number;
      height?: string | number;
      videoId: string;
      playerVars?: Record<string, string | number>;
      events?: {
        onReady?: (event: { target: YTPlayerInstance }) => void;
        onStateChange?: (event: { data: number; target: YTPlayerInstance }) => void;
        onError?: (event: { data: number }) => void;
      };
    }
  ) => YTPlayerInstance;
  PlayerState?: {
    ENDED: number;
    PLAYING: number;
    PAUSED: number;
  };
}

type WindowWithYT = Window & {
  YT?: YTNamespace;
  onYouTubeIframeAPIReady?: () => void;
};

let ytApiPromise: Promise<YTNamespace> | null = null;

function loadYouTubeIframeApi(): Promise<YTNamespace> {
  const w = window as WindowWithYT;
  if (w.YT && typeof w.YT.Player === 'function') {
    return Promise.resolve(w.YT);
  }
  if (ytApiPromise) return ytApiPromise;

  ytApiPromise = new Promise<YTNamespace>((resolve, reject) => {
    const prevReady = w.onYouTubeIframeAPIReady;
    w.onYouTubeIframeAPIReady = () => {
      if (typeof prevReady === 'function') prevReady();
      if (w.YT && typeof w.YT.Player === 'function') {
        resolve(w.YT);
      } else {
        reject(new Error('YouTube API failed to initialize'));
      }
    };

    const existing = document.querySelector('script[src="https://www.youtube.com/iframe_api"]');
    if (!existing) {
      const script = document.createElement('script');
      script.src = 'https://www.youtube.com/iframe_api';
      script.async = true;
      script.onerror = () => reject(new Error('Could not load YouTube player'));
      document.head.appendChild(script);
    }
  });

  return ytApiPromise;
}

interface YouTubeDeckPlayerProps {
  videoId: string;
  isPlaying: boolean;
  onTimeUpdate: (elapsedSec: number, durationSec: number) => void;
  onStateChange: (playing: boolean) => void;
  onEnded: () => void;
  onError: () => void;
}

export function YouTubeDeckPlayer({
  videoId,
  isPlaying,
  onTimeUpdate,
  onStateChange,
  onEnded,
  onError,
}: YouTubeDeckPlayerProps) {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const playerRef = useRef<YTPlayerInstance | null>(null);
  const readyRef = useRef(false);
  const currentVideoIdRef = useRef(videoId);
  const isPlayingPropRef = useRef(isPlaying);
  isPlayingPropRef.current = isPlaying;

  const callbacksRef = useRef({ onTimeUpdate, onStateChange, onEnded, onError });
  callbacksRef.current = { onTimeUpdate, onStateChange, onEnded, onError };

  const [embedWarning, setEmbedWarning] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    let pollId: number | null = null;
    setEmbedWarning(null);

    const startPolling = (player: YTPlayerInstance) => {
      if (pollId !== null) window.clearInterval(pollId);
      pollId = window.setInterval(() => {
        try {
          const cur = player.getCurrentTime();
          const dur = player.getDuration();
          if (Number.isFinite(cur) && Number.isFinite(dur) && dur > 0) {
            callbacksRef.current.onTimeUpdate(cur, dur);
          }
        } catch {
          // Ignore transient read errors
        }
      }, 500);
    };

    void loadYouTubeIframeApi()
      .then((YT) => {
        if (cancelled || !mountRef.current) return;
        mountRef.current.innerHTML = '';
        const target = document.createElement('div');
        mountRef.current.appendChild(target);

        const player = new YT.Player(target, {
          width: '100%',
          height: '175',
          videoId: currentVideoIdRef.current,
          playerVars: {
            autoplay: 1,
            playsinline: 1,
            rel: 0,
            modestbranding: 1,
            enablejsapi: 1,
            origin: window.location.origin,
          },
          events: {
            onReady: (ev) => {
              if (cancelled) return;
              readyRef.current = true;
              try {
                const iframe = ev.target.getIframe?.();
                iframe?.setAttribute('referrerpolicy', 'strict-origin-when-cross-origin');
                iframe?.setAttribute(
                  'allow',
                  'accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share'
                );
              } catch {
                // Ignore
              }
              startPolling(ev.target);
              if (isPlayingPropRef.current) {
                ev.target.playVideo();
              }
            },
            onStateChange: (ev) => {
              if (cancelled) return;
              if (ev.data === 1) {
                setEmbedWarning(null);
                callbacksRef.current.onStateChange(true);
              } else if (ev.data === 2) {
                callbacksRef.current.onStateChange(false);
              } else if (ev.data === 0) {
                callbacksRef.current.onEnded();
              }
            },
            onError: (ev) => {
              if (cancelled) return;
              const blocked = ev.data === 101 || ev.data === 150;
              setEmbedWarning(
                blocked
                  ? 'Uploader disabled in-app embed - tap Open on YouTube below.'
                  : 'YouTube playback unavailable in-app - tap Open on YouTube below.'
              );
              callbacksRef.current.onError();
            },
          },
        });

        playerRef.current = player;
      })
      .catch(() => {
        if (!cancelled) {
          setEmbedWarning('Could not load YouTube player - tap Open on YouTube below.');
          callbacksRef.current.onError();
        }
      });

    return () => {
      cancelled = true;
      readyRef.current = false;
      if (pollId !== null) window.clearInterval(pollId);
      try {
        playerRef.current?.destroy();
      } catch {
        // Ignore
      }
      playerRef.current = null;
    };
  }, []);

  useEffect(() => {
    if (videoId === currentVideoIdRef.current) return;
    currentVideoIdRef.current = videoId;
    setEmbedWarning(null);
    if (readyRef.current && playerRef.current) {
      try {
        playerRef.current.loadVideoById(videoId);
      } catch {
        // Ignore
      }
    }
  }, [videoId]);

  useEffect(() => {
    if (!readyRef.current || !playerRef.current) return;
    try {
      if (isPlaying) {
        playerRef.current.playVideo();
      } else {
        playerRef.current.pauseVideo();
      }
    } catch {
      // Ignore
    }
  }, [isPlaying]);

  return (
    <div className="mt-3 overflow-hidden rounded-lg border border-[var(--border-subtle)] bg-black">
      <div ref={mountRef} className="w-full" />
      {embedWarning && (
        <p className="bg-[var(--surface-inset)] px-3 py-2 text-[11px] font-medium text-[var(--accent-text)]">
          {embedWarning}
        </p>
      )}
    </div>
  );
}