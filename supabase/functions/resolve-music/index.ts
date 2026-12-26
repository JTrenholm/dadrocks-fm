// Supabase Edge Function: resolve-music (v2.1)
// Deploy manually via: supabase functions deploy resolve-music --no-verify-jwt

declare const Deno: {
  serve: (handler: (req: Request) => Response | Promise<Response>) => void;
};

interface ResolvedMusicTrack {
  trackTitle: string;
  artistName: string;
  artworkUrl?: string | null;
  previewUrl?: string | null;
  sourceUrl?: string | null;
  appleUrl?: string | null;
  spotifyUrl?: string | null;
  amazonUrl?: string | null;
  youtubeVideoId?: string | null;
}

interface ItunesTrackItem {
  trackId?: number;
  trackName?: string;
  artistName?: string;
  collectionName?: string;
  artworkUrl100?: string;
  artworkUrl60?: string;
  previewUrl?: string;
  trackViewUrl?: string;
  kind?: string;
}

const CORS_HEADERS: Record<string, string> = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers':
    'authorization, x-client-info, apikey, content-type, x-family-pin',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

const BROWSER_HEADERS: Record<string, string> = {
  'User-Agent':
    'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
  Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
  'Accept-Language': 'en-US,en;q=0.9',
};

function jsonResponse(payload: unknown, status = 200): Response {
  return new Response(JSON.stringify(payload), {
    status,
    headers: {
      ...CORS_HEADERS,
      'Content-Type': 'application/json; charset=utf-8',
    },
  });
}

async function fetchWithTimeout(
  url: string,
  init: RequestInit = {},
  timeoutMs = 7000
): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, {
      ...init,
      signal: controller.signal,
    });
  } finally {
    clearTimeout(timer);
  }
}

function decodeHtmlEntities(input: string): string {
  return input
    .replace(/&amp;/gi, '&')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;|&#x27;/gi, "'")
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&#(\d+);/g, (_m, dec) => String.fromCharCode(Number(dec)))
    .replace(/&#x([0-9a-f]+);/gi, (_m, hex) => String.fromCharCode(parseInt(hex, 16)))
    .trim();
}

function extractMetaContent(html: string, key: string): string | null {
  const escaped = key.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const patterns = [
    new RegExp(
      `<meta[^>]+(?:property|name)=["']${escaped}["'][^>]+content=["']([^"']+)["'][^>]*>`,
      'i'
    ),
    new RegExp(
      `<meta[^>]+content=["']([^"']+)["'][^>]+(?:property|name)=["']${escaped}["'][^>]*>`,
      'i'
    ),
  ];
  for (const regex of patterns) {
    const match = html.match(regex);
    if (match?.[1]) {
      return decodeHtmlEntities(match[1]);
    }
  }
  return null;
}

function extractHtmlTitle(html: string): string | null {
  const match = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  return match?.[1] ? decodeHtmlEntities(match[1].replace(/\s+/g, ' ')) : null;
}

function upgradeItunesArtwork(url?: string | null): string | null {
  if (!url) return null;
  return url.replace(/\d+x\d+bb\./i, '600x600bb.');
}

function stripParentheticalNoise(value: string): string {
  return value
    .replace(
      /\s*[\(\[](?:feat\.?|ft\.?|featuring|official\s*(?:music\s*)?video|official\s*audio|lyric\s*video|lyrics?|audio|hd|4k|remaster(?:ed)?(?:\s*\d{4})?|deluxe|radio\s*edit|single\s*version|explicit|clean)[^\)\]]*[\)\]]/gi,
      ' '
    )
    .replace(/\s+/g, ' ')
    .trim();
}

function normalizeForMatch(value: string): string {
  return stripParentheticalNoise(value)
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function tokenize(value: string): string[] {
  return normalizeForMatch(value)
    .split(' ')
    .filter((token) => token.length > 0);
}

function computeTokenOverlap(a: string[], b: string[]): number {
  if (a.length === 0 || b.length === 0) return 0;
  const setB = new Set(b);
  let hits = 0;
  for (const token of a) {
    if (setB.has(token)) hits++;
  }
  return hits / Math.max(a.length, b.length);
}

function scoreItunesCandidate(
  item: ItunesTrackItem,
  targetTitle: string,
  targetArtist: string
): number {
  const itemTitleRaw = item.trackName?.trim() ?? '';
  const itemArtistRaw = item.artistName?.trim() ?? '';
  if (!itemTitleRaw || !itemArtistRaw) return -1000;

  const normTargetTitle = normalizeForMatch(targetTitle);
  const normItemTitle = normalizeForMatch(itemTitleRaw);
  const normTargetArtist = normalizeForMatch(targetArtist);
  const normItemArtist = normalizeForMatch(itemArtistRaw);

  if (!normItemTitle) return -1000;

  let score = 0;

  // Title matching
  const targetTitleTokens = tokenize(targetTitle);
  const itemTitleTokens = tokenize(itemTitleRaw);

  if (normTargetTitle) {
    if (normItemTitle === normTargetTitle) {
      score += 70;
    } else if (
      normItemTitle.startsWith(normTargetTitle) ||
      normTargetTitle.startsWith(normItemTitle)
    ) {
      score += 50;
    } else {
      const titleOverlap = computeTokenOverlap(targetTitleTokens, itemTitleTokens);
      if (titleOverlap === 0) return -1000;
      score += Math.round(titleOverlap * 45);
    }
  }

  // Artist matching (strict guard so short titles like "Cold" don't grab wrong artists)
  if (normTargetArtist) {
    const primaryTargetArtist = normTargetArtist.split(',')[0].trim();
    const targetArtistTokens = tokenize(primaryTargetArtist);
    const itemArtistTokens = tokenize(itemArtistRaw);
    const allTargetArtistTokens = tokenize(targetArtist);

    if (
      normItemArtist === normTargetArtist ||
      normItemArtist === primaryTargetArtist
    ) {
      score += 80;
    } else if (
      normItemArtist.includes(primaryTargetArtist) ||
      primaryTargetArtist.includes(normItemArtist)
    ) {
      score += 62;
    } else {
      const overlap = Math.max(
        computeTokenOverlap(targetArtistTokens, itemArtistTokens),
        computeTokenOverlap(allTargetArtistTokens, itemArtistTokens)
      );
      if (overlap < 0.34) {
        return -1000;
      }
      score += Math.round(overlap * 55);
    }
  }

  // Penalize unwanted karaoke/tribute/instrumental/cover matches unless requested
  const lowerTitle = itemTitleRaw.toLowerCase();
  const lowerArtist = itemArtistRaw.toLowerCase();
  const lowerTarget = targetTitle.toLowerCase();
  const noiseWords = ['karaoke', 'tribute', 'lullaby', '8-bit', '8 bit', 'ringtone', 'made famous'];
  for (const word of noiseWords) {
    if (
      (lowerTitle.includes(word) || lowerArtist.includes(word)) &&
      !lowerTarget.includes(word)
    ) {
      score -= 80;
    }
  }
  if (lowerTitle.includes('instrumental') && !lowerTarget.includes('instrumental')) {
    score -= 35;
  }
  if (lowerTitle.includes('remix') && !lowerTarget.includes('remix')) {
    score -= 20;
  }

  // Prefer candidates that actually have a 30s preview URL
  if (item.previewUrl) {
    score += 18;
  }

  return score;
}

async function queryItunesSongs(
  params: Record<string, string>
): Promise<ItunesTrackItem[]> {
  try {
    const searchParams = new URLSearchParams({
      media: 'music',
      entity: 'song',
      limit: '25',
      ...params,
    });
    const res = await fetchWithTimeout(
      `https://itunes.apple.com/search?${searchParams.toString()}`,
      { headers: { Accept: 'application/json' } },
      6000
    );
    if (!res.ok) return [];
    const data = (await res.json()) as { results?: ItunesTrackItem[] };
    return Array.isArray(data.results) ? data.results : [];
  } catch {
    return [];
  }
}

async function lookupItunesById(trackId: string): Promise<ItunesTrackItem | null> {
  try {
    const res = await fetchWithTimeout(
      `https://itunes.apple.com/lookup?id=${encodeURIComponent(trackId)}`,
      { headers: { Accept: 'application/json' } },
      6000
    );
    if (!res.ok) return null;
    const data = (await res.json()) as { results?: ItunesTrackItem[] };
    if (!Array.isArray(data.results)) return null;
    return (
      data.results.find((r) => r.kind === 'song' && Boolean(r.trackName)) ??
      data.results.find((r) => Boolean(r.trackName)) ??
      null
    );
  } catch {
    return null;
  }
}

function pickBestItunesCandidate(
  items: ItunesTrackItem[],
  targetTitle: string,
  targetArtist: string
): { item: ItunesTrackItem; score: number } | null {
  let best: { item: ItunesTrackItem; score: number } | null = null;
  for (const item of items) {
    const score = scoreItunesCandidate(item, targetTitle, targetArtist);
    if (score > (best?.score ?? -999)) {
      best = { item, score };
    }
  }
  const minThreshold = targetArtist.trim() ? 85 : 45;
  if (!best || best.score < minThreshold) return null;
  return best;
}

async function findBestItunesMatch(
  targetTitle: string,
  targetArtist: string
): Promise<ItunesTrackItem | null> {
  const cleanTitle = stripParentheticalNoise(targetTitle);
  const cleanArtist = targetArtist.trim();
  const combinedTerm = `${cleanTitle} ${cleanArtist}`.trim();
  if (!combinedTerm) return null;

  // Pass 1: Combined query with limit=25
  const combinedCandidates = await queryItunesSongs({ term: combinedTerm, limit: '25' });
  let best = pickBestItunesCandidate(combinedCandidates, cleanTitle, cleanArtist);

  // Pass 2: Artist-scoped retry (great for short titles like "Cold" or indie tracks like "Famous")
  if (cleanArtist && (!best || !best.item.previewUrl)) {
    const primaryArtist = cleanArtist.split(/,|&|\bfeat\.?\b|\bft\.?\b/i)[0].trim();
    const artistCandidates = await queryItunesSongs({
      term: primaryArtist || cleanArtist,
      attribute: 'artistTerm',
      limit: '25',
    });
    const artistBest = pickBestItunesCandidate(artistCandidates, cleanTitle, cleanArtist);
    if (
      artistBest &&
      (!best ||
        (Boolean(artistBest.item.previewUrl) && !best.item.previewUrl) ||
        artistBest.score > best.score)
    ) {
      best = artistBest;
    }
  }

  return best?.item ?? null;
}

function mapItunesToTrack(item: ItunesTrackItem): ResolvedMusicTrack {
  return {
    trackTitle: item.trackName?.trim() || 'Shared Track',
    artistName: item.artistName?.trim() || 'Shared Link',
    artworkUrl: upgradeItunesArtwork(item.artworkUrl100 || item.artworkUrl60),
    previewUrl: item.previewUrl || null,
    sourceUrl: item.trackViewUrl || null,
    appleUrl: item.trackViewUrl || null,
    spotifyUrl: null,
    amazonUrl: null,
    youtubeVideoId: null,
  };
}

async function handleQuerySearch(query: string): Promise<ResolvedMusicTrack[]> {
  const trimmed = query.trim();
  if (!trimmed) return [];

  const items = await queryItunesSongs({ term: trimmed, limit: '25' });
  const deduped = new Map<string, ItunesTrackItem>();

  for (const item of items) {
    if (!item.trackName || !item.artistName) continue;
    const key = `${normalizeForMatch(item.trackName)}::${normalizeForMatch(item.artistName)}`;
    const existing = deduped.get(key);
    if (!existing || (!existing.previewUrl && item.previewUrl)) {
      deduped.set(key, item);
    }
  }

  return Array.from(deduped.values())
    .slice(0, 10)
    .map(mapItunesToTrack);
}

async function resolveSmuleUrl(rawUrl: string): Promise<ResolvedMusicTrack> {
  let trackTitle = 'Shared Track';
  let artistName = 'Smule Recording';
  let artworkUrl: string | null = null;

  try {
    const res = await fetchWithTimeout(
      rawUrl,
      { headers: BROWSER_HEADERS, redirect: 'follow' },
      7000
    );
    if (res.ok) {
      const html = await res.text();
      const ogTitle = extractMetaContent(html, 'og:title') || extractHtmlTitle(html) || '';
      const ogImage = extractMetaContent(html, 'og:image');
      const ogDesc = extractMetaContent(html, 'og:description') || '';

      if (ogImage) artworkUrl = ogImage;

      const cleanedTitle = ogTitle
        .replace(/\s*\|\s*Smule.*$/i, '')
        .replace(/\s*[-–—]\s*Smule.*$/i, '')
        .replace(/\s+on\s+Smule\s*$/i, '')
        .trim();

      const recordedByMatch =
        cleanedTitle.match(/^(.+?)\s+recorded\s+by\s+(.+)$/i) ||
        ogDesc.match(/recorded\s+by\s+([^.!,\n]+)/i);

      if (cleanedTitle.match(/^(.+?)\s+recorded\s+by\s+(.+)$/i)) {
        const m = cleanedTitle.match(/^(.+?)\s+recorded\s+by\s+(.+)$/i);
        if (m?.[1]) trackTitle = m[1].trim();
        if (m?.[2]) artistName = m[2].trim();
      } else if (cleanedTitle) {
        const dashParts = cleanedTitle.split(/\s+[-–—]\s+/);
        if (dashParts.length >= 2) {
          trackTitle = dashParts[0].trim();
          artistName = recordedByMatch?.[1]?.trim() || dashParts.slice(1).join(' - ').trim();
        } else {
          trackTitle = cleanedTitle;
          if (recordedByMatch?.[1]) {
            artistName = recordedByMatch[1].trim();
          }
        }
      }
    }
  } catch {
    // Keep graceful Smule fallback without touching iTunes
  }

  return {
    trackTitle,
    artistName,
    artworkUrl,
    previewUrl: null,
    sourceUrl: rawUrl,
    appleUrl: null,
    spotifyUrl: null,
    amazonUrl: null,
    youtubeVideoId: null,
  };
}

async function resolveDirectCustomAudioUrl(
  rawUrl: string,
  platformName: 'SoundCloud' | 'Bandcamp'
): Promise<ResolvedMusicTrack> {
  let trackTitle = 'Shared Track';
  let artistName: string = platformName;
  let artworkUrl: string | null = null;

  try {
    const res = await fetchWithTimeout(
      rawUrl,
      { headers: BROWSER_HEADERS, redirect: 'follow' },
      7000
    );
    if (res.ok) {
      const html = await res.text();
      const ogTitle = extractMetaContent(html, 'og:title') || extractHtmlTitle(html) || '';
      const ogImage = extractMetaContent(html, 'og:image');
      if (ogImage) artworkUrl = ogImage;

      const cleaned = ogTitle
        .replace(/\s*\|\s*(?:SoundCloud|Bandcamp).*$/i, '')
        .replace(/^Stream\s+/i, '')
        .trim();

      const byMatch = cleaned.match(/^(.+?)\s+by\s+(.+)$/i);
      if (byMatch?.[1] && byMatch?.[2]) {
        trackTitle = byMatch[1].trim();
        artistName = byMatch[2].replace(/\s*\|\s*Listen online.*$/i, '').trim();
      } else if (cleaned) {
        const commaParts = cleaned.split(/,\s*by\s+/i);
        if (commaParts.length >= 2) {
          trackTitle = commaParts[0].trim();
          artistName = commaParts.slice(1).join(', ').trim();
        } else {
          trackTitle = cleaned;
        }
      }
    }
  } catch {
    // Graceful fallback
  }

  return {
    trackTitle,
    artistName,
    artworkUrl,
    previewUrl: null,
    sourceUrl: rawUrl,
    appleUrl: null,
    spotifyUrl: null,
    amazonUrl: null,
    youtubeVideoId: null,
  };
}

function findSpotifyTrackEntity(node: unknown, depth = 0): Record<string, unknown> | null {
  if (!node || typeof node !== 'object' || depth > 8) return null;
  const obj = node as Record<string, unknown>;

  if (
    typeof obj.name === 'string' &&
    (obj.type === 'track' ||
      typeof obj.audioPreview === 'object' ||
      Array.isArray(obj.artists))
  ) {
    return obj;
  }

  for (const val of Object.values(obj)) {
    if (val && typeof val === 'object') {
      const found = findSpotifyTrackEntity(val, depth + 1);
      if (found) return found;
    }
  }
  return null;
}

async function fetchSpotifyEmbedTrack(trackId: string): Promise<{
  title: string;
  artist: string;
  artworkUrl: string | null;
  audioPreviewUrl: string | null;
} | null> {
  try {
    const embedUrl = `https://open.spotify.com/embed/track/${encodeURIComponent(trackId)}`;
    const res = await fetchWithTimeout(embedUrl, { headers: BROWSER_HEADERS }, 7000);
    if (!res.ok) return null;
    const html = await res.text();

    let title = '';
    let artist = '';
    let artworkUrl: string | null = null;
    let audioPreviewUrl: string | null = null;

    const nextDataMatch = html.match(
      /<script[^>]+id=["']__NEXT_DATA__["'][^>]*>([\s\S]*?)<\/script>/i
    );
    if (nextDataMatch?.[1]) {
      try {
        const parsed = JSON.parse(nextDataMatch[1]) as Record<string, unknown>;
        const props = parsed.props as Record<string, unknown> | undefined;
        const pageProps = props?.pageProps as Record<string, unknown> | undefined;
        const state = pageProps?.state as Record<string, unknown> | undefined;
        const data = state?.data as Record<string, unknown> | undefined;
        const entity =
          (data?.entity as Record<string, unknown> | undefined) ??
          findSpotifyTrackEntity(parsed);

        if (entity) {
          if (typeof entity.name === 'string') title = entity.name.trim();
          else if (typeof entity.title === 'string') title = entity.title.trim();

          if (Array.isArray(entity.artists)) {
            artist = entity.artists
              .map((a) =>
                a && typeof a === 'object' && typeof (a as { name?: unknown }).name === 'string'
                  ? ((a as { name: string }).name).trim()
                  : ''
              )
              .filter(Boolean)
              .join(', ');
          } else if (typeof entity.subtitle === 'string') {
            artist = entity.subtitle.trim();
          }

          const preview = entity.audioPreview as { url?: unknown } | undefined;
          if (typeof preview?.url === 'string' && preview.url.startsWith('http')) {
            audioPreviewUrl = preview.url;
          }

          const visualId = entity.visualIdentity as
            | { image?: Array<{ url?: string }> }
            | undefined;
          const coverArt = entity.coverArt as
            | { sources?: Array<{ url?: string }> }
            | undefined;
          artworkUrl =
            visualId?.image?.[0]?.url ??
            coverArt?.sources?.[0]?.url ??
            null;
        }
      } catch {
        // Continue to regex fallback below
      }
    }

    if (!audioPreviewUrl) {
      const previewMatch = html.match(/"audioPreview"\s*:\s*\{\s*"url"\s*:\s*"(https?:[^"]+)"/i);
      if (previewMatch?.[1]) {
        audioPreviewUrl = previewMatch[1].replace(/\\u0026/g, '&').replace(/\\\//g, '/');
      }
    }

    if (!title) {
      const ogTitle = extractMetaContent(html, 'og:title');
      if (ogTitle) title = ogTitle.replace(/\s*\|\s*Spotify.*$/i, '').trim();
    }
    if (!artworkUrl) {
      artworkUrl = extractMetaContent(html, 'og:image');
    }

    if (!title && !audioPreviewUrl) return null;
    return { title, artist, artworkUrl, audioPreviewUrl };
  } catch {
    return null;
  }
}

async function resolveSpotifyTrackUrl(
  canonicalUrl: string,
  trackId: string
): Promise<ResolvedMusicTrack> {
  const embed = await fetchSpotifyEmbedTrack(trackId);
  let title = embed?.title ?? '';
  let artist = embed?.artist ?? '';
  let artworkUrl = embed?.artworkUrl ?? null;
  const spotifyPreviewUrl = embed?.audioPreviewUrl ?? null;

  // Fallback to Spotify oEmbed if embed did not provide title/artwork
  if (!title || !artworkUrl) {
    try {
      const oembedRes = await fetchWithTimeout(
        `https://open.spotify.com/oembed?url=${encodeURIComponent(canonicalUrl)}`,
        { headers: { Accept: 'application/json' } },
        5000
      );
      if (oembedRes.ok) {
        const data = (await oembedRes.json()) as {
          title?: string;
          thumbnail_url?: string;
        };
        if (!title && data.title) title = data.title.trim();
        if (!artworkUrl && data.thumbnail_url) artworkUrl = data.thumbnail_url;
      }
    } catch {
      // Ignore
    }
  }

  // Enrich with iTunes (using stronger 25-result + artist-scoped retry)
  const itunes = title ? await findBestItunesMatch(title, artist) : null;

  return {
    trackTitle: title || itunes?.trackName || 'Shared Track',
    artistName: artist || itunes?.artistName || 'Shared Link',
    artworkUrl: artworkUrl || upgradeItunesArtwork(itunes?.artworkUrl100) || null,
    previewUrl: itunes?.previewUrl || spotifyPreviewUrl || null,
    sourceUrl: canonicalUrl,
    spotifyUrl: canonicalUrl,
    appleUrl: itunes?.trackViewUrl || null,
    amazonUrl: null,
    youtubeVideoId: null,
  };
}

function extractYouTubeVideoId(parsed: URL): string | null {
  const host = parsed.hostname.toLowerCase();
  if (host === 'youtu.be') {
    const id = parsed.pathname.replace(/^\/+/, '').split('/')[0];
    return id && /^[A-Za-z0-9_-]{11}$/.test(id) ? id : null;
  }
  if (host.includes('youtube.com')) {
    const v = parsed.searchParams.get('v');
    if (v && /^[A-Za-z0-9_-]{11}$/.test(v)) return v;
    const shortsMatch = parsed.pathname.match(/\/(?:shorts|embed|live)\/([A-Za-z0-9_-]{11})/);
    if (shortsMatch?.[1]) return shortsMatch[1];
  }
  return null;
}

async function resolveYouTubeUrl(
  finalUrl: string,
  videoId: string
): Promise<ResolvedMusicTrack> {
  let rawTitle = '';
  let rawAuthor = '';
  let artworkUrl: string | null = `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`;

  try {
    const watchUrl = `https://www.youtube.com/watch?v=${videoId}`;
    const res = await fetchWithTimeout(
      `https://www.youtube.com/oembed?url=${encodeURIComponent(watchUrl)}&format=json`,
      { headers: { Accept: 'application/json' } },
      5000
    );
    if (res.ok) {
      const data = (await res.json()) as {
        title?: string;
        author_name?: string;
        thumbnail_url?: string;
      };
      rawTitle = data.title?.trim() ?? '';
      rawAuthor = (data.author_name ?? '')
        .replace(/\s*-\s*Topic$/i, '')
        .replace(/VEVO$/i, '')
        .trim();
      if (data.thumbnail_url) artworkUrl = data.thumbnail_url;
    }
  } catch {
    // Ignore
  }

  let title = stripParentheticalNoise(rawTitle);
  let artist = rawAuthor;

  const dashSplit = title.split(/\s+[-–—]\s+/);
  if (dashSplit.length >= 2) {
    artist = dashSplit[0].trim();
    title = dashSplit.slice(1).join(' - ').trim();
  }

  const itunes = title ? await findBestItunesMatch(title, artist) : null;

  return {
    trackTitle: title || itunes?.trackName || 'Shared Track',
    artistName: artist || itunes?.artistName || 'Shared Link',
    artworkUrl: upgradeItunesArtwork(itunes?.artworkUrl100) || artworkUrl,
    previewUrl: itunes?.previewUrl || null,
    sourceUrl: finalUrl,
    appleUrl: itunes?.trackViewUrl || null,
    spotifyUrl: null,
    amazonUrl: null,
    youtubeVideoId: videoId,
  };
}

async function resolveAppleMusicUrl(finalUrl: string, parsed: URL): Promise<ResolvedMusicTrack> {
  const trackIdFromQuery = parsed.searchParams.get('i');
  const songPathMatch = parsed.pathname.match(/\/song\/[^/]+\/(\d+)/i);
  const trackId = trackIdFromQuery || songPathMatch?.[1] || null;

  if (trackId && /^\d+$/.test(trackId)) {
    const lookedUp = await lookupItunesById(trackId);
    if (lookedUp) {
      return {
        ...mapItunesToTrack(lookedUp),
        sourceUrl: finalUrl,
        appleUrl: finalUrl,
      };
    }
  }

  return await resolveGenericMusicUrl(finalUrl, { appleUrl: finalUrl });
}

async function resolveGenericMusicUrl(
  finalUrl: string,
  extraLinks: { appleUrl?: string; amazonUrl?: string; spotifyUrl?: string } = {}
): Promise<ResolvedMusicTrack> {
  let title = '';
  let artist = '';
  let artworkUrl: string | null = null;

  try {
    const res = await fetchWithTimeout(
      finalUrl,
      { headers: BROWSER_HEADERS, redirect: 'follow' },
      7000
    );
    if (res.ok) {
      const html = await res.text();
      const ogTitle = extractMetaContent(html, 'og:title') || extractHtmlTitle(html) || '';
      const ogDesc = extractMetaContent(html, 'og:description') || '';
      artworkUrl = extractMetaContent(html, 'og:image');

      const cleaned = ogTitle
        .replace(/\s*\|\s*(?:Amazon Music|Apple Music|Spotify|TIDAL|YouTube Music).*$/i, '')
        .replace(/\s+on\s+(?:Amazon Music|Apple Music|Spotify|TIDAL).*$/i, '')
        .trim();

      const byMatch = cleaned.match(/^(.+?)\s+by\s+(.+)$/i);
      if (byMatch?.[1] && byMatch?.[2]) {
        title = byMatch[1].trim();
        artist = byMatch[2].trim();
      } else {
        const dashParts = cleaned.split(/\s+[-–—]\s+/);
        if (dashParts.length >= 2) {
          title = dashParts[0].trim();
          artist = dashParts[1].trim();
        } else {
          title = cleaned;
          const descBy = ogDesc.match(/by\s+([^·•|,\n]+)/i);
          if (descBy?.[1]) artist = descBy[1].trim();
        }
      }
    }
  } catch {
    // Graceful fallback
  }

  const itunes = title ? await findBestItunesMatch(title, artist) : null;

  return {
    trackTitle: title || itunes?.trackName || 'Shared Track',
    artistName: artist || itunes?.artistName || 'Shared Link',
    artworkUrl: artworkUrl || upgradeItunesArtwork(itunes?.artworkUrl100) || null,
    previewUrl: itunes?.previewUrl || null,
    sourceUrl: finalUrl,
    appleUrl: extraLinks.appleUrl ?? itunes?.trackViewUrl ?? null,
    spotifyUrl: extraLinks.spotifyUrl ?? null,
    amazonUrl: extraLinks.amazonUrl ?? null,
    youtubeVideoId: null,
  };
}

async function expandShortUrlIfNeeded(rawUrl: string): Promise<string> {
  try {
    const parsed = new URL(rawUrl);
    const host = parsed.hostname.toLowerCase();
    const shouldExpand =
      host === 'spotify.link' ||
      host === 'spoti.fi' ||
      host === 'amzn.to' ||
      host === 'a.co' ||
      host === 'on.soundcloud.com' ||
      host === 'tinyurl.com' ||
      host === 'bit.ly' ||
      host === 't.co';

    if (!shouldExpand) return rawUrl;

    const res = await fetchWithTimeout(
      rawUrl,
      { method: 'GET', redirect: 'follow', headers: BROWSER_HEADERS },
      6000
    );
    return res.url || rawUrl;
  } catch {
    return rawUrl;
  }
}

async function resolveMusicUrl(rawUrl: string): Promise<ResolvedMusicTrack> {
  const trimmed = rawUrl.trim();
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return {
      trackTitle: 'Shared Track',
      artistName: 'Shared Link',
      sourceUrl: trimmed,
    };
  }

  const initialHost = parsed.hostname.toLowerCase();

  // 1. Smule fast-path (no iTunes lookup, exact sourceUrl preserved)
  if (initialHost === 'smule.com' || initialHost.endsWith('.smule.com')) {
    return await resolveSmuleUrl(trimmed);
  }

  // Expand short URLs (spotify.link, spoti.fi, amzn.to, on.soundcloud.com, etc.)
  const finalUrl = await expandShortUrlIfNeeded(trimmed);
  let finalParsed = parsed;
  try {
    finalParsed = new URL(finalUrl);
  } catch {
    // Keep original parsed URL
  }
  const host = finalParsed.hostname.toLowerCase();

  if (host === 'smule.com' || host.endsWith('.smule.com')) {
    return await resolveSmuleUrl(finalUrl);
  }
  if (host === 'soundcloud.com' || host.endsWith('.soundcloud.com')) {
    return await resolveDirectCustomAudioUrl(finalUrl, 'SoundCloud');
  }
  if (host === 'bandcamp.com' || host.endsWith('.bandcamp.com')) {
    return await resolveDirectCustomAudioUrl(finalUrl, 'Bandcamp');
  }

  // 2. Spotify /embed/track/{id} parser
  if (host === 'open.spotify.com' || host === 'play.spotify.com') {
    const trackMatch = finalParsed.pathname.match(/\/track\/([A-Za-z0-9]+)/);
    if (trackMatch?.[1]) {
      const canonicalSpotifyUrl = `https://open.spotify.com/track/${trackMatch[1]}`;
      return await resolveSpotifyTrackUrl(canonicalSpotifyUrl, trackMatch[1]);
    }
    return await resolveGenericMusicUrl(finalUrl, { spotifyUrl: finalUrl });
  }

  // 3. Apple Music
  if (host === 'music.apple.com' || host.endsWith('.music.apple.com')) {
    return await resolveAppleMusicUrl(finalUrl, finalParsed);
  }

  // 4. YouTube / YouTube Music
  const ytId = extractYouTubeVideoId(finalParsed);
  if (ytId) {
    return await resolveYouTubeUrl(finalUrl, ytId);
  }

  // 5. Amazon Music
  if (host === 'music.amazon.com' || host.startsWith('music.amazon.')) {
    return await resolveGenericMusicUrl(finalUrl, { amazonUrl: finalUrl });
  }

  // 6. Generic fallback
  return await resolveGenericMusicUrl(finalUrl);
}

async function findYouTubeVideoId(artist: string, title: string): Promise<string | null> {
  const searchTerm = `${artist} ${title} official audio`.trim();
  if (!searchTerm) return null;

  try {
    const res = await fetchWithTimeout(
      `https://www.youtube.com/results?search_query=${encodeURIComponent(searchTerm)}`,
      { headers: BROWSER_HEADERS },
      6500
    );
    if (!res.ok) return null;
    const html = await res.text();
    const match = html.match(/"videoId":"([A-Za-z0-9_-]{11})"/);
    return match?.[1] ?? null;
  } catch {
    return null;
  }
}

Deno.serve(async (req: Request): Promise<Response> => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: CORS_HEADERS });
  }

  if (req.method !== 'POST') {
    return jsonResponse({ error: 'Method not allowed' }, 405);
  }

  try {
    const body = (await req.json()) as {
      action?: string;
      artist?: string;
      title?: string;
      query?: string;
      url?: string;
    };

    if (body.action === 'find-youtube') {
      const youtubeVideoId = await findYouTubeVideoId(body.artist ?? '', body.title ?? '');
      return jsonResponse({ youtubeVideoId });
    }

    if (typeof body.url === 'string' && body.url.trim()) {
      const resolved = await resolveMusicUrl(body.url.trim());
      return jsonResponse({ results: [resolved] });
    }

    if (typeof body.query === 'string' && body.query.trim()) {
      const results = await handleQuerySearch(body.query.trim());
      return jsonResponse({ results });
    }

    return jsonResponse({ results: [] });
  } catch {
    return jsonResponse({ results: [] }, 200);
  }
});
