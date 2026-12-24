import type { PlaybackContext, PlaybackMode, PlaybackPhase, RadioDrop } from '../types/radio';

export type NextPlaybackDecision =
  | { action: 'play_preview_after_pause'; delayMs: 500 }
  | { action: 'advance_queue_after_pause'; delayMs: 500; nextIndex: number }
  | { action: 'stop_cleanly' };

export function canPlayTrackPreview(drop: RadioDrop, playbackMode: PlaybackMode): boolean {
  return playbackMode === 'full_radio' && !drop.isOriginal && Boolean(drop.previewUrl);
}

/**
 * Determines the starting clip phase when beginning a drop.
 * - Plays Phase A ('intro') whenever voiceIntroUrl is present.
 * - If no voiceIntroUrl exists (e.g. typed note only), skips to Phase B ('preview')
 *   if Full Radio + previewUrl + not original, otherwise returns null (nothing to play).
 */
export function resolveInitialPhaseForDrop(
  drop: RadioDrop,
  playbackMode: PlaybackMode
): 'intro' | 'preview' | null {
  if (drop.voiceIntroUrl) {
    return 'intro';
  }
  if (canPlayTrackPreview(drop, playbackMode)) {
    return 'preview';
  }
  return null;
}

/**
 * Pure state machine transition when the current HTML5 <audio> clip ends (`onEnded`).
 */
export function resolveOnEndedTransition(params: {
  drop: RadioDrop;
  phase: PlaybackPhase;
  playbackMode: PlaybackMode;
  playContext: PlaybackContext;
  queueIndex: number;
  queueLength: number;
}): NextPlaybackDecision {
  const { drop, phase, playbackMode, playContext, queueIndex, queueLength } = params;

  // Phase A ended -> consider Phase B (30s Preview)
  if (phase === 'intro' && canPlayTrackPreview(drop, playbackMode)) {
    return { action: 'play_preview_after_pause', delayMs: 500 };
  }

  // Otherwise Phase B ended, or DJ Intros Only, or no previewUrl / Original Take
  if (playContext === 'queue' && queueIndex + 1 < queueLength) {
    return { action: 'advance_queue_after_pause', delayMs: 500, nextIndex: queueIndex + 1 };
  }

  return { action: 'stop_cleanly' };
}
