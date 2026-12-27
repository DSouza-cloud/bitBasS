import { Heart, ListPlus, Play, Pause, Plus, Check } from 'lucide-react';
import type { Language, Track } from '../types/music';
import { getT } from '../i18n/translations';
import { MediaArtwork } from './MediaArtwork';

export function formatTime(sec: number): string {
  if (!Number.isFinite(sec) || sec <= 0) return '0:00';
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${m}:${s.toString().padStart(2, '0')}`;
}

export function MiniMusicBarsArtwork({
  isPlaying,
}: {
  isPlaying: boolean;
}) {
  const bars = [
    { height: '46%', color: '#9333EA', delay: '0ms', duration: '0.78s' },
    { height: '78%', color: '#D946EF', delay: '140ms', duration: '0.92s' },
    { height: '100%', color: '#6366F1', delay: '260ms', duration: '0.72s' },
    { height: '66%', color: '#2563EB', delay: '90ms', duration: '0.86s' },
    { height: '86%', color: '#00E5FF', delay: '210ms', duration: '0.95s' },
  ];

  return (
    <div
      aria-hidden="true"
      className="w-10 h-10 md:w-11 md:h-11 flex items-center justify-center relative"
    >
      <div className="relative z-10 flex items-end justify-center gap-[3px] h-5 px-1">
        {bars.map((bar, idx) => (
          <span
            key={idx}
            className={`w-[3px] rounded-full ${isPlaying ? 'bitbass-eq-bar' : ''}`}
            style={{
              height: bar.height,
              backgroundColor: bar.color,
              animationDelay: bar.delay,
              animationDuration: bar.duration,
              opacity: isPlaying ? 1 : 0.72,
            }}
          />
        ))}
      </div>
    </div>
  );
}

export function TrackListHeader({
  showAlbum = true,
  showIndex = true,
  cleanBold = false,
  lang,
}: {
  showAlbum?: boolean;
  showIndex?: boolean;
  cleanBold?: boolean;
  lang: Language;
}) {
  const gridCols = showIndex
    ? showAlbum
      ? 'grid-cols-[24px_44px_minmax(0,1fr)_auto_42px] md:grid-cols-[30px_48px_minmax(0,2.5fr)_minmax(0,1.1fr)_76px_48px]'
      : 'grid-cols-[24px_44px_minmax(0,1fr)_auto_42px] md:grid-cols-[30px_48px_minmax(0,1fr)_76px_48px]'
    : showAlbum
      ? 'grid-cols-[44px_minmax(0,1fr)_auto_42px] md:grid-cols-[48px_minmax(0,2.6fr)_minmax(0,1.1fr)_76px_48px]'
      : 'grid-cols-[44px_minmax(0,1fr)_auto_42px] md:grid-cols-[48px_minmax(0,1fr)_76px_48px]';

  return (
    <div
      className={`grid items-center gap-2 sm:gap-3.5 px-2 sm:px-4 py-2.5 border-b border-zinc-200/80 dark:border-zinc-800/80 text-[11px] sm:text-xs ${
        cleanBold
          ? 'font-bold tracking-wide uppercase text-zinc-600 dark:text-zinc-300'
          : 'font-semibold text-zinc-500 dark:text-zinc-400'
      } ${gridCols}`}
    >
      {showIndex && <span className="text-center">#</span>}
      <span />
      <span>{lang === 'pt-BR' ? 'Faixa & Artista' : 'Track & Artist'}</span>
      {showAlbum && (
        <span className="hidden md:block">
          {lang === 'pt-BR' ? 'Álbum / Gênero' : 'Album / Genre'}
        </span>
      )}
      <span />
      <span className="text-right">{lang === 'pt-BR' ? 'Duração' : 'Time'}</span>
    </div>
  );
}

interface TrackRowProps {
  track: Track;
  index: number;
  isCurrent: boolean;
  isPlaying: boolean;
  isFavorite: boolean;
  showAlbum?: boolean;
  showIndex?: boolean;
  artworkVariant?: 'cover' | 'bars';
  cleanBold?: boolean;
  selectable?: boolean;
  selected?: boolean;
  onToggleSelect?: (id: string) => void;
  onPlay: (track: Track) => void;
  onToggleFavorite: (track: Track) => void;
  onPlayNext: (track: Track) => void;
  onAddToQueue: (track: Track) => void;
  onOpenAddPlaylist: (track: Track) => void;
  onOpenArtist?: (track: Track) => void;
  onOpenAlbum?: (track: Track) => void;
  lang: Language;
}

export function TrackRow({
  track,
  index,
  isCurrent,
  isPlaying,
  isFavorite,
  showAlbum = true,
  showIndex = true,
  artworkVariant = 'cover',
  cleanBold = false,
  selectable = false,
  selected = false,
  onToggleSelect,
  onPlay,
  onToggleFavorite,
  onPlayNext,
  onAddToQueue,
  onOpenAddPlaylist,
  onOpenArtist,
  onOpenAlbum,
  lang,
}: TrackRowProps) {
  const t = getT(lang);

  const sourceLabel =
    track.source === 'local'
      ? t.explore.localTag
      : track.source === 'youtube'
        ? t.explore.videoTag
        : track.isFullTrack
          ? lang === 'pt-BR'
            ? 'Completa'
            : 'Full'
          : t.explore.previewTag;

  const showLeftSlot = showIndex || selectable;
  const isBarsMode = artworkVariant === 'bars';
  const gridCols = showLeftSlot
    ? showAlbum
      ? 'grid-cols-[24px_44px_minmax(0,1fr)_auto_42px] md:grid-cols-[30px_48px_minmax(0,2.5fr)_minmax(0,1.1fr)_76px_48px]'
      : 'grid-cols-[24px_44px_minmax(0,1fr)_auto_42px] md:grid-cols-[30px_48px_minmax(0,1fr)_76px_48px]'
    : showAlbum
      ? 'grid-cols-[44px_minmax(0,1fr)_auto_42px] md:grid-cols-[48px_minmax(0,2.6fr)_minmax(0,1.1fr)_76px_48px]'
      : isBarsMode
        ? isCurrent
          ? 'grid-cols-[36px_minmax(0,1fr)_auto_42px] md:grid-cols-[42px_minmax(0,1fr)_76px_48px]'
          : 'grid-cols-[minmax(0,1fr)_auto_42px] md:grid-cols-[minmax(0,1fr)_76px_48px]'
        : 'grid-cols-[44px_minmax(0,1fr)_auto_42px] md:grid-cols-[48px_minmax(0,1fr)_76px_48px]';

  return (
    <div
      onClick={isBarsMode ? () => onPlay(track) : undefined}
      role={isBarsMode ? 'button' : undefined}
      tabIndex={isBarsMode ? 0 : undefined}
      onKeyDown={
        isBarsMode
          ? (e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                onPlay(track);
              }
            }
          : undefined
      }
      className={`group grid items-center gap-2 sm:gap-3.5 ${
        isBarsMode ? 'px-0.5 sm:px-1.5 cursor-pointer' : 'px-2 sm:px-4'
      } py-2 rounded-lg transition-colors duration-150 ${gridCols} ${
        isCurrent && !isBarsMode
          ? 'bg-[var(--accent-soft)]'
          : 'hover:bg-zinc-200/55 dark:hover:bg-zinc-800/45'
      }`}
    >
      {/* Index / Select / Play (hidden when showIndex=false and not selecting) */}
      {showLeftSlot && (
        <div className="flex items-center justify-center">
          {selectable ? (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onToggleSelect?.(track.id);
              }}
              aria-label="Selecionar faixa"
              className={`w-5 h-5 rounded border flex items-center justify-center transition-colors ${
                selected
                  ? 'bg-[var(--accent)] border-[var(--accent)] text-[var(--accent-fg)]'
                  : 'border-zinc-400 dark:border-zinc-600 hover:border-zinc-900 dark:hover:border-zinc-300'
              }`}
            >
              {selected && <Check size={12} strokeWidth={2.5} />}
            </button>
          ) : (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onPlay(track);
              }}
              aria-label={isCurrent && isPlaying ? 'Pausar' : 'Tocar'}
              className="w-7 h-7 flex items-center justify-center rounded-md text-xs font-mono tabular-nums text-zinc-500 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-white"
            >
              <span className={isCurrent ? 'hidden' : 'group-hover:hidden'}>
                {String(index + 1).padStart(2, '0')}
              </span>
              <span className={isCurrent ? 'flex text-[var(--accent)]' : 'hidden group-hover:flex'}>
                {isCurrent && isPlaying ? <Pause size={15} fill="currentColor" /> : <Play size={15} fill="currentColor" />}
              </span>
            </button>
          )}
        </div>
      )}

      {/* Artwork: in 'bars' mode, show dynamic musical bars ONLY on the playing/current track; inactive tracks sit flush left */}
      {isBarsMode ? (
        isCurrent ? (
          <div className="flex items-center justify-center w-9 h-10 md:w-11 md:h-11 shrink-0">
            <MiniMusicBarsArtwork isPlaying={isPlaying} />
          </div>
        ) : null
      ) : (
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onPlay(track);
          }}
          aria-label={isCurrent && isPlaying ? 'Pausar' : 'Tocar'}
          className="relative focus-visible:outline-2 focus-visible:outline-[var(--accent)] rounded-lg shrink-0 overflow-hidden"
        >
          <MediaArtwork src={track.artwork} alt={track.title} className="w-11 h-11 md:w-12 md:h-12" rounded="rounded-lg" iconSize={18} />
          {!showLeftSlot && (
            <span
              className={`absolute inset-0 flex items-center justify-center rounded-lg transition-opacity ${
                isCurrent
                  ? 'bg-black/55 opacity-100 text-[var(--accent)]'
                  : 'bg-black/50 opacity-0 group-hover:opacity-100 text-white'
              }`}
            >
              {isCurrent && isPlaying ? (
                <Pause size={16} fill="currentColor" />
              ) : (
                <Play size={16} fill="currentColor" />
              )}
            </span>
          )}
        </button>
      )}

      {/* Title & Artist */}
      <div className="min-w-0 pr-1.5 space-y-0.5">
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onPlay(track);
          }}
          title={track.title}
          className={`block w-full text-left leading-snug line-clamp-2 transition-colors ${
            cleanBold
              ? 'text-[15px] sm:text-base font-bold tracking-tight'
              : 'text-sm sm:text-[15px] lg:text-[15.5px] font-semibold'
          } ${
            isCurrent
              ? 'text-[var(--accent)]'
              : cleanBold
                ? 'text-zinc-950 dark:text-white hover:text-[var(--accent)]'
                : 'text-zinc-900 dark:text-zinc-50 hover:text-[var(--accent)]'
          }`}
        >
          {track.title}
        </button>
        <div className="flex items-center gap-1.5 text-xs sm:text-[13px] lg:text-sm min-w-0">
          {track.artistId && onOpenArtist && !isBarsMode ? (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onOpenArtist(track);
              }}
              title={track.artist}
              className={`${
                cleanBold ? 'font-bold text-zinc-700 dark:text-zinc-300' : 'font-medium text-zinc-600 dark:text-zinc-300'
              } hover:underline hover:text-zinc-950 dark:hover:text-white truncate min-w-0`}
            >
              {track.artist}
            </button>
          ) : (
            <span
              title={track.artist}
              className={`${
                cleanBold ? 'font-bold text-zinc-700 dark:text-zinc-300' : 'font-medium text-zinc-600 dark:text-zinc-300'
              } truncate min-w-0`}
            >
              {track.artist}
            </span>
          )}
          {!cleanBold && (
            <>
              <span aria-hidden="true" className="text-zinc-400 dark:text-zinc-600 shrink-0">·</span>
              <span className="shrink-0 text-[11px] font-medium text-zinc-500 dark:text-zinc-400">
                {sourceLabel}
              </span>
            </>
          )}
        </div>
      </div>

      {/* Album / Genre column */}
      {showAlbum && (
        <div className="hidden md:block min-w-0 pr-1">
          {track.albumId && onOpenAlbum ? (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onOpenAlbum(track);
              }}
              title={track.album || track.genre}
              className={`text-[13px] lg:text-sm ${
                cleanBold ? 'font-bold' : ''
              } text-zinc-600 dark:text-zinc-300 hover:underline hover:text-zinc-950 dark:hover:text-white line-clamp-2 text-left leading-snug`}
            >
              {track.album || track.genre || '—'}
            </button>
          ) : (
            <span
              title={track.album || track.genre}
              className={`text-[13px] lg:text-sm ${
                cleanBold ? 'font-bold' : ''
              } text-zinc-600 dark:text-zinc-300 line-clamp-2 leading-snug`}
            >
              {track.album || track.genre || '—'}
            </span>
          )}
        </div>
      )}

      {/* Compact Action Buttons */}
      <div className="flex items-center justify-end gap-0 opacity-95 sm:opacity-45 sm:group-hover:opacity-100 focus-within:opacity-100 transition-opacity">
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onToggleFavorite(track);
          }}
          title={isFavorite ? t.player.removeFavorite : t.player.addFavorite}
          className={`w-6 h-7 flex items-center justify-center rounded transition-colors ${
            isFavorite
              ? 'text-[var(--accent)] opacity-100'
              : 'text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-white'
          }`}
        >
          <Heart size={14} fill={isFavorite ? 'currentColor' : 'none'} />
        </button>
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onPlayNext(track);
          }}
          title={t.player.playNext}
          className="w-6 h-7 flex items-center justify-center rounded text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-white transition-colors"
        >
          <Plus size={14} />
        </button>
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onOpenAddPlaylist(track);
          }}
          title={t.library.addToPlaylist}
          className="w-6 h-7 flex items-center justify-center rounded text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-white transition-colors"
        >
          <ListPlus size={14} />
        </button>
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onAddToQueue(track);
          }}
          title={t.player.addQueue}
          className="sr-only"
        >
          {t.player.queue}
        </button>
      </div>

      {/* Duration */}
      <div
        className={`text-right text-xs font-mono tabular-nums ${
          cleanBold
            ? 'font-bold text-zinc-700 dark:text-zinc-300'
            : 'text-zinc-500 dark:text-zinc-400'
        }`}
      >
        {track.duration > 0 ? formatTime(track.duration) : '—'}
      </div>
    </div>
  );
}
