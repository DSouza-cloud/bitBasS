import { useEffect, useState, type FormEvent } from 'react';
import { ArrowLeft, Disc3, Play, User, Youtube } from 'lucide-react';
import type { AlbumSummary, ArtistSummary, Language, Track } from '../types/music';
import { getT } from '../i18n/translations';
import { GENRES_CATALOG } from '../data/studioMixes';
import { MediaArtwork } from './MediaArtwork';
import { TrackListHeader, TrackRow } from './TrackRow';

export type ExploreTab = 'tracks' | 'albums' | 'artists' | 'videos';

function isSingleOrEp(album: AlbumSummary): boolean {
  if (/(?:^|[\s\-(])(single|ep\d*)\b/i.test(album.title)) return true;
  if (typeof album.trackCount === 'number' && album.trackCount > 0 && album.trackCount <= 3) {
    return true;
  }
  return false;
}

interface ExploreViewProps {
  query: string;
  activeTab: ExploreTab;
  activeGenre: string;
  loading: boolean;
  tracks: Track[];
  albums: AlbumSummary[];
  artists: ArtistSummary[];
  videos: Track[];
  relatedAlbums?: AlbumSummary[];
  relatedArtists?: ArtistSummary[];
  currentTrack: Track | null;
  isPlaying: boolean;
  favoriteIds: Set<string>;
  showAlbumColumn: boolean;
  lang: Language;
  onChangeTab: (tab: ExploreTab) => void;
  onSelectGenre: (genre: string) => void;
  onPlayTrack: (track: Track, list?: Track[]) => void;
  onOpenAlbumById: (albumId: string) => void;
  onOpenArtistBySummary: (artist: ArtistSummary) => void;
  onResolveYoutubeUrl: (url: string) => Promise<void>;
  onToggleFavorite: (track: Track) => void;
  onPlayNext: (track: Track) => void;
  onAddToQueue: (track: Track) => void;
  onOpenAddPlaylist: (track: Track) => void;
  onOpenArtist: (track: Track) => void;
  onOpenAlbum: (track: Track) => void;
}

export function ExploreView({
  query,
  activeTab,
  activeGenre,
  loading,
  tracks,
  albums,
  artists,
  videos,
  relatedAlbums = [],
  relatedArtists = [],
  currentTrack,
  isPlaying,
  favoriteIds,
  showAlbumColumn,
  lang,
  onChangeTab,
  onSelectGenre,
  onPlayTrack,
  onOpenAlbumById,
  onOpenArtistBySummary,
  onResolveYoutubeUrl,
  onToggleFavorite,
  onPlayNext,
  onAddToQueue,
  onOpenAddPlaylist,
  onOpenArtist,
  onOpenAlbum,
}: ExploreViewProps) {
  const t = getT(lang);
  const [albumFilter, setAlbumFilter] = useState<'all' | 'albums' | 'singles'>('all');
  const [expandedTracks, setExpandedTracks] = useState(false);
  const [ytUrl, setYtUrl] = useState('');
  const [ytError, setYtError] = useState('');
  const [ytLoading, setYtLoading] = useState(false);

  useEffect(() => {
    setExpandedTracks(false);
  }, [query, activeTab]);

  const handleYoutubeSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!ytUrl.trim()) return;
    setYtError('');
    setYtLoading(true);
    try {
      await onResolveYoutubeUrl(ytUrl.trim());
      setYtUrl('');
    } catch {
      setYtError('Link do YouTube inválido ou indisponível.');
    } finally {
      setYtLoading(false);
    }
  };

  return (
    <div className="space-y-6 pb-10">
      {/* Page Title & Tabs */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 border-b border-zinc-200 dark:border-zinc-800/80 pb-4">
        <div className="space-y-1.5 min-w-0">
          {query && (activeTab !== 'tracks' || expandedTracks) && (
            <button
              type="button"
              onClick={() => {
                setExpandedTracks(false);
                if (activeTab !== 'tracks') onChangeTab('tracks');
              }}
              className="inline-flex items-center gap-1.5 text-xs sm:text-sm font-medium text-zinc-600 dark:text-zinc-300 hover:text-[var(--accent)] transition-colors mb-1"
            >
              <ArrowLeft size={15} />
              {lang === 'pt-BR' ? `Voltar para "${query}"` : `Back to "${query}"`}
            </button>
          )}
          <h1
            className="font-display font-bold tracking-tight text-zinc-900 dark:text-white truncate"
            style={{ fontSize: query ? 'clamp(1.75rem, 2.8vw, 2.5rem)' : 'clamp(1.45rem, 2.1vw, 2.1rem)' }}
          >
            {query ? `"${query}"` : t.explore.title}
          </h1>
          {!query && (
            <p className="text-sm text-zinc-600 dark:text-zinc-400">
              {t.explore.subtitle}
            </p>
          )}
        </div>

        {!query && (
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2 border-b border-zinc-900/10 dark:border-white/10 self-start max-w-full">
            {(
              [
                ['tracks', t.explore.tabTracks],
                ['albums', t.explore.tabAlbums],
                ['artists', t.explore.tabArtists],
                ['videos', t.explore.tabYoutube],
              ] as const
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                onClick={() => onChangeTab(id)}
                className={`pb-2 text-xs sm:text-sm font-medium border-b-2 transition-colors whitespace-nowrap shrink-0 ${
                  activeTab === id
                    ? 'border-[var(--accent)] text-zinc-950 dark:text-white'
                    : 'border-transparent text-zinc-600 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-white'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Genre Strip when browsing without search query on tracks tab */}
      {activeTab === 'tracks' && !query && (
        <div className="flex flex-wrap gap-2">
          {GENRES_CATALOG.map((g) => {
            const active = activeGenre === g.query;
            return (
              <button
                key={g.id}
                type="button"
                onClick={() => onSelectGenre(g.query)}
                className={`px-3 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 ${
                  active
                    ? 'bg-[var(--accent)] text-[var(--accent-fg)] font-semibold'
                    : 'bg-black/5 dark:bg-white/[0.06] text-zinc-700 dark:text-zinc-200 hover:bg-black/10 dark:hover:bg-white/[0.12]'
                }`}
              >
                {lang === 'pt-BR' ? g.labelPt : g.labelEn}
              </button>
            );
          })}
        </div>
      )}

      {/* Direct YouTube URL loader inside Video tab */}
      {activeTab === 'videos' && (
        <form
          onSubmit={handleYoutubeSubmit}
          className="space-y-3 py-2 border-b border-zinc-900/10 dark:border-white/10 pb-5"
        >
          <div className="flex items-center gap-2 text-xs font-semibold text-zinc-800 dark:text-zinc-200">
            <Youtube size={16} className="text-[var(--accent)]" />
            <span>{t.explore.youtubePromptTitle}</span>
          </div>
          <div className="flex flex-col sm:flex-row gap-2.5">
            <input
              type="url"
              value={ytUrl}
              onChange={(e) => setYtUrl(e.target.value)}
              placeholder={t.explore.youtubePromptPlaceholder}
              className="flex-1 px-3.5 py-2 text-sm rounded-lg border border-zinc-300 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-900 text-zinc-900 dark:text-zinc-100 focus:outline-none focus:border-[var(--accent)]"
            />
            <button
              type="submit"
              disabled={ytLoading || !ytUrl.trim()}
              className="px-4 py-2 text-xs font-semibold rounded-lg bg-[var(--accent)] text-[var(--accent-fg)] disabled:opacity-50 whitespace-nowrap shrink-0"
            >
              {ytLoading ? '...' : t.explore.youtubeLoadBtn}
            </button>
          </div>
          {ytError && <p className="text-xs text-red-500">{ytError}</p>}
        </form>
      )}

      {/* Loading skeleton */}
      {loading && (
        <div className="space-y-2">
          {Array.from({ length: 8 }).map((_, idx) => (
            <div
              key={idx}
              className="h-16 rounded-lg bg-zinc-200/70 dark:bg-zinc-800/40 animate-pulse"
            />
          ))}
        </div>
      )}

      {/* Tab Content: Tracks (+ live Related Artists & Albums spotlight when searching) */}
      {!loading && activeTab === 'tracks' && (
        <div className="space-y-8">
          {query && !expandedTracks && (relatedArtists.length > 0 || relatedAlbums.length > 0) && (
            <div className="grid grid-cols-1 xl:grid-cols-[0.9fr_1.1fr] gap-7">
              {relatedArtists.length > 0 && (
                <section className="space-y-3.5">
                  <div className="flex items-center justify-between">
                    <h2 className="text-lg sm:text-xl font-bold tracking-tight text-zinc-950 dark:text-white">
                      {t.explore.tabArtists}
                    </h2>
                    <button
                      type="button"
                      onClick={() => onChangeTab('artists')}
                      className="text-sm font-semibold text-[var(--accent)] hover:underline"
                    >
                      {lang === 'pt-BR' ? 'Ver todos' : 'View all'}
                    </button>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    {relatedArtists.slice(0, 4).map((artist) => (
                      <button
                        key={`${artist.source}_${artist.id}`}
                        type="button"
                        onClick={() => onOpenArtistBySummary(artist)}
                        className="text-left rounded-xl p-2 hover:bg-black/5 dark:hover:bg-white/[0.08] transition-colors flex items-center gap-3.5"
                      >
                        {artist.artwork ? (
                          <MediaArtwork
                            src={artist.artwork}
                            alt={artist.name}
                            className="w-14 h-14 shadow-lg"
                            rounded="rounded-full"
                            iconSize={22}
                          />
                        ) : (
                          <div className="w-14 h-14 rounded-full bg-black/10 dark:bg-white/10 flex items-center justify-center shrink-0 text-zinc-500 dark:text-zinc-300">
                            <User size={22} />
                          </div>
                        )}
                        <div className="min-w-0 space-y-0.5">
                          <div className="text-[15px] sm:text-base font-semibold text-zinc-950 dark:text-white line-clamp-1">
                            {artist.name}
                          </div>
                          <div className="text-[13px] sm:text-sm text-zinc-700 dark:text-zinc-300 truncate">
                            {artist.handle || artist.genre || 'Artista'}
                          </div>
                        </div>
                      </button>
                    ))}
                  </div>
                </section>
              )}

              {relatedAlbums.length > 0 && (
                <section className="space-y-3.5">
                  <div className="flex items-center justify-between">
                    <h2 className="text-lg sm:text-xl font-bold tracking-tight text-zinc-950 dark:text-white">
                      {t.explore.tabAlbums}
                    </h2>
                    <button
                      type="button"
                      onClick={() => onChangeTab('albums')}
                      className="text-sm font-semibold text-[var(--accent)] hover:underline"
                    >
                      {lang === 'pt-BR' ? 'Ver todos' : 'View all'}
                    </button>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    {relatedAlbums.slice(0, 8).map((album) => (
                      <button
                        key={album.id}
                        type="button"
                        onClick={() => onOpenAlbumById(album.id)}
                        className="text-left rounded-xl p-2 hover:bg-black/5 dark:hover:bg-white/[0.08] transition-colors flex items-center gap-3.5"
                      >
                        <MediaArtwork
                          src={album.artwork}
                          alt={album.title}
                          className="w-14 h-14 shadow-lg"
                          rounded="rounded-lg"
                          iconSize={22}
                        />
                        <div className="min-w-0 space-y-0.5">
                          <div className="text-[15px] sm:text-base font-semibold text-zinc-950 dark:text-white line-clamp-1">
                            {album.title}
                          </div>
                          <div className="text-[13px] sm:text-sm text-zinc-700 dark:text-zinc-300 truncate">
                            {album.artist}
                            {album.releaseDate ? ` · ${album.releaseDate.slice(0, 4)}` : ''}
                          </div>
                        </div>
                      </button>
                    ))}
                  </div>
                </section>
              )}
            </div>
          )}

          {tracks.length > 0 ? (
            <section className="space-y-3.5">
              {query ? (
                <div className="flex items-center justify-between">
                  <h2 className="text-lg sm:text-xl font-bold tracking-tight text-zinc-950 dark:text-white">
                    {t.explore.tabTracks}
                  </h2>
                  {!expandedTracks && (
                    <button
                      type="button"
                      onClick={() => setExpandedTracks(true)}
                      className="text-sm font-semibold text-[var(--accent)] hover:underline"
                    >
                      {lang === 'pt-BR' ? 'Ver todos' : 'View all'}
                    </button>
                  )}
                </div>
              ) : (
                <TrackListHeader showAlbum={showAlbumColumn} showIndex={false} lang={lang} />
              )}

              <div className="divide-y divide-zinc-900/10 dark:divide-white/10 py-1">
                {(query && !expandedTracks ? tracks.slice(0, 8) : tracks).map((track, idx) => (
                  <TrackRow
                    key={track.id}
                    track={track}
                    index={idx}
                    isCurrent={currentTrack?.id === track.id}
                    isPlaying={isPlaying}
                    isFavorite={favoriteIds.has(track.id)}
                    showAlbum={showAlbumColumn}
                    showIndex={false}
                    onPlay={(tr) => onPlayTrack(tr, tracks)}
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
            </section>
          ) : (
            <div className="py-16 text-center space-y-1.5">
              <p className="text-base font-medium text-zinc-700 dark:text-zinc-200">{t.explore.noResults}</p>
              <p className="text-sm text-zinc-500 dark:text-zinc-400">{t.explore.tryHint}</p>
            </div>
          )}
        </div>
      )}

      {/* Tab Content: Albums (separated into Álbuns & Singles/EPs) */}
      {!loading && activeTab === 'albums' && (() => {
        const fullAlbums = albums.filter((al) => !isSingleOrEp(al));
        const singles = albums.filter((al) => isSingleOrEp(al));

        const renderAlbumsGrid = (items: AlbumSummary[]) => (
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 2xl:grid-cols-6 gap-5">
            {items.map((album) => (
              <button
                key={album.id}
                type="button"
                onClick={() => onOpenAlbumById(album.id)}
                className="group text-left rounded-xl p-1.5 hover:bg-black/5 dark:hover:bg-white/[0.06] transition-colors flex flex-col gap-2.5"
              >
                <div className="relative aspect-square w-full overflow-hidden rounded-xl shadow-lg">
                  <MediaArtwork
                    src={album.artwork}
                    alt={album.title}
                    className="w-full h-full"
                    rounded="rounded-xl"
                    iconSize={32}
                  />
                  <span className="absolute right-2.5 bottom-2.5 w-10 h-10 rounded-full bg-[var(--accent)] text-[var(--accent-fg)] flex items-center justify-center opacity-0 translate-y-1 group-hover:opacity-100 group-hover:translate-y-0 transition-all shadow-md">
                    <Disc3 size={18} />
                  </span>
                </div>
                <div className="min-w-0 space-y-1">
                  <div
                    title={album.title}
                    className="text-[15px] font-semibold leading-snug text-zinc-950 dark:text-white line-clamp-2"
                  >
                    {album.title}
                  </div>
                  <div
                    title={album.artist}
                    className="text-[13px] font-medium text-zinc-700 dark:text-zinc-300 truncate"
                  >
                    {album.artist}
                  </div>
                  <div className="text-xs text-zinc-600 dark:text-zinc-400 font-mono tabular-nums">
                    {album.releaseDate ? album.releaseDate.slice(0, 4) : ''}
                    {album.releaseDate && album.trackCount ? ' · ' : ''}
                    {album.trackCount ? `${album.trackCount} ${t.home.tracksLabel}` : ''}
                  </div>
                </div>
              </button>
            ))}
          </div>
        );

        return albums.length > 0 ? (
          <div className="space-y-6">
            <div className="flex flex-wrap items-center gap-1.5">
              {(
                [
                  ['all', lang === 'pt-BR' ? `Todos (${albums.length})` : `All (${albums.length})`],
                  ['albums', `${lang === 'pt-BR' ? 'Álbuns' : 'Albums'} (${fullAlbums.length})`],
                  ['singles', `Singles (${singles.length})`],
                ] as const
              ).map(([tabId, label]) => (
                <button
                  key={tabId}
                  type="button"
                  onClick={() => setAlbumFilter(tabId)}
                  className={`px-3 py-1 rounded-full text-xs font-medium transition-colors ${
                    albumFilter === tabId
                      ? 'bg-[var(--accent)] text-[var(--accent-fg)] font-semibold'
                      : 'bg-black/5 dark:bg-white/[0.07] text-zinc-700 dark:text-zinc-300 hover:bg-black/10 dark:hover:bg-white/[0.13]'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>

            {(albumFilter === 'all' || albumFilter === 'albums') && fullAlbums.length > 0 && (
              <div className="space-y-3">
                <h3 className="text-sm font-semibold uppercase tracking-wider text-zinc-600 dark:text-zinc-300">
                  {lang === 'pt-BR' ? 'Álbuns' : 'Albums'}
                </h3>
                {renderAlbumsGrid(fullAlbums)}
              </div>
            )}

            {(albumFilter === 'all' || albumFilter === 'singles') && singles.length > 0 && (
              <div className="space-y-3">
                <h3 className="text-sm font-semibold uppercase tracking-wider text-zinc-600 dark:text-zinc-300">
                  {lang === 'pt-BR' ? 'Singles e EPs' : 'Singles & EPs'}
                </h3>
                {renderAlbumsGrid(singles)}
              </div>
            )}
          </div>
        ) : (
          <div className="py-16 text-center space-y-1.5">
            <p className="text-sm font-medium text-zinc-700 dark:text-zinc-200">{t.explore.noResults}</p>
            <p className="text-xs text-zinc-500 dark:text-zinc-400">{t.explore.tryHint}</p>
          </div>
        );
      })()}

      {/* Tab Content: Artists */}
      {!loading && activeTab === 'artists' && (
        artists.length > 0 ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4 gap-3">
            {artists.map((artist) => (
              <button
                key={`${artist.source}_${artist.id}`}
                type="button"
                onClick={() => onOpenArtistBySummary(artist)}
                className="text-left rounded-xl p-2.5 hover:bg-black/5 dark:hover:bg-white/[0.08] transition-colors flex items-center gap-4"
              >
                {artist.artwork ? (
                  <MediaArtwork
                    src={artist.artwork}
                    alt={artist.name}
                    className="w-16 h-16 shadow-lg"
                    rounded="rounded-full"
                    iconSize={24}
                  />
                ) : (
                  <div className="w-16 h-16 rounded-full bg-black/10 dark:bg-white/10 flex items-center justify-center shrink-0 text-zinc-500 dark:text-zinc-300">
                    <User size={24} />
                  </div>
                )}
                <div className="min-w-0 space-y-1">
                  <div
                    title={artist.name}
                    className="text-[15px] font-semibold leading-snug text-zinc-950 dark:text-white line-clamp-2"
                  >
                    {artist.name}
                  </div>
                  <div className="text-[13px] font-medium text-zinc-700 dark:text-zinc-300 truncate">
                    {artist.handle || artist.genre || 'Artista'}
                  </div>
                  {artist.followerCount ? (
                    <div className="text-xs text-zinc-600 dark:text-zinc-400 font-mono tabular-nums">
                      {artist.followerCount.toLocaleString()} {t.detail.followers}
                    </div>
                  ) : null}
                </div>
              </button>
            ))}
          </div>
        ) : (
          <div className="py-16 text-center space-y-1.5">
            <p className="text-sm font-medium text-zinc-700 dark:text-zinc-200">{t.explore.noResults}</p>
            <p className="text-xs text-zinc-500 dark:text-zinc-400">{t.explore.tryHint}</p>
          </div>
        )
      )}

      {/* Tab Content: YouTube Videos */}
      {!loading && activeTab === 'videos' && (
        videos.length > 0 ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4 gap-5">
            {videos.map((video) => (
              <button
                key={video.id}
                type="button"
                onClick={() => onPlayTrack(video, videos)}
                className="group text-left rounded-xl p-1.5 hover:bg-black/5 dark:hover:bg-white/[0.06] transition-colors"
              >
                <div className="relative aspect-video w-full bg-zinc-900 rounded-xl overflow-hidden shadow-lg">
                  <MediaArtwork
                    src={video.artwork}
                    alt={video.title}
                    className="w-full h-full"
                    rounded="rounded-xl"
                    iconSize={32}
                  />
                  <span className="absolute inset-0 flex items-center justify-center bg-black/35 opacity-0 group-hover:opacity-100 transition-opacity">
                    <span className="w-11 h-11 rounded-full bg-[var(--accent)] text-[var(--accent-fg)] flex items-center justify-center">
                      <Play size={18} fill="currentColor" />
                    </span>
                  </span>
                </div>
                <div className="pt-2.5 px-1 space-y-1">
                  <div
                    title={video.title}
                    className="text-[15px] font-semibold leading-snug text-zinc-950 dark:text-white line-clamp-2"
                  >
                    {video.title}
                  </div>
                  <div className="text-[13px] font-medium text-zinc-700 dark:text-zinc-300 truncate">
                    {video.artist} · YouTube
                  </div>
                </div>
              </button>
            ))}
          </div>
        ) : (
          <div className="py-12 text-center text-xs text-zinc-500 dark:text-zinc-400">
            Digite o nome de uma música ou artista na barra de busca para listar videoclipes.
          </div>
        )
      )}
    </div>
  );
}
