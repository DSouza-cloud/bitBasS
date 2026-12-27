import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import {
  Compass,
  Disc3,
  Home,
  Library,
  ListChecks,
  Loader2,
  LogIn,
  Menu,
  Moon,
  PanelLeftClose,
  PanelLeftOpen,
  Play,
  Plus,
  Search,
  Settings,
  Sliders,
  Sun,
  Upload,
  User,
  X,
} from 'lucide-react';
import type {
  AlbumDetail,
  AlbumSummary,
  AppSettings,
  ArtistDetail,
  ArtistSummary,
  DSPSettings,
  LibraryBackup,
  PlaybackMode,
  Playlist,
  RepeatMode,
  Track,
} from './types/music';
import { getT } from './i18n/translations';
import {
  DEFAULT_DSP_SETTINGS,
  EQ_PRESETS,
  deleteLocalAudioBlob,
  dspEngine,
  getLocalAudioUrl,
  saveLocalAudioBlob,
} from './audio/dspEngine';
import { apiFetch, resolveApiUrl } from './utils/api';
import { loadYouTubeIframeApi } from './audio/youtubePlayer';
import {
  stopNativeMediaService,
  subscribeNativeAppBackground,
  subscribeNativeMediaActions,
  syncNativeMediaState,
} from './audio/nativeMedia';
import type { StudioMix } from './data/studioMixes';
import { HomeView } from './components/HomeView';
import { ExploreView, type ExploreTab } from './components/ExploreView';
import { BatchSearchView } from './components/BatchSearchView';
import { StudioDSPView } from './components/StudioDSPView';
import { LibraryView, type LibraryTab } from './components/LibraryView';
import { AlbumDetailView, ArtistDetailView } from './components/DetailViews';
import { SettingsView } from './components/SettingsView';
import { CinemaOverlay } from './components/CinemaOverlay';
import { PlayerBar, RightNowPlayingPanel } from './components/PlayerBar';
import { AmbientBackdrop } from './components/AmbientBackdrop';
import { MediaArtwork } from './components/MediaArtwork';
import { BrandLogo } from './components/BrandLogo';
import { LoginView, type AuthSession } from './components/LoginView';
import type { BitBassAIReply, BitBassTrack } from './components/BitBassAI';

interface SearchPreviewItem {
  kind?: 'youtube' | 'artist' | 'album' | 'track';
  text: string;
  sub?: string;
  type?: string;
  youtubeId?: string;
  artwork?: string;
  artistId?: string;
  artistSource?: 'audius' | 'itunes';
  albumId?: string;
  track?: Track;
}

type ViewId =
  | 'home'
  | 'explore'
  | 'batch'
  | 'dsp'
  | 'library'
  | 'settings'
  | 'album'
  | 'artist';

const STORAGE_KEYS = {
  favorites: 'bassto_favorites_v1',
  favoriteArtists: 'bassto_favorite_artists_v1',
  playlists: 'bassto_playlists_v1',
  history: 'bassto_history_v1',
  localMeta: 'bassto_local_meta_v1',
  dsp: 'bassto_dsp_v1',
  settings: 'bitbass_settings_v1',
  auth: 'bitbass_auth_v1',
};

const VALID_ACCENTS = new Set(['bitbass', 'violet', 'magenta', 'cobalt', 'cyan', 'monochrome']);

const DEFAULT_SETTINGS: AppSettings = {
  language: 'pt-BR',
  theme: 'dark',
  accent: 'bitbass',
  compactSidebar: false,
  showNowPlayingPanel: true,
  autoplayRadio: true,
  showAlbumColumn: true,
};

function readStorage<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function readInitialSettings(): AppSettings {
  try {
    const currentRaw = localStorage.getItem(STORAGE_KEYS.settings);
    if (currentRaw) {
      const parsed = JSON.parse(currentRaw) as Partial<AppSettings>;
      return {
        ...DEFAULT_SETTINGS,
        ...parsed,
        accent: VALID_ACCENTS.has(parsed.accent || '') ? (parsed.accent as AppSettings['accent']) : 'bitbass',
      };
    }
    const legacyRaw = localStorage.getItem('bassto_settings_v1');
    if (legacyRaw) {
      const legacy = JSON.parse(legacyRaw) as Partial<AppSettings>;
      return {
        ...DEFAULT_SETTINGS,
        ...legacy,
        accent: VALID_ACCENTS.has(legacy.accent || '') ? (legacy.accent as AppSettings['accent']) : 'bitbass',
      };
    }
  } catch {
    // ignore
  }
  return DEFAULT_SETTINGS;
}

function isYoutubeUrl(str: string): boolean {
  return /(?:youtube\.com|youtu\.be|music\.youtube\.com)/i.test(str);
}

function getStyleBucket(genre?: string): string {
  const g = (genre || '').trim().toLowerCase();
  if (!g || g === 'music' || g === 'local hi-res') return '';
  if (/(hip[\s-]?hop|rap|trap|drill|boom[\s-]?bap|grime)/.test(g)) return 'hiphop';
  if (/(electro|edm|house|techno|trance|dubstep|drum|bass|dance|synth|club|dj|hardstyle)/.test(g)) {
    return 'electronic';
  }
  if (/(lo[\s-]?fi|chill|ambient|downtempo|study|relax|instrumental)/.test(g)) return 'lofi';
  if (/(r&b|soul|neo[\s-]?soul)/.test(g)) return 'rnb';
  if (/(rock|metal|punk|grunge|hardcore|alternative|indie)/.test(g)) return 'rock';
  if (/(pop|k-pop|j-pop)/.test(g)) return 'pop';
  if (/(jazz|blues|bossa)/.test(g)) return 'jazz';
  if (/(sertanejo|pagode|samba|mpb|forr[oó]|ax[eé]|funk|brega|latin|reggaeton)/.test(g)) {
    return 'latin_br';
  }
  return g;
}

function isSameMusicalStyle(a?: Track | null, b?: Track | null): boolean {
  if (!a || !b) return false;
  const ba = getStyleBucket(a.genre);
  const bb = getStyleBucket(b.genre);
  if (ba && bb) return ba === bb;
  if (a.artist && b.artist && a.artist.trim().toLowerCase() === b.artist.trim().toLowerCase()) {
    return true;
  }
  return false;
}

function createSilentWavUrl(): string {
  // 1 second of 48kHz 16-bit mono PCM silence (zero amplitude, avoids OS/Bluetooth 8kHz mixer resampling)
  const sampleRate = 48000;
  const numSamples = sampleRate;
  const dataBytes = numSamples * 2;
  const buffer = new ArrayBuffer(44 + dataBytes);
  const view = new DataView(buffer);
  const writeStr = (offset: number, s: string) => {
    for (let i = 0; i < s.length; i++) view.setUint8(offset + i, s.charCodeAt(i));
  };
  writeStr(0, 'RIFF');
  view.setUint32(4, 36 + dataBytes, true);
  writeStr(8, 'WAVE');
  writeStr(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true); // PCM
  view.setUint16(22, 1, true); // Mono
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true); // Byte rate
  view.setUint16(32, 2, true); // Block align
  view.setUint16(34, 16, true); // 16-bit
  writeStr(36, 'data');
  view.setUint32(40, dataBytes, true);
  return URL.createObjectURL(new Blob([buffer], { type: 'audio/wav' }));
}

function toPerceptualAudioVolume(sliderValue: number, isMuted: boolean): number {
  if (isMuted) return 0;
  const v = Math.max(0, Math.min(1, sliderValue));
  return Number(Math.pow(v, 1.45).toFixed(4));
}

function toYoutubeVolumePercent(sliderValue: number, isMuted: boolean): number {
  if (isMuted) return 0;
  const v = Math.max(0, Math.min(1, sliderValue));
  return Math.round(Math.pow(v, 1.2) * 100);
}

function applyAudioPitchPreservation(audio: HTMLAudioElement) {
  try {
    (audio as any).preservesPitch = true;
    (audio as any).mozPreservesPitch = true;
    (audio as any).webkitPreservesPitch = true;
  } catch {
    // ignore
  }
}

function readInitialDsp(): DSPSettings {
  const saved = readStorage<Partial<DSPSettings> | null>(STORAGE_KEYS.dsp, null);
  if (!saved) return DEFAULT_DSP_SETTINGS;
  return {
    ...DEFAULT_DSP_SETTINGS,
    ...saved,
    autoHeadroom: saved.autoHeadroom ?? true,
    subsonicFilter: saved.subsonicFilter ?? true,
    stereoWidth: typeof saved.stereoWidth === 'number' ? saved.stereoWidth : 0,
  };
}

export default function App() {
  // Navigation & View state
  const [view, setView] = useState<ViewId>('home');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  // Auth & Settings & DSP
  const [authSession, setAuthSession] = useState<AuthSession | null>(() =>
    readStorage<AuthSession | null>(STORAGE_KEYS.auth, null)
  );
  // Temporarily disabled initial login/register screen on startup
  const [showLoginScreen, setShowLoginScreen] = useState<boolean>(false);
  const [settings, setSettings] = useState<AppSettings>(() => readInitialSettings());
  const [dsp, setDsp] = useState<DSPSettings>(() => readInitialDsp());
  const t = getT(settings.language);

  // Library state
  const [favorites, setFavorites] = useState<Track[]>(() =>
    readStorage(STORAGE_KEYS.favorites, [])
  );
  const [favoriteArtistIds, setFavoriteArtistIds] = useState<string[]>(() =>
    readStorage(STORAGE_KEYS.favoriteArtists, [])
  );
  const [playlists, setPlaylists] = useState<Playlist[]>(() =>
    readStorage(STORAGE_KEYS.playlists, [])
  );
  const [history, setHistory] = useState<Track[]>(() =>
    readStorage(STORAGE_KEYS.history, [])
  );
  const [localTracks, setLocalTracks] = useState<Track[]>(() =>
    readStorage(STORAGE_KEYS.localMeta, [])
  );

  // Catalog state
  const [homeLoading, setHomeLoading] = useState(true);
  const [trending, setTrending] = useState<Track[]>([]);
  const [electronic, setElectronic] = useState<Track[]>([]);
  const [hiphop, setHiphop] = useState<Track[]>([]);
  const [lofi, setLofi] = useState<Track[]>([]);

  // Search & Explore state
  const [searchInput, setSearchInput] = useState('');
  const [activeQuery, setActiveQuery] = useState('');
  const [suggestions, setSuggestions] = useState<SearchPreviewItem[]>([]);
  const [suggestionsLoading, setSuggestionsLoading] = useState(false);
  const [showSuggestions, setShowSuggestions] = useState(false);
  const [searchModalOpen, setSearchModalOpen] = useState(false);
  const [exploreTab, setExploreTab] = useState<ExploreTab>('tracks');
  const [exploreGenre, setExploreGenre] = useState('Electronic');
  const [exploreLoading, setExploreLoading] = useState(false);
  const [exploreTracks, setExploreTracks] = useState<Track[]>([]);
  const [exploreAlbums, setExploreAlbums] = useState<AlbumSummary[]>([]);
  const [exploreArtists, setExploreArtists] = useState<ArtistSummary[]>([]);
  const [exploreVideos, setExploreVideos] = useState<Track[]>([]);
  const [relatedAlbums, setRelatedAlbums] = useState<AlbumSummary[]>([]);
  const [relatedArtists, setRelatedArtists] = useState<ArtistSummary[]>([]);

  // Library sub-state
  const [libraryTab, setLibraryTab] = useState<LibraryTab>('favorites');
  const [selectedPlaylistId, setSelectedPlaylistId] = useState<string | null>(null);

  // Detail views & immersive artist artwork tracking
  const [detailBackView, setDetailBackView] = useState<ViewId>('explore');
  const [albumDetail, setAlbumDetail] = useState<AlbumDetail | null>(null);
  const [albumLoading, setAlbumLoading] = useState(false);
  const [artistDetail, setArtistDetail] = useState<ArtistDetail | null>(null);
  const [artistLoading, setArtistLoading] = useState(false);
  const [selectedArtistArtwork, setSelectedArtistArtwork] = useState<string | undefined>(undefined);
  const [artistArtworkMap, setArtistArtworkMap] = useState<Record<string, string>>({});

  // Player & Queue state
  const [queue, setQueue] = useState<Track[]>([]);
  const [queueIndex, setQueueIndex] = useState<number>(-1);
  const [isPlaylistQueue, setIsPlaylistQueue] = useState<boolean>(false);
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [volume, setVolume] = useState(0.88);
  const [muted, setMuted] = useState(false);
  const [shuffle, setShuffle] = useState(false);
  const [repeat, setRepeat] = useState<RepeatMode>('off');
  const [playbackMode, setPlaybackMode] = useState<PlaybackMode>('audio');
  const [resolvedYoutubeId, setResolvedYoutubeId] = useState<string | null>(null);
  const [loadingVideo, setLoadingVideo] = useState(false);
  const [cinemaOpen, setCinemaOpen] = useState(false);
  const [rightPanelTab, setRightPanelTab] = useState<'now' | 'queue'>('now');
  const [playlistPickerTracks, setPlaylistPickerTracks] = useState<Track[] | null>(null);
  const [quickPlaylistName, setQuickPlaylistName] = useState('');
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  const audioRef = useRef<HTMLAudioElement | null>(null);
  const keepAliveAudioRef = useRef<HTMLAudioElement | null>(null);
  const silentWavUrlRef = useRef<string | null>(null);
  const ytWrapperRef = useRef<HTMLDivElement | null>(null);
  const ytPlayerRef = useRef<any>(null);
  const ytCandidatesRef = useRef<string[]>([]);
  const ytCandidateIdxRef = useRef<number>(0);
  const activeEngineRef = useRef<'audio' | 'youtube'>('audio');
  const userPausedRef = useRef<boolean>(false);
  const hiddenAtRef = useRef<number>(0);
  const appInBackgroundRef = useRef<boolean>(false);
  const ytBgResumeAttemptsRef = useRef<number>(0);
  const ytBgResumeTimerRef = useRef<number | null>(null);
  const handleNextRef = useRef<() => Promise<void>>(async () => {});
  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const localFilePickerRef = useRef<HTMLInputElement | null>(null);
  const blobUrlCacheRef = useRef<Map<string, string>>(new Map());
  const searchAbortRef = useRef<AbortController | null>(null);
  const lastLiveQueryRef = useRef<string>('');
  const exploreTabRef = useRef<ExploreTab>(exploreTab);
  const viewRef = useRef<ViewId>(view);
  const userPinnedNextForTrackRef = useRef<string | null>(null);
  const radioPrefetchTrackIdRef = useRef<string | null>(null);

  useEffect(() => {
    exploreTabRef.current = exploreTab;
  }, [exploreTab]);

  useEffect(() => {
    viewRef.current = view;
  }, [view]);

  const currentTrack =
    queueIndex >= 0 && queueIndex < queue.length ? queue[queueIndex] : null;

  const cacheArtistArtworks = useCallback(
    (entries: Array<{ id?: string; name?: string; artwork?: string }>) => {
      setArtistArtworkMap((prev) => {
        let changed = false;
        const next = { ...prev };
        for (const entry of entries) {
          if (!entry.artwork) continue;
          if (entry.id) {
            const k = `id:${entry.id}`;
            if (next[k] !== entry.artwork) {
              next[k] = entry.artwork;
              changed = true;
            }
          }
          if (entry.name) {
            const k = `name:${entry.name.trim().toLowerCase()}`;
            if (!next[k]) {
              next[k] = entry.artwork;
              changed = true;
            }
          }
        }
        return changed ? next : prev;
      });
    },
    []
  );

  const lookupArtistArtwork = useCallback(
    (artistId?: string, artistName?: string): string | undefined => {
      if (artistId && artistArtworkMap[`id:${artistId}`]) {
        return artistArtworkMap[`id:${artistId}`];
      }
      if (artistName) {
        const key = `name:${artistName.trim().toLowerCase()}`;
        if (artistArtworkMap[key]) return artistArtworkMap[key];
      }
      return undefined;
    },
    [artistArtworkMap]
  );

  const favoriteIds = useMemo(
    () => new Set(favorites.map((f) => f.id)),
    [favorites]
  );

  const notify = useCallback((msg: string) => {
    setToastMessage(msg);
  }, []);

  useEffect(() => {
    if (!toastMessage) return;
    const id = setTimeout(() => setToastMessage(null), 2600);
    return () => clearTimeout(id);
  }, [toastMessage]);

  // Persist theme & accent to documentElement
  useEffect(() => {
    const root = document.documentElement;
    if (settings.theme === 'dark') root.classList.add('dark');
    else root.classList.remove('dark');
    root.setAttribute('data-accent', settings.accent);
    root.lang = settings.language;
    localStorage.setItem(STORAGE_KEYS.settings, JSON.stringify(settings));
  }, [settings]);

  useEffect(() => {
    if (authSession) {
      localStorage.setItem(STORAGE_KEYS.auth, JSON.stringify(authSession));
    } else {
      localStorage.removeItem(STORAGE_KEYS.auth);
    }
  }, [authSession]);

  useEffect(() => {
    localStorage.setItem(STORAGE_KEYS.dsp, JSON.stringify(dsp));
    dspEngine.applySettings(dsp);
    if (audioRef.current) {
      audioRef.current.playbackRate = dsp.playbackRate;
    }
    if (ytPlayerRef.current && typeof ytPlayerRef.current.setPlaybackRate === 'function') {
      try {
        ytPlayerRef.current.setPlaybackRate(dsp.playbackRate);
      } catch {
        // ignore unsupported rate
      }
    }
  }, [dsp]);

  useEffect(() => {
    localStorage.setItem(STORAGE_KEYS.favorites, JSON.stringify(favorites));
  }, [favorites]);

  useEffect(() => {
    localStorage.setItem(STORAGE_KEYS.playlists, JSON.stringify(playlists));
  }, [playlists]);

  useEffect(() => {
    localStorage.setItem(STORAGE_KEYS.history, JSON.stringify(history));
  }, [history]);

  useEffect(() => {
    localStorage.setItem(STORAGE_KEYS.localMeta, JSON.stringify(localTracks));
  }, [localTracks]);

  // Load initial Home catalog (with automatic retry on cold mobile start)
  useEffect(() => {
    let active = true;
    let retryTimer: ReturnType<typeof setTimeout> | null = null;

    const loadHome = async (attempt = 0) => {
      if (attempt === 0) setHomeLoading(true);
      try {
        const res = await apiFetch('/api/catalog/home');
        const data = await res.json();
        if (!active) return;
        const nextTrending = data.trending || [];
        const nextElectronic = data.electronic || [];
        const nextHiphop = data.hiphop || [];
        const nextLofi = data.lofi || [];
        setTrending(nextTrending);
        setElectronic(nextElectronic);
        setHiphop(nextHiphop);
        setLofi(nextLofi);
        if (
          nextTrending.length === 0 &&
          nextElectronic.length === 0 &&
          nextHiphop.length === 0 &&
          attempt < 2
        ) {
          retryTimer = setTimeout(() => {
            if (active) void loadHome(attempt + 1);
          }, 1500);
          return;
        }
      } catch {
        if (active && attempt < 2) {
          retryTimer = setTimeout(() => {
            if (active) void loadHome(attempt + 1);
          }, 1500);
          return;
        }
      } finally {
        if (active) setHomeLoading(false);
      }
    };

    void loadHome(0);
    return () => {
      active = false;
      if (retryTimer) clearTimeout(retryTimer);
    };
  }, []);

  // Concrete dynamic search previews (waits for at least the first word)
  useEffect(() => {
    const q = searchInput.trim();
    const words = q.split(/\s+/).filter(Boolean);
    const ytMatch = isYoutubeUrl(q);
    const hasWordBreak = /\s$/.test(searchInput) && words.length >= 1 && words[0].length >= 2;
    const ready = ytMatch || words.length >= 2 || hasWordBreak || (words.length === 1 && q.length >= 3);

    if (!ready) {
      setSuggestions([]);
      setSuggestionsLoading(false);
      return;
    }

    const controller = new AbortController();
    const delay = ytMatch ? 80 : words.length >= 2 || /\s$/.test(searchInput) ? 260 : 520;
    setSuggestionsLoading(true);

    const timer = setTimeout(() => {
      apiFetch(`/api/catalog/suggestions?q=${encodeURIComponent(q)}`, {
        signal: controller.signal,
      })
        .then((r) => r.json())
        .then((data) => {
          if (!controller.signal.aborted) {
            setSuggestions(data.suggestions || []);
          }
        })
        .catch(() => {})
        .finally(() => {
          if (!controller.signal.aborted) {
            setSuggestionsLoading(false);
          }
        });
    }, delay);

    return () => {
      controller.abort();
      clearTimeout(timer);
    };
  }, [searchInput]);

  // Record played track to history
  const pushHistory = useCallback((track: Track) => {
    setHistory((prev) => {
      const filtered = prev.filter((item) => item.id !== track.id);
      return [track, ...filtered].slice(0, 60);
    });
  }, []);

  // Ensure persistent YouTube IFrame Player instance
  const playYoutubeVideoId = useCallback(
    async (videoId: string, candidates: string[] = [videoId], startSeconds = 0) => {
      activeEngineRef.current = 'youtube';
      userPausedRef.current = false;
      ytBgResumeAttemptsRef.current = 0;
      if (ytBgResumeTimerRef.current !== null) {
        window.clearTimeout(ytBgResumeTimerRef.current);
        ytBgResumeTimerRef.current = null;
      }
      ytCandidatesRef.current = candidates.length > 0 ? candidates : [videoId];
      ytCandidateIdxRef.current = Math.max(0, ytCandidatesRef.current.indexOf(videoId));
      setResolvedYoutubeId(videoId);
      setIsPlaying(true);

      const YT = await loadYouTubeIframeApi();
      if (ytPlayerRef.current && typeof ytPlayerRef.current.loadVideoById === 'function') {
        ytPlayerRef.current.loadVideoById({
          videoId,
          startSeconds,
          suggestedQuality: 'hd1080',
        });
        try {
          ytPlayerRef.current.setPlaybackQuality?.('hd1080');
          ytPlayerRef.current.setVolume(toYoutubeVolumePercent(volume, muted));
          ytPlayerRef.current.setPlaybackRate(dsp.playbackRate);
        } catch {
          // ignore
        }
        return;
      }

      ytPlayerRef.current = new YT.Player('bassto-yt-player', {
        width: '100%',
        height: '100%',
        videoId,
        playerVars: {
          autoplay: 1,
          controls: 1,
          rel: 0,
          modestbranding: 1,
          playsinline: 1,
          vq: 'hd1080',
          origin: window.location.origin,
          start: Math.floor(startSeconds),
        },
        events: {
          onReady: (e: any) => {
            if (activeEngineRef.current !== 'youtube') {
              try {
                e.target.pauseVideo?.();
              } catch {
                // ignore
              }
              return;
            }
            e.target.setVolume(toYoutubeVolumePercent(volume, muted));
            try {
              e.target.setPlaybackQuality?.('hd1080');
              e.target.setPlaybackRate(dsp.playbackRate);
            } catch {
              // ignore
            }
            e.target.playVideo();
          },
          onStateChange: (e: any) => {
            if (activeEngineRef.current !== 'youtube') {
              if (e.data === YT.PlayerState.PLAYING || e.data === YT.PlayerState.BUFFERING) {
                try {
                  e.target.pauseVideo?.();
                } catch {
                  // ignore
                }
              }
              return;
            }
            if (e.data === YT.PlayerState.BUFFERING) {
              try {
                e.target.setPlaybackQuality?.('hd1080');
              } catch {
                // ignore
              }
            } else if (e.data === YT.PlayerState.PLAYING) {
              userPausedRef.current = false;
              ytBgResumeAttemptsRef.current = 0;
              if (ytBgResumeTimerRef.current !== null) {
                window.clearTimeout(ytBgResumeTimerRef.current);
                ytBgResumeTimerRef.current = null;
              }
              setIsPlaying(true);
              const dur = e.target.getDuration?.();
              if (Number.isFinite(dur) && dur > 0) setDuration(dur);
            } else if (e.data === YT.PlayerState.PAUSED) {
              // Prevent Android WebView / mobile browsers from pausing iframe when minimized or screen turns off
              const inBackground = document.hidden || appInBackgroundRef.current;
              if (inBackground && !userPausedRef.current && ytBgResumeAttemptsRef.current < 5) {
                ytBgResumeAttemptsRef.current += 1;
                const delayMs = Math.min(1500, 150 * ytBgResumeAttemptsRef.current);
                const player = e.target;
                if (ytBgResumeTimerRef.current !== null) {
                  window.clearTimeout(ytBgResumeTimerRef.current);
                }
                ytBgResumeTimerRef.current = window.setTimeout(() => {
                  ytBgResumeTimerRef.current = null;
                  if (activeEngineRef.current === 'youtube' && !userPausedRef.current) {
                    try {
                      player.playVideo?.();
                    } catch {
                      // ignore
                    }
                  }
                }, delayMs);
                return;
              }
              setIsPlaying(false);
            } else if (e.data === YT.PlayerState.ENDED) {
              void handleNextRef.current();
            }
          },
          onError: () => {
            if (activeEngineRef.current !== 'youtube') return;
            const nextIdx = ytCandidateIdxRef.current + 1;
            if (nextIdx < ytCandidatesRef.current.length) {
              ytCandidateIdxRef.current = nextIdx;
              const fallbackId = ytCandidatesRef.current[nextIdx];
              setResolvedYoutubeId(fallbackId);
              ytPlayerRef.current?.loadVideoById({
                videoId: fallbackId,
                startSeconds: 0,
                suggestedQuality: 'hd1080',
              });
            } else {
              setIsPlaying(false);
              notify('Não foi possível reproduzir esta faixa.');
            }
          },
        },
      });
    },
    [dsp.playbackRate, muted, notify, volume]
  );

  // Start playing a specific track inside audio (Web Audio DSP) or full-track YouTube engine
  const startTrackPlayback = useCallback(
    async (track: Track, preferVideoMode = false) => {
      userPausedRef.current = false;
      pushHistory(track);
      setCurrentTime(0);
      setDuration(track.duration || 0);

      // Silently resolve artist artwork if missing so app & player backdrops show the artist art
      if (!track.artistArtwork && !lookupArtistArtwork(track.artistId, track.artist)) {
        if (track.artistId) {
          const src = track.artistSource || (track.source === 'itunes' ? 'itunes' : 'audius');
          apiFetch(`/api/catalog/artist/${encodeURIComponent(track.artistId)}?source=${src}`)
            .then((r) => (r.ok ? r.json() : null))
            .then((data) => {
              if (data?.artwork) {
                cacheArtistArtworks([{ id: track.artistId, name: track.artist, artwork: data.artwork }]);
              }
            })
            .catch(() => {});
        } else if (track.artist && track.artist !== 'YouTube' && track.artist !== 'Arquivo Local') {
          apiFetch(`/api/catalog/artist-photo?name=${encodeURIComponent(track.artist)}`)
            .then((r) => (r.ok ? r.json() : null))
            .then((data) => {
              if (data?.artwork) {
                cacheArtistArtworks([{ name: track.artist, artwork: data.artwork }]);
              }
            })
            .catch(() => {});
        }
      }

      // 1. Direct YouTube full track
      if (track.source === 'youtube' && track.youtubeVideoId) {
        activeEngineRef.current = 'youtube';
        if (audioRef.current) audioRef.current.pause();
        setPlaybackMode(preferVideoMode ? 'video' : 'audio');
        await playYoutubeVideoId(
          track.youtubeVideoId,
          track.youtubeCandidates || [track.youtubeVideoId]
        );
        return;
      }

      // 2. Album / Artist catalog track: resolve full-length stream (never 30s preview!)
      if (track.needsFullResolve) {
        activeEngineRef.current = 'youtube';
        if (audioRef.current) audioRef.current.pause();
        setPlaybackMode(preferVideoMode ? 'video' : 'audio');
        setLoadingVideo(true);
        try {
          const res = await apiFetch(
            `/api/catalog/resolve-full?title=${encodeURIComponent(
              track.title
            )}&artist=${encodeURIComponent(track.artist)}`
          );
          const data = await res.json();
          if (data.youtubeVideoId) {
            await playYoutubeVideoId(
              data.youtubeVideoId,
              data.youtubeCandidates || [data.youtubeVideoId]
            );
            return;
          }
        } catch {
          // fallback below if network fails
        } finally {
          setLoadingVideo(false);
        }
      }

      // 3. Full Audius stream or Local Audio File (with Web Audio 10-band EQ & Sub-Bass DSP)
      if (ytPlayerRef.current && typeof ytPlayerRef.current.pauseVideo === 'function') {
        try {
          ytPlayerRef.current.pauseVideo();
        } catch {
          // ignore
        }
      }
      activeEngineRef.current = 'audio';
      setPlaybackMode('audio');
      setResolvedYoutubeId(track.youtubeVideoId || null);

      const audio = audioRef.current;
      if (!audio) return;

      try {
        dspEngine.init(audio);
        dspEngine.resume();

        let src = resolveApiUrl(track.streamUrl || track.fallbackPreviewUrl || '');
        if (track.source === 'local' && track.localFileId) {
          let cachedUrl = blobUrlCacheRef.current.get(track.localFileId);
          if (!cachedUrl) {
            const loaded = await getLocalAudioUrl(track.localFileId);
            if (loaded) {
              cachedUrl = loaded;
              blobUrlCacheRef.current.set(track.localFileId, loaded);
            }
          }
          src = cachedUrl || '';
        }

        if (!src) {
          notify('Fonte de áudio indisponível.');
          return;
        }

        audio.src = src;
        applyAudioPitchPreservation(audio);
        audio.playbackRate = dsp.playbackRate;
        audio.volume = toPerceptualAudioVolume(volume, muted);
        await audio.play();
        setIsPlaying(true);
      } catch {
        setIsPlaying(false);
      }
    },
    [cacheArtistArtworks, dsp.playbackRate, lookupArtistArtwork, muted, notify, playYoutubeVideoId, pushHistory, volume]
  );

  // Play track with optional context list, playlist flag & instant expanded player option
  const handlePlayTrack = useCallback(
    (
      track: Track,
      list?: Track[],
      options?: { isPlaylist?: boolean; openCinema?: boolean }
    ) => {
      const preferVideo = view === 'explore' && exploreTab === 'videos';
      const playlistMode = Boolean(options?.isPlaylist);
      setIsPlaylistQueue(playlistMode);
      userPinnedNextForTrackRef.current = null;
      radioPrefetchTrackIdRef.current = null;

      if (options?.openCinema) {
        setCinemaOpen(true);
      }

      if (list && list.length > 0) {
        const idx = list.findIndex((tItem) => tItem.id === track.id);
        setQueue(list);
        const targetIdx = idx >= 0 ? idx : 0;
        setQueueIndex(targetIdx);
        void startTrackPlayback(list[targetIdx], preferVideo);
      } else {
        setQueue([track]);
        setQueueIndex(0);
        void startTrackPlayback(track, preferVideo);
      }
    },
    [exploreTab, startTrackPlayback, view]
  );

  // Reorder queue tracks (supports dragging any song to/from the Up-Next slot)
  const handleReorderQueue = useCallback(
    (fromIndex: number, toIndex: number) => {
      if (fromIndex === toIndex) return;
      setQueue((prev) => {
        if (
          fromIndex < 0 ||
          fromIndex >= prev.length ||
          toIndex < 0 ||
          toIndex >= prev.length
        ) {
          return prev;
        }
        const next = [...prev];
        const [moved] = next.splice(fromIndex, 1);
        next.splice(toIndex, 0, moved);
        return next;
      });

      setQueueIndex((prevIdx) => {
        if (prevIdx === fromIndex) return toIndex;
        if (fromIndex < prevIdx && toIndex >= prevIdx) return prevIdx - 1;
        if (fromIndex > prevIdx && toIndex <= prevIdx) return prevIdx + 1;
        return prevIdx;
      });

      if (currentTrack) {
        userPinnedNextForTrackRef.current = currentTrack.id;
      }
    },
    [currentTrack]
  );

  // Cycle the Up-Next track directly when dragging the Up-Next strip horizontally
  const handleCycleUpNext = useCallback(
    (direction: 1 | -1) => {
      if (!currentTrack || queueIndex < 0) return;
      userPinnedNextForTrackRef.current = currentTrack.id;

      setQueue((prev) => {
        const upcomingCount = prev.length - 1 - queueIndex;
        if (upcomingCount >= 2) {
          const head = prev.slice(0, queueIndex + 1);
          const upcoming = prev.slice(queueIndex + 1);
          if (direction === 1) {
            const first = upcoming.shift();
            if (first) upcoming.push(first);
          } else {
            const last = upcoming.pop();
            if (last) upcoming.unshift(last);
          }
          return [...head, ...upcoming];
        }

        const existingIds = new Set(prev.map((tr) => tr.id));
        const pool = [...trending, ...electronic, ...hiphop, ...lofi, ...exploreTracks, ...favorites];
        const sameStyleAlt = pool.find(
          (cand) => !existingIds.has(cand.id) && isSameMusicalStyle(currentTrack, cand)
        );
        const fallbackAlt = pool.find((cand) => !existingIds.has(cand.id));
        const picked = sameStyleAlt || fallbackAlt;
        if (!picked) return prev;
        const next = [...prev];
        next.splice(queueIndex + 1, 0, picked);
        return next;
      });
    },
    [currentTrack, electronic, exploreTracks, favorites, hiphop, lofi, queueIndex, trending]
  );

  // Always keep a same-style next track suggested (except when playing a playlist)
  useEffect(() => {
    if (!currentTrack || queueIndex < 0 || isPlaylistQueue) return;
    if (userPinnedNextForTrackRef.current === currentTrack.id) return;

    const upcoming = queue.slice(queueIndex + 1);
    const immediateNext = upcoming[0];
    const isSameAlbumNext = Boolean(
      immediateNext?.albumId &&
        currentTrack.albumId &&
        immediateNext.albumId === currentTrack.albumId
    );

    const needsNextStyleFix =
      Boolean(immediateNext) &&
      !isSameAlbumNext &&
      Boolean(getStyleBucket(currentTrack.genre)) &&
      !isSameMusicalStyle(currentTrack, immediateNext);

    // 1. If current next track is from a different style (non-album, non-playlist), promote a matching-style track
    if (needsNextStyleFix) {
      const matchInUpcoming = upcoming.findIndex(
        (tr, i) => i > 0 && isSameMusicalStyle(currentTrack, tr)
      );
      if (matchInUpcoming > 0) {
        const targetAbsIdx = queueIndex + 1 + matchInUpcoming;
        setQueue((prev) => {
          if (targetAbsIdx >= prev.length) return prev;
          const next = [...prev];
          const [picked] = next.splice(targetAbsIdx, 1);
          next.splice(queueIndex + 1, 0, picked);
          return next;
        });
        return;
      }

      const queueIds = new Set(queue.map((q) => q.id));
      const localPool = [...trending, ...electronic, ...hiphop, ...lofi, ...exploreTracks, ...favorites];
      const localMatch = localPool.find(
        (cand) => !queueIds.has(cand.id) && isSameMusicalStyle(currentTrack, cand)
      );
      if (localMatch) {
        setQueue((prev) => {
          if (prev.some((p) => p.id === localMatch.id)) return prev;
          const next = [...prev];
          next.splice(queueIndex + 1, 0, localMatch);
          return next;
        });
        return;
      }
    }

    // 2. If queue has few upcoming tracks (< 4) or still needs a same-style next suggestion, fetch same-style radio tracks
    const needsMoreUpcoming = upcoming.length < 4 || needsNextStyleFix;
    if (!needsMoreUpcoming || radioPrefetchTrackIdRef.current === currentTrack.id) return;

    // Provide instant in-memory match if queue currently has no next song at all
    if (upcoming.length === 0) {
      const queueIds = new Set(queue.map((q) => q.id));
      const localPool = [...trending, ...electronic, ...hiphop, ...lofi, ...exploreTracks, ...favorites];
      const instantMatches = localPool
        .filter((cand) => !queueIds.has(cand.id) && isSameMusicalStyle(currentTrack, cand))
        .slice(0, 4);
      if (instantMatches.length > 0) {
        setQueue((prev) => {
          const seen = new Set(prev.map((x) => x.id));
          const unique = instantMatches.filter((m) => !seen.has(m.id));
          return unique.length > 0 ? [...prev, ...unique] : prev;
        });
      }
    }

    radioPrefetchTrackIdRef.current = currentTrack.id;
    let cancelled = false;
    const exclude = queue.map((q) => q.id).join(',');
    const genreParam = currentTrack.genre && currentTrack.genre !== 'Local Hi-Res'
      ? currentTrack.genre
      : 'Electronic';

    apiFetch(
      `/api/catalog/radio?genre=${encodeURIComponent(genreParam)}&artist=${encodeURIComponent(
        currentTrack.artist
      )}&exclude=${encodeURIComponent(exclude)}`
    )
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (cancelled) return;
        const extra: Track[] = Array.isArray(data?.tracks) ? data.tracks : [];
        if (extra.length === 0) return;

        setQueue((prev) => {
          const curIdx = prev.findIndex((p) => p.id === currentTrack.id);
          if (curIdx < 0) return prev;
          const seen = new Set(prev.map((p) => p.id));
          const fresh = extra.filter((x) => x && x.id && !seen.has(x.id));
          if (fresh.length === 0) return prev;

          const curNext = prev[curIdx + 1];
          const curNextSameAlbum = Boolean(
            curNext?.albumId && currentTrack.albumId && curNext.albumId === currentTrack.albumId
          );
          const shouldInsertAtNext =
            !curNext ||
            (!curNextSameAlbum &&
              userPinnedNextForTrackRef.current !== currentTrack.id &&
              Boolean(getStyleBucket(currentTrack.genre)) &&
              !isSameMusicalStyle(currentTrack, curNext));

          if (shouldInsertAtNext) {
            const next = [...prev];
            next.splice(curIdx + 1, 0, fresh[0]);
            return [...next, ...fresh.slice(1)];
          }
          return [...prev, ...fresh];
        });
      })
      .catch(() => {});

    return () => {
      cancelled = true;
    };
  }, [
    currentTrack,
    electronic,
    exploreTracks,
    favorites,
    hiphop,
    isPlaylistQueue,
    lofi,
    queue,
    queueIndex,
    trending,
  ]);

  const handleSetPlayState = useCallback(
    (shouldPlay: boolean) => {
      if (!currentTrack) return;
      userPausedRef.current = !shouldPlay;
      ytBgResumeAttemptsRef.current = 0;
      if (ytBgResumeTimerRef.current !== null) {
        window.clearTimeout(ytBgResumeTimerRef.current);
        ytBgResumeTimerRef.current = null;
      }
      if (activeEngineRef.current === 'youtube' && ytPlayerRef.current) {
        if (shouldPlay) {
          ytPlayerRef.current.playVideo?.();
          setIsPlaying(true);
        } else {
          ytPlayerRef.current.pauseVideo?.();
          setIsPlaying(false);
        }
        return;
      }
      const audio = audioRef.current;
      if (!audio) return;
      dspEngine.init(audio);
      dspEngine.resume();
      if (shouldPlay) {
        void audio.play();
        setIsPlaying(true);
      } else {
        audio.pause();
        setIsPlaying(false);
      }
    },
    [currentTrack]
  );

  const handleTogglePlay = useCallback(() => {
    handleSetPlayState(!isPlaying);
  }, [handleSetPlayState, isPlaying]);

  const handleNext = useCallback(async () => {
    if (queue.length === 0) return;

    if (repeat === 'one' && currentTrack) {
      if (activeEngineRef.current === 'youtube' && ytPlayerRef.current) {
        ytPlayerRef.current.seekTo?.(0, true);
        ytPlayerRef.current.playVideo?.();
      } else if (audioRef.current) {
        audioRef.current.currentTime = 0;
        void audioRef.current.play();
      }
      setIsPlaying(true);
      return;
    }

    if (shuffle && queue.length > 1) {
      let nextIdx = Math.floor(Math.random() * queue.length);
      if (nextIdx === queueIndex) nextIdx = (queueIndex + 1) % queue.length;
      setQueueIndex(nextIdx);
      void startTrackPlayback(queue[nextIdx], playbackMode === 'video');
      return;
    }

    if (queueIndex + 1 < queue.length) {
      const nextIdx = queueIndex + 1;
      setQueueIndex(nextIdx);
      void startTrackPlayback(queue[nextIdx], playbackMode === 'video');
      return;
    }

    if (repeat === 'queue') {
      setQueueIndex(0);
      void startTrackPlayback(queue[0], playbackMode === 'video');
      return;
    }

    // Autoplay Radio when queue ends
    if (settings.autoplayRadio && currentTrack) {
      try {
        const exclude = queue.map((q) => q.id).join(',');
        const res = await apiFetch(
          `/api/catalog/radio?genre=${encodeURIComponent(
            currentTrack.genre || 'Electronic'
          )}&artist=${encodeURIComponent(currentTrack.artist)}&exclude=${encodeURIComponent(exclude)}`
        );
        const data = await res.json();
        const extra: Track[] = data.tracks || [];
        if (extra.length > 0) {
          const nextQueue = [...queue, ...extra];
          const nextIdx = queue.length;
          setQueue(nextQueue);
          setQueueIndex(nextIdx);
          void startTrackPlayback(nextQueue[nextIdx], playbackMode === 'video');
          return;
        }
      } catch {
        // ignore radio error
      }
    }

    setIsPlaying(false);
  }, [
    currentTrack,
    playbackMode,
    queue,
    queueIndex,
    repeat,
    settings.autoplayRadio,
    shuffle,
    startTrackPlayback,
  ]);

  useEffect(() => {
    handleNextRef.current = handleNext;
  }, [handleNext]);

  const handlePrev = useCallback(() => {
    if (queue.length === 0) return;
    if (currentTime > 4) {
      if (activeEngineRef.current === 'youtube' && ytPlayerRef.current) {
        ytPlayerRef.current.seekTo?.(0, true);
      } else if (audioRef.current) {
        audioRef.current.currentTime = 0;
      }
      setCurrentTime(0);
      return;
    }
    const prevIdx = queueIndex > 0 ? queueIndex - 1 : queue.length - 1;
    setQueueIndex(prevIdx);
    void startTrackPlayback(queue[prevIdx], playbackMode === 'video');
  }, [currentTime, playbackMode, queue, queueIndex, startTrackPlayback]);

  // Switch between Audio and Video mode cleanly without dual-audio overlap
  const handleSwitchMode = useCallback(
    async (mode: PlaybackMode) => {
      if (!currentTrack) return;

      if (mode === 'audio') {
        setPlaybackMode('audio');

        // If the track has a native audio stream (Audius or Local file), stop YouTube video audio and restore Web Audio DSP stream!
        const hasNativeAudio =
          currentTrack.source === 'audius' ||
          currentTrack.source === 'local' ||
          Boolean(currentTrack.streamUrl);

        if (hasNativeAudio) {
          let resumeSec = currentTime;
          if (ytPlayerRef.current) {
            try {
              const ytTime = ytPlayerRef.current.getCurrentTime?.();
              if (Number.isFinite(ytTime) && ytTime > 0) resumeSec = ytTime;
              ytPlayerRef.current.pauseVideo?.();
            } catch {
              // ignore
            }
          }

          activeEngineRef.current = 'audio';
          const audio = audioRef.current;
          if (audio) {
            try {
              dspEngine.init(audio);
              dspEngine.resume();

              if (
                !audio.src ||
                (currentTrack.streamUrl && !audio.src.includes(currentTrack.streamUrl))
              ) {
                let src = resolveApiUrl(
                  currentTrack.streamUrl || currentTrack.fallbackPreviewUrl || ''
                );
                if (currentTrack.source === 'local' && currentTrack.localFileId) {
                  let cachedUrl = blobUrlCacheRef.current.get(currentTrack.localFileId);
                  if (!cachedUrl) {
                    const loaded = await getLocalAudioUrl(currentTrack.localFileId);
                    if (loaded) {
                      cachedUrl = loaded;
                      blobUrlCacheRef.current.set(currentTrack.localFileId, loaded);
                    }
                  }
                  src = cachedUrl || '';
                }
                if (src) audio.src = src;
              }

              applyAudioPitchPreservation(audio);
              audio.playbackRate = dsp.playbackRate;
              audio.volume = toPerceptualAudioVolume(volume, muted);
              if (resumeSec > 0 && (!Number.isFinite(audio.duration) || resumeSec < audio.duration)) {
                try {
                  audio.currentTime = resumeSec;
                } catch {
                  // ignore before metadata loaded
                }
              }
              await audio.play();
              userPausedRef.current = false;
              setIsPlaying(true);
            } catch {
              setIsPlaying(false);
            }
          }
          return;
        }

        // For pure YouTube / full-resolved catalog tracks, keep audio playing if active, or ensure audio element plays if active
        if (activeEngineRef.current === 'audio' && audioRef.current?.src) {
          dspEngine.init(audioRef.current);
          dspEngine.resume();
          void audioRef.current.play();
          userPausedRef.current = false;
          setIsPlaying(true);
        }
        return;
      }

      // Switching to Video mode
      setPlaybackMode('video');
      if (activeEngineRef.current === 'youtube' && resolvedYoutubeId) {
        return; // Persistent YT.Player simply reveals itself over the video slot!
      }

      const resumeSec = audioRef.current?.currentTime || 0;
      if (audioRef.current) audioRef.current.pause();

      if (resolvedYoutubeId) {
        await playYoutubeVideoId(resolvedYoutubeId, [resolvedYoutubeId], resumeSec);
        return;
      }

      setLoadingVideo(true);
      try {
        const q = `${currentTrack.artist} ${currentTrack.title} official video`;
        const res = await apiFetch(`/api/youtube/search?q=${encodeURIComponent(q)}`);
        const data = await res.json();
        const vids: string[] = (data?.videos || []).map((v: any) => v.youtubeVideoId).filter(Boolean);
        if (vids.length > 0) {
          await playYoutubeVideoId(vids[0], vids, resumeSec);
        } else {
          setResolvedYoutubeId(null);
        }
      } catch {
        setResolvedYoutubeId(null);
      } finally {
        setLoadingVideo(false);
      }
    },
    [currentTime, currentTrack, dsp.playbackRate, muted, playYoutubeVideoId, resolvedYoutubeId, volume]
  );

  // Sync volume & mute to both audio and YouTube engines using perceptual curve
  useEffect(() => {
    if (audioRef.current) {
      audioRef.current.volume = toPerceptualAudioVolume(volume, muted);
    }
    if (ytPlayerRef.current) {
      try {
        if (muted) ytPlayerRef.current.mute?.();
        else {
          ytPlayerRef.current.unMute?.();
          ytPlayerRef.current.setVolume?.(toYoutubeVolumePercent(volume, false));
        }
      } catch {
        // ignore
      }
    }
  }, [volume, muted]);

  // Poll YouTube player time/duration while active
  useEffect(() => {
    if (activeEngineRef.current !== 'youtube' || !isPlaying) return;
    const id = setInterval(() => {
      const p = ytPlayerRef.current;
      if (!p || typeof p.getCurrentTime !== 'function') return;
      const cur = p.getCurrentTime();
      const dur = p.getDuration?.();
      if (Number.isFinite(cur)) setCurrentTime(cur);
      if (Number.isFinite(dur) && dur > 0) setDuration(dur);
    }, 250);
    return () => clearInterval(id);
  }, [isPlaying, resolvedYoutubeId]);

  // Keep persistent YouTube wrapper aligned to active Video or Cinema slot without reloading
  useEffect(() => {
    const syncPosition = () => {
      const wrapper = ytWrapperRef.current;
      if (!wrapper) return;

      let targetEl: HTMLElement | null = null;
      if (cinemaOpen && playbackMode === 'video' && resolvedYoutubeId) {
        targetEl = document.getElementById('bassto-cinema-video-slot');
      } else if (
        !cinemaOpen &&
        playbackMode === 'video' &&
        resolvedYoutubeId &&
        settings.showNowPlayingPanel &&
        rightPanelTab === 'now'
      ) {
        targetEl = document.getElementById('bassto-panel-video-slot');
      }

      if (targetEl) {
        const rect = targetEl.getBoundingClientRect();
        if (rect.width > 0 && rect.height > 0) {
          wrapper.style.left = `${rect.left}px`;
          wrapper.style.top = `${rect.top}px`;
          wrapper.style.width = `${rect.width}px`;
          wrapper.style.height = `${rect.height}px`;
          wrapper.style.zIndex = cinemaOpen ? '60' : '25';
          wrapper.style.opacity = '1';
          wrapper.style.pointerEvents = 'auto';
          return;
        }
      }

      wrapper.style.left = '-9999px';
      wrapper.style.top = '-9999px';
      wrapper.style.width = '640px';
      wrapper.style.height = '360px';
      wrapper.style.opacity = '0.001';
      wrapper.style.pointerEvents = 'none';
    };

    const raf = requestAnimationFrame(syncPosition);
    window.addEventListener('resize', syncPosition);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener('resize', syncPosition);
    };
  }, [
    cinemaOpen,
    playbackMode,
    resolvedYoutubeId,
    rightPanelTab,
    settings.compactSidebar,
    settings.showNowPlayingPanel,
    view,
  ]);

  // Audio element events
  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;

    const onTimeUpdate = () => setCurrentTime(audio.currentTime || 0);
    const onLoadedMeta = () => {
      if (Number.isFinite(audio.duration) && audio.duration > 0) {
        setDuration(audio.duration);
      }
    };
    const onEnded = () => {
      void handleNext();
    };
    const onPlay = () => setIsPlaying(true);
    const onPause = () => {
      if (activeEngineRef.current === 'audio' && !audio.ended) {
        if ((document.hidden || appInBackgroundRef.current) && !userPausedRef.current) {
          dspEngine.resume();
          void audio.play().catch(() => {});
          return;
        }
        setIsPlaying(false);
      }
    };

    audio.addEventListener('timeupdate', onTimeUpdate);
    audio.addEventListener('loadedmetadata', onLoadedMeta);
    audio.addEventListener('ended', onEnded);
    audio.addEventListener('play', onPlay);
    audio.addEventListener('pause', onPause);

    return () => {
      audio.removeEventListener('timeupdate', onTimeUpdate);
      audio.removeEventListener('loadedmetadata', onLoadedMeta);
      audio.removeEventListener('ended', onEnded);
      audio.removeEventListener('play', onPlay);
      audio.removeEventListener('pause', onPause);
    };
  }, [handleNext]);

  // Background Audio Keepalive & Visibility Resilience (keeps playback alive when app is minimized)
  useEffect(() => {
    const keepAliveEl = keepAliveAudioRef.current;
    if (!silentWavUrlRef.current) {
      silentWavUrlRef.current = createSilentWavUrl();
    }
    if (keepAliveEl && keepAliveEl.src !== silentWavUrlRef.current) {
      keepAliveEl.src = silentWavUrlRef.current;
      keepAliveEl.volume = 0.01;
    }

    if (isPlaying && currentTrack) {
      dspEngine.setKeepAlive(activeEngineRef.current === 'audio');
      if (activeEngineRef.current === 'youtube' && keepAliveEl && keepAliveEl.paused) {
        void keepAliveEl.play().catch(() => {});
      } else if (activeEngineRef.current === 'audio' && keepAliveEl && !keepAliveEl.paused) {
        keepAliveEl.pause();
      }
    } else {
      dspEngine.setKeepAlive(false);
      if (keepAliveEl && !keepAliveEl.paused) {
        keepAliveEl.pause();
      }
    }
  }, [currentTrack, isPlaying, resolvedYoutubeId]);

  useEffect(() => {
    const onVisibilityChange = () => {
      if (document.hidden) {
        hiddenAtRef.current = Date.now();
        appInBackgroundRef.current = true;
        if (isPlaying && !userPausedRef.current) {
          dspEngine.resume();
          if (activeEngineRef.current === 'audio' && audioRef.current?.paused) {
            void audioRef.current.play().catch(() => {});
          }
        }
      } else {
        appInBackgroundRef.current = false;
        ytBgResumeAttemptsRef.current = 0;
        dspEngine.resume();
      }
    };
    document.addEventListener('visibilitychange', onVisibilityChange);
    return () => document.removeEventListener('visibilitychange', onVisibilityChange);
  }, [isPlaying]);

  const handleSeekTo = useCallback((sec: number) => {
    const clamped = Math.max(0, sec);
    if (activeEngineRef.current === 'youtube' && ytPlayerRef.current) {
      ytPlayerRef.current.seekTo?.(clamped, true);
    } else if (audioRef.current) {
      audioRef.current.currentTime = clamped;
    }
    setCurrentTime(clamped);
  }, []);

  const currentTimeRef = useRef(0);
  currentTimeRef.current = currentTime;

  // Media Session API for background playback, lockscreen controls & OS media notifications
  useEffect(() => {
    if (!('mediaSession' in navigator) || !currentTrack) return;
    navigator.mediaSession.metadata = new MediaMetadata({
      title: currentTrack.title,
      artist: currentTrack.artist,
      album: currentTrack.album || 'bitBasS',
      artwork: currentTrack.artwork
        ? [
            { src: currentTrack.artwork, sizes: '96x96', type: 'image/jpeg' },
            { src: currentTrack.artwork, sizes: '256x256', type: 'image/jpeg' },
            { src: currentTrack.artwork, sizes: '512x512', type: 'image/jpeg' },
          ]
        : [],
    });
    navigator.mediaSession.playbackState = isPlaying ? 'playing' : 'paused';
    navigator.mediaSession.setActionHandler('play', () => handleSetPlayState(true));
    navigator.mediaSession.setActionHandler('pause', () => handleSetPlayState(false));
    navigator.mediaSession.setActionHandler('previoustrack', handlePrev);
    navigator.mediaSession.setActionHandler('nexttrack', () => void handleNext());
    navigator.mediaSession.setActionHandler('seekbackward', (details) => {
      const offset = details.seekOffset || 10;
      handleSeekTo(currentTimeRef.current - offset);
    });
    navigator.mediaSession.setActionHandler('seekforward', (details) => {
      const offset = details.seekOffset || 10;
      handleSeekTo(currentTimeRef.current + offset);
    });
    navigator.mediaSession.setActionHandler('seekto', (details) => {
      if (typeof details.seekTime === 'number') {
        handleSeekTo(details.seekTime);
      }
    });
  }, [currentTrack, handleNext, handlePrev, handleSeekTo, handleSetPlayState, isPlaying]);

  useEffect(() => {
    if (!('mediaSession' in navigator) || !currentTrack) return;
    if (typeof navigator.mediaSession.setPositionState !== 'function') return;
    const total = duration > 0 ? duration : currentTrack.duration || 0;
    if (total <= 0) return;
    try {
      navigator.mediaSession.setPositionState({
        duration: total,
        playbackRate: dsp.playbackRate || 1,
        position: Math.min(Math.max(0, currentTime), total),
      });
    } catch {
      // ignore out-of-range transient states
    }
  }, [currentTime, currentTrack, dsp.playbackRate, duration]);

  // Native Android Foreground Service & Lockscreen Controls (Capacitor APK)
  const nativeActionHandlersRef = useRef({
    setPlayState: handleSetPlayState,
    prev: handlePrev,
    next: handleNext,
    seekTo: handleSeekTo,
  });
  nativeActionHandlersRef.current = {
    setPlayState: handleSetPlayState,
    prev: handlePrev,
    next: handleNext,
    seekTo: handleSeekTo,
  };

  useEffect(() => {
    let cleanupActions: (() => void) | null = null;
    let cleanupBg: (() => void) | null = null;
    let active = true;
    void subscribeNativeMediaActions((ev) => {
      const h = nativeActionHandlersRef.current;
      if (ev.action === 'play') h.setPlayState(true);
      else if (ev.action === 'pause') h.setPlayState(false);
      else if (ev.action === 'next') void h.next();
      else if (ev.action === 'prev') h.prev();
      else if (ev.action === 'seek' && typeof ev.seekSec === 'number') {
        h.seekTo(ev.seekSec);
      }
    }).then((unsub) => {
      if (active) cleanupActions = unsub;
      else unsub();
    });
    void subscribeNativeAppBackground((bg) => {
      appInBackgroundRef.current = bg;
      if (bg) {
        hiddenAtRef.current = Date.now();
        if (!userPausedRef.current) {
          dspEngine.resume();
        }
      } else {
        ytBgResumeAttemptsRef.current = 0;
        dspEngine.resume();
      }
    }).then((unsub) => {
      if (active) cleanupBg = unsub;
      else unsub();
    });
    return () => {
      active = false;
      if (cleanupActions) cleanupActions();
      if (cleanupBg) cleanupBg();
      if (ytBgResumeTimerRef.current !== null) {
        window.clearTimeout(ytBgResumeTimerRef.current);
        ytBgResumeTimerRef.current = null;
      }
    };
  }, []);

  useEffect(() => {
    if (!currentTrack) {
      void stopNativeMediaService();
      return;
    }
    const total = duration > 0 ? duration : currentTrack.duration || 0;
    void syncNativeMediaState({
      title: currentTrack.title,
      artist: currentTrack.artist,
      album: currentTrack.album || 'bitBasS',
      artwork: currentTrack.artwork || '',
      duration: total,
      position: currentTimeRef.current,
      isPlaying,
    });
  }, [currentTrack, duration, isPlaying]);

  const openSearchModal = useCallback(() => {
    setSearchModalOpen(true);
    setShowSuggestions(true);
    requestAnimationFrame(() => {
      searchInputRef.current?.focus();
      searchInputRef.current?.select();
    });
  }, []);

  // Keyboard shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isTyping =
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.isContentEditable);

      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        openSearchModal();
        return;
      }
      if (e.key === 'Escape') {
        if (searchModalOpen) {
          setSearchModalOpen(false);
          setShowSuggestions(false);
          return;
        }
        if (cinemaOpen) {
          setCinemaOpen(false);
          return;
        }
      }
      if (isTyping) return;

      if (e.code === 'Space') {
        e.preventDefault();
        handleTogglePlay();
      } else if (e.key.toLowerCase() === 'f' && currentTrack) {
        e.preventDefault();
        setCinemaOpen((c) => !c);
      } else if (e.key.toLowerCase() === 'm') {
        e.preventDefault();
        setMuted((m) => !m);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [cinemaOpen, currentTrack, handleTogglePlay, openSearchModal, searchModalOpen]);

  // Explore & Search Fetchers
  const runSearch = useCallback(
    async (q: string, tab: ExploreTab) => {
      searchAbortRef.current?.abort();
      const controller = new AbortController();
      searchAbortRef.current = controller;
      const { signal } = controller;

      setExploreLoading(true);
      try {
        if (!q.trim() && tab === 'tracks') {
          const res = await apiFetch(
            `/api/catalog/genre?genre=${encodeURIComponent(exploreGenre)}`,
            { signal }
          );
          const data = await res.json();
          if (!signal.aborted) {
            setExploreTracks(data.tracks || []);
            setRelatedAlbums([]);
            setRelatedArtists([]);
          }
        } else if (q.trim()) {
          const res = await apiFetch(
            `/api/catalog/search?q=${encodeURIComponent(q.trim())}&tab=${tab}`,
            { signal }
          );
          const data = await res.json();
          if (signal.aborted) return;
          if (tab === 'tracks') {
            setExploreTracks(data.tracks || []);
            setRelatedAlbums(data.relatedAlbums || []);
            setRelatedArtists(data.relatedArtists || []);
            cacheArtistArtworks([
              ...(data.relatedArtists || []),
              ...(data.relatedAlbums || []).map((al: AlbumSummary) => ({
                id: al.artistId,
                name: al.artist,
                artwork: al.artwork,
              })),
              ...(data.tracks || []).map((tr: Track) => ({
                id: tr.artistId,
                name: tr.artist,
                artwork: tr.artistArtwork || tr.artwork,
              })),
            ]);
          }
          if (tab === 'albums') setExploreAlbums(data.albums || []);
          if (tab === 'artists') {
            setExploreArtists(data.artists || []);
            cacheArtistArtworks(data.artists || []);
          }
          if (tab === 'videos') setExploreVideos(data.videos || []);
        }
      } catch (err: any) {
        if (err?.name === 'AbortError') return;
      } finally {
        if (!signal.aborted) {
          setExploreLoading(false);
        }
      }
    },
    [cacheArtistArtworks, exploreGenre]
  );

  // Dynamic live search-as-you-type (waits for at least the first word)
  useEffect(() => {
    const q = searchInput.trim();
    if (isYoutubeUrl(q)) return;

    if (q.length === 0) {
      if (lastLiveQueryRef.current !== '') {
        lastLiveQueryRef.current = '';
        searchAbortRef.current?.abort();
        setActiveQuery('');
        setRelatedAlbums([]);
        setRelatedArtists([]);
        if (viewRef.current === 'explore') {
          void runSearch('', 'tracks');
        }
      }
      return;
    }

    const words = q.split(/\s+/).filter(Boolean);
    const hasWordBreak = /\s$/.test(searchInput) && words.length >= 1 && words[0].length >= 2;
    const ready = words.length >= 2 || hasWordBreak || (words.length === 1 && q.length >= 3);
    if (!ready) return;
    if (q === lastLiveQueryRef.current) return;

    const delay = words.length >= 2 || /\s$/.test(searchInput) ? 320 : 580;
    const timer = setTimeout(() => {
      lastLiveQueryRef.current = q;
      setActiveQuery(q);
      if (!cinemaOpen) {
        setView('explore');
      }
      void runSearch(q, exploreTabRef.current);
    }, delay);

    return () => clearTimeout(timer);
  }, [searchInput, runSearch, cinemaOpen]);

  const handleSearchSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const q = searchInput.trim();
    setShowSuggestions(false);
    setSearchModalOpen(false);
    if (!q) return;

    if (isYoutubeUrl(q)) {
      await handleResolveYoutubeUrl(q);
      return;
    }

    lastLiveQueryRef.current = q;
    setActiveQuery(q);
    setCinemaOpen(false);
    setView('explore');
    await runSearch(q, exploreTab);
  };

  const handleResolveYoutubeUrl = async (url: string) => {
    const res = await apiFetch(`/api/youtube/resolve?url=${encodeURIComponent(url)}`);
    if (!res.ok) throw new Error('Invalid YouTube URL');
    const data = await res.json();
    if (data.track) {
      handlePlayTrack(data.track);
      setRightPanelTab('now');
      notify(`YouTube: ${data.track.title}`);
    }
  };

  const handleOpenGenre = async (genre: string) => {
    searchAbortRef.current?.abort();
    lastLiveQueryRef.current = '';
    setExploreGenre(genre);
    setActiveQuery('');
    setSearchInput('');
    setRelatedAlbums([]);
    setRelatedArtists([]);
    setExploreTab('tracks');
    setView('explore');
    setExploreLoading(true);
    try {
      const res = await apiFetch(`/api/catalog/genre?genre=${encodeURIComponent(genre)}`);
      const data = await res.json();
      setExploreTracks(data.tracks || []);
    } finally {
      setExploreLoading(false);
    }
  };

  const handlePlayMix = async (mix: StudioMix, openCinema = false) => {
    // Apply recommended bitBasS DSP preset seamlessly!
    const preset = EQ_PRESETS[mix.recommendedPreset];
    setDsp((prev) => ({
      ...prev,
      enabled: true,
      ...preset,
    }));
    try {
      const res = await apiFetch(
        `/api/catalog/genre?genre=${encodeURIComponent(mix.genreQuery)}&limit=16`
      );
      const data = await res.json();
      const tracks: Track[] = data.tracks || [];
      if (tracks.length > 0) {
        handlePlayTrack(tracks[0], tracks, { openCinema });
        notify(
          `${settings.language === 'pt-BR' ? mix.titlePt : mix.titleEn} · Sub-Bass +${
            preset.subBassDb
          } dB`
        );
      } else {
        notify('Erro ao carregar mix.');
      }
    } catch {
      notify('Erro ao carregar mix.');
    }
  };

  const handleOpenAlbumById = async (albumId: string) => {
    setDetailBackView(view === 'album' || view === 'artist' ? 'explore' : view);
    setView('album');
    setAlbumLoading(true);
    try {
      const res = await apiFetch(`/api/catalog/album/${encodeURIComponent(albumId)}`);
      const data = await res.json();
      setAlbumDetail(data.id ? data : null);
    } catch {
      setAlbumDetail(null);
    } finally {
      setAlbumLoading(false);
    }
  };

  const handleOpenArtist = async (
    artistId?: string,
    source: 'audius' | 'itunes' = 'audius',
    previewArtwork?: string
  ) => {
    if (!artistId) return;
    setSelectedArtistArtwork(previewArtwork);
    setDetailBackView(view === 'album' || view === 'artist' ? 'explore' : view);
    setView('artist');
    setArtistLoading(true);
    try {
      const res = await apiFetch(
        `/api/catalog/artist/${encodeURIComponent(artistId)}?source=${source}`
      );
      const data = await res.json();
      if (data.id) {
        setArtistDetail(data);
        if (data.artwork) {
          setSelectedArtistArtwork(data.artwork);
          cacheArtistArtworks([{ id: data.id, name: data.name, artwork: data.artwork }]);
        }
      } else {
        setArtistDetail(null);
      }
    } catch {
      setArtistDetail(null);
    } finally {
      setArtistLoading(false);
    }
  };

  const handleOpenArtistFromTrack = async (track: Track) => {
    const fallbackArt = track.artistArtwork || lookupArtistArtwork(track.artistId, track.artist);
    if (track.artistId) {
      await handleOpenArtist(
        track.artistId,
        track.artistSource || (track.source === 'itunes' ? 'itunes' : 'audius'),
        fallbackArt
      );
      return;
    }

    setSelectedArtistArtwork(fallbackArt);
    setDetailBackView(view === 'album' || view === 'artist' ? 'explore' : view);
    setView('artist');
    setArtistLoading(true);
    try {
      const resolveRes = await apiFetch(
        `/api/catalog/resolve-artist?name=${encodeURIComponent(track.artist)}&title=${encodeURIComponent(
          track.title
        )}`
      );
      const resolved = await resolveRes.json();
      if (resolved?.artistId) {
        const res = await apiFetch(
          `/api/catalog/artist/${encodeURIComponent(resolved.artistId)}?source=${
            resolved.source || 'itunes'
          }`
        );
        const data = await res.json();
        if (data?.id) {
          setArtistDetail(data);
          if (data.artwork) {
            setSelectedArtistArtwork(data.artwork);
            cacheArtistArtworks([{ id: data.id, name: data.name, artwork: data.artwork }]);
          }
          return;
        }
      }
      setArtistDetail({
        id: `local_artist_${track.artist}`,
        name: track.artist,
        artwork: fallbackArt,
        genre: track.genre,
        source: 'itunes',
        tracks: [track],
        albums: [],
      });
    } catch {
      setArtistDetail(null);
    } finally {
      setArtistLoading(false);
    }
  };

  const handleOpenAlbumFromTrack = async (track: Track) => {
    if (track.albumId) {
      await handleOpenAlbumById(track.albumId);
      return;
    }

    setDetailBackView(view === 'album' || view === 'artist' ? 'explore' : view);
    setView('album');
    setAlbumLoading(true);
    try {
      const resolveRes = await apiFetch(
        `/api/catalog/resolve-album?title=${encodeURIComponent(
          track.title
        )}&artist=${encodeURIComponent(track.artist)}&album=${encodeURIComponent(track.album || '')}`
      );
      const resolved = await resolveRes.json();
      if (resolved?.albumId) {
        const res = await apiFetch(`/api/catalog/album/${encodeURIComponent(resolved.albumId)}`);
        const data = await res.json();
        if (data?.id) {
          setAlbumDetail(data);
          return;
        }
      }
      // Graceful single/track fallback when no external album ID exists (e.g. local file or indie upload)
      setAlbumDetail({
        id: track.id,
        title: track.album || track.title,
        artist: track.artist,
        artistId: track.artistId,
        artwork: track.artwork,
        releaseDate: track.releaseDate,
        trackCount: 1,
        genre: track.genre,
        source: 'itunes',
        tracks: [track],
      });
    } catch {
      setAlbumDetail(null);
    } finally {
      setAlbumLoading(false);
    }
  };

  // Library Operations
  const toggleFavorite = (track: Track) => {
    setFavorites((prev) => {
      const exists = prev.some((f) => f.id === track.id);
      if (exists) return prev.filter((f) => f.id !== track.id);
      return [track, ...prev];
    });
  };

  const playNext = (track: Track) => {
    if (currentTrack) {
      userPinnedNextForTrackRef.current = currentTrack.id;
    }
    setQueue((prev) => {
      if (prev.length === 0) {
        setQueueIndex(0);
        void startTrackPlayback(track);
        return [track];
      }
      const next = [...prev];
      next.splice(queueIndex + 1, 0, track);
      return next;
    });
    notify(`${t.player.playNext}: ${track.title}`);
  };

  const addToQueue = (track: Track) => {
    setQueue((prev) => {
      if (prev.length === 0) {
        setQueueIndex(0);
        void startTrackPlayback(track);
        return [track];
      }
      return [...prev, track];
    });
    notify(`${t.player.addQueue}: ${track.title}`);
  };

  const createPlaylist = (name: string, initialTracks: Track[] = []) => {
    const newPl: Playlist = {
      id: `pl_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      name,
      tracks: initialTracks,
      createdAt: Date.now(),
      updatedAt: Date.now(),
    };
    setPlaylists((prev) => [newPl, ...prev]);
    notify(`Playlist "${name}" criada.`);
    return newPl;
  };

  const addTracksToPlaylist = (playlistId: string, tracksToAdd: Track[]) => {
    setPlaylists((prev) =>
      prev.map((pl) => {
        if (pl.id !== playlistId) return pl;
        const existing = new Set(pl.tracks.map((x) => x.id));
        const filtered = tracksToAdd.filter((x) => !existing.has(x.id));
        return {
          ...pl,
          tracks: [...pl.tracks, ...filtered],
          updatedAt: Date.now(),
        };
      })
    );
    notify('Adicionado à playlist.');
  };

  const resolveAiCatalogTracks = useCallback(
    (aiTracks: BitBassTrack[]): Track[] => {
      const knownById = new Map<string, Track>();
      for (const item of [...favorites, ...history, ...trending, ...electronic, ...hiphop, ...lofi]) {
        knownById.set(item.id, item);
      }
      return aiTracks
        .map((tr): Track | null => {
          if (tr.catalogTrack && tr.catalogTrack.id) return tr.catalogTrack;
          const existing = knownById.get(tr.id);
          if (existing) return existing;
          return {
            id: tr.id,
            title: tr.title,
            artist: tr.artist,
            duration: 0,
            artwork: tr.coverUrl,
            source: 'itunes',
            isFullTrack: true,
            needsFullResolve: true,
          };
        })
        .filter((tr): tr is Track => Boolean(tr));
    },
    [electronic, favorites, hiphop, history, lofi, trending]
  );

  const handleSendBitBassMessage = useCallback(
    async (
      message: string,
      chatHistory: { role: 'user' | 'assistant'; content: string }[]
    ): Promise<BitBassAIReply> => {
      const response = await apiFetch('/api/bitbass-ai', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          message,
          history: chatHistory,
          favorites: favorites.slice(0, 8).map((f) => `${f.title} - ${f.artist}`),
          recentHistory: history.slice(0, 8).map((h) => `${h.title} - ${h.artist}`),
          userName: authSession && !authSession.isGuest ? authSession.displayName : undefined,
        }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        throw new Error(data?.error || 'Falha ao consultar bitBasS AI');
      }
      return data as BitBassAIReply;
    },
    [authSession, favorites, history]
  );

  const handlePlayAiPlaylist = useCallback(
    (aiTracks: BitBassTrack[], playlistName: string, startIndex = 0) => {
      const playable = resolveAiCatalogTracks(aiTracks);
      if (playable.length === 0) {
        notify('Nenhuma faixa disponível no catálogo para esta seleção.');
        return;
      }
      const target = playable[Math.min(Math.max(0, startIndex), playable.length - 1)];
      handlePlayTrack(target, playable, { isPlaylist: true });
      notify(`bitBasS AI: ${playlistName}`);
    },
    [handlePlayTrack, notify, resolveAiCatalogTracks]
  );

  const handleSaveAiPlaylist = useCallback(
    (playlist: { id?: string; name: string; tracks: BitBassTrack[] }) => {
      const playable = resolveAiCatalogTracks(playlist.tracks);
      if (playable.length === 0) return;
      createPlaylist(playlist.name, playable);
    },
    [resolveAiCatalogTracks]
  );

  // Local Audio Import (IndexedDB)
  const handleImportLocalFiles = async (fileList: FileList) => {
    const files = Array.from(fileList).filter((f) => f.type.startsWith('audio/') || /\.(mp3|wav|flac|ogg|m4a|aac)$/i.test(f.name));
    if (files.length === 0) return;

    const added: Track[] = [];
    for (const file of files) {
      const fileId = `loc_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
      await saveLocalAudioBlob(fileId, file);
      const cleanName = file.name.replace(/\.[^.]+$/, '');
      const parts = cleanName.split(' - ');
      const artist = parts.length > 1 ? parts[0].trim() : 'Arquivo Local';
      const title = parts.length > 1 ? parts.slice(1).join(' - ').trim() : cleanName;

      added.push({
        id: fileId,
        localFileId: fileId,
        title,
        artist,
        genre: 'Local Hi-Res',
        duration: 0,
        source: 'local',
        isFullTrack: true,
      });
    }

    setLocalTracks((prev) => [...added, ...prev]);
    setView('library');
    setLibraryTab('local');
    notify(`${added.length} faixa(s) importada(s).`);
  };

  const handleDeleteLocalTrack = async (track: Track) => {
    if (track.localFileId) {
      await deleteLocalAudioBlob(track.localFileId);
    }
    setLocalTracks((prev) => prev.filter((item) => item.id !== track.id));
  };

  // Backup Export / Import
  const handleExportBackup = () => {
    const payload: LibraryBackup = {
      version: 1,
      exportedAt: new Date().toISOString(),
      app: 'bitBasS',
      favorites,
      playlists,
      history,
      dsp,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `bitbass-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleApplyBackup = (backup: LibraryBackup, mode: 'merge' | 'replace') => {
    if (mode === 'replace') {
      setFavorites(backup.favorites || []);
      setPlaylists(backup.playlists || []);
      setHistory(backup.history || []);
      if (backup.dsp) setDsp(backup.dsp);
    } else {
      setFavorites((prev) => {
        const seen = new Set(prev.map((x) => x.id));
        return [...prev, ...(backup.favorites || []).filter((x) => !seen.has(x.id))];
      });
      setPlaylists((prev) => {
        const seen = new Set(prev.map((x) => x.id));
        return [...prev, ...(backup.playlists || []).filter((x) => !seen.has(x.id))];
      });
      setHistory((prev) => {
        const seen = new Set(prev.map((x) => x.id));
        return [...prev, ...(backup.history || []).filter((x) => !seen.has(x.id))].slice(0, 60);
      });
    }
    notify('Backup restaurado com sucesso.');
  };

  const navItems = [
    { id: 'home' as const, label: t.nav.home, Icon: Home },
    { id: 'explore' as const, label: t.nav.explore, Icon: Compass },
    { id: 'batch' as const, label: t.nav.batchSearch, Icon: ListChecks },
    { id: 'dsp' as const, label: t.nav.studioDsp, Icon: Sliders },
    { id: 'library' as const, label: t.nav.library, Icon: Library },
  ];

  const compact = settings.compactSidebar;

  const playingArtistArtwork = currentTrack
    ? currentTrack.artistArtwork ||
      lookupArtistArtwork(currentTrack.artistId, currentTrack.artist) ||
      (artistDetail &&
      (currentTrack.artistId === artistDetail.id ||
        currentTrack.artist.trim().toLowerCase() === artistDetail.name.trim().toLowerCase())
        ? artistDetail.artwork
        : undefined)
    : undefined;

  const appBackdropArtwork =
    view === 'album'
      ? albumDetail?.artwork || playingArtistArtwork || currentTrack?.artwork
      : view === 'artist'
        ? artistDetail?.artwork || selectedArtistArtwork || playingArtistArtwork || currentTrack?.artwork
        : playingArtistArtwork || currentTrack?.artwork || selectedArtistArtwork;

  const appSecondaryBackdrop =
    view === 'album'
      ? currentTrack?.artwork
      : view === 'artist'
        ? currentTrack?.artwork
        : currentTrack?.artwork && currentTrack.artwork !== appBackdropArtwork
          ? currentTrack.artwork
          : selectedArtistArtwork && selectedArtistArtwork !== appBackdropArtwork
            ? selectedArtistArtwork
            : undefined;

  return (
    <div className="relative h-[100dvh] w-full max-w-full overflow-hidden flex flex-col bg-[#F5F7FC] dark:bg-[#04060F] text-zinc-900 dark:text-zinc-100">
      <AmbientBackdrop
        artwork={appBackdropArtwork}
        secondaryArtwork={appSecondaryBackdrop}
        isPlaying={isPlaying}
      />

      <audio ref={audioRef} crossOrigin="anonymous" preload="auto" playsInline />
      <audio ref={keepAliveAudioRef} loop playsInline className="hidden" aria-hidden="true" />

      <input
        ref={localFilePickerRef}
        type="file"
        accept="audio/*"
        multiple
        className="hidden"
        onChange={(e) => {
          if (e.target.files && e.target.files.length > 0) {
            void handleImportLocalFiles(e.target.files);
          }
          e.target.value = '';
        }}
      />

      {/* Main Workspace Grid */}
      <div className="relative z-10 flex-1 flex min-h-0 overflow-hidden">
        {/* Desktop Sidebar */}
        <aside
          className={`hidden lg:flex flex-col shrink-0 border-r border-zinc-200/80 dark:border-white/10 bg-white/80 dark:bg-[#060917]/82 backdrop-blur-xl transition-all duration-200 ${
            compact ? 'w-[72px]' : 'w-60'
          }`}
        >
          {/* Brand */}
          <div className="h-16 px-4 flex items-center justify-between border-b border-zinc-200 dark:border-white/10">
            <button
              type="button"
              onClick={() => setView('home')}
              aria-label="bitBasS"
              className="flex items-center whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-[var(--accent)] rounded-md"
            >
              <BrandLogo compact={compact} size="md" />
            </button>

            {!compact && (
              <button
                type="button"
                onClick={() =>
                  setSettings((s) => ({ ...s, compactSidebar: !s.compactSidebar }))
                }
                title={t.nav.collapseSidebar}
                className="p-1.5 rounded-md text-zinc-500 hover:text-zinc-900 dark:hover:text-white"
              >
                <PanelLeftClose size={15} />
              </button>
            )}
          </div>

          {compact && (
            <div className="px-3 pt-3 flex justify-center">
              <button
                type="button"
                onClick={() =>
                  setSettings((s) => ({ ...s, compactSidebar: false }))
                }
                title={t.nav.expandSidebar}
                className="p-2 rounded-md text-zinc-500 hover:text-zinc-900 dark:hover:text-white"
              >
                <PanelLeftOpen size={16} />
              </button>
            </div>
          )}

          {/* Primary Navigation */}
          <nav className="p-3 space-y-1">
            {navItems.map(({ id, label, Icon }) => {
              const active = view === id;
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => {
                    setView(id);
                    if (id === 'explore' && exploreTracks.length === 0) {
                      void runSearch(activeQuery, exploreTab);
                    }
                  }}
                  title={compact ? label : undefined}
                  className={`w-full flex items-center gap-3 px-3 py-2 rounded-lg text-sm font-medium transition-colors whitespace-nowrap ${
                    compact ? 'justify-center px-0' : ''
                  } ${
                    active
                      ? 'bg-[var(--accent-soft)] text-[var(--accent)] font-semibold'
                      : 'text-zinc-600 dark:text-zinc-400 hover:bg-zinc-100 dark:hover:bg-zinc-800/60 hover:text-zinc-950 dark:hover:text-white'
                  }`}
                >
                  <Icon size={17} className="shrink-0" />
                  {!compact && <span className="truncate">{label}</span>}
                </button>
              );
            })}
          </nav>

          {/* Sidebar Playlists */}
          {!compact && (
            <div className="flex-1 min-h-0 flex flex-col px-3 pt-4 border-t border-zinc-200 dark:border-white/10">
              <div className="flex items-center justify-between px-2 mb-2">
                <span className="text-xs font-semibold text-zinc-500 dark:text-zinc-400">
                  {t.nav.playlists}
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setView('library');
                    setLibraryTab('playlists');
                  }}
                  title={t.nav.newPlaylist}
                  className="p-1 text-zinc-500 hover:text-zinc-900 dark:hover:text-white"
                >
                  <Plus size={14} />
                </button>
              </div>
              <div className="flex-1 overflow-y-auto space-y-0.5 pb-3">
                {playlists.map((pl) => (
                  <button
                    key={pl.id}
                    type="button"
                    onClick={() => {
                      setView('library');
                      setLibraryTab('playlists');
                      setSelectedPlaylistId(pl.id);
                    }}
                    className="w-full text-left px-2.5 py-1.5 rounded-md text-xs text-zinc-600 dark:text-zinc-400 hover:bg-zinc-100 dark:hover:bg-white/10 hover:text-zinc-950 dark:hover:text-white truncate"
                  >
                    {pl.name}
                  </button>
                ))}
                {playlists.length === 0 && (
                  <p className="px-2.5 py-1 text-[11px] text-zinc-500">
                    Nenhuma playlist ainda
                  </p>
                )}
              </div>
            </div>
          )}

          {/* Account & Settings Footer */}
          <div className="p-3 border-t border-zinc-200 dark:border-white/10 mt-auto space-y-1">
            <button
              type="button"
              onClick={() => setShowLoginScreen(true)}
              title={compact ? (settings.language === 'pt-BR' ? 'Conta bitBasS' : 'bitBasS Account') : undefined}
              className={`w-full flex items-center gap-3 px-3 py-2 rounded-lg text-sm font-medium transition-colors whitespace-nowrap text-zinc-600 dark:text-zinc-400 hover:bg-zinc-100 dark:hover:bg-white/10 hover:text-zinc-950 dark:hover:text-white ${
                compact ? 'justify-center px-0' : ''
              }`}
            >
              <LogIn size={17} className="shrink-0 text-[var(--accent)]" />
              {!compact && (
                <span className="truncate">
                  {authSession && !authSession.isGuest
                    ? authSession.displayName
                    : settings.language === 'pt-BR'
                      ? 'Entrar / Conta'
                      : 'Sign In'}
                </span>
              )}
            </button>
            <button
              type="button"
              onClick={() => setView('settings')}
              title={compact ? t.nav.settings : undefined}
              className={`w-full flex items-center gap-3 px-3 py-2 rounded-lg text-sm font-medium transition-colors whitespace-nowrap ${
                compact ? 'justify-center px-0' : ''
              } ${
                view === 'settings'
                  ? 'bg-[var(--accent-soft)] text-[var(--accent)] font-semibold'
                  : 'text-zinc-600 dark:text-zinc-400 hover:bg-zinc-100 dark:hover:bg-white/10 hover:text-zinc-950 dark:hover:text-white'
              }`}
            >
              <Settings size={17} className="shrink-0" />
              {!compact && <span>{t.nav.settings}</span>}
            </button>
          </div>
        </aside>

        {/* Center Main Column */}
        <div className="relative flex-1 min-w-0 flex flex-col overflow-hidden">
          {/* Top Bar (semi-translucent gradient fade, fixed at top of all pages) */}
          <header className="min-h-14 sm:min-h-16 shrink-0 px-3 sm:px-6 pt-[env(safe-area-inset-top)] bg-gradient-to-b from-white/85 via-white/45 to-transparent dark:from-[#04060F]/88 dark:via-[#04060F]/48 dark:to-transparent backdrop-blur-md flex items-center justify-between gap-2 sm:gap-4 z-20">
            {/* Left: Menu & Lupa (no containers) */}
            <div className="flex items-center gap-2.5 sm:gap-3.5 min-w-0">
              <button
                type="button"
                onClick={() => setMobileMenuOpen(true)}
                aria-label="Abrir menu"
                className="lg:hidden p-1 text-zinc-700 dark:text-zinc-200 hover:text-[var(--accent)] transition-colors shrink-0"
              >
                <Menu size={22} />
              </button>

              {/* Enlarged Magnifying Glass Search Trigger (containerless, opens search popup) */}
              <button
                type="button"
                onClick={openSearchModal}
                title={`${t.nav.explore} (⌘K)`}
                aria-label={t.nav.explore}
                className={`p-1 transition-all hover:scale-105 shrink-0 ${
                  searchModalOpen || (view === 'explore' && activeQuery)
                    ? 'text-[var(--accent)]'
                    : 'text-zinc-700 dark:text-zinc-200 hover:text-[var(--accent)]'
                }`}
              >
                {exploreLoading && searchInput.trim().length >= 2 ? (
                  <Loader2 size={22} className="animate-spin sm:w-6 sm:h-6" />
                ) : (
                  <Search size={22} className="sm:w-6 sm:h-6" />
                )}
              </button>
            </div>

            {/* Right: Home, Brilho (Theme) & Official bitBasS Logo (containerless) */}
            <div className="flex items-center gap-2.5 sm:gap-4 shrink-0">
              {view !== 'home' && (
                <button
                  type="button"
                  onClick={() => localFilePickerRef.current?.click()}
                  title={t.header.importLocal}
                  aria-label={t.header.importLocal}
                  className="hidden md:inline-flex items-center gap-1.5 text-xs font-medium text-zinc-600 dark:text-zinc-300 hover:text-[var(--accent)] transition-colors whitespace-nowrap shrink-0"
                >
                  <Upload size={15} />
                  {t.header.importLocal}
                </button>
              )}

              <button
                type="button"
                onClick={() => setView('home')}
                title={t.nav.home}
                aria-label={t.nav.home}
                className={`p-1 transition-all hover:scale-105 shrink-0 ${
                  view === 'home'
                    ? 'text-[var(--accent)]'
                    : 'text-zinc-700 dark:text-zinc-200 hover:text-[var(--accent)]'
                }`}
              >
                <Home size={20} />
              </button>

              <button
                type="button"
                onClick={() =>
                  setSettings((s) => ({
                    ...s,
                    theme: s.theme === 'dark' ? 'light' : 'dark',
                  }))
                }
                aria-label="Alternar tema"
                className="p-1 text-zinc-700 dark:text-zinc-200 hover:text-[var(--accent)] transition-all hover:scale-105 shrink-0"
              >
                {settings.theme === 'dark' ? <Sun size={20} /> : <Moon size={20} />}
              </button>

              <button
                type="button"
                onClick={() => setView('home')}
                aria-label="bitBasS"
                className="inline-flex items-center py-1 opacity-95 hover:opacity-100 transition-opacity shrink-0"
              >
                <BrandLogo size="md" />
              </button>
            </div>
          </header>

          {/* Main Scrollable Viewport (Edge-to-Edge Fluid Frame) */}
          <main className="flex-1 min-h-0 overflow-y-auto overflow-x-hidden px-3 sm:px-6 lg:px-8 pt-3 sm:pt-5">
            <div key={view} className="w-full pb-24 sm:pb-28 bitbass-view-enter">
              {view === 'home' && (
                <HomeView
                  trending={trending}
                  electronic={electronic}
                  hiphop={hiphop}
                  lofi={lofi}
                  history={history}
                  favorites={favorites}
                  playlistsCount={playlists.length}
                  loading={homeLoading}
                  currentTrack={currentTrack}
                  isPlaying={isPlaying}
                  favoriteIds={favoriteIds}
                  showAlbumColumn={settings.showAlbumColumn}
                  lang={settings.language}
                  onPlayTrack={handlePlayTrack}
                  onPlayMix={(mix) => void handlePlayMix(mix, true)}
                  onOpenGenre={handleOpenGenre}
                  onOpenFavorites={() => {
                    setLibraryTab('favorites');
                    setView('library');
                  }}
                  onOpenPlaylists={() => {
                    setLibraryTab('playlists');
                    setSelectedPlaylistId(null);
                    setView('library');
                  }}
                  onOpenDsp={() => setView('dsp')}
                  onToggleFavorite={toggleFavorite}
                  onPlayNext={playNext}
                  onAddToQueue={addToQueue}
                  onOpenAddPlaylist={(tr) => setPlaylistPickerTracks([tr])}
                  onOpenArtist={(tr) =>
                    void handleOpenArtist(
                      tr.artistId,
                      tr.artistSource || 'audius',
                      tr.artistArtwork || lookupArtistArtwork(tr.artistId, tr.artist)
                    )
                  }
                  onOpenAlbum={(tr) => tr.albumId && void handleOpenAlbumById(tr.albumId)}
                  onSendBitBassMessage={handleSendBitBassMessage}
                  onPlayAiPlaylist={handlePlayAiPlaylist}
                  onSaveAiPlaylist={handleSaveAiPlaylist}
                />
              )}

              {view === 'explore' && (
                <ExploreView
                  query={activeQuery}
                  activeTab={exploreTab}
                  activeGenre={exploreGenre}
                  loading={exploreLoading}
                  tracks={exploreTracks}
                  albums={exploreAlbums}
                  artists={exploreArtists}
                  videos={exploreVideos}
                  relatedAlbums={relatedAlbums}
                  relatedArtists={relatedArtists}
                  currentTrack={currentTrack}
                  isPlaying={isPlaying}
                  favoriteIds={favoriteIds}
                  showAlbumColumn={settings.showAlbumColumn}
                  lang={settings.language}
                  onChangeTab={(tab) => {
                    setExploreTab(tab);
                    void runSearch(activeQuery, tab);
                  }}
                  onSelectGenre={(g) => void handleOpenGenre(g)}
                  onPlayTrack={handlePlayTrack}
                  onOpenAlbumById={(id) => void handleOpenAlbumById(id)}
                  onOpenArtistBySummary={(ar) =>
                    void handleOpenArtist(ar.id, ar.source, ar.artwork)
                  }
                  onResolveYoutubeUrl={handleResolveYoutubeUrl}
                  onToggleFavorite={toggleFavorite}
                  onPlayNext={playNext}
                  onAddToQueue={addToQueue}
                  onOpenAddPlaylist={(tr) => setPlaylistPickerTracks([tr])}
                  onOpenArtist={(tr) =>
                    void handleOpenArtist(
                      tr.artistId,
                      tr.artistSource || 'audius',
                      tr.artistArtwork || lookupArtistArtwork(tr.artistId, tr.artist)
                    )
                  }
                  onOpenAlbum={(tr) => tr.albumId && void handleOpenAlbumById(tr.albumId)}
                />
              )}

              {view === 'batch' && (
                <BatchSearchView
                  lang={settings.language}
                  onPlayTracks={(tracks) => handlePlayTrack(tracks[0], tracks)}
                  onSavePlaylist={(name, tracks) => createPlaylist(name, tracks)}
                />
              )}

              {view === 'dsp' && (
                <StudioDSPView
                  dsp={dsp}
                  onChangeDsp={setDsp}
                  isPlaying={isPlaying}
                  isYoutubeMode={
                    Boolean(resolvedYoutubeId) &&
                    currentTrack?.source !== 'audius' &&
                    currentTrack?.source !== 'local'
                  }
                  currentTime={currentTime}
                  trackGenre={currentTrack?.genre}
                  trackBpm={currentTrack?.bpm}
                  lang={settings.language}
                />
              )}

              {view === 'library' && (
                <LibraryView
                  activeTab={libraryTab}
                  selectedPlaylistId={selectedPlaylistId}
                  favorites={favorites}
                  history={history}
                  playlists={playlists}
                  localTracks={localTracks}
                  currentTrack={currentTrack}
                  isPlaying={isPlaying}
                  favoriteIds={favoriteIds}
                  showAlbumColumn={settings.showAlbumColumn}
                  lang={settings.language}
                  onChangeTab={setLibraryTab}
                  onSelectPlaylist={setSelectedPlaylistId}
                  onPlayTrack={handlePlayTrack}
                  onToggleFavorite={toggleFavorite}
                  onPlayNext={playNext}
                  onAddToQueue={addToQueue}
                  onOpenAddPlaylist={(tr) => setPlaylistPickerTracks([tr])}
                  onCreatePlaylist={(name) => {
                    const created = createPlaylist(name);
                    setSelectedPlaylistId(created.id);
                  }}
                  onDeletePlaylist={(id) => {
                    setPlaylists((prev) => prev.filter((p) => p.id !== id));
                    if (selectedPlaylistId === id) setSelectedPlaylistId(null);
                  }}
                  onRenamePlaylist={(id, name) =>
                    setPlaylists((prev) =>
                      prev.map((p) => (p.id === id ? { ...p, name, updatedAt: Date.now() } : p))
                    )
                  }
                  onRemoveFromPlaylist={(plId, trackId) =>
                    setPlaylists((prev) =>
                      prev.map((p) =>
                        p.id === plId
                          ? { ...p, tracks: p.tracks.filter((x) => x.id !== trackId) }
                          : p
                      )
                    )
                  }
                  onBatchAddToPlaylist={(tracks) => setPlaylistPickerTracks(tracks)}
                  onBatchFavorite={(tracks) => {
                    tracks.forEach((tr) => {
                      if (!favoriteIds.has(tr.id)) toggleFavorite(tr);
                    });
                    notify(`${tracks.length} faixas favoritadas.`);
                  }}
                  onImportLocalFiles={handleImportLocalFiles}
                  onDeleteLocalTrack={handleDeleteLocalTrack}
                  onExportBackup={handleExportBackup}
                  onApplyBackup={handleApplyBackup}
                  onOpenArtist={(tr) =>
                    void handleOpenArtist(
                      tr.artistId,
                      tr.artistSource || 'audius',
                      tr.artistArtwork || lookupArtistArtwork(tr.artistId, tr.artist)
                    )
                  }
                  onOpenAlbum={(tr) => tr.albumId && void handleOpenAlbumById(tr.albumId)}
                />
              )}

              {view === 'album' && (
                <AlbumDetailView
                  album={albumDetail}
                  loading={albumLoading}
                  currentTrack={currentTrack}
                  isPlaying={isPlaying}
                  favoriteIds={favoriteIds}
                  lang={settings.language}
                  onBack={() => setView(detailBackView)}
                  onPlayTrack={handlePlayTrack}
                  onShuffleAlbum={(tracks) => {
                    const shuffled = [...tracks].sort(() => Math.random() - 0.5);
                    setShuffle(true);
                    handlePlayTrack(shuffled[0], shuffled);
                  }}
                  onSaveAsPlaylist={(name, tracks) => createPlaylist(name, tracks)}
                  onToggleFavorite={toggleFavorite}
                  onPlayNext={playNext}
                  onAddToQueue={addToQueue}
                  onOpenAddPlaylist={(tr) => setPlaylistPickerTracks([tr])}
                  onOpenArtist={(tr) =>
                    void handleOpenArtist(
                      tr.artistId,
                      tr.artistSource || 'itunes',
                      tr.artistArtwork || lookupArtistArtwork(tr.artistId, tr.artist)
                    )
                  }
                />
              )}

              {view === 'artist' && (
                <ArtistDetailView
                  artist={artistDetail}
                  loading={artistLoading}
                  currentTrack={currentTrack}
                  isPlaying={isPlaying}
                  favoriteIds={favoriteIds}
                  isArtistFavorite={
                    artistDetail
                      ? favoriteArtistIds.includes(`${artistDetail.source}_${artistDetail.id}`)
                      : false
                  }
                  lang={settings.language}
                  onBack={() => setView(detailBackView)}
                  onPlayTrack={handlePlayTrack}
                  onOpenAlbumById={(id) => void handleOpenAlbumById(id)}
                  onToggleFavorite={toggleFavorite}
                  onToggleArtistFavorite={(ar) => {
                    const key = `${ar.source}_${ar.id}`;
                    setFavoriteArtistIds((prev) => {
                      const exists = prev.includes(key);
                      const next = exists ? prev.filter((x) => x !== key) : [key, ...prev];
                      try {
                        localStorage.setItem(STORAGE_KEYS.favoriteArtists, JSON.stringify(next));
                      } catch {
                        // ignore
                      }
                      notify(
                        exists
                          ? settings.language === 'pt-BR'
                            ? `${ar.name} removido dos favoritos`
                            : `${ar.name} removed from favorites`
                          : settings.language === 'pt-BR'
                            ? `${ar.name} adicionado aos favoritos`
                            : `${ar.name} added to favorites`
                      );
                      return next;
                    });
                  }}
                  onPlayNext={playNext}
                  onAddToQueue={addToQueue}
                  onOpenAddPlaylist={(tr) => setPlaylistPickerTracks([tr])}
                />
              )}

              {view === 'settings' && (
                <SettingsView
                  settings={settings}
                  authSession={authSession}
                  onChange={setSettings}
                  onOpenLogin={() => setShowLoginScreen(true)}
                  onSignOut={() => setAuthSession(null)}
                />
              )}
            </div>
          </main>

          {/* Minimized Transport Player Bar (floats over bottom fade shadow) */}
          <PlayerBar
            currentTrack={currentTrack}
            isPlaying={isPlaying}
            isFavorite={currentTrack ? favoriteIds.has(currentTrack.id) : false}
            currentTime={currentTime}
            duration={duration || currentTrack?.duration || 0}
            lang={settings.language}
            onTogglePlay={handleTogglePlay}
            onToggleFavorite={toggleFavorite}
            onOpenCinema={() => currentTrack && setCinemaOpen(true)}
          />
        </div>

        {/* Right Now Playing & Queue Panel */}
        {settings.showNowPlayingPanel && (
          <RightNowPlayingPanel
            currentTrack={currentTrack}
            queue={queue}
            queueIndex={queueIndex}
            mode={playbackMode}
            youtubeId={resolvedYoutubeId}
            loadingVideo={loadingVideo}
            isPlaying={isPlaying}
            currentTime={currentTime}
            subBassDb={dsp.enabled ? dsp.subBassDb : 0}
            autoplayRadio={settings.autoplayRadio}
            lang={settings.language}
            onSelectQueueIndex={(idx) => {
              setQueueIndex(idx);
              void startTrackPlayback(queue[idx]);
            }}
            onRemoveQueueIndex={(idx) => {
              setQueue((prev) => prev.filter((_, i) => i !== idx));
              if (idx < queueIndex) setQueueIndex((q) => Math.max(0, q - 1));
            }}
            onClearQueue={() => {
              setQueue([]);
              setQueueIndex(-1);
              if (audioRef.current) audioRef.current.pause();
              setIsPlaying(false);
            }}
            onToggleAutoplay={() =>
              setSettings((s) => ({ ...s, autoplayRadio: !s.autoplayRadio }))
            }
            onSwitchMode={(m) => void handleSwitchMode(m)}
            onOpenCinema={() => currentTrack && setCinemaOpen(true)}
            onOpenDsp={() => setView('dsp')}
            onUpdateSubBass={(db) =>
              setDsp((prev) => ({
                ...prev,
                enabled: true,
                preset: 'custom',
                subBassDb: db,
              }))
            }
            panelTab={rightPanelTab}
            onChangePanelTab={setRightPanelTab}
          />
        )}
      </div>

      {/* Mobile Drawer Navigation */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            onClick={() => setMobileMenuOpen(false)}
            className="fixed inset-0 bg-black/60 bitbass-backdrop-enter"
          />
          <div className="relative w-64 max-w-[80vw] bg-white dark:bg-[#060917] h-full p-4 flex flex-col justify-between z-10 border-r border-zinc-200 dark:border-white/10 bitbass-drawer-enter">
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <BrandLogo size="md" />
                <button
                  type="button"
                  onClick={() => setMobileMenuOpen(false)}
                  className="p-1.5 text-zinc-500"
                >
                  <X size={18} />
                </button>
              </div>
              <nav className="space-y-1">
                {navItems.map(({ id, label, Icon }) => (
                  <button
                    key={id}
                    type="button"
                    onClick={() => {
                      setView(id);
                      setMobileMenuOpen(false);
                    }}
                    className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium ${
                      view === id
                        ? 'bg-[var(--accent-soft)] text-[var(--accent)] font-semibold'
                        : 'text-zinc-700 dark:text-zinc-300'
                    }`}
                  >
                    <Icon size={17} />
                    <span>{label}</span>
                  </button>
                ))}
                <button
                  type="button"
                  onClick={() => {
                    setView('settings');
                    setMobileMenuOpen(false);
                  }}
                  className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium ${
                    view === 'settings'
                      ? 'bg-[var(--accent-soft)] text-[var(--accent)] font-semibold'
                      : 'text-zinc-700 dark:text-zinc-300'
                  }`}
                >
                  <Settings size={17} />
                  <span>{t.nav.settings}</span>
                </button>
              </nav>
            </div>
            <button
              type="button"
              onClick={() => {
                setMobileMenuOpen(false);
                setShowLoginScreen(true);
              }}
              className="w-full flex items-center gap-3 px-3 py-2.5 rounded-lg border border-zinc-200 dark:border-white/12 text-xs font-semibold text-zinc-800 dark:text-zinc-200 hover:border-[var(--accent)]"
            >
              <LogIn size={16} className="text-[var(--accent)]" />
              <span className="truncate">
                {authSession && !authSession.isGuest
                  ? authSession.displayName
                  : settings.language === 'pt-BR'
                    ? 'Entrar / Conta bitBasS'
                    : 'Sign In / bitBasS'}
              </span>
            </button>
          </div>
        </div>
      )}

      {/* Stylized Full-Screen Now Playing & Cinema Stage */}
      {cinemaOpen && currentTrack && (
        <CinemaOverlay
          track={currentTrack}
          artistArtwork={playingArtistArtwork}
          queue={queue}
          queueIndex={queueIndex}
          mode={playbackMode}
          youtubeId={resolvedYoutubeId}
          isPlaying={isPlaying}
          currentTime={currentTime}
          duration={duration || currentTrack.duration}
          volume={volume}
          muted={muted}
          shuffle={shuffle}
          repeat={repeat}
          isFavorite={favoriteIds.has(currentTrack.id)}
          subBassDb={dsp.enabled ? dsp.subBassDb : 0}
          dspEnabled={dsp.enabled}
          lang={settings.language}
          onClose={() => setCinemaOpen(false)}
          onGoHome={() => {
            setCinemaOpen(false);
            setView('home');
          }}
          onOpenSearch={openSearchModal}
          onTogglePlay={handleTogglePlay}
          onPrev={handlePrev}
          onNext={() => void handleNext()}
          onSeek={handleSeekTo}
          onVolumeChange={(v) => {
            setVolume(v);
            if (v > 0 && muted) setMuted(false);
          }}
          onToggleMute={() => setMuted((m) => !m)}
          onToggleShuffle={() => setShuffle((s) => !s)}
          onCycleRepeat={() =>
            setRepeat((r) => (r === 'off' ? 'queue' : r === 'queue' ? 'one' : 'off'))
          }
          onToggleFavorite={toggleFavorite}
          onSwitchMode={(m) => void handleSwitchMode(m)}
          onSelectQueueIndex={(idx) => {
            userPinnedNextForTrackRef.current = null;
            setQueueIndex(idx);
            void startTrackPlayback(queue[idx], playbackMode === 'video');
          }}
          onReorderQueue={handleReorderQueue}
          onCycleUpNext={handleCycleUpNext}
          onOpenDsp={() => setView('dsp')}
          onOpenArtist={(tr) => void handleOpenArtistFromTrack(tr)}
          onOpenAlbum={(tr) => void handleOpenAlbumFromTrack(tr)}
        />
      )}

      {/* Search Popup Modal */}
      {searchModalOpen && (
        <div
          className="fixed inset-0 z-[80] flex items-start justify-center pt-10 sm:pt-16 px-4 bg-black/72 backdrop-blur-md bitbass-backdrop-enter"
          onClick={() => {
            setSearchModalOpen(false);
            setShowSuggestions(false);
          }}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-3xl rounded-3xl p-[1px] bg-gradient-to-br from-purple-500/40 via-cyan-400/35 to-fuchsia-500/35 shadow-[0_32px_95px_rgba(0,0,0,0.68)] bitbass-modal-enter"
          >
            <div className="w-full rounded-[23px] bg-white/96 dark:bg-[#060A1B]/96 backdrop-blur-2xl overflow-hidden">
              <form
                onSubmit={handleSearchSubmit}
                className="relative flex items-center border-b border-zinc-200/80 dark:border-white/10 bg-zinc-50/60 dark:bg-white/[0.02]"
              >
                {exploreLoading && searchInput.trim().length >= 2 ? (
                  <Loader2
                    size={21}
                    className="absolute left-5 text-[var(--accent)] animate-spin pointer-events-none"
                  />
                ) : (
                  <Search
                    size={21}
                    className="absolute left-5 text-[var(--accent)] pointer-events-none"
                  />
                )}
                <input
                  ref={searchInputRef}
                  type="text"
                  inputMode="search"
                  enterKeyHint="search"
                  autoComplete="off"
                  autoCorrect="off"
                  autoFocus
                  value={searchInput}
                  onFocus={() => setShowSuggestions(true)}
                  onChange={(e) => {
                    setSearchInput(e.target.value);
                    setShowSuggestions(true);
                  }}
                  placeholder={t.header.searchPlaceholder}
                  className="w-full pl-14 pr-36 py-4 sm:py-5 text-base sm:text-lg font-medium tracking-tight bg-transparent text-zinc-950 dark:text-white placeholder:text-zinc-400 dark:placeholder:text-zinc-500 focus:outline-none"
                />
                {searchInput && (
                  <button
                    type="button"
                    onClick={() => {
                      lastLiveQueryRef.current = '';
                      searchAbortRef.current?.abort();
                      setSearchInput('');
                      setActiveQuery('');
                      setSuggestions([]);
                      setRelatedAlbums([]);
                      setRelatedArtists([]);
                      if (view === 'explore') {
                        void runSearch('', 'tracks');
                      }
                      searchInputRef.current?.focus();
                    }}
                    aria-label={t.header.clearSearch}
                    title={t.header.clearSearch}
                    className="absolute right-[72px] p-2 rounded-lg text-zinc-400 hover:text-zinc-900 dark:hover:text-white hover:bg-black/5 dark:hover:bg-white/10 transition-colors"
                  >
                    <X size={17} />
                  </button>
                )}
                {searchInput.trim() ? (
                  <button
                    type="submit"
                    aria-label={t.header.searchPlaceholder}
                    className="absolute right-4 px-3 py-1.5 rounded-lg bg-[var(--accent)] text-white text-xs font-semibold tracking-wide hover:opacity-90 transition-opacity"
                  >
                    {settings.language === 'pt-BR' ? 'Buscar' : 'Go'}
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => {
                      setSearchModalOpen(false);
                      setShowSuggestions(false);
                    }}
                    aria-label={t.detail.back}
                    className="absolute right-4 px-2.5 py-1 rounded-lg border border-zinc-300/80 dark:border-white/15 bg-white/70 dark:bg-white/[0.04] text-[11px] font-mono font-medium uppercase text-zinc-500 dark:text-zinc-300 hover:text-zinc-950 dark:hover:text-white transition-colors"
                  >
                    ESC
                  </button>
                )}
              </form>

              {(() => {
                const q = searchInput.trim();
                const words = q.split(/\s+/).filter(Boolean);
                const readyForPreview =
                  isYoutubeUrl(q) ||
                  words.length >= 2 ||
                  (/\s$/.test(searchInput) && words.length >= 1 && words[0].length >= 2) ||
                  (words.length === 1 && q.length >= 3);

                if (q.length === 0) {
                  return (
                    <div className="px-6 py-7 text-center space-y-1.5">
                      <div className="text-sm sm:text-base font-medium text-zinc-700 dark:text-zinc-200">
                        {settings.language === 'pt-BR'
                          ? 'Busque artistas, álbuns, músicas ou cole um link do YouTube'
                          : 'Search artists, albums, tracks, or paste a YouTube link'}
                      </div>
                      <div className="text-xs sm:text-sm text-zinc-500 dark:text-zinc-400">
                        {settings.language === 'pt-BR'
                          ? 'Digite pelo menos 3 letras para ver sugestões instantâneas'
                          : 'Type at least 3 characters for instant suggestions'}
                      </div>
                    </div>
                  );
                }

                if (q.length > 0 && !readyForPreview) {
                  return (
                    <div className="px-6 py-7 text-sm text-zinc-500 dark:text-zinc-400 text-center">
                      {settings.language === 'pt-BR'
                        ? 'Continue digitando a primeira palavra para ver artistas, álbuns e faixas...'
                        : 'Keep typing the first word to preview artists, albums, and tracks...'}
                    </div>
                  );
                }

                if (!showSuggestions) return null;

                if (suggestionsLoading && suggestions.length === 0 && readyForPreview) {
                  return (
                    <div className="p-5 space-y-3">
                      {Array.from({ length: 4 }).map((_, idx) => (
                        <div key={idx} className="flex items-center gap-4 animate-pulse">
                          <div className="w-13 h-13 rounded-xl bg-zinc-200 dark:bg-white/10 shrink-0" />
                          <div className="flex-1 space-y-2">
                            <div className="h-3.5 w-48 rounded bg-zinc-200 dark:bg-white/10" />
                            <div className="h-3 w-32 rounded bg-zinc-200 dark:bg-white/10" />
                          </div>
                        </div>
                      ))}
                    </div>
                  );
                }

                if (suggestions.length === 0) return null;

                return (
                  <div className="max-h-[62vh] overflow-y-auto divide-y divide-zinc-200/60 dark:divide-white/[0.06]">
                    {suggestions.map((s, i) => {
                      const isArtist = s.kind === 'artist';
                      const isAlbum = s.kind === 'album';
                      const isTrack = s.kind === 'track';
                      const isYoutube = s.type === 'youtube' || s.kind === 'youtube';
                      const badgeLabel = isArtist
                        ? settings.language === 'pt-BR'
                          ? 'Artista'
                          : 'Artist'
                        : isAlbum
                          ? settings.language === 'pt-BR'
                            ? 'Álbum'
                            : 'Album'
                          : isTrack
                            ? settings.language === 'pt-BR'
                              ? 'Faixa'
                              : 'Track'
                            : 'YouTube';

                      return (
                        <button
                          key={`${s.kind || 's'}_${s.text}_${i}`}
                          type="button"
                          onClick={async () => {
                            setShowSuggestions(false);
                            setSearchModalOpen(false);
                            if (isYoutube) {
                              await handleResolveYoutubeUrl(s.text);
                              setSearchInput('');
                              return;
                            }
                            if (isArtist && s.artistId) {
                              setCinemaOpen(false);
                              await handleOpenArtist(
                                s.artistId,
                                s.artistSource || 'itunes',
                                s.artwork
                              );
                              return;
                            }
                            if (isAlbum && s.albumId) {
                              setCinemaOpen(false);
                              await handleOpenAlbumById(s.albumId);
                              return;
                            }
                            if (isTrack && s.track) {
                              handlePlayTrack(s.track, [s.track, ...exploreTracks.filter((tr) => tr.id !== s.track?.id)]);
                              return;
                            }
                            const nextQ = s.sub ? `${s.text} ${s.sub}` : s.text;
                            lastLiveQueryRef.current = nextQ;
                            setSearchInput(nextQ);
                            setActiveQuery(nextQ);
                            setCinemaOpen(false);
                            setView('explore');
                            await runSearch(nextQ, exploreTab);
                          }}
                          className="group w-full px-5 py-3.5 text-left hover:bg-zinc-100/90 dark:hover:bg-white/[0.06] flex items-center gap-4 transition-colors"
                        >
                          <div className="relative shrink-0">
                            {s.artwork ? (
                              <MediaArtwork
                                src={s.artwork}
                                alt={s.text}
                                className="w-13 h-13 shadow-lg"
                                rounded={isArtist ? 'rounded-full' : 'rounded-xl'}
                                iconSize={20}
                              />
                            ) : (
                              <div
                                className={`w-13 h-13 bg-zinc-200/80 dark:bg-white/10 flex items-center justify-center text-zinc-500 dark:text-zinc-300 ${
                                  isArtist ? 'rounded-full' : 'rounded-xl'
                                }`}
                              >
                                {isArtist ? (
                                  <User size={20} />
                                ) : isAlbum ? (
                                  <Disc3 size={20} />
                                ) : (
                                  <Search size={18} />
                                )}
                              </div>
                            )}
                            {isTrack && (
                              <span className="absolute inset-0 rounded-xl bg-black/45 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center text-white">
                                <Play size={17} fill="currentColor" />
                              </span>
                            )}
                          </div>

                          <div className="min-w-0 flex-1 space-y-0.5">
                            <div className="text-base font-semibold text-zinc-900 dark:text-zinc-50 truncate group-hover:text-[var(--accent)] transition-colors">
                              {isYoutube ? t.header.pasteYoutubeDetected : s.text}
                            </div>
                            {s.sub && (
                              <div className="text-xs sm:text-sm text-zinc-500 dark:text-zinc-400 truncate">
                                {s.sub}
                              </div>
                            )}
                          </div>

                          <span className="text-[11px] font-semibold uppercase tracking-wider px-2.5 py-1 rounded-md bg-zinc-200/75 dark:bg-white/10 text-zinc-600 dark:text-zinc-300 shrink-0">
                            {badgeLabel}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                );
              })()}

              {(() => {
                const q = searchInput.trim();
                const words = q.split(/\s+/).filter(Boolean);
                const readyForFooter =
                  !isYoutubeUrl(q) &&
                  (words.length >= 2 ||
                    (/\s$/.test(searchInput) && words.length >= 1 && words[0].length >= 2) ||
                    (words.length === 1 && q.length >= 3));
                if (!readyForFooter) return null;

                return (
                  <div className="px-5 py-3 border-t border-zinc-200/70 dark:border-white/10 flex items-center justify-between gap-3 bg-zinc-50/75 dark:bg-black/25">
                    <span className="text-xs text-zinc-500 dark:text-zinc-400 truncate">
                      {exploreLoading || suggestionsLoading
                        ? t.explore.loading
                        : `${exploreTracks.length} ${t.explore.tabTracks.toLowerCase()}`}
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        setSearchModalOpen(false);
                        setShowSuggestions(false);
                        setCinemaOpen(false);
                        setView('explore');
                      }}
                      className="text-xs sm:text-sm font-semibold text-[var(--accent)] hover:underline shrink-0"
                    >
                      {settings.language === 'pt-BR' ? 'Ver todos os resultados' : 'View all results'} →
                    </button>
                  </div>
                );
              })()}
            </div>
          </div>
        </div>
      )}

      {/* Add-to-Playlist Picker Modal */}
      {playlistPickerTracks && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 bitbass-backdrop-enter">
          <div className="w-full max-w-sm rounded-xl border border-zinc-200 dark:border-white/15 bg-white dark:bg-[#070B1A] p-5 space-y-4 shadow-2xl bitbass-modal-enter">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-zinc-900 dark:text-white">
                {t.library.addToPlaylist}
              </h3>
              <button
                type="button"
                onClick={() => setPlaylistPickerTracks(null)}
                className="p-1 text-zinc-400 hover:text-zinc-900 dark:hover:text-white"
              >
                <X size={16} />
              </button>
            </div>

            <div className="max-h-52 overflow-y-auto space-y-1.5">
              {playlists.map((pl) => (
                <button
                  key={pl.id}
                  type="button"
                  onClick={() => {
                    addTracksToPlaylist(pl.id, playlistPickerTracks);
                    setPlaylistPickerTracks(null);
                  }}
                  className="w-full flex items-center justify-between px-3 py-2 rounded-lg border border-zinc-200 dark:border-zinc-800 hover:border-[var(--accent)] text-xs font-medium text-zinc-800 dark:text-zinc-200"
                >
                  <span className="truncate">{pl.name}</span>
                  <span className="font-mono tabular-nums text-zinc-500">
                    {pl.tracks.length}
                  </span>
                </button>
              ))}
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (!quickPlaylistName.trim()) return;
                createPlaylist(quickPlaylistName.trim(), playlistPickerTracks);
                setQuickPlaylistName('');
                setPlaylistPickerTracks(null);
              }}
              className="flex gap-2 pt-2 border-t border-zinc-200 dark:border-zinc-800"
            >
              <input
                type="text"
                value={quickPlaylistName}
                onChange={(e) => setQuickPlaylistName(e.target.value)}
                placeholder={t.batch.playlistNamePlaceholder}
                className="flex-1 px-3 py-1.5 text-xs rounded-lg border border-zinc-300 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-900 text-zinc-900 dark:text-zinc-100 focus:outline-none focus:border-[var(--accent)]"
              />
              <button
                type="submit"
                disabled={!quickPlaylistName.trim()}
                className="px-3 py-1.5 rounded-lg bg-[var(--accent)] text-[var(--accent-fg)] text-xs font-semibold disabled:opacity-50"
              >
                {t.library.createPlaylist}
              </button>
            </form>
          </div>
        </div>
      )}

      {/* Persistent YouTube Player Host (repositioned seamlessly across Audio/Panel/Cinema) */}
      <div
        ref={ytWrapperRef}
        className="fixed rounded-xl overflow-hidden bg-black"
        style={{ left: -9999, top: -9999, width: 640, height: 360, opacity: 0.001 }}
      >
        <div id="bassto-yt-player" className="w-full h-full" />
      </div>

      {/* Subtle Toast Notice */}
      {toastMessage && (
        <div className="fixed bottom-24 right-5 z-50 px-4 py-2.5 rounded-lg border border-white/15 bg-[#070B1A] text-zinc-100 text-xs font-medium shadow-xl bitbass-popover-enter">
          {toastMessage}
        </div>
      )}

      {/* Official bitBasS Login Screen (when explicitly opened) */}
      {showLoginScreen && (
        <div className="fixed inset-0 z-[95] bitbass-modal-enter">
          <LoginView
            lang={settings.language}
            initialSession={authSession}
            onSuccess={(session) => {
              setAuthSession(session);
              setShowLoginScreen(false);
            }}
            onClose={() => setShowLoginScreen(false)}
          />
        </div>
      )}
    </div>
  );
}
