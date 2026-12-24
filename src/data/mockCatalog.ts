import type { RadioDrop } from '../types/radio';

export interface MockCatalogTrack {
  id: string;
  title: string;
  artist: string;
  genre: Exclude<RadioDrop['genre'], 'Original'>;
  coverArtUrl: string;
  appleUrl?: string;
  spotifyUrl?: string;
  amazonUrl?: string;
  youtubeVideoId?: string;
}

export const MOCK_SEARCH_CATALOG: readonly MockCatalogTrack[] = [
  {
    id: 'cat-1',
    title: 'The Night We Met',
    artist: 'Lord Huron',
    genre: 'Indie',
    coverArtUrl: '/src/assets/images/cover_indie_valley_1798086547205.jpg',
    appleUrl: 'https://music.apple.com/us/album/the-night-we-met/1440858697?i=1440859403',
    spotifyUrl: 'https://open.spotify.com/track/3hRV0jL3vUpRrcy398teAU',
    youtubeVideoId: 'KtlgYxa6BMU',
  },
  {
    id: 'cat-2',
    title: 'Transatlanticism',
    artist: 'Death Cab for Cutie',
    genre: 'Emo',
    coverArtUrl: '/src/assets/images/cover_emo_streetlight_1798086547449.jpg',
    appleUrl: 'https://music.apple.com/us/album/transatlanticism/718948085?i=718948272',
    spotifyUrl: 'https://open.spotify.com/track/0nmxH6IsSQVT1YEscb9tSR',
    youtubeVideoId: 'qNqQC7R_Me4',
  },
  {
    id: 'cat-3',
    title: 'Shake the Frost',
    artist: 'Tyler Childers',
    genre: 'Country',
    coverArtUrl: '/src/assets/images/cover_country_highway_1798086548718.jpg',
    appleUrl: 'https://music.apple.com/us/album/shake-the-frost-live/1436910388?i=1436910681',
    spotifyUrl: 'https://open.spotify.com/track/2vN0b6d2ogn72kL75EmN3v',
    youtubeVideoId: 'f4c9zA4Y3u4',
  },
  {
    id: 'cat-4',
    title: 'Fast Car',
    artist: 'Tracy Chapman',
    genre: 'Rock',
    coverArtUrl: '/src/assets/images/cover_vault_embers_1798086549249.jpg',
    appleUrl: 'https://music.apple.com/us/album/fast-car/207980134?i=207980151',
    spotifyUrl: 'https://open.spotify.com/track/2M9ro2krNb7nr7HSprkEgo',
    youtubeVideoId: 'AIOAlaACuv4',
  },
  {
    id: 'cat-5',
    title: 'Such Great Heights',
    artist: 'The Postal Service',
    genre: 'Indie',
    coverArtUrl: '/src/assets/images/cover_emo_streetlight_1798086547449.jpg',
    appleUrl: 'https://music.apple.com/us/album/such-great-heights/3184999?i=3184979',
    spotifyUrl: 'https://open.spotify.com/track/4G21jWo0Cm6lOIUNnZ2mUI',
    youtubeVideoId: '0wrsZog8qXg',
  },
  {
    id: 'cat-6',
    title: 'Black',
    artist: 'Pearl Jam',
    genre: 'Rock',
    coverArtUrl: '/src/assets/images/cover_rock_tubeamp_1798086549224.jpg',
    appleUrl: 'https://music.apple.com/us/album/black/425465247?i=425465257',
    spotifyUrl: 'https://open.spotify.com/track/5Xak5fmy089t0FYmh3VJiY',
    youtubeVideoId: 'qgaRVvAKoqQ',
  },
  {
    id: 'cat-7',
    title: 'Elephant',
    artist: 'Jason Isbell',
    genre: 'Country',
    coverArtUrl: '/src/assets/images/cover_vault_embers_1798086549249.jpg',
    appleUrl: 'https://music.apple.com/us/album/elephant/644761037?i=644761047',
    spotifyUrl: 'https://open.spotify.com/track/0n8i72T4Q944m1aN8R9C2W',
    youtubeVideoId: 'LHJhyrrUTgc',
  },
  {
    id: 'cat-8',
    title: 'Konstantine',
    artist: 'Something Corporate',
    genre: 'Emo',
    coverArtUrl: '/src/assets/images/cover_emo_streetlight_1798086547449.jpg',
    spotifyUrl: 'https://open.spotify.com/search/Something%20Corporate%20Konstantine',
    youtubeVideoId: 'ZMwI1DlZpyY',
  },
];

export function filterMockCatalog(query: string): MockCatalogTrack[] {
  const trimmed = query.trim().toLowerCase();
  if (!trimmed) return [...MOCK_SEARCH_CATALOG.slice(0, 4)];
  return MOCK_SEARCH_CATALOG.filter(
    (item) =>
      item.title.toLowerCase().includes(trimmed) ||
      item.artist.toLowerCase().includes(trimmed) ||
      item.genre.toLowerCase().includes(trimmed)
  );
}

export function parsePastedMusicLink(raw: string): {
  sourceUrl: string;
  youtubeVideoId?: string;
  appleUrl?: string;
  spotifyUrl?: string;
  amazonUrl?: string;
} | null {
  const trimmed = raw.trim();
  if (!/^https?:\/\//i.test(trimmed)) return null;
  try {
    const parsed = new URL(trimmed);
    const host = parsed.hostname.toLowerCase();
    const result: {
      sourceUrl: string;
      youtubeVideoId?: string;
      appleUrl?: string;
      spotifyUrl?: string;
      amazonUrl?: string;
    } = { sourceUrl: trimmed };

    if (host.includes('music.apple.com')) {
      result.appleUrl = trimmed;
    } else if (host.includes('open.spotify.com')) {
      result.spotifyUrl = trimmed;
    } else if (host.includes('music.amazon.')) {
      result.amazonUrl = trimmed;
    } else if (host === 'youtu.be') {
      const id = parsed.pathname.replace(/^\//, '').split('/')[0];
      if (id) result.youtubeVideoId = id;
    } else if (host.includes('youtube.com')) {
      const v = parsed.searchParams.get('v');
      if (v) result.youtubeVideoId = v;
    }
    return result;
  } catch {
    return null;
  }
}
