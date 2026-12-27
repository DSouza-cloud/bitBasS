export type TrackSource = 'audius' | 'itunes' | 'youtube' | 'local';

export interface Track {
  id: string;
  title: string;
  artist: string;
  artistId?: string;
  artistSource?: 'audius' | 'itunes';
  album?: string;
  albumId?: string;
  genre?: string;
  duration: number; // seconds
  artwork?: string;
  artistArtwork?: string;
  streamUrl?: string;
  fallbackPreviewUrl?: string;
  youtubeVideoId?: string;
  youtubeCandidates?: string[];
  needsFullResolve?: boolean;
  playCount?: number;
  source: TrackSource;
  isFullTrack: boolean;
  bpm?: number;
  releaseDate?: string;
  trackNumber?: number;
  discNumber?: number;
  localFileId?: string;
}

export interface AlbumSummary {
  id: string;
  title: string;
  artist: string;
  artistId?: string;
  artwork?: string;
  releaseDate?: string;
  trackCount?: number;
  genre?: string;
  source: 'itunes';
}

export interface AlbumDetail extends AlbumSummary {
  tracks: Track[];
}

export interface ArtistSummary {
  id: string;
  name: string;
  handle?: string;
  artwork?: string;
  genre?: string;
  followerCount?: number;
  trackCount?: number;
  bio?: string;
  source: 'audius' | 'itunes';
}

export interface ArtistDetail extends ArtistSummary {
  tracks: Track[];
  albums: AlbumSummary[];
}

export interface Playlist {
  id: string;
  name: string;
  description?: string;
  tracks: Track[];
  createdAt: number;
  updatedAt: number;
}

export interface BatchSearchItem {
  query: string;
  bestMatch: Track | null;
  alternatives: Track[];
}

export type EQPresetId =
  | 'flat'
  | 'subbass'
  | 'club'
  | 'vocal'
  | 'acoustic'
  | 'rock'
  | 'latenight'
  | 'custom';

export interface DSPSettings {
  enabled: boolean;
  preset: EQPresetId;
  preampDb: number; // -12 to +6
  subBassDb: number; // 0 to +12 dB dedicated 45Hz peaking drive
  bands: number[]; // 10 bands: 32, 64, 125, 250, 500, 1k, 2k, 4k, 8k, 16k (-12 to +12 dB)
  limiterEnabled: boolean;
  playbackRate: number; // 0.75 to 1.5
  autoHeadroom?: boolean;
  subsonicFilter?: boolean;
  stereoWidth?: number; // 0 to 0.5
}

export type ThemeMode = 'dark' | 'light';
export type AccentId = 'bitbass' | 'violet' | 'magenta' | 'cobalt' | 'cyan' | 'monochrome';
export type Language = 'pt-BR' | 'en';
export type RepeatMode = 'off' | 'queue' | 'one';
export type PlaybackMode = 'audio' | 'video';

export interface AppSettings {
  language: Language;
  theme: ThemeMode;
  accent: AccentId;
  compactSidebar: boolean;
  showNowPlayingPanel: boolean;
  autoplayRadio: boolean;
  showAlbumColumn: boolean;
}

export interface LibraryBackup {
  version: number;
  exportedAt: string;
  app: 'bitBasS' | 'BassTo';
  favorites: Track[];
  playlists: Playlist[];
  history: Track[];
  dsp?: DSPSettings;
}
