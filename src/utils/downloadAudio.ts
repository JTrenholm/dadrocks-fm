import { getAudioFileExtension } from './supabaseMappers';

const KNOWN_AUDIO_EXTENSIONS = new Set(['m4a', 'mp3', 'wav', 'ogg', 'webm', 'aac']);

function sanitizeFilenamePart(value: string, fallback: string, maxLen: number): string {
  const cleaned = value
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, maxLen)
    .replace(/-+$/, '');
  return cleaned || fallback;
}

function inferExtensionFromUrl(url: string): string | null {
  try {
    const pathname = new URL(url).pathname;
    const match = pathname.match(/\.([a-z0-9]{2,5})$/i);
    if (!match) return null;
    const ext = match[1].toLowerCase();
    return KNOWN_AUDIO_EXTENSIONS.has(ext) ? ext : null;
  } catch {
    return null;
  }
}

export function buildAudioDownloadFilename(params: {
  djName: string;
  title: string;
  url: string;
  mimeType?: string | null;
  suffix?: string;
}): string {
  const djPart = sanitizeFilenamePart(params.djName, 'Family', 24);
  const titlePart = sanitizeFilenamePart(params.title, 'Track', 44);
  const suffixPart = params.suffix ? `-${sanitizeFilenamePart(params.suffix, '', 18)}` : '';

  const urlExt = inferExtensionFromUrl(params.url);
  const ext =
    params.mimeType && params.mimeType.trim().length > 0
      ? getAudioFileExtension(params.mimeType)
      : urlExt ?? 'm4a';

  return `DadRocks-${djPart}-${titlePart}${suffixPart}.${ext}`;
}

/**
 * Downloads a cross-origin Supabase Storage audio clip as a Blob.
 * Uses native Web Share (`navigator.share({ files })`) on mobile/iOS when supported so iPhone
 * opens the native "Save to Files" sheet; falls back to an object-URL `<a download>` click.
 */
export async function downloadAudioFile(params: {
  url: string;
  djName: string;
  title: string;
  mimeType?: string | null;
  suffix?: string;
}): Promise<'shared' | 'downloaded'> {
  const response = await fetch(params.url);
  if (!response.ok) {
    throw new Error(`Audio download failed (${response.status})`);
  }

  const blob = await response.blob();
  const resolvedMime =
    params.mimeType || blob.type || response.headers.get('content-type') || 'audio/mp4';
  const filename = buildAudioDownloadFilename({
    ...params,
    mimeType: params.mimeType || blob.type || response.headers.get('content-type'),
  });

  if (
    typeof File !== 'undefined' &&
    typeof navigator !== 'undefined' &&
    typeof navigator.share === 'function' &&
    typeof navigator.canShare === 'function'
  ) {
    const file = new File([blob], filename, { type: resolvedMime });
    let canShareFiles = false;
    try {
      canShareFiles = navigator.canShare({ files: [file] });
    } catch {
      canShareFiles = false;
    }

    if (canShareFiles) {
      try {
        await navigator.share({
          files: [file],
          title: `${params.djName} — ${params.title}`,
        });
        return 'shared';
      } catch (err) {
        if (err instanceof DOMException && err.name === 'AbortError') {
          return 'shared';
        }
        // Fall through to object-URL download if share fails
      }
    }
  }

  const objectUrl = URL.createObjectURL(blob);
  try {
    const anchor = document.createElement('a');
    anchor.href = objectUrl;
    anchor.download = filename;
    anchor.rel = 'noopener noreferrer';
    anchor.style.display = 'none';
    document.body.appendChild(anchor);
    anchor.click();
    document.body.removeChild(anchor);
  } finally {
    window.setTimeout(() => URL.revokeObjectURL(objectUrl), 1500);
  }

  return 'downloaded';
}
