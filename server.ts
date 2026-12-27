import express from 'express';
import { createServer as createViteServer } from 'vite';
import path from 'path';
import { fileURLToPath } from 'url';
import dotenv from 'dotenv';
import { Readable } from 'stream';
import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const AUDIUS_DISCOVERY_NODES = [
  'https://discoveryprovider.audius.co',
  'https://discoveryprovider2.audius.co',
  'https://discoveryprovider3.audius.co',
];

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

async function fetchAudiusJson(apiPath: string): Promise<any> {
  const cached = getCached<any>(`audius:${apiPath}`);
  if (cached) return cached;

  let lastError: unknown = null;
  for (const base of AUDIUS_DISCOVERY_NODES) {
    try {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 8000);
      const separator = apiPath.includes('?') ? '&' : '?';
      const url = `${base}${apiPath}${separator}app_name=bitBasS`;
      const res = await fetch(url, {
        signal: controller.signal,
        headers: { Accept: 'application/json' },
      });
      clearTimeout(timeout);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const json = await res.json();
      setCached(`audius:${apiPath}`, json, 180_000);
      return json;
    } catch (err) {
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
    streamUrl: `/api/stream/audius/${encodeURIComponent(raw.id)}`,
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
    fallbackPreviewUrl: raw.previewUrl
      ? `/api/stream/itunes?url=${encodeURIComponent(raw.previewUrl)}`
      : undefined,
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
    fallbackPreviewUrl: previewLink
      ? `/api/stream/itunes?url=${encodeURIComponent(previewLink)}`
      : undefined,
    source: 'itunes',
    isFullTrack: true,
    needsFullResolve: true,
    releaseDate: entry?.['im:releaseDate']?.label,
  };
}

async function fetchAppleRssChart(genreCode?: number, limit = 18, country = 'br'): Promise<any[]> {
  const genrePart = genreCode ? `/genre=${genreCode}` : '';
  const url = `https://itunes.apple.com/${country}/rss/topsongs/limit=${limit}${genrePart}/json`;
  const cacheKey = `apple_rss:${url}`;
  const cached = getCached<any[]>(cacheKey);
  if (cached) return cached;

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 7500);
  try {
    const res = await fetch(url, { signal: controller.signal });
    clearTimeout(timeout);
    if (!res.ok) throw new Error(`RSS HTTP ${res.status}`);
    const json = await res.json();
    const rawEntries = json?.feed?.entry || [];
    const entries = Array.isArray(rawEntries) ? rawEntries : [rawEntries];
    const tracks = entries.map(normalizeItunesRssTrack).filter(Boolean);
    setCached(cacheKey, tracks, 600_000);
    return tracks;
  } catch {
    clearTimeout(timeout);
    return [];
  }
}

async function fetchItunesJson(params: Record<string, string>, retries = 1): Promise<any> {
  const qs = new URLSearchParams(params).toString();
  const cacheKey = `itunes:${qs}`;
  const cached = getCached<any>(cacheKey);
  if (cached) return cached;

  let lastErr: unknown;
  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 8500);
      const res = await fetch(`https://itunes.apple.com/search?${qs}`, {
        signal: controller.signal,
      });
      clearTimeout(timeout);
      if (!res.ok) throw new Error(`iTunes HTTP ${res.status}`);
      const data = await res.json();
      setCached(cacheKey, data, 300_000);
      return data;
    } catch (err) {
      lastErr = err;
      if (attempt < retries) {
        await new Promise((r) => setTimeout(r, 220 * (attempt + 1)));
      }
    }
  }
  throw lastErr;
}

async function fetchItunesLookup(params: Record<string, string>, retries = 1): Promise<any> {
  const qs = new URLSearchParams(params).toString();
  const cacheKey = `itunes_lookup:${qs}`;
  const cached = getCached<any>(cacheKey);
  if (cached) return cached;

  let lastErr: unknown;
  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 8500);
      const res = await fetch(`https://itunes.apple.com/lookup?${qs}`, {
        signal: controller.signal,
      });
      clearTimeout(timeout);
      if (!res.ok) throw new Error(`iTunes Lookup HTTP ${res.status}`);
      const data = await res.json();
      setCached(cacheKey, data, 300_000);
      return data;
    } catch (err) {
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

async function fetchDeezerArtistPhoto(artistName: string): Promise<string | undefined> {
  const clean = cleanArtistQueryName(artistName);
  if (!clean) return undefined;
  const cacheKey = `dz_artist_photo:${clean.toLowerCase()}`;
  const cached = getCached<string | null>(cacheKey);
  if (cached !== null) return cached || undefined;

  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 4500);
    const res = await fetch(
      `https://api.deezer.com/search/artist?q=${encodeURIComponent(clean)}&limit=6`,
      { signal: controller.signal }
    );
    clearTimeout(timeout);
    if (!res.ok) {
      setCached(cacheKey, '', 120_000);
      return undefined;
    }
    const json = await res.json();
    const list: any[] = json?.data || [];
    const targetNorm = normalizeMatchText(clean);
    const exact =
      list.find((a) => String(a.name || '').trim().toLowerCase() === clean.toLowerCase()) ||
      list.find((a) => normalizeMatchText(String(a.name || '')) === targetNorm);
    const best = exact || list[0];
    const photo = best?.picture_xl || best?.picture_big || best?.picture_medium || undefined;
    setCached(cacheKey, photo || '', 600_000);
    return photo;
  } catch {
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

async function searchYoutubeVideos(query: string, limit = 8) {
  const cacheKey = `yt_search:${query}:${limit}`;
  const cached = getCached<any[]>(cacheKey);
  if (cached) return cached;

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 7000);
  const res = await fetch(
    `https://www.youtube.com/results?search_query=${encodeURIComponent(query)}`,
    {
      signal: controller.signal,
      headers: {
        'User-Agent':
          'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
        'Accept-Language': 'en-US,en;q=0.9',
      },
    }
  );
  clearTimeout(timeout);
  const html = await res.text();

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

function formatTrackDurationLabel(seconds: number): string | undefined {
  if (!Number.isFinite(seconds) || seconds <= 0) return undefined;
  const total = Math.round(seconds);
  const mins = Math.floor(total / 60);
  const secs = total % 60;
  return `${mins}:${secs < 10 ? '0' : ''}${secs}`;
}

async function searchCatalogTrackForAi(query: string): Promise<any | null> {
  const cleanQuery = query.trim();
  if (!cleanQuery) return null;

  const cacheKey = `ai_track:${cleanQuery.toLowerCase()}`;
  const cached = getCached<any>(cacheKey);
  if (cached) return cached;

  let match: any = null;

  const brItunes = await fetchItunesJson({ term: cleanQuery, entity: 'song', limit: '4', country: 'BR' }).catch(
    () => null
  );
  const brRaw = (brItunes?.results || []).find((r: any) => r?.trackId);
  if (brRaw) match = normalizeItunesTrack(brRaw);

  if (!match) {
    const usRes = await fetchItunesJson({ term: cleanQuery, entity: 'song', limit: '4' }).catch(() => null);
    const usRaw = (usRes?.results || []).find((r: any) => r?.trackId);
    if (usRaw) match = normalizeItunesTrack(usRaw);
  }

  if (!match) {
    const ytList = await searchYoutubeVideos(`${cleanQuery} audio`, 2).catch(() => []);
    if (ytList.length > 0) match = ytList[0];
  }

  if (match) {
    setCached(cacheKey, match, 300_000);
  }
  return match;
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '1mb' }));

  app.use('/api', (req, res, next) => {
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization, Range');
    res.setHeader(
      'Access-Control-Expose-Headers',
      'Content-Length, Content-Range, Accept-Ranges'
    );
    if (req.method === 'OPTIONS') return res.status(204).end();
    next();
  });

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, service: 'bitBasS' });
  });

  // Home feed: Real major streaming charts (Top Brasil, Hits Pop & Globais, Hip-Hop & Funk, Brasil Sertanejo/Pagode/MPB)
  app.get('/api/catalog/home', async (_req, res) => {
    try {
      const [topBrasil, popGlobal, danceGlobal, hiphopFunk, brasilRegional] = await Promise.all([
        fetchAppleRssChart(undefined, 18, 'br'),
        fetchAppleRssChart(14, 12, 'br'),
        fetchAppleRssChart(7, 8, 'br'),
        fetchAppleRssChart(18, 12, 'br'),
        fetchAppleRssChart(1122, 12, 'br'),
      ]);

      // Merge Pop + Dance for Global Pop & Electronic shelf, deduplicating by ID
      const seenPop = new Set<string>();
      const electronic: any[] = [];
      for (const tr of [...popGlobal, ...danceGlobal]) {
        if (!seenPop.has(tr.id)) {
          seenPop.add(tr.id);
          electronic.push(tr);
        }
      }

      // Fallback gracefully to Audius only if Apple RSS is unreachable
      let trending = topBrasil;
      let hiphop = hiphopFunk;
      let lofi = brasilRegional;

      if (trending.length === 0) {
        const fb = await fetchAudiusJson('/v1/tracks/trending?limit=18').catch(() => null);
        trending = (fb?.data || []).map(normalizeAudiusTrack).filter(Boolean);
      }
      if (electronic.length === 0) {
        const fb = await fetchAudiusJson('/v1/tracks/trending?genre=Electronic&limit=10').catch(() => null);
        electronic.push(...((fb?.data || []).map(normalizeAudiusTrack).filter(Boolean)));
      }
      if (hiphop.length === 0) {
        const fb = await fetchAudiusJson('/v1/tracks/trending?genre=Hip-Hop%2FRap&limit=10').catch(() => null);
        hiphop = (fb?.data || []).map(normalizeAudiusTrack).filter(Boolean);
      }
      if (lofi.length === 0) {
        const fb = await fetchAudiusJson('/v1/tracks/search?query=brazil+pop+samba&limit=10').catch(() => null);
        lofi = (fb?.data || []).map(normalizeAudiusTrack).filter(Boolean);
      }

      res.json({
        trending,
        electronic: electronic.slice(0, 12),
        hiphop: hiphop.slice(0, 12),
        lofi: lofi.slice(0, 12),
      });
    } catch (err: any) {
      res.status(500).json({ error: err?.message || 'Failed to load catalog' });
    }
  });

  // Browse by genre or major streaming chart
  app.get('/api/catalog/genre', async (req, res) => {
    try {
      const genre = String(req.query.genre || 'Top Brasil');
      const limit = Math.min(Number(req.query.limit || 24), 40);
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

      // Use major chart RSS for general chart queries + targeted iTunes search for subgenres (Pagode, Sertanejo, Funk, Lo-Fi, etc.)
      const isSpecificSubgenre = ['pagode', 'sertanejo', 'funk', 'mpb', 'samba', 'trap', 'lo-fi', 'drum & bass', 'dubstep', 'house', 'techno'].includes(gLower);
      if (!isSpecificSubgenre && gLower in rssGenreMap) {
        const rssTracks = await fetchAppleRssChart(rssGenreMap[gLower], limit, gLower === 'hits globais' ? 'us' : 'br');
        rssTracks.forEach(pushTrack);
      }

      if (tracks.length < limit) {
        const searchTerm =
          gLower === 'top brasil'
            ? 'brasil hits top'
            : gLower === 'pagode'
              ? 'pagode samba'
              : genre;
        const itunesRes = await fetchItunesJson({
          term: searchTerm,
          entity: 'song',
          country: 'BR',
          limit: String(limit),
        }).catch(() => null);
        for (const raw of itunesRes?.results || []) {
          pushTrack(normalizeItunesTrack(raw));
        }
      }

      if (tracks.length < 6) {
        const audData = await fetchAudiusJson(
          `/v1/tracks/search?query=${encodeURIComponent(genre)}&limit=${limit}`
        ).catch(() => null);
        for (const raw of audData?.data || []) {
          pushTrack(normalizeAudiusTrack(raw));
        }
      }

      res.json({ genre, tracks: tracks.slice(0, limit) });
    } catch (err: any) {
      res.status(500).json({ error: err?.message || 'Failed to load genre' });
    }
  });

  // Resolve real artist portrait photo for any artist name
  app.get('/api/catalog/artist-photo', async (req, res) => {
    const name = String(req.query.name || '').trim();
    if (!name) return res.json({ artwork: null });
    const artwork = await fetchDeezerArtistPhoto(name);
    res.json({ artwork: artwork || null });
  });

  // Resolve artist ID & source from artist/track metadata (for tracks without artistId, e.g. YouTube/Local)
  app.get('/api/catalog/resolve-artist', async (req, res) => {
    try {
      const rawName = cleanArtistQueryName(String(req.query.name || '').trim());
      const title = String(req.query.title || '').trim();
      if (!rawName || /^(youtube|arquivo local|unknown artist)$/i.test(rawName)) {
        return res.json({ artistId: null });
      }

      // 1. If we also have the track title, song lookup often finds the exact collaboration/artistId
      if (title) {
        const songRes = await fetchItunesJson({
          term: `${rawName} ${title}`,
          entity: 'song',
          country: 'BR',
          limit: '6',
        }).catch(() => null);
        const matchedSong = (songRes?.results || []).find((r: any) => r.artistId);
        if (matchedSong?.artistId) {
          const photo = await fetchDeezerArtistPhoto(String(matchedSong.artistName || rawName));
          return res.json({
            artistId: String(matchedSong.artistId),
            source: 'itunes',
            name: matchedSong.artistName || rawName,
            artwork: photo || null,
          });
        }
      }

      // 2. Search iTunes musicArtist with full name, then primary collaborator name if split
      const primaryName = rawName.split(/\s*(?:&|,|\bfeat\.?\b|\bft\.?\b|\be\b|\bx\b)\s*/i)[0]?.trim();
      const candidates = Array.from(new Set([rawName, primaryName].filter(Boolean)));
      for (const candidate of candidates) {
        const [brRes, usRes] = await Promise.allSettled([
          fetchItunesJson({ term: candidate, entity: 'musicArtist', country: 'BR', limit: '4' }),
          fetchItunesJson({ term: candidate, entity: 'musicArtist', limit: '4' }),
        ]);
        const list = [
          ...(brRes.status === 'fulfilled' ? brRes.value?.results || [] : []),
          ...(usRes.status === 'fulfilled' ? usRes.value?.results || [] : []),
        ];
        const candNorm = normalizeMatchText(candidate);
        const exact =
          list.find((a: any) => normalizeMatchText(String(a.artistName || '')) === candNorm) || list[0];
        if (exact?.artistId) {
          const photo = await fetchDeezerArtistPhoto(String(exact.artistName || candidate));
          return res.json({
            artistId: String(exact.artistId),
            source: 'itunes',
            name: exact.artistName,
            artwork: photo || null,
          });
        }
      }

      // 3. Fallback to Audius user search
      const audRes = await fetchAudiusJson(
        `/v1/users/search?query=${encodeURIComponent(rawName)}&limit=3`
      ).catch(() => null);
      const audUser = audRes?.data?.[0];
      if (audUser?.id) {
        return res.json({
          artistId: String(audUser.id),
          source: 'audius',
          name: audUser.name || audUser.handle || rawName,
          artwork: normalizeAudiusArtwork(audUser.profile_picture) || null,
        });
      }

      res.json({ artistId: null });
    } catch {
      res.json({ artistId: null });
    }
  });

  // Resolve album ID from track/album metadata (for tracks without albumId, e.g. Audius/YouTube)
  app.get('/api/catalog/resolve-album', async (req, res) => {
    try {
      const title = String(req.query.title || '').trim();
      const artist = cleanArtistQueryName(String(req.query.artist || '').trim());
      const album = String(req.query.album || '').trim();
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
          fetchItunesJson({ term: q, entity: 'song', country: 'BR', limit: '8' }),
          fetchItunesJson({ term: q, entity: 'album', country: 'BR', limit: '8' }),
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
          return res.json({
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
          return res.json({
            albumId: String(matchedSong.collectionId),
            title: matchedSong.collectionName,
            artist: matchedSong.artistName,
            artwork: normalizeItunesArtwork(matchedSong.artworkUrl100, 600) || null,
          });
        }
      }

      res.json({ albumId: null });
    } catch {
      res.json({ albumId: null });
    }
  });

  // Autocomplete & concrete search preview results with artist/album thumbnails (all catalogs/regions)
  app.get('/api/catalog/suggestions', async (req, res) => {
    try {
      const q = String(req.query.q || '').trim();
      const words = q.split(/\s+/).filter(Boolean);
      if (!q || (q.length < 3 && words.length < 2)) {
        return res.json({ suggestions: [] });
      }

      const ytId = extractYoutubeId(q);
      if (ytId) {
        return res.json({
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
        fetchAudiusJson(`/v1/tracks/search?query=${encodeURIComponent(q)}&limit=4`),
        fetchAudiusJson(`/v1/users/search?query=${encodeURIComponent(q)}&limit=3`),
        fetchItunesJson({ term: q, entity: 'album', limit: '16', country: 'BR' }),
        fetchItunesJson({ term: q, entity: 'musicArtist', limit: '5', country: 'BR' }),
        fetchItunesJson({ term: q, entity: 'song', limit: '12', country: 'BR' }),
      ]);

      const brAlbumsList =
        itunesAlbumsBrRes.status === 'fulfilled' ? itunesAlbumsBrRes.value?.results || [] : [];
      const brArtistsList =
        itunesArtistsBrRes.status === 'fulfilled' ? itunesArtistsBrRes.value?.results || [] : [];
      const brSongsList =
        itunesSongsBrRes.status === 'fulfilled' ? itunesSongsBrRes.value?.results || [] : [];

      // Conditional US fallback only when BR returned sparse results (avoids iTunes concurrency throttling)
      const [usAlbumsRes, usArtistsRes, usSongsRes] = await Promise.allSettled([
        brAlbumsList.length < 3
          ? fetchItunesJson({ term: q, entity: 'album', limit: '12' })
          : Promise.resolve({ results: [] }),
        brArtistsList.length < 2
          ? fetchItunesJson({ term: q, entity: 'musicArtist', limit: '4' })
          : Promise.resolve({ results: [] }),
        brSongsList.length < 4
          ? fetchItunesJson({ term: q, entity: 'song', limit: '8' })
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

      // Fallback: derive album previews from songs if album endpoint returned sparse/empty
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

      // Prefer full albums over 1-3 track singles in preview suggestions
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
        topArtists.map((a: any) => fetchDeezerArtistPhoto(String(a.artistName || '')))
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
          const audArt = normalizeAudiusArtwork(u.profile_picture) || (await fetchDeezerArtistPhoto(name));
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

      const combined = [...artists.slice(0, 2), ...albums.slice(0, 3), ...tracks.slice(0, 4)];
      res.json({ suggestions: combined });
    } catch {
      res.json({ suggestions: [] });
    }
  });

  // Search tracks, albums, artists, youtube (universal across all artists/albums/tracks)
  app.get('/api/catalog/search', async (req, res) => {
    try {
      const q = String(req.query.q || '').trim();
      const tab = String(req.query.tab || 'tracks');
      if (!q) return res.json({ tracks: [], albums: [], artists: [], videos: [] });

      const qNorm = normalizeMatchText(q);
      const isArtistNameMatch = (artistName?: string) => {
        if (!artistName || !qNorm) return false;
        const aNorm = normalizeMatchText(artistName);
        return Boolean(aNorm && (aNorm === qNorm || aNorm.includes(qNorm) || qNorm.includes(aNorm)));
      };

      if (tab === 'albums') {
        const [brRes, usRes, artistMatchBr, artistMatchUs] = await Promise.allSettled([
          fetchItunesJson({ term: q, entity: 'album', limit: '100', country: 'BR' }),
          fetchItunesJson({ term: q, entity: 'album', limit: '100' }),
          fetchItunesJson({ term: q, entity: 'musicArtist', limit: '3', country: 'BR' }),
          fetchItunesJson({ term: q, entity: 'musicArtist', limit: '3' }),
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

        // If query matches an artist, also pull their complete discography via artistId lookup
        const artistCandidates = [
          ...(artistMatchBr.status === 'fulfilled' ? artistMatchBr.value?.results || [] : []),
          ...(artistMatchUs.status === 'fulfilled' ? artistMatchUs.value?.results || [] : []),
        ];
        const matchingArtist = artistCandidates.find((a: any) => isArtistNameMatch(a.artistName));
        if (matchingArtist?.artistId) {
          const [discogBr, discogUs] = await Promise.allSettled([
            fetchItunesLookup({ id: String(matchingArtist.artistId), entity: 'album', limit: '200', country: 'BR' }),
            fetchItunesLookup({ id: String(matchingArtist.artistId), entity: 'album', limit: '200' }),
          ]);
          if (discogBr.status === 'fulfilled') addAlbumList(discogBr.value?.results || []);
          if (discogUs.status === 'fulfilled') addAlbumList(discogUs.value?.results || []);
        }

        return res.json({ albums });
      }

      if (tab === 'artists') {
        const [audiusUsers, itunesArtistsBr, itunesArtistsUs] = await Promise.allSettled([
          fetchAudiusJson(`/v1/users/search?query=${encodeURIComponent(q)}&limit=12`),
          fetchItunesJson({ term: q, entity: 'musicArtist', limit: '12', country: 'BR' }),
          fetchItunesJson({ term: q, entity: 'musicArtist', limit: '10' }),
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
          topItunes.map((a: any) => fetchDeezerArtistPhoto(String(a.artistName || '')))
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
                (name ? await fetchDeezerArtistPhoto(String(name)) : undefined);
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
        return res.json({ artists });
      }

      if (tab === 'videos') {
        const videos = await searchYoutubeVideos(q, 20);
        return res.json({ videos });
      }

      // Default: comprehensive full-length tracks (YouTube + Audius + iTunes BR/US catalog) + related albums & artists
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
        searchYoutubeVideos(q, 20),
        fetchAudiusJson(`/v1/tracks/search?query=${encodeURIComponent(q)}&limit=18`),
        fetchItunesJson({ term: q, entity: 'song', limit: '100', country: 'BR' }),
        fetchItunesJson({ term: q, entity: 'song', limit: '60' }),
        fetchItunesJson({ term: q, entity: 'album', limit: '80', country: 'BR' }),
        fetchItunesJson({ term: q, entity: 'album', limit: '60' }),
        fetchItunesJson({ term: q, entity: 'musicArtist', limit: '6', country: 'BR' }),
        fetchItunesJson({ term: q, entity: 'musicArtist', limit: '4' }),
        fetchAudiusJson(`/v1/users/search?query=${encodeURIComponent(q)}&limit=4`),
      ]);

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

      // Deduplicated iTunes artists across BR & US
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

      // If the query matches an artist closely, also enrich tracks & albums from their full discography lookup
      const matchingArtist = itunesArtistsList.find((a: any) => isArtistNameMatch(a.artistName));
      const extraArtistAlbums: any[] = [];
      if (matchingArtist?.artistId && itunesSongs.length < 150) {
        const [discogSongsRes, discogAlbumsRes] = await Promise.allSettled([
          fetchItunesLookup({ id: String(matchingArtist.artistId), entity: 'song', limit: '200', country: 'BR' }),
          fetchItunesLookup({ id: String(matchingArtist.artistId), entity: 'album', limit: '200', country: 'BR' }),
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
        topRelatedArtistsRaw.map((a: any) => fetchDeezerArtistPhoto(String(a.artistName || '')))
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
            (name ? await fetchDeezerArtistPhoto(String(name)) : undefined);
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

      // Merge & deduplicate by normalized title + artist so catalog depth covers full artist/topic searches
      const merged: any[] = [];
      const seenKeys = new Set<string>();
      const pushUnique = (tr: any) => {
        if (!tr) return;
        const key = `${normalizeMatchText(String(tr.title || ''))}__${normalizeMatchText(String(tr.artist || ''))}`;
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

      // Build comprehensive relatedAlbums from BR, US, artist lookup, and song-derived albums fallback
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

      // Fallback from tracks in case iTunes album endpoint rate-limited or missed albums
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

      // Prioritize full albums (>3 tracks) ahead of 1-track singles while preserving relevance order
      const fullAlbumsFirst = [
        ...allAlbums.filter((a) => typeof a.trackCount !== 'number' || a.trackCount > 3),
        ...allAlbums.filter((a) => typeof a.trackCount === 'number' && a.trackCount <= 3),
      ];
      const relatedAlbums = fullAlbumsFirst.slice(0, 16);

      res.json({
        tracks: merged,
        relatedAlbums,
        relatedArtists: relatedArtists.slice(0, 6),
      });
    } catch (err: any) {
      res.status(500).json({ error: err?.message || 'Search failed' });
    }
  });

  // Resolve full-length stream (YouTube candidates) for album/artist tracks
  app.get('/api/catalog/resolve-full', async (req, res) => {
    try {
      const title = String(req.query.title || '').trim();
      const artist = String(req.query.artist || '').trim();
      if (!title) return res.status(400).json({ error: 'Missing title' });

      const query = `${artist} ${title} audio`.trim();
      const videos = await searchYoutubeVideos(query, 6);
      const candidates = videos.map((v: any) => v.youtubeVideoId).filter(Boolean);

      res.json({
        youtubeVideoId: candidates[0] || null,
        youtubeCandidates: candidates,
      });
    } catch (err: any) {
      res.status(500).json({ error: err?.message || 'Resolve failed' });
    }
  });

  // Album detail with complete ordered tracklist (checks BR & default storefronts + limit=200)
  app.get('/api/catalog/album/:id', async (req, res) => {
    try {
      const id = req.params.id;
      const [brRes, usRes] = await Promise.allSettled([
        fetchItunesLookup({ id, entity: 'song', limit: '200', country: 'BR' }),
        fetchItunesLookup({ id, entity: 'song', limit: '200' }),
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
      if (!col) return res.status(404).json({ error: 'Album not found' });

      // Prefer the storefront with more tracks, and merge any missing track numbers from the other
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

      // Fallback search if lookup returned fewer tracks than expected or zero
      if (mergedTracks.length === 0 || (col.trackCount && mergedTracks.length < col.trackCount)) {
        try {
          const searchFallback = await fetchItunesJson({
            term: `${col.artistName} ${col.collectionName}`,
            entity: 'song',
            country: 'BR',
            limit: '50',
          });
          for (const raw of searchFallback?.results || []) {
            const matchesCol =
              String(raw.collectionId) === String(col.collectionId) ||
              (String(raw.collectionName || '').toLowerCase() ===
                String(col.collectionName || '').toLowerCase() &&
                String(raw.artistName || '').toLowerCase().includes(String(col.artistName || '').toLowerCase()));
            if (!matchesCol) continue;
            const tr = normalizeItunesTrack(raw);
            if (tr && !seenTrackIds.has(tr.id)) {
              seenTrackIds.add(tr.id);
              mergedTracks.push(tr);
            }
          }
        } catch {
          // ignore fallback error
        }
      }

      mergedTracks.sort(
        (a: any, b: any) =>
          (a.discNumber || 1) - (b.discNumber || 1) ||
          (a.trackNumber || 0) - (b.trackNumber || 0)
      );

      res.json({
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
    } catch (err: any) {
      res.status(500).json({ error: err?.message || 'Album lookup failed' });
    }
  });

  // Artist detail (Audius or iTunes)
  app.get('/api/catalog/artist/:id', async (req, res) => {
    try {
      const id = req.params.id;
      const source = String(req.query.source || 'audius');

      if (source === 'audius') {
        const [userRes, tracksRes] = await Promise.all([
          fetchAudiusJson(`/v1/users/${encodeURIComponent(id)}`),
          fetchAudiusJson(`/v1/users/${encodeURIComponent(id)}/tracks?limit=100`),
        ]);
        const u = userRes?.data;
        if (!u) return res.status(404).json({ error: 'Artist not found' });
        const artistName = String(u.name || u.handle || '').trim();
        const artistArtwork =
          normalizeAudiusArtwork(u.profile_picture) || (await fetchDeezerArtistPhoto(artistName));
        const tracks = (tracksRes?.data || [])
          .map(normalizeAudiusTrack)
          .filter(Boolean)
          .map((t: any) => ({ ...t, artistArtwork: artistArtwork || t.artistArtwork }));
        return res.json({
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
        fetchItunesLookup({ id, entity: 'song', limit: '200', country: 'BR' }),
        fetchItunesLookup({ id, entity: 'album', limit: '200', country: 'BR' }),
        fetchItunesLookup({ id, entity: 'song', limit: '200' }),
        fetchItunesLookup({ id, entity: 'album', limit: '200' }),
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
      if (!artistInfo) return res.status(404).json({ error: 'Artist not found' });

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

      // Also supplement any missing albums & songs across BR & US storefronts for any artist
      const artistNorm = normalizeMatchText(String(artistInfo.artistName || ''));
      const [extraAlbumsBr, extraAlbumsUs, extraSongsBr] = await Promise.allSettled([
        fetchItunesJson({ term: artistInfo.artistName, entity: 'album', limit: '100', country: 'BR' }),
        fetchItunesJson({ term: artistInfo.artistName, entity: 'album', limit: '100' }),
        rawTracks.length < 150
          ? fetchItunesJson({ term: artistInfo.artistName, entity: 'song', limit: '100', country: 'BR' })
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

      // Fetch real artist portrait (unrelated to any specific album cover!)
      const realArtistPhoto = await fetchDeezerArtistPhoto(String(artistInfo.artistName || ''));
      const tracks = rawTracks.map((t: any) => ({
        ...t,
        artistArtwork: realArtistPhoto || t.artistArtwork,
      }));

      return res.json({
        id: String(artistInfo.artistId),
        name: artistInfo.artistName,
        genre: artistInfo.primaryGenreName,
        artwork: realArtistPhoto,
        source: 'itunes',
        tracks,
        albums,
      });
    } catch (err: any) {
      res.status(500).json({ error: err?.message || 'Artist lookup failed' });
    }
  });

  // Batch search ("Search a list")
  app.post('/api/catalog/batch-search', async (req, res) => {
    try {
      const queries: string[] = Array.isArray(req.body?.queries)
        ? req.body.queries
            .map((s: unknown) => String(s).trim())
            .filter(Boolean)
            .slice(0, 25)
        : [];

      const items = await Promise.all(
        queries.map(async (query) => {
          try {
            const [ytRes, audRes, itunesRes] = await Promise.allSettled([
              searchYoutubeVideos(`${query} audio`, 4),
              fetchAudiusJson(`/v1/tracks/search?query=${encodeURIComponent(query)}&limit=3`),
              fetchItunesJson({ term: query, entity: 'song', limit: '4', country: 'BR' }),
            ]);
            const candidates: any[] = [];
            if (ytRes.status === 'fulfilled') {
              candidates.push(...ytRes.value);
            }
            if (audRes.status === 'fulfilled') {
              candidates.push(...(audRes.value?.data || []).map(normalizeAudiusTrack).filter(Boolean));
            }
            if (itunesRes.status === 'fulfilled') {
              candidates.push(...(itunesRes.value?.results || []).map(normalizeItunesTrack).filter(Boolean));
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

      res.json({ items });
    } catch (err: any) {
      res.status(500).json({ error: err?.message || 'Batch search failed' });
    }
  });

  // Autoplay Radio & Same-Style Next Track Suggestions
  app.get('/api/catalog/radio', async (req, res) => {
    try {
      const rawGenre = String(req.query.genre || 'Electronic').trim();
      const artist = String(req.query.artist || '').trim();
      const excludeRaw = String(req.query.exclude || '');
      const exclude = new Set(excludeRaw.split(',').filter(Boolean));

      // Map common iTunes/localized genre labels to Audius trending genres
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

      // 1. Audius trending by mapped genre
      const audiusTrending = await fetchAudiusJson(
        `/v1/tracks/trending?genre=${encodeURIComponent(audiusGenre)}&limit=20`
      );
      pushUnique((audiusTrending?.data || []).map(normalizeAudiusTrack));

      // 2. If genre is specialized or Audius trending had few matches, search Audius & iTunes specifically in the style
      if (collected.length < 6 || isSpecializedBrOrStyle) {
        const styleQuery = rawGenre && rawGenre !== 'Music' ? rawGenre : artist || audiusGenre;
        const [audiusSearchRes, itunesStyleRes] = await Promise.allSettled([
          fetchAudiusJson(`/v1/tracks/search?query=${encodeURIComponent(styleQuery)}&limit=15`),
          fetchItunesJson({
            term: styleQuery,
            entity: 'song',
            country: 'BR',
            limit: '15',
          }),
        ]);

        if (isSpecializedBrOrStyle) {
          // Prioritize exact style matches first for specialized styles (e.g. Rock, MPB, Sertanejo, Jazz)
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
            return res.json({ tracks: prioritized.slice(0, 10) });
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

      // 3. Final generic trending fallback only if still empty
      if (collected.length < 3) {
        const fallback = await fetchAudiusJson('/v1/tracks/trending?limit=20');
        pushUnique((fallback?.data || []).map(normalizeAudiusTrack));
      }

      res.json({ tracks: collected.slice(0, 10) });
    } catch (err: any) {
      res.status(500).json({ error: err?.message || 'Radio lookup failed' });
    }
  });

  // bitBasS AI: conversational DJ curator powered by Gemini + real bitBasS catalog
  app.post('/api/bitbass-ai', async (req, res) => {
    try {
      const message = String(req.body?.message || '').trim();
      if (!message) {
        return res.status(400).json({ error: 'Mensagem vazia.' });
      }

      const apiKey = process.env.GEMINI_API_KEY?.trim();
      if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
        return res.status(503).json({
          error:
            'GEMINI_API_KEY não configurada no servidor. Defina a chave em Settings > Secrets para ativar o bitBasS AI.',
        });
      }

      const rawHistory: Array<{ role?: string; content?: string }> = Array.isArray(req.body?.history)
        ? req.body.history.slice(-10)
        : [];
      const favoritesHint: string[] = Array.isArray(req.body?.favorites)
        ? req.body.favorites
            .slice(0, 8)
            .map((item: any) => String(item || '').trim())
            .filter(Boolean)
        : [];
      const recentHint: string[] = Array.isArray(req.body?.recentHistory)
        ? req.body.recentHistory
            .slice(0, 8)
            .map((item: any) => String(item || '').trim())
            .filter(Boolean)
        : [];
      const userName = typeof req.body?.userName === 'string' ? req.body.userName.trim() : '';

      const ai = new GoogleGenAI({
        apiKey,
        httpOptions: {
          headers: {
            'User-Agent': 'aistudio-build',
          },
        },
      });

      const tasteContextParts: string[] = [];
      if (userName) tasteContextParts.push(`Ouvinte: ${userName}`);
      if (favoritesHint.length > 0) tasteContextParts.push(`Favoritos do ouvinte: ${favoritesHint.join('; ')}`);
      if (recentHint.length > 0) tasteContextParts.push(`Ouvidas recentemente: ${recentHint.join('; ')}`);

      const historyText = rawHistory
        .map((m) => `${m.role === 'user' ? 'Usuário' : 'bitBasS AI'}: ${String(m.content || '').trim()}`)
        .filter(Boolean)
        .join('\n');

      const promptParts = [
        tasteContextParts.length > 0 ? `Contexto da biblioteca:\n${tasteContextParts.join('\n')}` : '',
        historyText ? `Histórico recente da conversa:\n${historyText}` : '',
        `Pedido atual do usuário: ${message}`,
      ]
        .filter(Boolean)
        .join('\n\n');

      const systemInstruction =
        'Você é o bitBasS AI, o DJ pessoal e curador musical do aplicativo de streaming bitBasS. ' +
        'Responda no mesmo idioma do usuário (padrão: português do Brasil), de forma natural, calorosa, moderna e concisa (1 a 3 frases). ' +
        'Quando o usuário pedir músicas, clima, gênero, artista, atividade (treino, viagem, festa, relaxar, foco, dirigir) ou uma playlist, ' +
        'defina shouldCreatePlaylist como true, sugira um playlistTitle curto e atraente, e liste de 6 a 8 searchQueries concretas com artista + música real (ex: "Linkin Park Numb", "Queen Don\'t Stop Me Now", "Alok Hear Me Now", "Matuê Máquina do Tempo") que representem bem o pedido. ' +
        'Nunca invente nomes falsos de músicas; indique apenas músicas reais e populares/relevantes para buscar no catálogo da bitBasS. ' +
        'Se o usuário só cumprimentar ou fizer uma pergunta geral sem pedir seleção musical, defina shouldCreatePlaylist como false e searchQueries como array vazio.';

      const responseSchema = {
        type: Type.OBJECT,
        properties: {
          replyText: {
            type: Type.STRING,
            description: 'Resposta conversacional curta do DJ bitBasS AI para o usuário.',
          },
          shouldCreatePlaylist: {
            type: Type.BOOLEAN,
            description: 'True quando uma playlist ou seleção musical deve ser montada.',
          },
          playlistTitle: {
            type: Type.STRING,
            description: 'Nome curto e criativo para a playlist sugerida.',
          },
          searchQueries: {
            type: Type.ARRAY,
            items: { type: Type.STRING },
            description: 'De 6 a 8 consultas reais de "Artista Música" para buscar no catálogo bitBasS.',
          },
        },
        required: ['replyText', 'shouldCreatePlaylist', 'playlistTitle', 'searchQueries'],
      };

      const callModel = async (model: string, useLowThinking: boolean, timeoutMs: number) => {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), timeoutMs);
        try {
          return await ai.models.generateContent({
            model,
            contents: promptParts,
            config: {
              abortSignal: controller.signal,
              systemInstruction,
              responseMimeType: 'application/json',
              ...(useLowThinking ? { thinkingConfig: { thinkingLevel: ThinkingLevel.LOW } } : {}),
              responseSchema,
            },
          });
        } finally {
          clearTimeout(timer);
        }
      };

      let response: any;
      let lastAiErr: any = null;
      const attempts: Array<{ model: string; useLowThinking: boolean; timeoutMs: number }> = [
        { model: 'gemini-3.1-flash-lite', useLowThinking: false, timeoutMs: 10_000 },
        { model: 'gemini-3.1-flash-lite', useLowThinking: false, timeoutMs: 12_000 },
        { model: 'gemini-4-hydrogen', useLowThinking: true, timeoutMs: 15_000 },
      ];

      for (let i = 0; i < attempts.length; i++) {
        try {
          response = await callModel(
            attempts[i].model,
            attempts[i].useLowThinking,
            attempts[i].timeoutMs
          );
          lastAiErr = null;
          break;
        } catch (err: any) {
          lastAiErr = err;
          const code = Number(err?.status || err?.code || 0);
          const msg = String(err?.message || '');
          const isTransient =
            err?.name === 'AbortError' ||
            code === 503 ||
            code === 429 ||
            code === 504 ||
            /UNAVAILABLE|503|high demand|aborted|timeout/i.test(msg);
          if (!isTransient || i === attempts.length - 1) break;
          await new Promise((r) => setTimeout(r, 350 * (i + 1)));
        }
      }
      if (lastAiErr) throw lastAiErr;

      const rawJson = (response?.text || '{}').trim();
      let parsed: {
        replyText?: string;
        shouldCreatePlaylist?: boolean;
        playlistTitle?: string;
        searchQueries?: string[];
      } = {};

      try {
        parsed = JSON.parse(rawJson);
      } catch {
        parsed = {
          replyText: rawJson || 'Aqui está uma seleção especial para você!',
          shouldCreatePlaylist: false,
          searchQueries: [],
        };
      }

      let playlist:
        | {
            id: string;
            name: string;
            tracks: Array<{
              id: string;
              title: string;
              artist: string;
              duration?: string;
              coverUrl?: string;
              catalogTrack: any;
            }>;
          }
        | undefined;

      const queries = Array.isArray(parsed.searchQueries)
        ? parsed.searchQueries.map((q) => String(q || '').trim()).filter(Boolean).slice(0, 10)
        : [];

      if (parsed.shouldCreatePlaylist && queries.length > 0) {
        const resolved = await Promise.allSettled(queries.map((q) => searchCatalogTrackForAi(q)));
        const seenTrackIds = new Set<string>();
        const seenTitleArtist = new Set<string>();
        const catalogTracks: any[] = [];

        for (const item of resolved) {
          if (item.status !== 'fulfilled' || !item.value) continue;
          const tr = item.value;
          const taKey = `${normalizeMatchText(String(tr.title || ''))}__${normalizeMatchText(
            String(tr.artist || '')
          )}`;
          if (seenTrackIds.has(tr.id) || seenTitleArtist.has(taKey)) continue;
          seenTrackIds.add(tr.id);
          seenTitleArtist.add(taKey);
          catalogTracks.push(tr);
        }

        if (catalogTracks.length > 0) {
          playlist = {
            id: `ai_pl_${Date.now()}`,
            name: String(parsed.playlistTitle || 'Seleção bitBasS AI').trim(),
            tracks: catalogTracks.map((tr) => ({
              id: tr.id,
              title: tr.title,
              artist: tr.artist,
              duration: formatTrackDurationLabel(Number(tr.duration || 0)),
              coverUrl: tr.artwork || tr.artistArtwork,
              catalogTrack: tr,
            })),
          };
        }
      }

      const replyMessage =
        String(parsed.replyText || '').trim() ||
        (playlist
          ? `Preparei "${playlist.name}" com ${playlist.tracks.length} faixas reais do catálogo bitBasS!`
          : 'Como posso montar sua próxima trilha sonora na bitBasS?');

      res.json({
        message: replyMessage,
        ...(playlist ? { playlist } : {}),
      });
    } catch (err: any) {
      const status = Number(err?.status || err?.code || 500);
      const rawMessage = String(err?.message || 'Falha ao consultar bitBasS AI');

      if (status === 400 || status === 403 || /API_KEY_INVALID|PERMISSION_DENIED/i.test(rawMessage)) {
        return res.status(status === 400 ? 400 : 403).json({
          error:
            'Chave Gemini inválida ou sem permissão. Verifique GEMINI_API_KEY em Settings > Secrets.',
        });
      }
      if (status === 429 || /RESOURCE_EXHAUSTED|quota/i.test(rawMessage)) {
        return res.status(429).json({
          error:
            'Limite de requisições da API Gemini atingido no momento. Tente novamente em instantes ou verifique sua cota em Settings > Secrets.',
        });
      }
      if (status === 404 || /NOT_FOUND/i.test(rawMessage)) {
        return res.status(404).json({
          error: 'Modelo Gemini indisponível no momento.',
        });
      }
      if (status === 503 || /UNAVAILABLE|high demand/i.test(rawMessage)) {
        return res.status(503).json({
          error: 'O serviço Gemini está com alta demanda no momento. Tente novamente em alguns segundos.',
        });
      }

      res.status(502).json({ error: rawMessage });
    }
  });

  // Resolve a pasted YouTube link or find official video for a track
  app.get('/api/youtube/resolve', async (req, res) => {
    try {
      const rawUrl = String(req.query.url || '').trim();
      const videoId = extractYoutubeId(rawUrl);
      if (!videoId) {
        return res.status(400).json({ error: 'Invalid YouTube URL' });
      }

      const oembedRes = await fetch(
        `https://www.youtube.com/oembed?url=${encodeURIComponent(
          `https://www.youtube.com/watch?v=${videoId}`
        )}&format=json`
      );
      let title = `YouTube Video (${videoId})`;
      let artist = 'YouTube';
      let artwork = `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`;

      if (oembedRes.ok) {
        const meta: any = await oembedRes.json();
        title = meta.title || title;
        artist = meta.author_name || artist;
        artwork = meta.thumbnail_url || artwork;
      }

      res.json({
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
    } catch (err: any) {
      res.status(500).json({ error: err?.message || 'Failed to resolve YouTube URL' });
    }
  });

  app.get('/api/youtube/search', async (req, res) => {
    try {
      const q = String(req.query.q || '').trim();
      if (!q) return res.json({ videos: [] });
      const videos = await searchYoutubeVideos(q, 6);
      res.json({ videos });
    } catch (err: any) {
      res.status(500).json({ error: err?.message || 'YouTube search failed' });
    }
  });

  // Safe CORS proxy for Apple/iTunes audio previews so Web Audio DSP works uniformly
  app.get('/api/stream/itunes', async (req, res) => {
    try {
      const target = String(req.query.url || '');
      const parsed = new URL(target);
      if (
        !parsed.hostname.endsWith('itunes.apple.com') &&
        !parsed.hostname.endsWith('mzstatic.com')
      ) {
        return res.status(400).json({ error: 'Invalid audio host' });
      }

      const headers: Record<string, string> = {};
      if (req.headers.range) headers['Range'] = req.headers.range;
      const upstream = await fetch(parsed.toString(), { headers });
      if (!upstream.ok && upstream.status !== 206) {
        return res.status(upstream.status).end();
      }

      res.status(upstream.status);
      res.setHeader('Access-Control-Allow-Origin', '*');
      res.setHeader('Accept-Ranges', upstream.headers.get('accept-ranges') || 'bytes');
      res.setHeader('Content-Type', upstream.headers.get('content-type') || 'audio/mp4');
      const len = upstream.headers.get('content-length');
      if (len) res.setHeader('Content-Length', len);
      const cr = upstream.headers.get('content-range');
      if (cr) res.setHeader('Content-Range', cr);

      if (upstream.body) {
        Readable.fromWeb(upstream.body as any).pipe(res);
      } else {
        res.end();
      }
    } catch {
      res.status(502).end();
    }
  });

  // HTTP Range Streaming Proxy for Audius (enables instant seeking + CORS Web Audio DSP)
  app.get('/api/stream/audius/:id', async (req, res) => {
    const trackId = req.params.id;
    const rangeHeader = req.headers.range;
    let upstreamRes: Response | null = null;

    for (const node of AUDIUS_DISCOVERY_NODES) {
      try {
        const upstreamUrl = `${node}/v1/tracks/${encodeURIComponent(trackId)}/stream?app_name=bitBasS`;
        const headers: Record<string, string> = {};
        if (rangeHeader) headers['Range'] = rangeHeader;

        const candidate = await fetch(upstreamUrl, {
          headers,
          redirect: 'follow',
        });
        if (candidate.ok || candidate.status === 206) {
          upstreamRes = candidate;
          break;
        }
      } catch {
        // try next node
      }
    }

    if (!upstreamRes || !upstreamRes.body) {
      return res.status(502).json({ error: 'Audio stream unavailable' });
    }

    res.status(upstreamRes.status);
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Accept-Ranges', upstreamRes.headers.get('accept-ranges') || 'bytes');
    res.setHeader('Content-Type', upstreamRes.headers.get('content-type') || 'audio/mpeg');
    res.setHeader('Cache-Control', 'public, max-age=3600');

    const contentLength = upstreamRes.headers.get('content-length');
    if (contentLength) res.setHeader('Content-Length', contentLength);
    const contentRange = upstreamRes.headers.get('content-range');
    if (contentRange) res.setHeader('Content-Range', contentRange);

    const nodeStream = Readable.fromWeb(upstreamRes.body as any);
    nodeStream.on('error', () => {
      if (!res.headersSent) res.status(500).end();
      else res.end();
    });
    res.on('close', () => {
      nodeStream.destroy();
    });
    nodeStream.pipe(res);
  });

  if (process.env.NODE_ENV !== 'production') {
    let viteMiddlewares: ((req: express.Request, res: express.Response, next: express.NextFunction) => void) | null = null;
    const viteReady = createViteServer({
      server: {
        middlewareMode: true,
        ws: process.env.DISABLE_HMR === 'true' ? false : undefined,
      },
      appType: 'spa',
    })
      .then((vite) => {
        viteMiddlewares = vite.middlewares;
        return vite;
      })
      .catch((err) => {
        console.error('Failed to initialize Vite dev server:', err);
        throw err;
      });

    app.use(async (req, res, next) => {
      if (viteMiddlewares) {
        return viteMiddlewares(req, res, next);
      }
      try {
        const vite = await viteReady;
        return vite.middlewares(req, res, next);
      } catch (err) {
        next(err);
      }
    });
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  const port = resolveServerPort();
  app.listen(port, '0.0.0.0', () => {
    console.log(`bitBasS server running on http://0.0.0.0:${port}`);
  });
}

function resolveServerPort(): number {
  const args = process.argv.slice(2);
  for (let i = 0; i < args.length; i++) {
    if (args[i] === '--port' && args[i + 1]) {
      const parsed = Number(args[i + 1]);
      if (Number.isFinite(parsed) && parsed > 0) return parsed;
    } else if (args[i].startsWith('--port=')) {
      const parsed = Number(args[i].slice('--port='.length));
      if (Number.isFinite(parsed) && parsed > 0) return parsed;
    }
  }
  const envPort = Number(process.env.PORT);
  const nginxPort = Number(process.env.NGINX_PORT);
  if (
    process.env.NODE_ENV !== 'production' &&
    Number.isFinite(nginxPort) &&
    nginxPort > 0 &&
    envPort === nginxPort
  ) {
    return Number(process.env.DEFAULT_APP_PORT || 3000);
  }
  return Number.isFinite(envPort) && envPort > 0 ? envPort : 3000;
}

startServer().catch((err) => {
  console.error('Failed to start bitBasS server:', err);
  process.exit(1);
});
