import type { RadioDrop } from '../types/radio';

const wavUrlCache = new Map<string, string>();

/**
 * Pure PCM WAV encoder (NO Web Audio API).
 * Generates compact, genuine HTML5-playable WAV Blob URLs for Pass 2 mock DJ intros
 * and 30-second song previews so the single persistent <audio playsInline /> element
 * runs real playback, timing, and onEnded events reliably offline and on iOS/CarPlay.
 */
function encodeMono8BitWav(
  durationSec: number,
  sampleRate: number,
  frequencies: readonly number[],
  amplitude: number,
  pulseHz: number
): Blob {
  const numSamples = Math.max(1, Math.floor(durationSec * sampleRate));
  const dataByteLength = numSamples;
  const buffer = new ArrayBuffer(44 + dataByteLength);
  const view = new DataView(buffer);

  const writeString = (offset: number, str: string) => {
    for (let i = 0; i < str.length; i += 1) {
      view.setUint8(offset + i, str.charCodeAt(i));
    }
  };

  writeString(0, 'RIFF');
  view.setUint32(4, 36 + dataByteLength, true);
  writeString(8, 'WAVE');
  writeString(12, 'fmt ');
  view.setUint32(16, 16, true); // PCM chunk size
  view.setUint16(20, 1, true); // PCM format
  view.setUint16(22, 1, true); // mono
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate, true); // byteRate (8-bit mono)
  view.setUint16(32, 1, true); // blockAlign
  view.setUint16(34, 8, true); // bitsPerSample
  writeString(36, 'data');
  view.setUint32(40, dataByteLength, true);

  const out = new Uint8Array(buffer, 44);
  const twoPi = Math.PI * 2;
  const fadeSamples = Math.min(Math.floor(sampleRate * 0.35), Math.floor(numSamples / 3));

  for (let i = 0; i < numSamples; i += 1) {
    const t = i / sampleRate;
    let env = 1;
    if (i < fadeSamples) {
      env = i / Math.max(1, fadeSamples);
    } else if (i > numSamples - fadeSamples) {
      env = (numSamples - i) / Math.max(1, fadeSamples);
    }

    const tremolo = 0.72 + 0.28 * Math.sin(twoPi * pulseHz * t);
    let sample = 0;
    for (let f = 0; f < frequencies.length; f += 1) {
      sample += Math.sin(twoPi * frequencies[f] * t) / frequencies.length;
    }

    const scaled = sample * amplitude * env * tremolo;
    const pcm8 = Math.max(0, Math.min(255, Math.round((scaled * 0.5 + 0.5) * 255)));
    out[i] = pcm8;
  }

  return new Blob([buffer], { type: 'audio/wav' });
}

const GENRE_CHORDS: Record<RadioDrop['genre'], readonly number[]> = {
  Emo: [220, 277.18, 329.63],
  Indie: [196, 246.94, 293.66],
  Country: [196, 246.94, 392],
  Rock: [146.83, 220, 293.66],
  Original: [164.81, 246.94, 329.63],
};

export function getMockClipAudioUrl(
  genre: RadioDrop['genre'],
  kind: 'intro' | 'preview',
  durationSec: number
): string {
  if (typeof window === 'undefined' || typeof URL === 'undefined' || !URL.createObjectURL) {
    return '';
  }

  const key = `${genre}:${kind}:${durationSec}`;
  const cached = wavUrlCache.get(key);
  if (cached) return cached;

  const baseFreqs = GENRE_CHORDS[genre] ?? GENRE_CHORDS.Rock;
  const freqs = kind === 'intro' ? baseFreqs : baseFreqs.map((f) => f * 1.25);
  const blob = encodeMono8BitWav(
    durationSec,
    8000,
    freqs,
    kind === 'intro' ? 0.24 : 0.34,
    kind === 'intro' ? 0.55 : 1.1
  );
  const url = URL.createObjectURL(blob);
  wavUrlCache.set(key, url);
  return url;
}

/**
 * Tiny 100ms silent WAV data URI used to synchronously unlock HTML5 <audio> inside
 * the user's tap/click handler on iOS Safari before async clip loading.
 */
export const SILENT_UNLOCK_WAV_DATA_URI =
  'data:audio/wav;base64,UklGRigAAABXQVZFZm10IBIAAAABAAEARKwAAIhYAQACABAAAABkYXRhAgAAAAEA';
