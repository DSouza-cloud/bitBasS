import { useEffect, useState } from 'react';
import { ArrowLeft, Disc3, Heart, ListPlus, Music2, Play, Shuffle, User } from 'lucide-react';
import type { AlbumDetail, AlbumSummary, ArtistDetail, Language, Track } from '../types/music';
import { getT } from '../i18n/translations';
import { MediaArtwork } from './MediaArtwork';
import { TrackRow } from './TrackRow';

function isSingleOrEp(album: AlbumSummary): boolean {
  if (/(?:^|[\s\-(])(single|ep\d*)\b/i.test(album.title)) return true;
  if (typeof album.trackCount === 'number' && album.trackCount > 0 && album.trackCount <= 3) {
    return true;
  }
  return false;
}

interface AlbumDetailViewProps {
  album: AlbumDetail | null;
  loading: boolean;
  currentTrack: Track | null;
  isPlaying: boolean;
  favoriteIds: Set<string>;
  lang: Language;
  onBack: () => void;
  onPlayTrack: (track: Track, list?: Track[]) => void;
  onShuffleAlbum: (tracks: Track[]) => void;
  onSaveAsPlaylist: (name: string, tracks: Track[]) => void;
  onToggleFavorite: (track: Track) => void;
  onPlayNext: (track: Track) => void;
  onAddToQueue: (track: Track) => void;
  onOpenAddPlaylist: (track: Track) => void;
  onOpenArtist?: (track: Track) => void;
}

export function AlbumDetailView({
  album,
  loading,
  currentTrack,
  isPlaying,
  favoriteIds,
  lang,
  onBack,
  onPlayTrack,
  onShuffleAlbum,
  onSaveAsPlaylist,
  onToggleFavorite,
  onPlayNext,
  onAddToQueue,
  onOpenAddPlaylist,
}: AlbumDetailViewProps) {
  const t = getT(lang);

  if (loading) {
    return (
      <div className="space-y-6">
        <div className="h-56 rounded-2xl bg-black/5 dark:bg-white/[0.06] animate-pulse" />
        <div className="space-y-2">
          {Array.from({ length: 6 }).map((_, idx) => (
            <div
              key={idx}
              className="h-14 rounded-lg bg-black/5 dark:bg-white/[0.05] animate-pulse"
            />
          ))}
        </div>
      </div>
    );
  }

  if (!album) {
    return (
      <div className="space-y-4">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-1.5 text-xs font-medium text-zinc-600 dark:text-zinc-300 hover:text-zinc-950 dark:hover:text-white transition-colors"
        >
          <ArrowLeft size={14} />
          {t.detail.back}
        </button>
        <p className="text-sm text-zinc-500">
          {lang === 'pt-BR' ? 'Álbum não encontrado.' : 'Album not found.'}
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-7 pb-10">
      <button
        type="button"
        onClick={onBack}
        className="inline-flex items-center gap-1.5 text-xs font-medium text-zinc-600 dark:text-zinc-300 hover:text-zinc-950 dark:hover:text-white transition-colors"
      >
        <ArrowLeft size={14} />
        {t.detail.back}
      </button>

      {/* Open Borderless Hero Header */}
      <div className="flex flex-col sm:flex-row sm:items-end gap-6 pb-6 border-b border-zinc-900/10 dark:border-white/10">
        <MediaArtwork
          src={album.artwork}
          alt={album.title}
          className="w-48 h-48 sm:w-56 sm:h-56 lg:w-64 lg:h-64 shadow-[0_24px_60px_rgba(0,0,0,0.45)] shrink-0 mx-auto sm:mx-0"
          rounded="rounded-2xl"
          iconSize={56}
        />
        <div className="space-y-2.5 min-w-0 flex-1 text-center sm:text-left">
          <div className="text-xs font-medium text-zinc-600 dark:text-zinc-300 uppercase tracking-wider">
            {album.genre || (lang === 'pt-BR' ? 'Álbum' : 'Album')}
            {album.releaseDate ? ` · ${album.releaseDate.slice(0, 4)}` : ''}
            {` · ${album.tracks.length} ${t.home.tracksLabel}`}
          </div>
          <h1
            className="font-display font-bold tracking-tight text-zinc-950 dark:text-white leading-[1.08] [text-wrap:balance]"
            style={{ fontSize: 'clamp(1.65rem, 3.2vw, 3rem)' }}
          >
            {album.title}
          </h1>
          <div className="text-sm sm:text-base font-semibold text-zinc-800 dark:text-zinc-200">
            {album.artist}
          </div>
          <div className="flex flex-wrap items-center justify-center sm:justify-start gap-2.5 pt-2">
            {album.tracks.length > 0 && (
              <>
                <button
                  type="button"
                  onClick={() => onPlayTrack(album.tracks[0], album.tracks)}
                  className="inline-flex items-center gap-2 px-5 py-2.5 rounded-full bg-[var(--accent)] text-[var(--accent-fg)] text-xs font-bold shadow-lg hover:scale-[1.02] active:scale-[0.98] transition-all whitespace-nowrap shrink-0"
                >
                  <Play size={14} fill="currentColor" />
                  {t.home.playAll}
                </button>
                <button
                  type="button"
                  onClick={() => onShuffleAlbum(album.tracks)}
                  className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-full bg-black/5 dark:bg-white/[0.08] hover:bg-black/10 dark:hover:bg-white/[0.15] text-xs font-medium text-zinc-800 dark:text-zinc-100 transition-colors whitespace-nowrap shrink-0"
                >
                  <Shuffle size={14} />
                  {t.detail.shufflePlay}
                </button>
                <button
                  type="button"
                  onClick={() => onSaveAsPlaylist(`${album.title} — ${album.artist}`, album.tracks)}
                  className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-full bg-black/5 dark:bg-white/[0.08] hover:bg-black/10 dark:hover:bg-white/[0.15] text-xs font-medium text-zinc-800 dark:text-zinc-100 transition-colors whitespace-nowrap shrink-0"
                >
                  <ListPlus size={14} />
                  {t.detail.saveAsPlaylist}
                </button>
              </>
            )}
          </div>
        </div>
      </div>

      {/* Borderless Tracklist */}
      <div className="divide-y divide-zinc-900/10 dark:divide-white/10 py-1">
        {album.tracks.map((track, idx) => (
          <TrackRow
            key={track.id}
            track={track}
            index={idx}
            isCurrent={currentTrack?.id === track.id}
            isPlaying={isPlaying}
            isFavorite={favoriteIds.has(track.id)}
            showAlbum={false}
            showIndex={false}
            artworkVariant="bars"
            cleanBold={true}
            onPlay={(tr) => onPlayTrack(tr, album.tracks)}
            onToggleFavorite={onToggleFavorite}
            onPlayNext={onPlayNext}
            onAddToQueue={onAddToQueue}
            onOpenAddPlaylist={onOpenAddPlaylist}
            lang={lang}
          />
        ))}
      </div>
    </div>
  );
}

interface ArtistDetailViewProps {
  artist: ArtistDetail | null;
  loading: boolean;
  currentTrack: Track | null;
  isPlaying: boolean;
  favoriteIds: Set<string>;
  isArtistFavorite: boolean;
  lang: Language;
  onBack: () => void;
  onPlayTrack: (track: Track, list?: Track[]) => void;
  onOpenAlbumById: (albumId: string) => void;
  onToggleFavorite: (track: Track) => void;
  onToggleArtistFavorite: (artist: ArtistDetail) => void;
  onPlayNext: (track: Track) => void;
  onAddToQueue: (track: Track) => void;
  onOpenAddPlaylist: (track: Track) => void;
}

export function ArtistDetailView({
  artist,
  loading,
  currentTrack,
  isPlaying,
  favoriteIds,
  isArtistFavorite,
  lang,
  onBack,
  onPlayTrack,
  onOpenAlbumById,
  onToggleFavorite,
  onToggleArtistFavorite,
  onPlayNext,
  onAddToQueue,
  onOpenAddPlaylist,
}: ArtistDetailViewProps) {
  const t = getT(lang);
  const [activeSection, setActiveSection] = useState<'all' | 'tracks' | 'albums'>('all');
  const [discographyTab, setDiscographyTab] = useState<'all' | 'albums' | 'singles'>('all');

  useEffect(() => {
    setActiveSection('all');
    setDiscographyTab('all');
  }, [artist?.id]);

  if (loading) {
    return (
      <div className="space-y-6">
        <div className="h-52 rounded-2xl bg-black/5 dark:bg-white/[0.06] animate-pulse" />
        <div className="space-y-2">
          {Array.from({ length: 6 }).map((_, idx) => (
            <div
              key={idx}
              className="h-14 rounded-lg bg-black/5 dark:bg-white/[0.05] animate-pulse"
            />
          ))}
        </div>
      </div>
    );
  }

  if (!artist) {
    return (
      <div className="space-y-4">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-1.5 text-xs font-medium text-zinc-600 dark:text-zinc-300 hover:text-zinc-950 dark:hover:text-white transition-colors"
        >
          <ArrowLeft size={14} />
          {t.detail.back}
        </button>
        <p className="text-sm text-zinc-500">
          {lang === 'pt-BR' ? 'Artista não encontrado.' : 'Artist not found.'}
        </p>
      </div>
    );
  }

  const fullAlbums = artist.albums.filter((al) => !isSingleOrEp(al));
  const singles = artist.albums.filter((al) => isSingleOrEp(al));

  const showTracks = activeSection === 'all' || activeSection === 'tracks';
  const showAlbums = activeSection === 'all' || activeSection === 'albums';

  const renderAlbumGrid = (items: AlbumSummary[]) => (
    <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 2xl:grid-cols-6 gap-4 sm:gap-5">
      {items.map((al) => (
        <button
          key={al.id}
          type="button"
          onClick={() => onOpenAlbumById(al.id)}
          title={al.title}
          className="group text-left rounded-xl p-1.5 hover:bg-black/5 dark:hover:bg-white/[0.06] transition-colors flex flex-col gap-2.5"
        >
          <div className="relative aspect-square w-full overflow-hidden rounded-xl shadow-lg">
            <MediaArtwork
              src={al.artwork}
              alt={al.title}
              className="w-full h-full"
              rounded="rounded-xl"
              iconSize={32}
            />
            <span className="absolute right-2.5 bottom-2.5 w-10 h-10 rounded-full bg-[var(--accent)] text-[var(--accent-fg)] flex items-center justify-center opacity-0 translate-y-1 group-hover:opacity-100 group-hover:translate-y-0 transition-all shadow-md">
              <Disc3 size={18} />
            </span>
          </div>
          <div className="min-w-0 space-y-0.5 px-0.5">
            <div className="text-sm font-semibold leading-snug text-zinc-950 dark:text-white line-clamp-2">
              {al.title}
            </div>
            <div className="text-xs font-medium text-zinc-600 dark:text-zinc-400 truncate">
              {al.releaseDate?.slice(0, 4) || ''}
              {al.trackCount
                ? `${al.releaseDate ? ' · ' : ''}${al.trackCount} ${t.home.tracksLabel}`
                : ''}
            </div>
          </div>
        </button>
      ))}
    </div>
  );

  return (
    <div className="space-y-6 pb-10 -mt-3">
      {/* Open Borderless Artist Hero Header */}
      <div className="space-y-4 pb-5 border-b border-zinc-900/10 dark:border-white/10">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-1.5 py-0.5 text-xs font-medium text-zinc-600 dark:text-zinc-300 hover:text-zinc-950 dark:hover:text-white transition-colors"
        >
          <ArrowLeft size={14} />
          {t.detail.back}
        </button>

        <div className="flex flex-row items-start sm:items-end gap-3.5 sm:gap-8">
          {/* Larger Real Artist Portrait Photo (independent of any album) */}
          {artist.artwork ? (
            <MediaArtwork
              src={artist.artwork}
              alt={artist.name}
              className="w-28 h-28 sm:w-56 sm:h-56 lg:w-64 lg:h-64 xl:w-72 xl:h-72 shadow-[0_24px_60px_rgba(0,0,0,0.45)] shrink-0"
              rounded="rounded-2xl"
              iconSize={48}
            />
          ) : (
            <div
              aria-label={artist.name}
              className="w-28 h-28 sm:w-56 sm:h-56 lg:w-64 lg:h-64 xl:w-72 xl:h-72 rounded-2xl shrink-0 shadow-[0_24px_60px_rgba(0,0,0,0.4)] bg-black/10 dark:bg-white/[0.06] flex items-center justify-center text-zinc-500 dark:text-zinc-300"
            >
              <User size={44} />
            </div>
          )}

          <div className="space-y-3 min-w-0 flex-1">
            <div className="text-[11px] sm:text-xs font-medium text-zinc-600 dark:text-zinc-300 uppercase tracking-wider truncate">
              {artist.handle || artist.genre || (lang === 'pt-BR' ? 'Artista' : 'Artist')}
              {artist.followerCount
                ? ` · ${artist.followerCount.toLocaleString()} ${t.detail.followers}`
                : ''}
            </div>

            <h1
              className="font-display font-bold tracking-tight text-zinc-950 dark:text-white leading-[1.06] [text-wrap:balance]"
              style={{ fontSize: 'clamp(1.5rem, 3.5vw, 3.2rem)' }}
            >
              {artist.name}
            </h1>

            {artist.bio && (
              <p className="hidden sm:block text-xs sm:text-sm text-zinc-600 dark:text-zinc-300 max-w-2xl line-clamp-2">
                {artist.bio}
              </p>
            )}

            {/* Open Inline Options (no containers) + Favorite Heart Icon */}
            <div className="flex flex-wrap items-center gap-x-5 gap-y-2.5 pt-1">
              <button
                type="button"
                onClick={() =>
                  setActiveSection((prev) => (prev === 'albums' ? 'all' : 'albums'))
                }
                className={`inline-flex items-center gap-2 py-1 text-left transition-colors border-b-2 ${
                  activeSection === 'albums'
                    ? 'border-[var(--accent)] text-[var(--accent)]'
                    : 'border-transparent text-zinc-800 dark:text-zinc-100 hover:text-[var(--accent)]'
                }`}
              >
                <Disc3 size={16} className="shrink-0" />
                <div className="leading-tight">
                  <div className="text-xs sm:text-sm font-semibold">
                    {lang === 'pt-BR' ? 'Álbuns' : 'Albums'}
                  </div>
                  <div className="text-[10px] opacity-75 font-mono tabular-nums whitespace-nowrap">
                    {fullAlbums.length} {lang === 'pt-BR' ? 'álb.' : 'alb.'} · {singles.length} sgl.
                  </div>
                </div>
              </button>

              <button
                type="button"
                onClick={() =>
                  setActiveSection((prev) => (prev === 'tracks' ? 'all' : 'tracks'))
                }
                className={`inline-flex items-center gap-2 py-1 text-left transition-colors border-b-2 ${
                  activeSection === 'tracks'
                    ? 'border-[var(--accent)] text-[var(--accent)]'
                    : 'border-transparent text-zinc-800 dark:text-zinc-100 hover:text-[var(--accent)]'
                }`}
              >
                <Music2 size={16} className="shrink-0" />
                <div className="leading-tight">
                  <div className="text-xs sm:text-sm font-semibold">
                    {lang === 'pt-BR' ? 'Músicas' : 'Songs'}
                  </div>
                  <div className="text-[10px] opacity-75 font-mono tabular-nums">
                    {artist.tracks.length}
                  </div>
                </div>
              </button>

              <button
                type="button"
                onClick={() => onToggleArtistFavorite(artist)}
                aria-label={
                  isArtistFavorite
                    ? lang === 'pt-BR'
                      ? 'Remover artista dos favoritos'
                      : 'Remove artist from favorites'
                    : lang === 'pt-BR'
                      ? 'Favoritar artista'
                      : 'Favorite artist'
                }
                title={
                  isArtistFavorite
                    ? lang === 'pt-BR'
                      ? 'Favoritado'
                      : 'Favorited'
                    : lang === 'pt-BR'
                      ? 'Favoritar'
                      : 'Favorite'
                }
                className={`p-1 inline-flex items-center justify-center transition-colors ${
                  isArtistFavorite
                    ? 'text-[var(--accent)]'
                    : 'text-zinc-700 dark:text-zinc-200 hover:text-[var(--accent)]'
                }`}
              >
                <Heart size={19} fill={isArtistFavorite ? 'currentColor' : 'none'} />
              </button>
            </div>
          </div>
        </div>

        {artist.tracks.length > 0 && (
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => onPlayTrack(artist.tracks[0], artist.tracks)}
              className="inline-flex items-center gap-2 px-6 py-2.5 rounded-full bg-[var(--accent)] text-[var(--accent-fg)] text-xs font-bold shadow-lg hover:scale-[1.02] active:scale-[0.98] transition-all whitespace-nowrap"
            >
              <Play size={14} fill="currentColor" />
              {t.home.playAll}
            </button>
          </div>
        )}
      </div>

      {/* Separated Albums & Singles Discography (shown first) */}
      {showAlbums && artist.albums.length > 0 && (
        <section className="space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-lg sm:text-xl font-bold tracking-tight text-zinc-950 dark:text-white">
              {t.detail.artistAlbums}
            </h2>
            <div className="inline-flex items-center gap-1.5">
              {(
                [
                  ['all', lang === 'pt-BR' ? 'Todos' : 'All'],
                  ['albums', `${lang === 'pt-BR' ? 'Álbuns' : 'Albums'} (${fullAlbums.length})`],
                  ['singles', `Singles (${singles.length})`],
                ] as const
              ).map(([tabId, label]) => (
                <button
                  key={tabId}
                  type="button"
                  onClick={() => setDiscographyTab(tabId)}
                  className={`px-3 py-1 rounded-full text-xs font-medium transition-colors ${
                    discographyTab === tabId
                      ? 'bg-[var(--accent)] text-[var(--accent-fg)] font-semibold'
                      : 'bg-black/5 dark:bg-white/[0.07] text-zinc-700 dark:text-zinc-300 hover:bg-black/10 dark:hover:bg-white/[0.13]'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          {(discographyTab === 'all' || discographyTab === 'albums') && fullAlbums.length > 0 && (
            <div className="space-y-3">
              <h3 className="text-sm font-semibold uppercase tracking-wider text-zinc-600 dark:text-zinc-300">
                {lang === 'pt-BR' ? 'Álbuns' : 'Albums'}
              </h3>
              {renderAlbumGrid(fullAlbums)}
            </div>
          )}

          {(discographyTab === 'all' || discographyTab === 'singles') && singles.length > 0 && (
            <div className="space-y-3">
              <h3 className="text-sm font-semibold uppercase tracking-wider text-zinc-600 dark:text-zinc-300">
                {lang === 'pt-BR' ? 'Singles e EPs' : 'Singles & EPs'}
              </h3>
              {renderAlbumGrid(singles)}
            </div>
          )}
        </section>
      )}

      {/* Borderless Top Tracks Section (shown below albums) */}
      {showTracks && artist.tracks.length > 0 && (
        <section className="space-y-2.5">
          <h2 className="text-lg sm:text-xl font-bold tracking-tight text-zinc-950 dark:text-white">
            {t.detail.artistTopTracks}
          </h2>
          <div>
            <div className="divide-y divide-zinc-900/10 dark:divide-white/10">
              {artist.tracks.map((track, idx) => (
                <TrackRow
                  key={track.id}
                  track={track}
                  index={idx}
                  isCurrent={currentTrack?.id === track.id}
                  isPlaying={isPlaying}
                  isFavorite={favoriteIds.has(track.id)}
                  showAlbum={true}
                  showIndex={false}
                  onPlay={(tr) => onPlayTrack(tr, artist.tracks)}
                  onToggleFavorite={onToggleFavorite}
                  onPlayNext={onPlayNext}
                  onAddToQueue={onAddToQueue}
                  onOpenAddPlaylist={onOpenAddPlaylist}
                  onOpenAlbum={(tr) => tr.albumId && onOpenAlbumById(tr.albumId)}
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
