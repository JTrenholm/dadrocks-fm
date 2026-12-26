import type { PlaybackContext, PlaybackMode, PlaybackPhase, RadioDrop } from '../types/radio';

export type NextPlaybackDecision =
  | { action: 'play_preview_after_pause'; delayMs: 500 }
  | { action: 'play_youtube_after_pause'; delayMs: 500 }
  | { action: 'advance_queue_after_pause'; delayMs: 500; nextIndex: number }
  | { action: 'stop_cleanly' };

export function canPlayTrackPreview(drop: RadioDrop, playbackMode: PlaybackMode): boolean {
  return playbackMode === 'full_radio' && !drop.isOriginal && Boolean(drop.previewUrl);
}

export function canPlayYouTubeAudio(drop: RadioDrop, playbackMode: PlaybackMode): boolean {
  return playbackMode === 'full_radio' && !drop.previewUrl && Boolean(drop.youtubeVideoId);
}

export function resolveInitialPhaseForDrop(
  drop: RadioDrop,
  playbackMode: PlaybackMode
): 'intro' | 'preview' | 'youtube' | null {
  if (drop.voiceIntroUrl) {
    return 'intro';
  }
  if (canPlayTrackPreview(drop, playbackMode)) {
    return 'preview';
  }
  if (canPlayYouTubeAudio(drop, playbackMode)) {
    return 'youtube';
  }
  return null;
}

export function resolveOnEndedTransition(params: {
  drop: RadioDrop;
  phase: PlaybackPhase;
  playbackMode: PlaybackMode;
  playContext: PlaybackContext;
  queueIndex: number;
  queueLength: number;
}): NextPlaybackDecision {
  const { drop, phase, playbackMode, playContext, queueIndex, queueLength } = params;

  if (phase === 'intro' && canPlayTrackPreview(drop, playbackMode)) {
    return { action: 'play_preview_after_pause', delayMs: 500 };
  }

  if (phase === 'intro' && canPlayYouTubeAudio(drop, playbackMode)) {
    return { action: 'play_youtube_after_pause', delayMs: 500 };
  }

  if (playContext === 'queue' && queueIndex + 1 < queueLength) {
    return { action: 'advance_queue_after_pause', delayMs: 500, nextIndex: queueIndex + 1 };
  }

  return { action: 'stop_cleanly' };
}