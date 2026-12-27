import { useState } from 'react';
import { Pause, Play, Sliders } from 'lucide-react';
import type { Language, Track } from '../types/music';
import { getT } from '../i18n/translations';
import {
  GENRES_CATALOG,
  HERO_STUDIO_IMAGE,
  STUDIO_MIXES,
  type StudioMix,
} from '../data/studioMixes';
import { MediaArtwork } from './MediaArtwork';
import { TrackListHeader, TrackRow } from './TrackRow';
import BitBassAI, { type BitBassAIReply, type BitBassTrack } from './BitBassAI';

type HomeFilter = 'all' | 'music' | 'mixes' | 'genres';

interface HomeViewProps {
  trending: Track[];
  electronic: Track[];
  hiphop?: Track[];
  lofi?: Track[];
  history: Track[];
  favorites?: Track[];
  playlistsCount?: number;
  loading: boolean;
  currentTrack: Track | null;
  isPlaying: boolean;
  favoriteIds: Set<string>;
  showAlbumColumn: boolean;
  lang: Language;
  onPlayTrack: (
    track: Track,
    list?: Track[],
    options?: { isPlaylist?: boolean; openCinema?: boolean }
  ) => void;
  onPlayMix: (mix: StudioMix) => void;
  onOpenGenre: (genre: string) => void;
  onOpenFavorites: () => void;
  onOpenPlaylists: () => void;
  onOpenDsp: () => void;
  onToggleFavorite: (track: Track) => void;
  onPlayNext: (track: Track) => void;
  onAddToQueue: (track: Track) => void;
  onOpenAddPlaylist: (track: Track) => void;
  onOpenArtist: (track: Track) => void;
  onOpenAlbum: (track: Track) => void;
  onSendBitBassMessage: (
    message: string,
    history: { role: 'user' | 'assistant'; content: string }[]
  ) => Promise<BitBassAIReply>;
  onPlayAiPlaylist: (tracks: BitBassTrack[], playlistName: string, startIndex?: number) => void;
  onSaveAiPlaylist: (playlist: { id?: string; name: string; tracks: BitBassTrack[] }) => Promise<void> | void;
}

const GENRE_TILE_COLORS = [
  'from-emerald-600 to-teal-800',
  'from-violet-600 to-indigo-900',
  'from-amber-600 to-orange-800',
  'from-rose-600 to-red-900',
  'from-sky-600 to-blue-900',
  'from-fuchsia-600 to-purple-900',
  'from-lime-600 to-emerald-900',
  'from-pink-600 to-rose-900',
  'from-cyan-600 to-slate-900',
  'from-orange-600 to-amber-900',
  'from-indigo-600 to-blue-950',
  'from-teal-600 to-cyan-900',
];

function getGreeting(lang: Language): string {
  const hour = new Date().getHours();
  if (lang === 'pt-BR') {
    if (hour < 12) return 'Bom dia';
    if (hour < 18) return 'Boa tarde';
    return 'Boa noite';
  }
  if (hour < 12) return 'Good morning';
  if (hour < 18) return 'Good afternoon';
  return 'Good evening';
}

function SpotifyTrackShelf({
  title,
  tracks,
  currentTrack,
  isPlaying,
  onPlayTrack,
  onOpenArtist,
  onSeeAll,
  seeAllLabel,
}: {
  title: string;
  tracks: Track[];
  currentTrack: Track | null;
  isPlaying: boolean;
  onPlayTrack: (
    track: Track,
    list?: Track[],
    options?: { isPlaylist?: boolean; openCinema?: boolean }
  ) => void;
  onOpenArtist: (track: Track) => void;
  onSeeAll?: () => void;
  seeAllLabel?: string;
}) {
  if (tracks.length === 0) return null;

  return (
    <section className="space-y-3.5">
      <div className="flex items-end justify-between gap-4">
        <h2 className="text-xl sm:text-2xl font-bold tracking-tight text-zinc-950 dark:text-white">
          {title}
        </h2>
        {onSeeAll && seeAllLabel && (
          <button
            type="button"
            onClick={onSeeAll}
            className="text-xs font-semibold uppercase tracking-wider text-zinc-600 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-white hover:underline shrink-0"
          >
            {seeAllLabel}
          </button>
        )}
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 gap-4 sm:gap-5">
        {tracks.slice(0, 6).map((track) => {
          const active = currentTrack?.id === track.id;
          return (
            <div
              key={track.id}
              className="group flex flex-col gap-2.5 transition-transform duration-200"
            >
              <button
                type="button"
                onClick={() => onPlayTrack(track, tracks, { openCinema: true })}
                className="relative aspect-square w-full overflow-hidden rounded-xl shadow-lg text-left"
              >
                <MediaArtwork
                  src={track.artwork}
                  alt={track.title}
                  className="w-full h-full transition-transform duration-300 group-hover:scale-[1.03]"
                  rounded="rounded-xl"
                  iconSize={32}
                />
                <span
                  className={`absolute right-2.5 bottom-2.5 w-11 h-11 rounded-full bg-[var(--accent)] text-[var(--accent-fg)] flex items-center justify-center shadow-xl transition-all duration-200 ${
                    active && isPlaying
                      ? 'opacity-100 translate-y-0 scale-100'
                      : 'opacity-0 translate-y-2 scale-95 group-hover:opacity-100 group-hover:translate-y-0 group-hover:scale-100'
                  }`}
                >
                  {active && isPlaying ? (
                    <Pause size={18} fill="currentColor" />
                  ) : (
                    <Play size={18} fill="currentColor" />
                  )}
                </span>
              </button>

              <div className="min-w-0 space-y-0.5 px-0.5">
                <button
                  type="button"
                  onClick={() => onPlayTrack(track, tracks, { openCinema: true })}
                  title={track.title}
                  className={`block w-full text-left text-[14px] font-semibold leading-snug line-clamp-1 transition-colors ${
                    active
                      ? 'text-[var(--accent)]'
                      : 'text-zinc-950 dark:text-white group-hover:text-[var(--accent)]'
                  }`}
                >
                  {track.title}
                </button>
                <button
                  type="button"
                  onClick={() => onOpenArtist(track)}
                  title={track.artist}
                  className="block w-full text-left text-xs text-zinc-600 dark:text-zinc-400 hover:underline truncate"
                >
                  {track.artist}
                </button>
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}

export function HomeView({
  trending,
  electronic,
  hiphop = [],
  lofi = [],
  history,
  loading,
  currentTrack,
  isPlaying,
  favoriteIds,
  showAlbumColumn,
  lang,
  onPlayTrack,
  onPlayMix,
  onOpenGenre,
  onOpenFavorites,
  onOpenPlaylists,
  onOpenDsp,
  onToggleFavorite,
  onPlayNext,
  onAddToQueue,
  onOpenAddPlaylist,
  onOpenArtist,
  onOpenAlbum,
  onSendBitBassMessage,
  onPlayAiPlaylist,
  onSaveAiPlaylist,
}: HomeViewProps) {
  const t = getT(lang);
  const [filter, setFilter] = useState<HomeFilter>('all');

  // Top quick-access grid: 4 recent/suggested tracks excluding what is already playing in the mini player
  const recentQuickTracks: Track[] = [];
  const seenQuickIds = new Set<string>();
  for (const item of [...history, ...trending]) {
    if (currentTrack && item.id === currentTrack.id) continue;
    if (seenQuickIds.has(item.id)) continue;
    seenQuickIds.add(item.id);
    recentQuickTracks.push(item);
    if (recentQuickTracks.length >= 4) break;
  }
  const recentQuickList = history.length > 0 ? history : trending;

  const showMusic = filter === 'all' || filter === 'music';
  const showMixes = filter === 'all' || filter === 'mixes';
  const showGenres = filter === 'all' || filter === 'genres';

  // Use live major chart artworks on streaming highlight cards when available
  const mixArtworks: Record<string, string | undefined> = {
    'mix-top-brasil': trending[0]?.artwork,
    'mix-pagode-samba': lofi[0]?.artwork || trending[2]?.artwork,
    'mix-sertanejo': lofi[1]?.artwork || trending[1]?.artwork,
    'mix-pop-global': electronic[0]?.artwork || trending[3]?.artwork,
  };

  return (
    <div className="space-y-8 pb-12">
      {/* Spotify-style Filter Pills Row */}
      <div className="flex flex-wrap items-center gap-2">
        {(
          [
            ['all', lang === 'pt-BR' ? 'Tudo' : 'All'],
            ['music', lang === 'pt-BR' ? 'Músicas' : 'Music'],
            ['mixes', lang === 'pt-BR' ? 'Destaques' : 'Featured'],
            ['genres', lang === 'pt-BR' ? 'Gêneros' : 'Genres'],
          ] as const
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            onClick={() => setFilter(id)}
            className={`px-3.5 py-1.5 rounded-full text-xs font-semibold transition-colors whitespace-nowrap ${
              filter === id
                ? 'bg-[var(--accent)] text-[var(--accent-fg)]'
                : 'bg-black/[0.06] dark:bg-white/[0.08] text-zinc-800 dark:text-zinc-200 hover:bg-black/[0.12] dark:hover:bg-white/[0.15]'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {/* Top Header: Últimas tocadas (left) + Saudação (right) */}
      <section className="space-y-4">
        <div className="flex items-end justify-between gap-4">
          <h2 className="text-xl sm:text-2xl font-bold tracking-tight text-zinc-950 dark:text-white">
            {lang === 'pt-BR' ? 'Últimas tocadas' : 'Recently played'}
          </h2>
          <h1
            className="font-bold tracking-tight text-zinc-950 dark:text-white leading-tight text-right shrink-0"
            style={{ fontSize: 'clamp(1.55rem, 2.4vw, 2.25rem)' }}
          >
            {getGreeting(lang)}
          </h1>
        </div>

        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-5 lg:gap-8">
          {recentQuickTracks.length > 0 && (
            <div className="flex-1 min-w-0 grid grid-cols-1 sm:grid-cols-2 gap-3.5 sm:gap-5">
              {recentQuickTracks.map((track) => (
                <button
                  key={track.id}
                  type="button"
                  onClick={() => onPlayTrack(track, recentQuickList, { openCinema: true })}
                  className="group relative flex items-center gap-4 pr-2 rounded-xl transition-transform duration-200 active:scale-[0.99] text-left min-h-[76px] sm:min-h-[88px]"
                >
                  <div className="relative shrink-0 overflow-hidden rounded-xl shadow-lg">
                    <MediaArtwork
                      src={track.artwork}
                      alt={track.title}
                      className="w-[76px] h-[76px] sm:w-[88px] sm:h-[88px] transition-transform duration-300 group-hover:scale-[1.04]"
                      rounded="rounded-xl"
                      iconSize={26}
                    />
                    <span className="absolute inset-0 bg-black/30 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center text-white">
                      <Play size={20} fill="currentColor" />
                    </span>
                  </div>
                  <div className="flex-1 min-w-0 space-y-1">
                    <div
                      title={track.title}
                      className="text-[15px] sm:text-base font-bold line-clamp-1 leading-snug text-zinc-950 dark:text-white group-hover:text-[var(--accent)] transition-colors"
                    >
                      {track.title}
                    </div>
                    <div className="text-xs sm:text-[13px] font-medium text-zinc-600 dark:text-zinc-400 truncate">
                      {track.artist}
                    </div>
                  </div>
                  <span className="w-10 h-10 rounded-full bg-[var(--accent)] text-[var(--accent-fg)] flex items-center justify-center shadow-lg shrink-0 transition-all duration-200 opacity-0 scale-90 group-hover:opacity-100 group-hover:scale-100">
                    <Play size={16} fill="currentColor" />
                  </span>
                </button>
              ))}
            </div>
          )}

          {/* Right Centered Side-by-Side Pair: Favoritos next to Minhas Playlists */}
          <div className="self-center shrink-0 flex flex-row flex-wrap items-center justify-center gap-5 sm:gap-7 lg:min-w-[270px] xl:min-w-[310px]">
            <button className="bbai-favorites-mini" onClick={onOpenFavorites} type="button">
              <span className="bbai-fav-icon">♡</span>
              <span>
                <strong>{lang === 'pt-BR' ? 'Favoritos' : 'Favorites'}</strong>
              </span>
            </button>

            <button className="bbai-favorites-mini" onClick={onOpenPlaylists} type="button">
              <span className="bbai-fav-icon">♫</span>
              <span>
                <strong>{lang === 'pt-BR' ? 'Minhas Playlists' : 'My Playlists'}</strong>
              </span>
            </button>
          </div>
        </div>
      </section>

      {/* bitBasS AI + Major Streaming Highlights Shelf */}
      {showMixes && (
        <section className="space-y-4">
          <div className="flex items-end justify-between gap-4">
            <h2 className="text-xl sm:text-2xl font-bold tracking-tight text-zinc-950 dark:text-white">
              {lang === 'pt-BR' ? 'Feito para você' : 'Made for you'}
            </h2>
          </div>

          <div className="max-w-md">
            <BitBassAI
              onSendMessage={onSendBitBassMessage}
              onPlayPlaylist={onPlayAiPlaylist}
              onSavePlaylist={onSaveAiPlaylist}
              lang={lang}
            />
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-4 sm:gap-5">
            {/* Major Streaming Editorial Cards */}
            {STUDIO_MIXES.map((mix) => {
              const title = lang === 'pt-BR' ? mix.titlePt : mix.titleEn;
              const liveArt = mixArtworks[mix.id];
              return (
                <button
                  key={mix.id}
                  type="button"
                  onClick={() => onPlayMix(mix)}
                  className="group text-left transition-transform duration-200 flex flex-col gap-2.5"
                >
                  <div
                    className={`relative aspect-square w-full overflow-hidden rounded-xl shadow-lg bg-gradient-to-br ${
                      mix.gradient || 'from-emerald-600 to-zinc-900'
                    }`}
                  >
                    <MediaArtwork
                      src={liveArt || mix.artwork}
                      alt={title}
                      className="w-full h-full transition-transform duration-300 group-hover:scale-[1.03]"
                      rounded="rounded-xl"
                      iconSize={32}
                    />
                    <div
                      aria-hidden="true"
                      className="absolute inset-0 bg-gradient-to-t from-black/70 via-transparent to-black/15"
                    />
                    <span className="absolute left-2.5 bottom-2.5 right-12 text-xs font-bold text-white drop-shadow line-clamp-2 leading-tight">
                      {title}
                    </span>
                    <span className="absolute right-2.5 bottom-2.5 w-11 h-11 rounded-full bg-[var(--accent)] text-[var(--accent-fg)] flex items-center justify-center shadow-xl opacity-0 translate-y-2 scale-95 group-hover:opacity-100 group-hover:translate-y-0 group-hover:scale-100 transition-all duration-200">
                      <Play size={18} fill="currentColor" />
                    </span>
                  </div>
                  <div className="min-w-0 space-y-0.5 px-0.5">
                    <div className="text-[14px] font-semibold text-zinc-950 dark:text-white group-hover:text-[var(--accent)] transition-colors line-clamp-1">
                      {title}
                    </div>
                    <p className="text-xs text-zinc-600 dark:text-zinc-400 line-clamp-2 leading-snug">
                      {lang === 'pt-BR' ? mix.subtitlePt : mix.subtitleEn}
                    </p>
                  </div>
                </button>
              );
            })}

            {/* Studio DSP Equalizer Shortcut Card */}
            <button
              type="button"
              onClick={onOpenDsp}
              className="group text-left transition-transform duration-200 flex flex-col gap-2.5"
            >
              <div className="relative aspect-square w-full overflow-hidden rounded-xl shadow-lg">
                <img
                  src={HERO_STUDIO_IMAGE}
                  alt="Estúdio DSP"
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
                />
                <span className="absolute right-2.5 bottom-2.5 w-11 h-11 rounded-full bg-[var(--accent)] text-[var(--accent-fg)] flex items-center justify-center shadow-xl opacity-0 translate-y-2 scale-95 group-hover:opacity-100 group-hover:translate-y-0 group-hover:scale-100 transition-all duration-200">
                  <Sliders size={18} />
                </span>
              </div>
              <div className="min-w-0 space-y-0.5 px-0.5">
                <div className="text-[14px] font-semibold text-zinc-950 dark:text-white group-hover:text-[var(--accent)] transition-colors line-clamp-1">
                  {t.home.heroCtaDsp}
                </div>
                <p className="text-xs text-zinc-600 dark:text-zinc-400 line-clamp-2 leading-snug">
                  {lang === 'pt-BR'
                    ? 'Equalizador 10 bandas & reforço Sub-Bass ao vivo'
                    : '10-band EQ & live Sub-Bass engine'}
                </p>
              </div>
            </button>
          </div>
        </section>
      )}

      {/* Loading Skeleton Shelves */}
      {loading && trending.length === 0 && (
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-4">
          {Array.from({ length: 6 }).map((_, idx) => (
            <div
              key={idx}
              className="aspect-[4/5] rounded-xl bg-black/10 dark:bg-white/[0.06] animate-pulse"
            />
          ))}
        </div>
      )}

      {/* Real Major Streaming Music Discovery Shelves */}
      {showMusic && (
        <>
          <SpotifyTrackShelf
            title={lang === 'pt-BR' ? 'Em alta no Brasil' : 'Top Charts Brazil'}
            tracks={trending}
            currentTrack={currentTrack}
            isPlaying={isPlaying}
            onPlayTrack={onPlayTrack}
            onOpenArtist={onOpenArtist}
            onSeeAll={
              trending.length > 0
                ? () => onPlayTrack(trending[0], trending, { openCinema: true })
                : undefined
            }
            seeAllLabel={t.home.playAll}
          />

          <SpotifyTrackShelf
            title={lang === 'pt-BR' ? 'Brasil: Pagode, Sertanejo & MPB' : 'Brazilian Hits & Classics'}
            tracks={lofi}
            currentTrack={currentTrack}
            isPlaying={isPlaying}
            onPlayTrack={onPlayTrack}
            onOpenArtist={onOpenArtist}
            onSeeAll={() => onOpenGenre('Pagode')}
            seeAllLabel={lang === 'pt-BR' ? 'Mostrar tudo' : 'Show all'}
          />

          <SpotifyTrackShelf
            title={lang === 'pt-BR' ? 'Hits Pop & Eletrônica' : 'Pop & Electronic Hits'}
            tracks={electronic}
            currentTrack={currentTrack}
            isPlaying={isPlaying}
            onPlayTrack={onPlayTrack}
            onOpenArtist={onOpenArtist}
            onSeeAll={() => onOpenGenre('Pop')}
            seeAllLabel={lang === 'pt-BR' ? 'Mostrar tudo' : 'Show all'}
          />

          <SpotifyTrackShelf
            title={lang === 'pt-BR' ? 'Hip-Hop, Rap & Funk' : 'Hip-Hop, Rap & Funk'}
            tracks={hiphop}
            currentTrack={currentTrack}
            isPlaying={isPlaying}
            onPlayTrack={onPlayTrack}
            onOpenArtist={onOpenArtist}
            onSeeAll={() => onOpenGenre('Hip-Hop/Rap')}
            seeAllLabel={lang === 'pt-BR' ? 'Mostrar tudo' : 'Show all'}
          />

          {history.length > 0 && (
            <SpotifyTrackShelf
              title={t.home.recentTitle}
              tracks={history}
              currentTrack={currentTrack}
              isPlaying={isPlaying}
              onPlayTrack={onPlayTrack}
              onOpenArtist={onOpenArtist}
            />
          )}
        </>
      )}

      {/* Spotify-style Colorful Genre Tiles */}
      {showGenres && (
        <section className="space-y-3.5">
          <div className="flex items-end justify-between gap-4">
            <h2 className="text-xl sm:text-2xl font-bold tracking-tight text-zinc-950 dark:text-white">
              {t.home.genresTitle}
            </h2>
            <button
              type="button"
              onClick={() => onOpenGenre('Top Brasil')}
              className="text-xs font-semibold uppercase tracking-wider text-zinc-600 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-white hover:underline"
            >
              {lang === 'pt-BR' ? 'Explorar' : 'Browse all'}
            </button>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-6 gap-3">
            {GENRES_CATALOG.slice(0, 12).map((g, idx) => (
              <button
                key={g.id}
                type="button"
                onClick={() => onOpenGenre(g.query)}
                className={`relative overflow-hidden h-24 rounded-xl bg-gradient-to-br ${
                  GENRE_TILE_COLORS[idx % GENRE_TILE_COLORS.length]
                } p-3.5 text-left text-white shadow-md hover:scale-[1.02] transition-transform`}
              >
                <span className="relative z-10 text-sm sm:text-[15px] font-bold leading-snug block pr-6">
                  {lang === 'pt-BR' ? g.labelPt : g.labelEn}
                </span>
                <span
                  aria-hidden="true"
                  className="absolute -right-2 -bottom-2 w-12 h-12 rounded-lg bg-white/20 rotate-[22deg] shadow-inner"
                />
              </button>
            ))}
          </div>
        </section>
      )}

      {/* Compact Top Brasil Track Rows */}
      {showMusic && trending.length > 0 && (
        <section className="space-y-3">
          <div className="flex items-end justify-between gap-4">
            <h2 className="text-xl sm:text-2xl font-bold tracking-tight text-zinc-950 dark:text-white">
              {lang === 'pt-BR' ? 'Mais tocadas nos streamings' : 'Top tracks right now'}
            </h2>
          </div>
          <div className="overflow-hidden">
            <TrackListHeader showAlbum={showAlbumColumn} showIndex={false} lang={lang} />
            <div className="divide-y divide-zinc-900/10 dark:divide-white/10 py-1">
              {trending.slice(0, 8).map((track, idx) => (
                <TrackRow
                  key={`row_${track.id}`}
                  track={track}
                  index={idx}
                  isCurrent={currentTrack?.id === track.id}
                  isPlaying={isPlaying}
                  isFavorite={favoriteIds.has(track.id)}
                  showAlbum={showAlbumColumn}
                  showIndex={false}
                  onPlay={(tr) => onPlayTrack(tr, trending)}
                  onToggleFavorite={onToggleFavorite}
                  onPlayNext={onPlayNext}
                  onAddToQueue={onAddToQueue}
                  onOpenAddPlaylist={onOpenAddPlaylist}
                  onOpenArtist={onOpenArtist}
                  onOpenAlbum={onOpenAlbum}
                  lang={lang}
                />
              ))}
            </div>
          </div>
        </section>
      )}
    </div>
  );
}
