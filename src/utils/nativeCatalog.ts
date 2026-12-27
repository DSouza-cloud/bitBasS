import { Capacitor, CapacitorHttp } from '@capacitor/core';

const AUDIUS_DISCOVERY_NODES = [
  'https://discoveryprovider.audius.co',
  'https://discoveryprovider2.audius.co',
  'https://discoveryprovider3.audius.co',
];

let activeAudiusNode = AUDIUS_DISCOVERY_NODES[0];

export function getActiveAudiusNode(): string {
  return activeAudiusNode;
}

const DEFAULT_ANDROID_UA =
  'Mozilla/5.0 (Linux; Android 13) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Mobile Safari/537.36';

interface CacheEntry {
  expiresAt: number;
  data: unknown;
}

const memoryCache = new Map<string, CacheEntry>();

function getCached<T>(key: string): T | null {
  const entry = memoryCache.get(key);
  if (!entry) return null;
  if (Date.now() > entry.expiresAt) {
    memoryCache.delete(key);
    return null;
  }
  return entry.data as T;
}

function setCached(key: string, data: unknown, ttlMs = 180_000) {
  if (memoryCache.size > 400) {
    const firstKey = memoryCache.keys().next().value;
    if (firstKey) memoryCache.delete(firstKey);
  }
  memoryCache.set(key, { expiresAt: Date.now() + ttlMs, data });
}

function throwIfAborted(signal?: AbortSignal) {
  if (signal?.aborted) {
    const err = new Error('Aborted');
    err.name = 'AbortError';
    throw err;
  }
}

async function webFetchText(
  url: string,
  timeoutMs = 8500,
  signal?: AbortSignal
): Promise<{ status: number; text: string }> {
  throwIfAborted(signal);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  const onParentAbort = () => controller.abort();
  signal?.addEventListener('abort', onParentAbort, { once: true });
  try {
    const res = await fetch(url, { signal: controller.signal });
    const text = await res.text();
    return { status: res.status, text };
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener('abort', onParentAbort);
  }
}

async function nativeGetText(
  url: string,
  headers: Record<string, string> = {},
  timeoutMs = 8500,
  signal?: AbortSignal
): Promise<{ status: number; text: string }> {
  throwIfAborted(signal);
  if (typeof window !== 'undefined' && Capacitor.isNativePlatform()) {
    try {
      const res = await CapacitorHttp.get({
        url,
        headers: { 'User-Agent': DEFAULT_ANDROID_UA, ...headers },
        connectTimeout: timeoutMs,
        readTimeout: timeoutMs,
        responseType: 'text',
      });
      throwIfAborted(signal);
      const text =
        typeof res.data === 'string'
          ? res.data
          : res.data != null
            ? JSON.stringify(res.data)
            : '';
      if ((res.status || 0) >= 200 && (res.status || 0) < 400 && text) {
        return { status: res.status || 200, text };
      }
    } catch (err: any) {
      if (err?.name === 'AbortError') throw err;
    }
  }
  return webFetchText(url, timeoutMs, signal);
}

async function nativeGetJson<T = any>(
  url: string,
  headers: Record<string, string> = {},
  timeoutMs = 8500,
  signal?: AbortSignal
): Promise<{ status: number; data: T }> {
  throwIfAborted(signal);
  if (typeof window !== 'undefined' && Capacitor.isNativePlatform()) {
    try {
      const res = await CapacitorHttp.get({
        url,
        headers: {
          Accept: 'application/json',
          'User-Agent': DEFAULT_ANDROID_UA,
          ...headers,
        },
        connectTimeout: timeoutMs,
        readTimeout: timeoutMs,
        responseType: 'text',
      });
      throwIfAborted(signal);
      let parsed: any = res.data;
      if (typeof parsed === 'string') {
        const trimmed = parsed.trim();
        parsed = trimmed ? JSON.parse(trimmed) : {};
      }
      if ((res.status || 0) >= 200 && (res.status || 0) < 300 && parsed != null) {
        return { status: res.status || 200, data: parsed as T };
      }
    } catch (err: any) {
      if (err?.name === 'AbortError') throw err;
    }
  }

  const { status, text } = await webFetchText(url, timeoutMs, signal);
  const trimmed = text.trim();
  const data = (trimmed ? JSON.parse(trimmed) : {}) as T;
  return { status, data };
}

async function fetchAudiusJson(apiPath: string, signal?: AbortSignal): Promise<any> {
  const cached = getCached<any>(`audius:${apiPath}`);
  if (cached) return cached;

  let lastError: unknown = null;
  for (const base of AUDIUS_DISCOVERY_NODES) {
    try {
      throwIfAborted(signal);
      const separator = apiPath.includes('?') ? '&' : '?';
      const url = `${base}${apiPath}${separator}app_name=bitBasS`;
      const { status, data } = await nativeGetJson<any>(url, {}, 8000, signal);
      if (status < 200 || status >= 300) throw new Error(`HTTP ${status}`);
      activeAudiusNode = base;
      setCached(`audius:${apiPath}`, data, 180_000);
      return data;
    } catch (err: any) {
      if (err?.name === 'AbortError') throw err;
      lastError = err;
    }
  }
  throw lastError || new Error('Audius discovery unavailable');
}

function normalizeAudiusArtwork(artwork: any): string | undefined {
  if (!artwork) return undefined;
  return artwork['480x480'] || artwork['1000x1000'] || artwork['150x150'] || undefined;
}

function normalizeAudiusTrack(raw: any) {
  if (!raw || !raw.id) return null;
  return {
    id: `audius_${raw.id}`,
    title: raw.title || 'Untitled',
    artist: raw.user?.name || raw.user?.handle || 'Unknown Artist',
    artistId: raw.user?.id ? String(raw.user.id) : undefined,
    artistSource: 'audius',
    album: raw.mood ? `${raw.genre || 'Electronic'} · ${raw.mood}` : raw.genre || undefined,
    genre: raw.genre || 'Electronic',
    duration: Number(raw.duration) || 0,
    artwork: normalizeAudiusArtwork(raw.artwork) || normalizeAudiusArtwork(raw.user?.profile_picture),
    artistArtwork: normalizeAudiusArtwork(raw.user?.profile_picture),
    streamUrl: `${activeAudiusNode}/v1/tracks/${encodeURIComponent(raw.id)}/stream?app_name=bitBasS`,
    playCount: Number(raw.play_count) || 0,
    source: 'audius',
    isFullTrack: true,
    releaseDate: raw.release_date || raw.created_at,
  };
}

function normalizeItunesArtwork(url?: string, size = 600): string | undefined {
  if (!url) return undefined;
  return url.replace(/\/\d+x\d+bb\./, `/${size}x${size}bb.`);
}

function normalizeItunesTrack(raw: any) {
  if (!raw || !raw.trackId) return null;
  return {
    id: `itunes_${raw.trackId}`,
    title: raw.trackName || 'Untitled',
    artist: raw.artistName || 'Unknown Artist',
    artistId: raw.artistId ? String(raw.artistId) : undefined,
    artistSource: 'itunes',
    album: raw.collectionName || undefined,
    albumId: raw.collectionId ? String(raw.collectionId) : undefined,
    genre: raw.primaryGenreName || 'Pop',
    duration: raw.trackTimeMillis ? Math.round(raw.trackTimeMillis / 1000) : 0,
    artwork: normalizeItunesArtwork(raw.artworkUrl100, 600),
    fallbackPreviewUrl: raw.previewUrl || undefined,
    source: 'itunes',
    isFullTrack: true,
    needsFullResolve: true,
    releaseDate: raw.releaseDate,
    trackNumber: raw.trackNumber,
    discNumber: raw.discNumber,
  };
}

function extractAppleIdFromUrl(url?: string): string | undefined {
  if (!url) return undefined;
  const match = String(url).match(/\/(\d+)(?:\?|$)/);
  return match ? match[1] : undefined;
}

function normalizeItunesRssTrack(entry: any) {
  const trackId = entry?.id?.attributes?.['im:id'];
  if (!trackId) return null;
  const images: any[] = Array.isArray(entry?.['im:image']) ? entry['im:image'] : [];
  const rawImg = images[images.length - 1]?.label;
  const artwork = normalizeItunesArtwork(rawImg, 600);
  const artistHref = entry?.['im:artist']?.attributes?.href;
  const colHref = entry?.['im:collection']?.link?.attributes?.href;
  const links: any[] = Array.isArray(entry?.link) ? entry.link : [];
  const previewLink = links.find((l) => l?.attributes?.rel === 'enclosure')?.attributes?.href;

  return {
    id: `itunes_${trackId}`,
    title: entry?.['im:name']?.label || entry?.title?.label || 'Untitled',
    artist: entry?.['im:artist']?.label || 'Unknown Artist',
    artistId: extractAppleIdFromUrl(artistHref),
    artistSource: 'itunes',
    album: entry?.['im:collection']?.['im:name']?.label || undefined,
    albumId: extractAppleIdFromUrl(colHref),
    genre: entry?.category?.attributes?.label || 'Pop',
    duration: 200,
    artwork,
    fallbackPreviewUrl: previewLink || undefined,
    source: 'itunes',
    isFullTrack: true,
    needsFullResolve: true,
    releaseDate: entry?.['im:releaseDate']?.label,
  };
}

async function fetchAppleRssChart(
  genreCode?: number,
  limit = 18,
  country = 'br',
  signal?: AbortSignal
): Promise<any[]> {
  const genrePart = genreCode ? `/genre=${genreCode}` : '';
  const url = `https://itunes.apple.com/${country}/rss/topsongs/limit=${limit}${genrePart}/json`;
  const cacheKey = `apple_rss:${url}`;
  const cached = getCached<any[]>(cacheKey);
  if (cached) return cached;

  try {
    const { status, data } = await nativeGetJson<any>(url, {}, 8000, signal);
    if (status < 200 || status >= 300) throw new Error(`RSS HTTP ${status}`);
    const rawEntries = data?.feed?.entry || [];
    const entries = Array.isArray(rawEntries) ? rawEntries : [rawEntries];
    const tracks = entries.map(normalizeItunesRssTrack).filter(Boolean);
    setCached(cacheKey, tracks, 600_000);
    return tracks;
  } catch (err: any) {
    if (err?.name === 'AbortError') throw err;
    return [];
  }
}

async function fetchItunesJson(
  params: Record<string, string>,
  retries = 1,
  signal?: AbortSignal
): Promise<any> {
  const qs = new URLSearchParams(params).toString();
  const cacheKey = `itunes:${qs}`;
  const cached = getCached<any>(cacheKey);
  if (cached) return cached;

  let lastErr: unknown;
  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      const { status, data } = await nativeGetJson<any>(
        `https://itunes.apple.com/search?${qs}`,
        {},
        8500,
        signal
      );
      if (status < 200 || status >= 300) throw new Error(`iTunes HTTP ${status}`);
      setCached(cacheKey, data, 300_000);
      return data;
    } catch (err: any) {
      if (err?.name === 'AbortError') throw err;
      lastErr = err;
      if (attempt < retries) {
        await new Promise((r) => setTimeout(r, 220 * (attempt + 1)));
      }
    }
  }
  throw lastErr;
}

async function fetchItunesLookup(
  params: Record<string, string>,
  retries = 1,
  signal?: AbortSignal
): Promise<any> {
  const qs = new URLSearchParams(params).toString();
  const cacheKey = `itunes_lookup:${qs}`;
  const cached = getCached<any>(cacheKey);
  if (cached) return cached;

  let lastErr: unknown;
  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      const { status, data } = await nativeGetJson<any>(
        `https://itunes.apple.com/lookup?${qs}`,
        {},
        8500,
        signal
      );
      if (status < 200 || status >= 300) throw new Error(`iTunes Lookup HTTP ${status}`);
      setCached(cacheKey, data, 300_000);
      return data;
    } catch (err: any) {
      if (err?.name === 'AbortError') throw err;
      lastErr = err;
      if (attempt < retries) {
        await new Promise((r) => setTimeout(r, 220 * (attempt + 1)));
      }
    }
  }
  throw lastErr;
}

function cleanArtistQueryName(name: string): string {
  return name
    .replace(/\s*-\s*topic$/i, '')
    .replace(/\s*vevo$/i, '')
    .replace(/\s*\boficial\b$/i, '')
    .replace(/\s*\bofficial\b$/i, '')
    .trim();
}

function normalizeMatchText(s: string): string {
  return s
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

async function fetchDeezerArtistPhoto(
  artistName: string,
  signal?: AbortSignal
): Promise<string | undefined> {
  const clean = cleanArtistQueryName(artistName);
  if (!clean) return undefined;
  const cacheKey = `dz_artist_photo:${clean.toLowerCase()}`;
  const cached = getCached<string | null>(cacheKey);
  if (cached !== null) return cached || undefined;

  try {
    const { status, data } = await nativeGetJson<any>(
      `https://api.deezer.com/search/artist?q=${encodeURIComponent(clean)}&limit=6`,
      {},
      4500,
      signal
    );
    if (status < 200 || status >= 300) {
      setCached(cacheKey, '', 120_000);
      return undefined;
    }
    const list: any[] = data?.data || [];
    const targetNorm = normalizeMatchText(clean);
    const exact =
      list.find((a) => String(a.name || '').trim().toLowerCase() === clean.toLowerCase()) ||
      list.find((a) => normalizeMatchText(String(a.name || '')) === targetNorm);
    const best = exact || list[0];
    const photo = best?.picture_xl || best?.picture_big || best?.picture_medium || undefined;
    setCached(cacheKey, photo || '', 600_000);
    return photo;
  } catch (err: any) {
    if (err?.name === 'AbortError') throw err;
    return undefined;
  }
}

function extractYoutubeId(input: string): string | null {
  const trimmed = input.trim();
  if (/^[a-zA-Z0-9_-]{11}$/.test(trimmed)) return trimmed;
  try {
    const url = new URL(trimmed);
    if (url.hostname.includes('youtu.be')) {
      const id = url.pathname.replace('/', '').slice(0, 11);
      return /^[a-zA-Z0-9_-]{11}$/.test(id) ? id : null;
    }
    if (url.hostname.includes('youtube.com')) {
      const v = url.searchParams.get('v');
      if (v && /^[a-zA-Z0-9_-]{11}$/.test(v)) return v;
      const parts = url.pathname.split('/').filter(Boolean);
      const embedIdx = parts.findIndex((p) => p === 'embed' || p === 'shorts' || p === 'live');
      if (embedIdx >= 0 && parts[embedIdx + 1]) {
        return parts[embedIdx + 1].slice(0, 11);
      }
    }
  } catch {
    return null;
  }
  return null;
}

async function searchYoutubeVideos(
  query: string,
  limit = 8,
  signal?: AbortSignal
): Promise<any[]> {
  const cacheKey = `yt_search:${query}:${limit}`;
  const cached = getCached<any[]>(cacheKey);
  if (cached) return cached;

  const { text: html } = await nativeGetText(
    `https://www.youtube.com/results?search_query=${encodeURIComponent(query)}`,
    {
      'User-Agent':
        'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
      'Accept-Language': 'en-US,en;q=0.9',
      Cookie: 'CONSENT=YES+cb.20210328-17-p0.en+FX+299; SOCS=CAI',
    },
    7500,
    signal
  );

  const marker = 'var ytInitialData = ';
  const start = html.indexOf(marker);
  const results: any[] = [];

  if (start !== -1) {
    const jsonStart = start + marker.length;
    const end = html.indexOf(';</script>', jsonStart);
    if (end !== -1) {
      try {
        const data = JSON.parse(html.slice(jsonStart, end));
        const sections =
          data?.contents?.twoColumnSearchResultsRenderer?.primaryContents?.sectionListRenderer
            ?.contents || [];
        for (const sec of sections) {
          const items = sec?.itemSectionRenderer?.contents || [];
          for (const item of items) {
            const vr = item?.videoRenderer;
            if (!vr?.videoId) continue;
            const title =
              vr.title?.runs?.map((r: any) => r.text).join('') || 'YouTube Video';
            const artist =
              vr.ownerText?.runs?.map((r: any) => r.text).join('') || 'YouTube';
            const lengthText = vr.lengthText?.simpleText || '0:00';
            const parts = lengthText.split(':').map(Number);
            let duration = 0;
            if (parts.length === 2) duration = parts[0] * 60 + parts[1];
            else if (parts.length === 3) duration = parts[0] * 3600 + parts[1] * 60 + parts[2];

            results.push({
              id: `yt_${vr.videoId}`,
              youtubeVideoId: vr.videoId,
              title,
              artist,
              genre: 'YouTube',
              duration,
              artwork: `https://i.ytimg.com/vi/${vr.videoId}/hqdefault.jpg`,
              source: 'youtube',
              isFullTrack: true,
            });
            if (results.length >= limit) break;
          }
          if (results.length >= limit) break;
        }
      } catch {
        // Fallback regex below
      }
    }
  }

  if (results.length === 0) {
    const matches = html.match(/"videoId":"([a-zA-Z0-9_-]{11})"/g) || [];
    const seen = new Set<string>();
    for (const m of matches) {
      const vid = m.slice(11, 22);
      if (seen.has(vid)) continue;
      seen.add(vid);
      results.push({
        id: `yt_${vid}`,
        youtubeVideoId: vid,
        title: query,
        artist: 'YouTube',
        genre: 'YouTube',
        duration: 0,
        artwork: `https://i.ytimg.com/vi/${vid}/hqdefault.jpg`,
        source: 'youtube',
        isFullTrack: true,
      });
      if (results.length >= limit) break;
    }
  }

  setCached(cacheKey, results, 300_000);
  return results;
}

function jsonResponse(payload: unknown, status = 200): Response {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8' },
  });
}

export function isNativeCatalogRoute(input: string): boolean {
  const path = input.split('?')[0];
  return path.startsWith('/api/catalog/') || path.startsWith('/api/youtube/');
}

export async function handleNativeApiRequest(
  input: string,
  init?: RequestInit
): Promise<Response | null> {
  const signal = init?.signal ?? undefined;
  throwIfAborted(signal);

  const parsed = new URL(input, 'https://localhost');
  const pathname = parsed.pathname;
  const sp = parsed.searchParams;

  try {
    if (pathname === '/api/catalog/home') {
      const [topBrasil, popGlobal, danceGlobal, hiphopFunk, brasilRegional] = await Promise.all([
        fetchAppleRssChart(undefined, 18, 'br', signal),
        fetchAppleRssChart(14, 12, 'br', signal),
        fetchAppleRssChart(7, 8, 'br', signal),
        fetchAppleRssChart(18, 12, 'br', signal),
        fetchAppleRssChart(1122, 12, 'br', signal),
      ]);

      const seenPop = new Set<string>();
      const electronic: any[] = [];
      for (const tr of [...popGlobal, ...danceGlobal]) {
        if (!seenPop.has(tr.id)) {
          seenPop.add(tr.id);
          electronic.push(tr);
        }
      }

      let trending = topBrasil;
      let hiphop = hiphopFunk;
      let lofi = brasilRegional;

      if (trending.length === 0) {
        const fb = await fetchAudiusJson('/v1/tracks/trending?limit=18', signal).catch(() => null);
        trending = (fb?.data || []).map(normalizeAudiusTrack).filter(Boolean);
      }
      if (electronic.length === 0) {
        const fb = await fetchAudiusJson('/v1/tracks/trending?genre=Electronic&limit=10', signal).catch(() => null);
        electronic.push(...(fb?.data || []).map(normalizeAudiusTrack).filter(Boolean));
      }
      if (hiphop.length === 0) {
        const fb = await fetchAudiusJson('/v1/tracks/trending?genre=Hip-Hop%2FRap&limit=10', signal).catch(() => null);
        hiphop = (fb?.data || []).map(normalizeAudiusTrack).filter(Boolean);
      }
      if (lofi.length === 0) {
        const fb = await fetchAudiusJson('/v1/tracks/search?query=brazil+pop+samba&limit=10', signal).catch(() => null);
        lofi = (fb?.data || []).map(normalizeAudiusTrack).filter(Boolean);
      }

      return jsonResponse({
        trending,
        electronic: electronic.slice(0, 12),
        hiphop: hiphop.slice(0, 12),
        lofi: lofi.slice(0, 12),
      });
    }

    if (pathname === '/api/catalog/genre') {
      const genre = String(sp.get('genre') || 'Top Brasil');
      const limit = Math.min(Number(sp.get('limit') || 24), 40);
      const gLower = genre.trim().toLowerCase();

      const rssGenreMap: Record<string, number | undefined> = {
        'top brasil': undefined,
        'hits globais': 14,
        pop: 14,
        rock: 21,
        'hip-hop/rap': 18,
        'hip-hop': 18,
        rap: 18,
        funk: 18,
        electronic: 7,
        'eletrônica': 7,
        'r&b/soul': 15,
        jazz: 11,
        metal: 1153,
        alternative: 20,
        latin: 12,
        pagode: 1122,
        sertanejo: 1122,
        mpb: 1122,
        samba: 1122,
        brasil: 1122,
      };

      const tracks: any[] = [];
      const seenIds = new Set<string>();
      const pushTrack = (tr: any) => {
        if (!tr || seenIds.has(tr.id)) return;
        seenIds.add(tr.id);
        tracks.push(tr);
      };

      const isSpecificSubgenre = [
        'pagode',
        'sertanejo',
        'funk',
        'mpb',
        'samba',
        'trap',
        'lo-fi',
        'drum & bass',
        'dubstep',
        'house',
        'techno',
      ].includes(gLower);

      if (!isSpecificSubgenre && gLower in rssGenreMap) {
        const rssTracks = await fetchAppleRssChart(
          rssGenreMap[gLower],
          limit,
          gLower === 'hits globais' ? 'us' : 'br',
          signal
        );
        rssTracks.forEach(pushTrack);
      }

      if (tracks.length < limit) {
        const searchTerm =
          gLower === 'top brasil'
            ? 'brasil hits top'
            : gLower === 'pagode'
              ? 'pagode samba'
              : genre;
        const itunesRes = await fetchItunesJson(
          {
            term: searchTerm,
            entity: 'song',
            country: 'BR',
            limit: String(limit),
          },
          1,
          signal
        ).catch(() => null);
        for (const raw of itunesRes?.results || []) {
          pushTrack(normalizeItunesTrack(raw));
        }
      }

      if (tracks.length < 6) {
        const audData = await fetchAudiusJson(
          `/v1/tracks/search?query=${encodeURIComponent(genre)}&limit=${limit}`,
          signal
        ).catch(() => null);
        for (const raw of audData?.data || []) {
          pushTrack(normalizeAudiusTrack(raw));
        }
      }

      return jsonResponse({ genre, tracks: tracks.slice(0, limit) });
    }

    if (pathname === '/api/catalog/artist-photo') {
      const name = String(sp.get('name') || '').trim();
      if (!name) return jsonResponse({ artwork: null });
      const artwork = await fetchDeezerArtistPhoto(name, signal);
      return jsonResponse({ artwork: artwork || null });
    }

    if (pathname === '/api/catalog/resolve-artist') {
      const rawName = cleanArtistQueryName(String(sp.get('name') || '').trim());
      const title = String(sp.get('title') || '').trim();
      if (!rawName || /^(youtube|arquivo local|unknown artist)$/i.test(rawName)) {
        return jsonResponse({ artistId: null });
      }

      if (title) {
        const songRes = await fetchItunesJson(
          { term: `${rawName} ${title}`, entity: 'song', country: 'BR', limit: '6' },
          1,
          signal
        ).catch(() => null);
        const matchedSong = (songRes?.results || []).find((r: any) => r.artistId);
        if (matchedSong?.artistId) {
          const photo = await fetchDeezerArtistPhoto(
            String(matchedSong.artistName || rawName),
            signal
          );
          return jsonResponse({
            artistId: String(matchedSong.artistId),
            source: 'itunes',
            name: matchedSong.artistName || rawName,
            artwork: photo || null,
          });
        }
      }

      const primaryName = rawName
        .split(/\s*(?:&|,|\bfeat\.?\b|\bft\.?\b|\be\b|\bx\b)\s*/i)[0]
        ?.trim();
      const candidates = Array.from(new Set([rawName, primaryName].filter(Boolean)));
      for (const candidate of candidates) {
        const [brRes, usRes] = await Promise.allSettled([
          fetchItunesJson({ term: candidate, entity: 'musicArtist', country: 'BR', limit: '4' }, 1, signal),
          fetchItunesJson({ term: candidate, entity: 'musicArtist', limit: '4' }, 1, signal),
        ]);
        const list = [
          ...(brRes.status === 'fulfilled' ? brRes.value?.results || [] : []),
          ...(usRes.status === 'fulfilled' ? usRes.value?.results || [] : []),
        ];
        const candNorm = normalizeMatchText(candidate);
        const exact =
          list.find((a: any) => normalizeMatchText(String(a.artistName || '')) === candNorm) || list[0];
        if (exact?.artistId) {
          const photo = await fetchDeezerArtistPhoto(String(exact.artistName || candidate), signal);
          return jsonResponse({
            artistId: String(exact.artistId),
            source: 'itunes',
            name: exact.artistName,
            artwork: photo || null,
          });
        }
      }

      const audRes = await fetchAudiusJson(
        `/v1/users/search?query=${encodeURIComponent(rawName)}&limit=3`,
        signal
      ).catch(() => null);
      const audUser = audRes?.data?.[0];
      if (audUser?.id) {
        return jsonResponse({
          artistId: String(audUser.id),
          source: 'audius',
          name: audUser.name || audUser.handle || rawName,
          artwork: normalizeAudiusArtwork(audUser.profile_picture) || null,
        });
      }

      return jsonResponse({ artistId: null });
    }

    if (pathname === '/api/catalog/resolve-album') {
      const title = String(sp.get('title') || '').trim();
      const artist = cleanArtistQueryName(String(sp.get('artist') || '').trim());
      const album = String(sp.get('album') || '').trim();
      const cleanArtist = /^(youtube|arquivo local|unknown artist)$/i.test(artist) ? '' : artist;

      const queries = Array.from(
        new Set(
          [
            album && cleanArtist ? `${cleanArtist} ${album}` : '',
            title && cleanArtist ? `${cleanArtist} ${title}` : '',
            album || title,
          ]
            .map((q) => q.trim())
            .filter(Boolean)
        )
      );

      for (const q of queries) {
        const [songBr, albumBr] = await Promise.allSettled([
          fetchItunesJson({ term: q, entity: 'song', country: 'BR', limit: '8' }, 1, signal),
          fetchItunesJson({ term: q, entity: 'album', country: 'BR', limit: '8' }, 1, signal),
        ]);

        const songList = songBr.status === 'fulfilled' ? songBr.value?.results || [] : [];
        const albumList = albumBr.status === 'fulfilled' ? albumBr.value?.results || [] : [];

        const titleNorm = normalizeMatchText(title);
        const albumNorm = normalizeMatchText(album);
        const artistNorm = normalizeMatchText(cleanArtist);

        const matchedAlbum =
          albumList.find((a: any) => {
            const colNorm = normalizeMatchText(String(a.collectionName || ''));
            const artNorm = normalizeMatchText(String(a.artistName || ''));
            return (
              a.collectionId &&
              ((albumNorm && colNorm.includes(albumNorm)) || (titleNorm && colNorm.includes(titleNorm))) &&
              (!artistNorm || artNorm.includes(artistNorm) || artistNorm.includes(artNorm))
            );
          }) || albumList.find((a: any) => a.collectionId);

        if (matchedAlbum?.collectionId) {
          return jsonResponse({
            albumId: String(matchedAlbum.collectionId),
            title: matchedAlbum.collectionName,
            artist: matchedAlbum.artistName,
            artwork: normalizeItunesArtwork(matchedAlbum.artworkUrl100, 600) || null,
          });
        }

        const matchedSong =
          songList.find((s: any) => {
            const trNorm = normalizeMatchText(String(s.trackName || ''));
            const artNorm = normalizeMatchText(String(s.artistName || ''));
            return (
              s.collectionId &&
              (!titleNorm || trNorm.includes(titleNorm) || titleNorm.includes(trNorm)) &&
              (!artistNorm || artNorm.includes(artistNorm) || artistNorm.includes(artNorm))
            );
          }) || songList.find((s: any) => s.collectionId);

        if (matchedSong?.collectionId) {
          return jsonResponse({
            albumId: String(matchedSong.collectionId),
            title: matchedSong.collectionName,
            artist: matchedSong.artistName,
            artwork: normalizeItunesArtwork(matchedSong.artworkUrl100, 600) || null,
          });
        }
      }

      return jsonResponse({ albumId: null });
    }

    if (pathname === '/api/catalog/suggestions') {
      const q = String(sp.get('q') || '').trim();
      const words = q.split(/\s+/).filter(Boolean);
      if (!q || (q.length < 3 && words.length < 2)) {
        return jsonResponse({ suggestions: [] });
      }

      const ytId = extractYoutubeId(q);
      if (ytId) {
        return jsonResponse({
          suggestions: [
            {
              kind: 'youtube',
              text: q,
              type: 'youtube',
              youtubeId: ytId,
              artwork: `https://i.ytimg.com/vi/${ytId}/hqdefault.jpg`,
            },
          ],
        });
      }

      const [
        audiusTracksRes,
        audiusUsersRes,
        itunesAlbumsBrRes,
        itunesArtistsBrRes,
        itunesSongsBrRes,
      ] = await Promise.allSettled([
        fetchAudiusJson(`/v1/tracks/search?query=${encodeURIComponent(q)}&limit=4`, signal),
        fetchAudiusJson(`/v1/users/search?query=${encodeURIComponent(q)}&limit=3`, signal),
        fetchItunesJson({ term: q, entity: 'album', limit: '16', country: 'BR' }, 1, signal),
        fetchItunesJson({ term: q, entity: 'musicArtist', limit: '5', country: 'BR' }, 1, signal),
        fetchItunesJson({ term: q, entity: 'song', limit: '12', country: 'BR' }, 1, signal),
      ]);

      throwIfAborted(signal);

      const brAlbumsList =
        itunesAlbumsBrRes.status === 'fulfilled' ? itunesAlbumsBrRes.value?.results || [] : [];
      const brArtistsList =
        itunesArtistsBrRes.status === 'fulfilled' ? itunesArtistsBrRes.value?.results || [] : [];
      const brSongsList =
        itunesSongsBrRes.status === 'fulfilled' ? itunesSongsBrRes.value?.results || [] : [];

      const [usAlbumsRes, usArtistsRes, usSongsRes] = await Promise.allSettled([
        brAlbumsList.length < 3
          ? fetchItunesJson({ term: q, entity: 'album', limit: '12' }, 1, signal)
          : Promise.resolve({ results: [] }),
        brArtistsList.length < 2
          ? fetchItunesJson({ term: q, entity: 'musicArtist', limit: '4' }, 1, signal)
          : Promise.resolve({ results: [] }),
        brSongsList.length < 4
          ? fetchItunesJson({ term: q, entity: 'song', limit: '8' }, 1, signal)
          : Promise.resolve({ results: [] }),
      ]);

      const usAlbumsList = usAlbumsRes.status === 'fulfilled' ? usAlbumsRes.value?.results || [] : [];
      const usArtistsList = usArtistsRes.status === 'fulfilled' ? usArtistsRes.value?.results || [] : [];
      const usSongsList = usSongsRes.status === 'fulfilled' ? usSongsRes.value?.results || [] : [];

      type PreviewSuggestion = {
        kind: 'artist' | 'album' | 'track';
        text: string;
        sub?: string;
        artwork?: string;
        artistId?: string;
        artistSource?: 'audius' | 'itunes';
        albumId?: string;
        track?: any;
      };

      const rawAlbumCandidates: any[] = [];
      const seenAlbumSugIds = new Set<string>();
      for (const a of [...brAlbumsList, ...usAlbumsList]) {
        const id = String(a.collectionId || '');
        if (!id || seenAlbumSugIds.has(id) || !a.collectionName) continue;
        seenAlbumSugIds.add(id);
        rawAlbumCandidates.push(a);
      }

      if (rawAlbumCandidates.length < 3) {
        for (const s of [...brSongsList, ...usSongsList]) {
          const id = String(s.collectionId || '');
          if (!id || seenAlbumSugIds.has(id) || !s.collectionName) continue;
          seenAlbumSugIds.add(id);
          rawAlbumCandidates.push({
            collectionId: s.collectionId,
            collectionName: s.collectionName,
            artistName: s.artistName,
            artistId: s.artistId,
            artworkUrl100: s.artworkUrl100,
            releaseDate: s.releaseDate,
            trackCount: s.trackCount || 10,
          });
        }
      }

      rawAlbumCandidates.sort(
        (a, b) => (Number(b.trackCount || 0) > 3 ? 1 : 0) - (Number(a.trackCount || 0) > 3 ? 1 : 0)
      );

      const albums: PreviewSuggestion[] = rawAlbumCandidates.slice(0, 4).map((a: any) => {
        const year = a.releaseDate ? ` · ${String(a.releaseDate).slice(0, 4)}` : '';
        return {
          kind: 'album',
          text: a.collectionName,
          sub: `${a.artistName || ''}${year}`.trim(),
          artwork: normalizeItunesArtwork(a.artworkUrl100, 300),
          albumId: String(a.collectionId),
          artistId: a.artistId ? String(a.artistId) : undefined,
          artistSource: 'itunes',
        };
      });

      const artists: PreviewSuggestion[] = [];
      const seenArtists = new Set<string>();
      const rawItunesArtists: any[] = [];
      for (const a of [...brArtistsList, ...usArtistsList]) {
        const name = String(a.artistName || '').trim();
        if (!name) continue;
        const key = normalizeMatchText(name);
        if (!key || seenArtists.has(key)) continue;
        seenArtists.add(key);
        rawItunesArtists.push(a);
      }

      const topArtists = rawItunesArtists.slice(0, 3);
      const photos = await Promise.all(
        topArtists.map((a: any) => fetchDeezerArtistPhoto(String(a.artistName || ''), signal))
      );
      topArtists.forEach((a: any, idx: number) => {
        artists.push({
          kind: 'artist',
          text: String(a.artistName).trim(),
          sub: a.primaryGenreName || 'Artista',
          artwork: photos[idx],
          artistId: String(a.artistId),
          artistSource: 'itunes',
        });
      });

      if (audiusUsersRes.status === 'fulfilled' && artists.length < 3) {
        for (const u of audiusUsersRes.value?.data || []) {
          const name = String(u.name || u.handle || '').trim();
          if (!name) continue;
          const key = normalizeMatchText(name);
          if (!key || seenArtists.has(key)) continue;
          seenArtists.add(key);
          const audArt =
            normalizeAudiusArtwork(u.profile_picture) ||
            (await fetchDeezerArtistPhoto(name, signal));
          artists.push({
            kind: 'artist',
            text: name,
            sub: u.handle ? `@${u.handle}` : 'Artista',
            artwork: audArt,
            artistId: String(u.id),
            artistSource: 'audius',
          });
          if (artists.length >= 3) break;
        }
      }

      const tracks: PreviewSuggestion[] = [];
      const seenTracks = new Set<string>();

      for (const raw of [...brSongsList, ...usSongsList]) {
        const tr = normalizeItunesTrack(raw);
        if (!tr) continue;
        const key = `${tr.title}__${tr.artist}`.toLowerCase();
        if (seenTracks.has(key)) continue;
        seenTracks.add(key);
        tracks.push({
          kind: 'track',
          text: tr.title,
          sub: tr.album ? `${tr.artist} · ${tr.album}` : tr.artist,
          artwork: tr.artwork,
          track: tr,
        });
        if (tracks.length >= 4) break;
      }

      if (audiusTracksRes.status === 'fulfilled' && tracks.length < 5) {
        for (const raw of audiusTracksRes.value?.data || []) {
          const tr = normalizeAudiusTrack(raw);
          if (!tr) continue;
          const key = `${tr.title}__${tr.artist}`.toLowerCase();
          if (seenTracks.has(key)) continue;
          seenTracks.add(key);
          tracks.push({
            kind: 'track',
            text: tr.title,
            sub: tr.artist,
            artwork: tr.artwork,
            track: tr,
          });
          if (tracks.length >= 5) break;
        }
      }

      return jsonResponse({
        suggestions: [...artists.slice(0, 2), ...albums.slice(0, 3), ...tracks.slice(0, 4)],
      });
    }

    if (pathname === '/api/catalog/search') {
      const q = String(sp.get('q') || '').trim();
      const tab = String(sp.get('tab') || 'tracks');
      if (!q) return jsonResponse({ tracks: [], albums: [], artists: [], videos: [] });

      const qNorm = normalizeMatchText(q);
      const isArtistNameMatch = (artistName?: string) => {
        if (!artistName || !qNorm) return false;
        const aNorm = normalizeMatchText(artistName);
        return Boolean(aNorm && (aNorm === qNorm || aNorm.includes(qNorm) || qNorm.includes(aNorm)));
      };

      if (tab === 'albums') {
        const [brRes, usRes, artistMatchBr, artistMatchUs] = await Promise.allSettled([
          fetchItunesJson({ term: q, entity: 'album', limit: '100', country: 'BR' }, 1, signal),
          fetchItunesJson({ term: q, entity: 'album', limit: '100' }, 1, signal),
          fetchItunesJson({ term: q, entity: 'musicArtist', limit: '3', country: 'BR' }, 1, signal),
          fetchItunesJson({ term: q, entity: 'musicArtist', limit: '3' }, 1, signal),
        ]);

        const seenIds = new Set<string>();
        const albums: any[] = [];
        const addAlbumList = (list: any[]) => {
          for (const a of list) {
            if (a.wrapperType && a.wrapperType !== 'collection') continue;
            const id = String(a.collectionId || '');
            if (!id || seenIds.has(id) || !a.collectionName) continue;
            seenIds.add(id);
            albums.push({
              id,
              title: a.collectionName,
              artist: a.artistName,
              artistId: a.artistId ? String(a.artistId) : undefined,
              artwork: normalizeItunesArtwork(a.artworkUrl100, 600),
              releaseDate: a.releaseDate,
              trackCount: a.trackCount,
              genre: a.primaryGenreName,
              source: 'itunes',
            });
          }
        };

        if (brRes.status === 'fulfilled') addAlbumList(brRes.value?.results || []);
        if (usRes.status === 'fulfilled') addAlbumList(usRes.value?.results || []);

        const artistCandidates = [
          ...(artistMatchBr.status === 'fulfilled' ? artistMatchBr.value?.results || [] : []),
          ...(artistMatchUs.status === 'fulfilled' ? artistMatchUs.value?.results || [] : []),
        ];
        const matchingArtist = artistCandidates.find((a: any) => isArtistNameMatch(a.artistName));
        if (matchingArtist?.artistId) {
          const [discogBr, discogUs] = await Promise.allSettled([
            fetchItunesLookup(
              { id: String(matchingArtist.artistId), entity: 'album', limit: '200', country: 'BR' },
              1,
              signal
            ),
            fetchItunesLookup(
              { id: String(matchingArtist.artistId), entity: 'album', limit: '200' },
              1,
              signal
            ),
          ]);
          if (discogBr.status === 'fulfilled') addAlbumList(discogBr.value?.results || []);
          if (discogUs.status === 'fulfilled') addAlbumList(discogUs.value?.results || []);
        }

        return jsonResponse({ albums });
      }

      if (tab === 'artists') {
        const [audiusUsers, itunesArtistsBr, itunesArtistsUs] = await Promise.allSettled([
          fetchAudiusJson(`/v1/users/search?query=${encodeURIComponent(q)}&limit=12`, signal),
          fetchItunesJson({ term: q, entity: 'musicArtist', limit: '12', country: 'BR' }, 1, signal),
          fetchItunesJson({ term: q, entity: 'musicArtist', limit: '10' }, 1, signal),
        ]);

        const seenItunesIds = new Set<string>();
        const itunesRawArtists: any[] = [];
        for (const r of [itunesArtistsBr, itunesArtistsUs]) {
          if (r.status === 'fulfilled') {
            for (const a of r.value?.results || []) {
              const id = String(a.artistId || '');
              if (!id || seenItunesIds.has(id)) continue;
              seenItunesIds.add(id);
              itunesRawArtists.push(a);
            }
          }
        }

        const topItunes = itunesRawArtists.slice(0, 12);
        const deezerPhotos = await Promise.all(
          topItunes.map((a: any) => fetchDeezerArtistPhoto(String(a.artistName || ''), signal))
        );

        const artists: any[] = [];
        topItunes.forEach((a: any, idx: number) => {
          artists.push({
            id: String(a.artistId),
            name: a.artistName,
            genre: a.primaryGenreName,
            artwork: deezerPhotos[idx],
            source: 'itunes',
          });
        });

        if (audiusUsers.status === 'fulfilled') {
          const audRaw = audiusUsers.value?.data || [];
          const audResolved = await Promise.all(
            audRaw.map(async (u: any) => {
              const name = u.name || u.handle;
              const pic =
                normalizeAudiusArtwork(u.profile_picture) ||
                (name ? await fetchDeezerArtistPhoto(String(name), signal) : undefined);
              return {
                id: String(u.id),
                name,
                handle: u.handle ? `@${u.handle}` : undefined,
                artwork: pic,
                followerCount: u.follower_count,
                trackCount: u.track_count,
                bio: u.bio,
                source: 'audius',
              };
            })
          );
          artists.push(...audResolved);
        }
        return jsonResponse({ artists });
      }

      if (tab === 'videos') {
        const videos = await searchYoutubeVideos(q, 20, signal);
        return jsonResponse({ videos });
      }

      const [
        ytRes,
        audiusRes,
        itunesSongsBr,
        itunesSongsUs,
        albumsBrRes,
        albumsUsRes,
        artistsBrRes,
        artistsUsRes,
        audiusArtistsRes,
      ] = await Promise.allSettled([
        searchYoutubeVideos(q, 20, signal),
        fetchAudiusJson(`/v1/tracks/search?query=${encodeURIComponent(q)}&limit=18`, signal),
        fetchItunesJson({ term: q, entity: 'song', limit: '100', country: 'BR' }, 1, signal),
        fetchItunesJson({ term: q, entity: 'song', limit: '60' }, 1, signal),
        fetchItunesJson({ term: q, entity: 'album', limit: '80', country: 'BR' }, 1, signal),
        fetchItunesJson({ term: q, entity: 'album', limit: '60' }, 1, signal),
        fetchItunesJson({ term: q, entity: 'musicArtist', limit: '6', country: 'BR' }, 1, signal),
        fetchItunesJson({ term: q, entity: 'musicArtist', limit: '4' }, 1, signal),
        fetchAudiusJson(`/v1/users/search?query=${encodeURIComponent(q)}&limit=4`, signal),
      ]);

      throwIfAborted(signal);

      const ytTracks = ytRes.status === 'fulfilled' ? ytRes.value : [];
      const audiusTracks =
        audiusRes.status === 'fulfilled'
          ? (audiusRes.value?.data || []).map(normalizeAudiusTrack).filter(Boolean)
          : [];

      const itunesSongs: any[] = [];
      const seenItunesIds = new Set<string>();
      for (const r of [itunesSongsBr, itunesSongsUs]) {
        if (r.status === 'fulfilled') {
          for (const raw of r.value?.results || []) {
            const tr = normalizeItunesTrack(raw);
            if (tr && !seenItunesIds.has(tr.id)) {
              seenItunesIds.add(tr.id);
              itunesSongs.push(tr);
            }
          }
        }
      }

      const seenArtistKeys = new Set<string>();
      const itunesArtistsList: any[] = [];
      for (const r of [artistsBrRes, artistsUsRes]) {
        if (r.status === 'fulfilled') {
          for (const a of r.value?.results || []) {
            const id = String(a.artistId || '');
            if (!id || seenArtistKeys.has(id)) continue;
            seenArtistKeys.add(id);
            itunesArtistsList.push(a);
          }
        }
      }

      const matchingArtist = itunesArtistsList.find((a: any) => isArtistNameMatch(a.artistName));
      const extraArtistAlbums: any[] = [];
      if (matchingArtist?.artistId && itunesSongs.length < 150) {
        const [discogSongsRes, discogAlbumsRes] = await Promise.allSettled([
          fetchItunesLookup(
            { id: String(matchingArtist.artistId), entity: 'song', limit: '200', country: 'BR' },
            1,
            signal
          ),
          fetchItunesLookup(
            { id: String(matchingArtist.artistId), entity: 'album', limit: '200', country: 'BR' },
            1,
            signal
          ),
        ]);
        if (discogSongsRes.status === 'fulfilled') {
          for (const raw of discogSongsRes.value?.results || []) {
            if (raw.wrapperType !== 'track') continue;
            const tr = normalizeItunesTrack(raw);
            if (tr && !seenItunesIds.has(tr.id)) {
              seenItunesIds.add(tr.id);
              itunesSongs.push(tr);
            }
          }
        }
        if (discogAlbumsRes.status === 'fulfilled') {
          for (const a of discogAlbumsRes.value?.results || []) {
            if (a.wrapperType === 'collection' && a.collectionId) {
              extraArtistAlbums.push(a);
            }
          }
        }
      }

      const topRelatedArtistsRaw = itunesArtistsList.slice(0, 4);
      const artistPhotos = await Promise.all(
        topRelatedArtistsRaw.map((a: any) =>
          fetchDeezerArtistPhoto(String(a.artistName || ''), signal)
        )
      );

      const artistPhotoById = new Map<string, string>();
      const artistPhotoByName = new Map<string, string>();
      const relatedArtists: any[] = topRelatedArtistsRaw.map((a: any, idx: number) => {
        const photo = artistPhotos[idx];
        if (photo) {
          artistPhotoById.set(String(a.artistId), photo);
          artistPhotoByName.set(normalizeMatchText(String(a.artistName || '')), photo);
        }
        return {
          id: String(a.artistId),
          name: a.artistName,
          genre: a.primaryGenreName,
          artwork: photo,
          source: 'itunes',
        };
      });

      if (audiusArtistsRes.status === 'fulfilled') {
        for (const u of (audiusArtistsRes.value?.data || []).slice(0, 3)) {
          const name = u.name || u.handle;
          const pic =
            normalizeAudiusArtwork(u.profile_picture) ||
            (name ? await fetchDeezerArtistPhoto(String(name), signal) : undefined);
          relatedArtists.push({
            id: String(u.id),
            name,
            handle: u.handle ? `@${u.handle}` : undefined,
            artwork: pic,
            followerCount: u.follower_count,
            source: 'audius',
          });
        }
      }

      const merged: any[] = [];
      const seenKeys = new Set<string>();
      const pushUnique = (tr: any) => {
        if (!tr) return;
        const key = `${normalizeMatchText(String(tr.title || ''))}__${normalizeMatchText(
          String(tr.artist || '')
        )}`;
        if (!seenKeys.has(key)) {
          seenKeys.add(key);
          const resolvedArt =
            tr.artistArtwork ||
            (tr.artistId ? artistPhotoById.get(String(tr.artistId)) : undefined) ||
            artistPhotoByName.get(normalizeMatchText(String(tr.artist || '')));
          merged.push(resolvedArt ? { ...tr, artistArtwork: resolvedArt } : tr);
        }
      };

      const leadCount = Math.min(8, Math.max(ytTracks.length, audiusTracks.length));
      for (let i = 0; i < leadCount; i++) {
        if (i < ytTracks.length) pushUnique(ytTracks[i]);
        if (i < audiusTracks.length) pushUnique(audiusTracks[i]);
        if (i < itunesSongs.length) pushUnique(itunesSongs[i]);
      }
      for (const tr of itunesSongs) pushUnique(tr);
      for (const tr of ytTracks) pushUnique(tr);
      for (const tr of audiusTracks) pushUnique(tr);

      const seenRelatedAlbumIds = new Set<string>();
      const allAlbums: any[] = [];
      const addRelatedAlbums = (rawList: any[]) => {
        for (const a of rawList) {
          if (a.wrapperType && a.wrapperType !== 'collection') continue;
          const id = String(a.collectionId || '');
          if (!id || seenRelatedAlbumIds.has(id) || !a.collectionName) continue;
          seenRelatedAlbumIds.add(id);
          allAlbums.push({
            id,
            title: a.collectionName,
            artist: a.artistName,
            artistId: a.artistId ? String(a.artistId) : undefined,
            artwork: normalizeItunesArtwork(a.artworkUrl100, 600),
            releaseDate: a.releaseDate,
            trackCount: a.trackCount,
            genre: a.primaryGenreName,
            source: 'itunes',
          });
        }
      };
      if (albumsBrRes.status === 'fulfilled') addRelatedAlbums(albumsBrRes.value?.results || []);
      if (albumsUsRes.status === 'fulfilled') addRelatedAlbums(albumsUsRes.value?.results || []);
      if (extraArtistAlbums.length > 0) addRelatedAlbums(extraArtistAlbums);

      for (const tr of itunesSongs) {
        if (tr.albumId && tr.album && !seenRelatedAlbumIds.has(String(tr.albumId))) {
          seenRelatedAlbumIds.add(String(tr.albumId));
          allAlbums.push({
            id: String(tr.albumId),
            title: tr.album,
            artist: tr.artist,
            artistId: tr.artistId,
            artwork: tr.artwork,
            releaseDate: tr.releaseDate,
            genre: tr.genre,
            source: 'itunes',
          });
        }
      }

      const fullAlbumsFirst = [
        ...allAlbums.filter((a) => typeof a.trackCount !== 'number' || a.trackCount > 3),
        ...allAlbums.filter((a) => typeof a.trackCount === 'number' && a.trackCount <= 3),
      ];

      return jsonResponse({
        tracks: merged,
        relatedAlbums: fullAlbumsFirst.slice(0, 16),
        relatedArtists: relatedArtists.slice(0, 6),
      });
    }

    if (pathname === '/api/catalog/resolve-full') {
      const title = String(sp.get('title') || '').trim();
      const artist = String(sp.get('artist') || '').trim();
      if (!title) return jsonResponse({ error: 'Missing title' }, 400);

      const query = `${artist} ${title} audio`.trim();
      const videos = await searchYoutubeVideos(query, 6, signal);
      const candidates = videos.map((v: any) => v.youtubeVideoId).filter(Boolean);

      return jsonResponse({
        youtubeVideoId: candidates[0] || null,
        youtubeCandidates: candidates,
      });
    }

    if (pathname.startsWith('/api/catalog/album/')) {
      const id = decodeURIComponent(pathname.slice('/api/catalog/album/'.length));
      const [brRes, usRes] = await Promise.allSettled([
        fetchItunesLookup({ id, entity: 'song', limit: '200', country: 'BR' }, 1, signal),
        fetchItunesLookup({ id, entity: 'song', limit: '200' }, 1, signal),
      ]);

      const extractAlbumData = (data: any) => {
        const results = data?.results || [];
        const col = results.find((r: any) => r.wrapperType === 'collection');
        const tracks = results
          .filter((r: any) => r.wrapperType === 'track')
          .map(normalizeItunesTrack)
          .filter(Boolean);
        return { col, tracks };
      };

      const br = brRes.status === 'fulfilled' ? extractAlbumData(brRes.value) : { col: null, tracks: [] };
      const us = usRes.status === 'fulfilled' ? extractAlbumData(usRes.value) : { col: null, tracks: [] };

      const col = br.col || us.col;
      if (!col) return jsonResponse({ error: 'Album not found' }, 404);

      const primaryTracks = br.tracks.length >= us.tracks.length ? br.tracks : us.tracks;
      const secondaryTracks = br.tracks.length >= us.tracks.length ? us.tracks : br.tracks;
      const seenTrackIds = new Set(primaryTracks.map((t: any) => t.id));
      const mergedTracks = [...primaryTracks];
      for (const tr of secondaryTracks) {
        if (!seenTrackIds.has(tr.id)) {
          seenTrackIds.add(tr.id);
          mergedTracks.push(tr);
        }
      }

      if (mergedTracks.length === 0 || (col.trackCount && mergedTracks.length < col.trackCount)) {
        try {
          const searchFallback = await fetchItunesJson(
            {
              term: `${col.artistName} ${col.collectionName}`,
              entity: 'song',
              country: 'BR',
              limit: '50',
            },
            1,
            signal
          );
          for (const raw of searchFallback?.results || []) {
            const matchesCol =
              String(raw.collectionId) === String(col.collectionId) ||
              (String(raw.collectionName || '').toLowerCase() ===
                String(col.collectionName || '').toLowerCase() &&
                String(raw.artistName || '')
                  .toLowerCase()
                  .includes(String(col.artistName || '').toLowerCase()));
            if (!matchesCol) continue;
            const tr = normalizeItunesTrack(raw);
            if (tr && !seenTrackIds.has(tr.id)) {
              seenTrackIds.add(tr.id);
              mergedTracks.push(tr);
            }
          }
        } catch {
          // ignore
        }
      }

      mergedTracks.sort(
        (a: any, b: any) =>
          (a.discNumber || 1) - (b.discNumber || 1) ||
          (a.trackNumber || 0) - (b.trackNumber || 0)
      );

      return jsonResponse({
        id: String(col.collectionId),
        title: col.collectionName,
        artist: col.artistName,
        artistId: col.artistId ? String(col.artistId) : undefined,
        artwork: normalizeItunesArtwork(col.artworkUrl100, 600),
        releaseDate: col.releaseDate,
        trackCount: Math.max(col.trackCount || 0, mergedTracks.length),
        genre: col.primaryGenreName,
        source: 'itunes',
        tracks: mergedTracks,
      });
    }

    if (pathname.startsWith('/api/catalog/artist/')) {
      const id = decodeURIComponent(pathname.slice('/api/catalog/artist/'.length));
      const source = String(sp.get('source') || 'audius');

      if (source === 'audius') {
        const [userRes, tracksRes] = await Promise.all([
          fetchAudiusJson(`/v1/users/${encodeURIComponent(id)}`, signal),
          fetchAudiusJson(`/v1/users/${encodeURIComponent(id)}/tracks?limit=100`, signal),
        ]);
        const u = userRes?.data;
        if (!u) return jsonResponse({ error: 'Artist not found' }, 404);
        const artistName = String(u.name || u.handle || '').trim();
        const artistArtwork =
          normalizeAudiusArtwork(u.profile_picture) ||
          (await fetchDeezerArtistPhoto(artistName, signal));
        const tracks = (tracksRes?.data || [])
          .map(normalizeAudiusTrack)
          .filter(Boolean)
          .map((t: any) => ({ ...t, artistArtwork: artistArtwork || t.artistArtwork }));
        return jsonResponse({
          id: String(u.id),
          name: artistName,
          handle: u.handle ? `@${u.handle}` : undefined,
          artwork: artistArtwork,
          followerCount: u.follower_count,
          trackCount: u.track_count,
          bio: u.bio,
          source: 'audius',
          tracks,
          albums: [],
        });
      }

      const [songsBr, albumsBr, songsUs, albumsUs] = await Promise.allSettled([
        fetchItunesLookup({ id, entity: 'song', limit: '200', country: 'BR' }, 1, signal),
        fetchItunesLookup({ id, entity: 'album', limit: '200', country: 'BR' }, 1, signal),
        fetchItunesLookup({ id, entity: 'song', limit: '200' }, 1, signal),
        fetchItunesLookup({ id, entity: 'album', limit: '200' }, 1, signal),
      ]);

      const pickResults = (a: PromiseSettledResult<any>, b: PromiseSettledResult<any>) => {
        const ra = a.status === 'fulfilled' ? a.value?.results || [] : [];
        const rb = b.status === 'fulfilled' ? b.value?.results || [] : [];
        return ra.length >= rb.length ? ra : rb;
      };

      const songResults = pickResults(songsBr, songsUs);
      const albumResults = pickResults(albumsBr, albumsUs);

      const artistInfo =
        songResults.find((r: any) => r.wrapperType === 'artist') ||
        albumResults.find((r: any) => r.wrapperType === 'artist');
      if (!artistInfo) return jsonResponse({ error: 'Artist not found' }, 404);

      const seenTrackIds = new Set<string>();
      const rawTracks: any[] = [];
      for (const list of [
        songsBr.status === 'fulfilled' ? songsBr.value?.results || [] : [],
        songsUs.status === 'fulfilled' ? songsUs.value?.results || [] : [],
      ]) {
        for (const r of list) {
          if (r.wrapperType !== 'track') continue;
          const tr = normalizeItunesTrack(r);
          if (tr && !seenTrackIds.has(tr.id)) {
            seenTrackIds.add(tr.id);
            rawTracks.push(tr);
          }
        }
      }

      const seenAlbumIds = new Set<string>();
      const albums: any[] = [];
      for (const list of [
        albumsBr.status === 'fulfilled' ? albumsBr.value?.results || [] : [],
        albumsUs.status === 'fulfilled' ? albumsUs.value?.results || [] : [],
      ]) {
        for (const a of list) {
          if (a.wrapperType !== 'collection') continue;
          const colId = String(a.collectionId || '');
          if (!colId || seenAlbumIds.has(colId)) continue;
          seenAlbumIds.add(colId);
          albums.push({
            id: colId,
            title: a.collectionName,
            artist: a.artistName,
            artistId: String(a.artistId),
            artwork: normalizeItunesArtwork(a.artworkUrl100, 600),
            releaseDate: a.releaseDate,
            trackCount: a.trackCount,
            genre: a.primaryGenreName,
            source: 'itunes',
          });
        }
      }

      const artistNorm = normalizeMatchText(String(artistInfo.artistName || ''));
      const [extraAlbumsBr, extraAlbumsUs, extraSongsBr] = await Promise.allSettled([
        fetchItunesJson(
          { term: artistInfo.artistName, entity: 'album', limit: '100', country: 'BR' },
          1,
          signal
        ),
        fetchItunesJson({ term: artistInfo.artistName, entity: 'album', limit: '100' }, 1, signal),
        rawTracks.length < 150
          ? fetchItunesJson(
              { term: artistInfo.artistName, entity: 'song', limit: '100', country: 'BR' },
              1,
              signal
            )
          : Promise.resolve({ results: [] }),
      ]);

      for (const r of [extraAlbumsBr, extraAlbumsUs]) {
        if (r.status !== 'fulfilled') continue;
        for (const a of r.value?.results || []) {
          const matchesArtist =
            String(a.artistId) === String(artistInfo.artistId) ||
            normalizeMatchText(String(a.artistName || '')) === artistNorm;
          const colId = String(a.collectionId || '');
          if (!matchesArtist || !colId || seenAlbumIds.has(colId)) continue;
          seenAlbumIds.add(colId);
          albums.push({
            id: colId,
            title: a.collectionName,
            artist: a.artistName,
            artistId: String(a.artistId || artistInfo.artistId),
            artwork: normalizeItunesArtwork(a.artworkUrl100, 600),
            releaseDate: a.releaseDate,
            trackCount: a.trackCount,
            genre: a.primaryGenreName,
            source: 'itunes',
          });
        }
      }

      if (extraSongsBr.status === 'fulfilled') {
        for (const raw of extraSongsBr.value?.results || []) {
          const matchesArtist =
            String(raw.artistId) === String(artistInfo.artistId) ||
            normalizeMatchText(String(raw.artistName || '')) === artistNorm;
          if (!matchesArtist) continue;
          const tr = normalizeItunesTrack(raw);
          if (tr && !seenTrackIds.has(tr.id)) {
            seenTrackIds.add(tr.id);
            rawTracks.push(tr);
          }
        }
      }

      albums.sort((a: any, b: any) =>
        String(b.releaseDate || '').localeCompare(String(a.releaseDate || ''))
      );

      const realArtistPhoto = await fetchDeezerArtistPhoto(
        String(artistInfo.artistName || ''),
        signal
      );
      const tracks = rawTracks.map((t: any) => ({
        ...t,
        artistArtwork: realArtistPhoto || t.artistArtwork,
      }));

      return jsonResponse({
        id: String(artistInfo.artistId),
        name: artistInfo.artistName,
        genre: artistInfo.primaryGenreName,
        artwork: realArtistPhoto,
        source: 'itunes',
        tracks,
        albums,
      });
    }

    if (pathname === '/api/catalog/batch-search') {
      let body: any = {};
      if (typeof init?.body === 'string') {
        body = JSON.parse(init.body || '{}');
      }
      const queries: string[] = Array.isArray(body?.queries)
        ? body.queries
            .map((s: unknown) => String(s).trim())
            .filter(Boolean)
            .slice(0, 25)
        : [];

      const items = await Promise.all(
        queries.map(async (query) => {
          try {
            const [ytRes, audRes, itunesRes] = await Promise.allSettled([
              searchYoutubeVideos(`${query} audio`, 4, signal),
              fetchAudiusJson(`/v1/tracks/search?query=${encodeURIComponent(query)}&limit=3`, signal),
              fetchItunesJson({ term: query, entity: 'song', limit: '4', country: 'BR' }, 1, signal),
            ]);
            const candidates: any[] = [];
            if (ytRes.status === 'fulfilled') candidates.push(...ytRes.value);
            if (audRes.status === 'fulfilled') {
              candidates.push(...(audRes.value?.data || []).map(normalizeAudiusTrack).filter(Boolean));
            }
            if (itunesRes.status === 'fulfilled') {
              candidates.push(
                ...(itunesRes.value?.results || []).map(normalizeItunesTrack).filter(Boolean)
              );
            }
            return {
              query,
              bestMatch: candidates[0] || null,
              alternatives: candidates.slice(0, 5),
            };
          } catch {
            return { query, bestMatch: null, alternatives: [] };
          }
        })
      );

      return jsonResponse({ items });
    }

    if (pathname === '/api/catalog/radio') {
      const rawGenre = String(sp.get('genre') || 'Electronic').trim();
      const artist = String(sp.get('artist') || '').trim();
      const excludeRaw = String(sp.get('exclude') || '');
      const exclude = new Set(excludeRaw.split(',').filter(Boolean));

      const lower = rawGenre.toLowerCase();
      let audiusGenre = rawGenre;
      if (/(hip[\s-]?hop|rap|trap|drill|boom[\s-]?bap)/i.test(lower)) {
        audiusGenre = 'Hip-Hop/Rap';
      } else if (/(electro|edm|house|techno|trance|dubstep|drum|bass|dance|synth|club|dj)/i.test(lower)) {
        audiusGenre = 'Electronic';
      } else if (/(lo[\s-]?fi|chill|ambient|downtempo|study|relax)/i.test(lower)) {
        audiusGenre = 'Lo-Fi';
      } else if (/(r&b|soul|neo[\s-]?soul|funky)/i.test(lower)) {
        audiusGenre = 'R&B/Soul';
      } else if (/(rock|metal|punk|grunge|hardcore)/i.test(lower)) {
        audiusGenre = 'Rock';
      } else if (/(pop|k-pop|j-pop|synthpop)/i.test(lower)) {
        audiusGenre = 'Pop';
      } else if (/(indie|alternat)/i.test(lower)) {
        audiusGenre = 'Alternative';
      } else if (/(jazz|blues|bossa)/i.test(lower)) {
        audiusGenre = 'Jazz';
      } else if (/(latin|sertanejo|pagode|samba|mpb|forró|forro|axé|axe|funk|brega|reggaeton)/i.test(lower)) {
        audiusGenre = 'Latin';
      }

      const collected: any[] = [];
      const seenIds = new Set<string>(exclude);
      const pushUnique = (list: any[]) => {
        for (const item of list) {
          if (!item || !item.id || seenIds.has(item.id)) continue;
          seenIds.add(item.id);
          collected.push(item);
        }
      };

      const isSpecializedBrOrStyle =
        /(sertanejo|pagode|samba|mpb|forr[oó]|ax[eé]|funk|reggaeton|bossa|jazz|rock|metal|pop|r&b)/i.test(
          lower
        );

      const audiusTrending = await fetchAudiusJson(
        `/v1/tracks/trending?genre=${encodeURIComponent(audiusGenre)}&limit=20`,
        signal
      ).catch(() => null);
      pushUnique((audiusTrending?.data || []).map(normalizeAudiusTrack));

      if (collected.length < 6 || isSpecializedBrOrStyle) {
        const styleQuery = rawGenre && rawGenre !== 'Music' ? rawGenre : artist || audiusGenre;
        const [audiusSearchRes, itunesStyleRes] = await Promise.allSettled([
          fetchAudiusJson(`/v1/tracks/search?query=${encodeURIComponent(styleQuery)}&limit=15`, signal),
          fetchItunesJson(
            { term: styleQuery, entity: 'song', country: 'BR', limit: '15' },
            1,
            signal
          ),
        ]);

        if (isSpecializedBrOrStyle) {
          const prioritized: any[] = [];
          const pSeen = new Set<string>(exclude);
          if (itunesStyleRes.status === 'fulfilled') {
            for (const raw of itunesStyleRes.value?.results || []) {
              const t = normalizeItunesTrack(raw);
              if (t && !pSeen.has(t.id)) {
                pSeen.add(t.id);
                prioritized.push(t);
              }
            }
          }
          if (audiusSearchRes.status === 'fulfilled') {
            for (const raw of audiusSearchRes.value?.data || []) {
              const t = normalizeAudiusTrack(raw);
              if (t && !pSeen.has(t.id)) {
                pSeen.add(t.id);
                prioritized.push(t);
              }
            }
          }
          for (const item of collected) {
            if (!pSeen.has(item.id)) {
              pSeen.add(item.id);
              prioritized.push(item);
            }
          }
          if (prioritized.length >= 3) {
            return jsonResponse({ tracks: prioritized.slice(0, 10) });
          }
        } else {
          if (audiusSearchRes.status === 'fulfilled') {
            pushUnique((audiusSearchRes.value?.data || []).map(normalizeAudiusTrack));
          }
          if (itunesStyleRes.status === 'fulfilled') {
            pushUnique((itunesStyleRes.value?.results || []).map(normalizeItunesTrack));
          }
        }
      }

      if (collected.length < 3) {
        const fallback = await fetchAudiusJson('/v1/tracks/trending?limit=20', signal).catch(() => null);
        pushUnique((fallback?.data || []).map(normalizeAudiusTrack));
      }

      return jsonResponse({ tracks: collected.slice(0, 10) });
    }

    if (pathname === '/api/youtube/resolve') {
      const rawUrl = String(sp.get('url') || '').trim();
      const videoId = extractYoutubeId(rawUrl);
      if (!videoId) {
        return jsonResponse({ error: 'Invalid YouTube URL' }, 400);
      }

      let title = `YouTube Video (${videoId})`;
      let artist = 'YouTube';
      let artwork = `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`;

      try {
        const { status, data } = await nativeGetJson<any>(
          `https://www.youtube.com/oembed?url=${encodeURIComponent(
            `https://www.youtube.com/watch?v=${videoId}`
          )}&format=json`,
          {},
          6000,
          signal
        );
        if (status >= 200 && status < 300 && data) {
          title = data.title || title;
          artist = data.author_name || artist;
          artwork = data.thumbnail_url || artwork;
        }
      } catch {
        // use defaults
      }

      return jsonResponse({
        track: {
          id: `yt_${videoId}`,
          youtubeVideoId: videoId,
          title,
          artist,
          genre: 'YouTube',
          duration: 0,
          artwork,
          source: 'youtube',
          isFullTrack: true,
        },
      });
    }

    if (pathname === '/api/youtube/search') {
      const q = String(sp.get('q') || '').trim();
      if (!q) return jsonResponse({ videos: [] });
      const videos = await searchYoutubeVideos(q, 6, signal);
      return jsonResponse({ videos });
    }

    return null;
  } catch (err: any) {
    if (err?.name === 'AbortError') throw err;
    return jsonResponse({ error: err?.message || 'Native catalog request failed' }, 502);
  }
}
