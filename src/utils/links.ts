import type { InlineEmbed, MusicAppId, RadioDrop } from '../types/radio';

export interface SongLinkInput {
  title: string;
  artist: string;
  sourceUrl?: string;
  amazonUrl?: string;
  appleUrl?: string;
  spotifyUrl?: string;
  youtubeVideoId?: string;
}

function getHostname(url: string): string | null {
  try {
    return new URL(url).hostname.toLowerCase();
  } catch {
    return null;
  }
}

export function doesSourceUrlMatchApp(sourceUrl: string | undefined, app: MusicAppId): boolean {
  if (!sourceUrl) return false;
  const host = getHostname(sourceUrl);
  if (!host) return false;

  switch (app) {
    case 'amazon':
      return host === 'music.amazon.com' || host.startsWith('music.amazon.');
    case 'apple':
      return host === 'music.apple.com' || host.endsWith('.music.apple.com');
    case 'spotify':
      return host === 'open.spotify.com' || host === 'play.spotify.com';
    case 'youtube_music':
      return host === 'music.youtube.com';
    case 'tidal':
      return host === 'tidal.com' || host === 'listen.tidal.com' || host.endsWith('.tidal.com');
    case 'youtube':
      return (
        host === 'youtube.com' ||
        host === 'www.youtube.com' ||
        host === 'm.youtube.com' ||
        host === 'youtu.be'
      );
  }
}

/**
 * Pure Universal App Link Builder:
 * - If sourceUrl already matches the user's app domain, return sourceUrl.
 * - Amazon Music -> amazonUrl if present, else Amazon Music search URL
 * - Apple Music -> appleUrl if present, else Apple Music search URL
 * - Spotify -> spotifyUrl if present, else Spotify search URL
 * - YouTube Music -> YouTube Music search URL
 * - Tidal -> Tidal search URL
 * - YouTube -> watch URL if youtubeVideoId exists, else YouTube search URL
 */
export function buildUniversalSongLink(drop: SongLinkInput, musicApp: MusicAppId): string {
  if (drop.sourceUrl && doesSourceUrlMatchApp(drop.sourceUrl, musicApp)) {
    return drop.sourceUrl;
  }

  const query = encodeURIComponent(`${drop.artist} ${drop.title}`.trim());

  switch (musicApp) {
    case 'amazon':
      return drop.amazonUrl || `https://music.amazon.com/search/${query}`;
    case 'apple':
      return drop.appleUrl || `https://music.apple.com/us/search?term=${query}`;
    case 'spotify':
      return drop.spotifyUrl || `https://open.spotify.com/search/${query}`;
    case 'youtube_music':
      return `https://music.youtube.com/search?q=${query}`;
    case 'tidal':
      return `https://listen.tidal.com/search?q=${query}`;
    case 'youtube':
      return drop.youtubeVideoId
        ? `https://www.youtube.com/watch?v=${drop.youtubeVideoId}`
        : `https://www.youtube.com/results?search_query=${query}`;
  }
}

/**
 * Resolves the collapsible inline embed for "Play full song here".
 * - Apple Music chosen + appleUrl exists -> Apple Music embed iframe
 * - Else if youtubeVideoId exists -> clean YouTube embed iframe (?rel=0)
 */
export function getInlineEmbed(drop: RadioDrop, musicApp: MusicAppId): InlineEmbed | null {
  if (musicApp === 'apple' && drop.appleUrl && drop.appleUrl.startsWith('https://music.apple.com/')) {
    return {
      kind: 'apple',
      src: drop.appleUrl.replace('https://music.apple.com/', 'https://embed.music.apple.com/'),
      title: `${drop.title} by ${drop.artist} on Apple Music`,
    };
  }

  if (drop.youtubeVideoId) {
    return {
      kind: 'youtube',
      src: `https://www.youtube.com/embed/${drop.youtubeVideoId}?rel=0`,
      title: `${drop.title} by ${drop.artist} on YouTube`,
    };
  }

  return null;
}
