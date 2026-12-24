import type { RadioDrop } from '../types/radio';

export interface SharePayload {
  title: string;
  text: string;
  url: string;
}

export function buildFamilySharePayload(params: {
  drop: Pick<RadioDrop, 'title' | 'artist' | 'isOriginal' | 'originalTag'>;
  djName: string;
  pin: string;
  origin: string;
  pathname: string;
}): SharePayload {
  const { drop, djName, pin, origin, pathname } = params;
  const cleanOrigin = origin.replace(/\/$/, '');
  const cleanPath = pathname.startsWith('/') ? pathname : `/${pathname}`;
  const url = `${cleanOrigin}${cleanPath}#pin=${pin}`;

  const text = drop.isOriginal
    ? `${djName} just recorded an original ${drop.originalTag ?? 'porch'} take "${drop.title}" on DadRocks.FM — tune in:`
    : `${djName} just dropped "${drop.title}" by ${drop.artist} on DadRocks.FM — tune in:`;

  return {
    title: `DadRocks.FM — ${drop.title}`,
    text,
    url,
  };
}

export async function shareToFamilyChat(
  payload: SharePayload
): Promise<{ method: 'native' | 'clipboard' | 'cancelled' }> {
  if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
    try {
      await navigator.share({
        title: payload.title,
        text: payload.text,
        url: payload.url,
      });
      return { method: 'native' };
    } catch (err) {
      if (err instanceof Error && err.name === 'AbortError') {
        return { method: 'cancelled' };
      }
      // Fall through to clipboard fallback if native share is unavailable in context
    }
  }

  const combined = `${payload.text} ${payload.url}`;
  if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(combined);
      return { method: 'clipboard' };
    } catch {
      // Fall through to textarea copy fallback
    }
  }

  if (typeof document !== 'undefined') {
    const textarea = document.createElement('textarea');
    textarea.value = combined;
    textarea.setAttribute('readonly', '');
    textarea.style.position = 'fixed';
    textarea.style.opacity = '0';
    document.body.appendChild(textarea);
    textarea.select();
    try {
      document.execCommand('copy');
    } finally {
      document.body.removeChild(textarea);
    }
  }

  return { method: 'clipboard' };
}
