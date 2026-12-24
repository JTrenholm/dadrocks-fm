import type { DropComposeMode, StationRequest } from '../types/radio';

/**
 * Exact codec priority order required for iPhone (Safari/iOS) + Android compatibility.
 */
export const RECORDER_MIME_PRIORITY = [
  'audio/mp4',
  'audio/webm;codecs=opus',
  'audio/webm',
] as const;

export const ON_AIR_PROMPTS = [
  'A song for a dusk drive',
  'A vocal performance that gives chills',
  'A lyric that hits like poetry',
  'An emo/indie classic that still holds up',
  'A 2 AM shift track',
] as const;

/**
 * Checks MediaRecorder.isTypeSupported in exact priority order:
 * 1. audio/mp4
 * 2. audio/webm;codecs=opus
 * 3. audio/webm
 * 4. '' (browser default)
 */
export function detectSupportedRecorderMimeType(
  isTypeSupported?: (mimeType: string) => boolean
): string {
  const checker =
    isTypeSupported ??
    (typeof MediaRecorder !== 'undefined' && typeof MediaRecorder.isTypeSupported === 'function'
      ? (mime: string) => MediaRecorder.isTypeSupported(mime)
      : null);

  if (!checker) {
    return '';
  }

  for (const mime of RECORDER_MIME_PRIORITY) {
    try {
      if (checker(mime)) {
        return mime;
      }
    } catch {
      // Ignore browser-specific errors and continue checking fallbacks
    }
  }

  return '';
}

export function getRecordingMaxSeconds(mode: DropComposeMode): number {
  return mode === 'own_take' ? 180 : 45;
}

export function getActiveComposerPrompt(
  stationRequest: StationRequest | null,
  promptIndex: number
): { label: string; text: string; isStationRequest: boolean } {
  if (stationRequest && stationRequest.text.trim().length > 0) {
    return {
      label: "Dad's Station Request",
      text: stationRequest.text.trim(),
      isStationRequest: true,
    };
  }

  const safeIndex =
    ((promptIndex % ON_AIR_PROMPTS.length) + ON_AIR_PROMPTS.length) % ON_AIR_PROMPTS.length;

  return {
    label: 'On-Air Prompt',
    text: ON_AIR_PROMPTS[safeIndex],
    isStationRequest: false,
  };
}

export function formatCountdown(secondsRemaining: number): string {
  const clamped = Math.max(0, Math.floor(secondsRemaining));
  const mins = Math.floor(clamped / 60);
  const secs = clamped % 60;
  return `${mins}:${secs.toString().padStart(2, '0')}`;
}
